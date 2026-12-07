import { createHash, timingSafeEqual } from 'node:crypto';
import { desc } from 'drizzle-orm';
import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';
import { BadRequestError, NotFoundError, problem, UnauthorizedError } from '../common/errors.js';
import { isoDate } from '../common/validation.js';
import { exchangeRate, priceHistory } from '../db/schema.js';
import { searchInstruments } from './instruments.js';
import { rateRecord } from './query.js';
import { refreshAll } from './refresh.js';

export const pricingRoutes = new Hono<AppEnv>();

/** Elle yenilemeler arasında en az 60 sn (Finnhub limitini korur). */
const COOLDOWN_MS = 60_000;

const TR_DATE = (iso: string) => iso.split('-').reverse().join('.');

pricingRoutes.get('/rate', async (c) => {
  const currency = c.req.query('currency');
  const date = c.req.query('date');
  if (currency === undefined) {
    throw new BadRequestError("Required parameter 'currency' is not present.");
  }
  if (date === undefined) {
    throw new BadRequestError("Required parameter 'date' is not present.");
  }
  if (!isoDate.safeParse(date).success) {
    throw new BadRequestError("Method parameter 'date': Failed to convert value");
  }
  const r = await rateRecord(c.get('deps').db, currency, date);
  if (!r) {
    throw new NotFoundError(`${currency} için ${TR_DATE(date)} veya öncesine ait kur bulunamadı`);
  }
  return c.json({ currency: r.currency, date: r.rateDate, rateTry: r.rateTry });
});

pricingRoutes.get('/instruments', async (c) => {
  return c.json(await searchInstruments(c.get('deps'), c.req.query('q') ?? ''));
});

/**
 * Bekleme durumu DB'den türetilir (sunucusuz ortamda bellek örnekler arasında paylaşılmaz): son yazılan
 * fiyat/kur kaydının fetched_at'i. Hiçbir şey yazmayan (hepsi başarısız) yenileme beklemeyi başlatmaz.
 */
async function lastRefreshAt(c: { get(k: 'deps'): AppEnv['Variables']['deps'] }): Promise<Date | null> {
  const { db } = c.get('deps');
  const [p] = await db.select({ at: priceHistory.fetchedAt }).from(priceHistory).orderBy(desc(priceHistory.fetchedAt)).limit(1);
  const [r] = await db.select({ at: exchangeRate.fetchedAt }).from(exchangeRate).orderBy(desc(exchangeRate.fetchedAt)).limit(1);
  const times = [p?.at, r?.at].filter((d): d is Date => !!d);
  return times.length ? new Date(Math.max(...times.map((d) => d.getTime()))) : null;
}

pricingRoutes.post('/refresh', async (c) => {
  const deps = c.get('deps');
  const last = await lastRefreshAt(c);
  if (last) {
    const remaining = last.getTime() + COOLDOWN_MS - deps.now().getTime();
    if (remaining > 0) {
      c.header('Retry-After', String(Math.ceil(remaining / 1000)));
      return problem(c, 429, 'Biraz bekleyip tekrar dene');
    }
  }
  return c.json(await refreshAll(deps));
});

function secretMatches(provided: string | undefined, expected: string): boolean {
  if (!expected || !provided) {
    return false;
  }
  // Uzunluk sızmasın diye özetler karşılaştırılır.
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Zamanlanmış yenileme (GitHub Actions): JWT yok, X-Cron-Secret gerekir; bekleme süresi uygulanmaz. */
pricingRoutes.post('/scheduled-refresh', async (c) => {
  const deps = c.get('deps');
  if (!secretMatches(c.req.header('X-Cron-Secret'), deps.config.cronSecret)) {
    throw new UnauthorizedError();
  }
  return c.json(await refreshAll(deps));
});

