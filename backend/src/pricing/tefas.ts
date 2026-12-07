// TEFAS: fon fiyatı (son 1 ayın günlük fiyatları, en yeni tarihli alınır) ve fon listesi (arama).
// Eski /api/DB/BindHistoryInfo ucu Kasım 2026'da kapatıldı.
import type { Deps } from '../app-env.js';
import type { Decimal } from '../common/money.js';
import { istanbulDate } from '../common/time.js';
import { describe, fetchText, NetworkError } from './http.js';
import { parseJson, positive } from './pricing-json.js';
import type { PriceProvider } from './provider.js';
import { matches, normalize } from './search-text.js';
import type { Instrument } from './yahoo.js';

const PRICE_URL = 'https://www.tefas.gov.tr/api/funds/fonFiyatBilgiGetir';
const FUNDS_URL = 'https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir';

function isRealIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    return false;
  }
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function tefasPriceProvider(deps: Deps): PriceProvider {
  async function latestPrice(fundCode: string): Promise<Decimal | null> {
    try {
      const root = parseJson(await fetchText(deps, PRICE_URL, {
        method: 'POST', json: { fonKodu: fundCode, dil: 'TR', periyod: 1 },
      }));
      if (root?.errorMessage !== null && root?.errorMessage !== undefined) {
        console.warn(`TEFAS ${fundCode} hata döndü: ${String(root.errorMessage)}`);
        return null;
      }
      let latestDate: string | null = null;
      let latest: Decimal | null = null;
      for (const row of Array.isArray(root?.resultList) ? root.resultList : []) {
        if (row?.fonKodu !== fundCode) {
          continue;
        }
        const price = positive(row.fiyat);
        if (isRealIsoDate(row.tarih) && price && (latestDate === null || row.tarih > latestDate)) {
          latestDate = row.tarih;
          latest = price;
        }
      }
      if (!latest) {
        console.warn(`TEFAS ${fundCode} için geçerli fiyat dönmedi`);
      }
      return latest;
    } catch (e) {
      if (e instanceof NetworkError) {
        throw e;
      }
      console.warn(`TEFAS ${fundCode} alınamadı: ${describe(e)}`);
      return null;
    }
  }

  return {
    supports: (type) => type === 'FUND',
    source: () => 'TEFAS',
    async fetchPrices(symbols) {
      const prices = new Map<string, Decimal>();
      for (const symbol of symbols) {
        try {
          const price = await latestPrice(symbol);
          if (price) {
            prices.set(symbol, price);
          }
        } catch {
          console.warn('TEFAS erişilemiyor, kalan fonlar atlandı');
          break;
        }
      }
      return prices;
    },
  };
}

// Fon listesi günde bir çekilir ve bellekte tutulur (anahtar: fetch işlevi; sıcak örnekte paylaşılır,
// testlerde her bağlamın kendi önbelleği olur). Başarısız çekim önbelleğe yazılmaz.
interface Cached { day: string; funds: Instrument[] }
const catalogCache = new WeakMap<object, Cached>();

function compactDate(isoDay: string, minusDays = 0): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - minusDays);
  return d.toISOString().slice(0, 10).replaceAll('-', '');
}

async function fetchFunds(deps: Deps, today: string): Promise<Instrument[] | null> {
  const request = {
    fonTipi: 'YAT', fonKodu: null, aramaMetni: null, fonTurKod: null, fonGrubu: null, sfonTurKod: null,
    fonTurAciklama: null, kurucuKod: null, basTarih: compactDate(today, 7), bitTarih: compactDate(today),
    basSira: 1, bitSira: 5000, dil: 'TR', sFonTurKod: '', fonKod: '', fonGrup: '', fonUnvanTip: '',
  };
  try {
    const root = parseJson(await fetchText(deps, FUNDS_URL, { method: 'POST', json: request }));
    const funds = new Map<string, Instrument>();
    for (const row of Array.isArray(root?.resultList) ? root.resultList : []) {
      const code = typeof row?.fonKodu === 'string' ? row.fonKodu : '';
      const name = typeof row?.fonUnvan === 'string' ? row.fonUnvan : '';
      if (code && name && !funds.has(code)) {
        funds.set(code, { type: 'FUND', symbol: code, name, exchange: 'TEFAS' });
      }
    }
    return funds.size === 0 ? null : [...funds.values()];
  } catch (e) {
    console.warn(`TEFAS fon listesi alınamadı: ${describe(e)}`);
    return null;
  }
}

export async function searchFunds(deps: Deps, query: string): Promise<Instrument[]> {
  const today = istanbulDate(deps.now());
  let cached = catalogCache.get(deps.fetch);
  if (!cached || cached.day !== today) {
    const fetched = await fetchFunds(deps, today);
    if (!fetched) {
      return cached?.funds.filter((f) => fundMatches(f, query)) ?? [];
    }
    cached = { day: today, funds: fetched };
    catalogCache.set(deps.fetch, cached);
  }
  return cached.funds.filter((f) => fundMatches(f, query));
}

function fundMatches(fund: Instrument, query: string): boolean {
  return normalize(fund.symbol).startsWith(normalize(query)) || matches(fund.name, query);
}
