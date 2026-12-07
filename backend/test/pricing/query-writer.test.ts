import { describe, expect, it } from 'vitest';
import { dec } from '../../src/common/money.js';
import { exchangeRate, priceHistory } from '../../src/db/schema.js';
import { latestPrice, rateToTry } from '../../src/pricing/query.js';
import { savePrice, saveRate } from '../../src/pricing/writer.js';
import { createTestContext } from '../support.js';

// 2026-11-16 09:00Z = İstanbul'da 16 Kasım
const now = () => new Date('2026-11-16T09:00:00Z');

async function setup() {
  const ctx = await createTestContext({ now });
  const rate = (currency: string, date: string, rateTry: string) =>
    ctx.db.insert(exchangeRate).values({ currency, rateDate: date, rateTry, source: 'TEST', fetchedAt: new Date() });
  const price = (type: string, symbol: string, date: string, value: string) =>
    ctx.db.insert(priceHistory).values({ assetType: type, symbol, priceDate: date, price: value, currency: 'TRY', source: 'TEST', fetchedAt: new Date() });
  return { ...ctx, rate, price };
}

describe('PriceQueryService', () => {
  it('rateToTry en yakın önceki günün kurunu kullanır', async () => {
    const { db, rate } = await setup();
    await rate('USD', '2026-11-13', '34.10000000');
    await rate('USD', '2026-11-14', '34.25000000');
    expect((await rateToTry(db, 'USD', '2026-11-16'))!.toFixed(8)).toBe('34.25000000');
    expect((await rateToTry(db, 'USD', '2026-11-13'))!.toFixed(8)).toBe('34.10000000');
    expect(await rateToTry(db, 'USD', '2026-11-12')).toBeNull();
    expect(await rateToTry(db, 'EUR', '2026-11-16')).toBeNull();
  });

  it('TRY için kur 1', async () => {
    const { db } = await setup();
    expect((await rateToTry(db, 'TRY', '2000-01-01'))!.eq(1)).toBe(true);
  });

  it('latestPrice en yeni günü döner', async () => {
    const { db, price } = await setup();
    await price('BIST_STOCK', 'THYAO', '2026-11-13', '300.50000000');
    await price('BIST_STOCK', 'THYAO', '2026-11-14', '305.25000000');
    const p = (await latestPrice(db, 'BIST_STOCK', 'THYAO'))!;
    expect(p.price.toFixed(8)).toBe('305.25000000');
    expect(p.currency).toBe('TRY');
    expect(p.date).toBe('2026-11-14');
    expect(await latestPrice(db, 'BIST_STOCK', 'ASELS')).toBeNull();
  });

  it('döviz için latestPrice kur tablosundan gelir', async () => {
    const { db, rate } = await setup();
    await rate('EUR', '2026-11-13', '36.50000000');
    await rate('EUR', '2026-11-14', '36.75000000');
    const p = (await latestPrice(db, 'CURRENCY', 'EUR'))!;
    expect(p.price.toFixed(8)).toBe('36.75000000');
    expect(p.currency).toBe('TRY');
    expect(p.date).toBe('2026-11-14');
  });
});

describe('PriceWriter', () => {
  it('aynı gün iki kez yazılan fiyat tek satırda son değeri tutar', async () => {
    const { deps, db } = await setup();
    await savePrice(deps, 'BIST_STOCK', 'THYAO', dec('312.12345678'), 'TRY', 'YAHOO');
    await savePrice(deps, 'BIST_STOCK', 'THYAO', dec('315.5'), 'TRY', 'YAHOO');
    const rows = await db.select().from(priceHistory);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.price).toBe('315.50000000');
    expect(rows[0]!.priceDate).toBe('2026-11-16');
    expect((await latestPrice(db, 'BIST_STOCK', 'THYAO'))!.price.toFixed()).toBe('315.5');
  });

  it('farklı türde aynı sembol ayrı satırdır', async () => {
    const { deps, db } = await setup();
    await savePrice(deps, 'BIST_STOCK', 'AAA', dec(1), 'TRY', 'YAHOO');
    await savePrice(deps, 'US_STOCK', 'AAA', dec(10), 'USD', 'FINNHUB');
    expect(await db.select().from(priceHistory)).toHaveLength(2);
  });

  it('kur upsert edilir ve rateToTry ile okunur', async () => {
    const { deps, db } = await setup();
    await saveRate(deps, 'USD', dec('34.1234'), 'TCMB');
    await saveRate(deps, 'USD', dec('34.2000'), 'TCMB');
    expect(await db.select().from(exchangeRate)).toHaveLength(1);
    expect((await rateToTry(db, 'USD', '2026-11-16'))!.toFixed()).toBe('34.2');
  });

  it('eşzamanlı yazmalar aynı anahtarda hata vermez', async () => {
    const { deps, db } = await setup();
    await Promise.all(Array.from({ length: 8 }, async (_, i) => {
      await savePrice(deps, 'BIST_STOCK', 'RACE', dec(100 + i), 'TRY', 'YAHOO');
      await saveRate(deps, 'EUR', dec(100 + i), 'TCMB');
    }));
    expect(await db.select().from(priceHistory)).toHaveLength(1);
    expect(await db.select().from(exchangeRate)).toHaveLength(1);
  });

  it('fiyat 8 ondalıkla saklanır', async () => {
    const { deps, db } = await setup();
    await savePrice(deps, 'FUND', 'AFT', dec('0.123456789'), 'TRY', 'TEFAS');
    expect((await latestPrice(db, 'FUND', 'AFT'))!.price.toFixed()).toBe('0.12345679');
  });
});
