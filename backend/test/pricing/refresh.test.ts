import { describe, expect, it, vi } from 'vitest';
import type { AssetType } from '../../src/common/asset-type.js';
import { dec, type Decimal } from '../../src/common/money.js';
import { asset, exchangeRate, priceHistory } from '../../src/db/schema.js';
import type { PriceProvider } from '../../src/pricing/provider.js';
import { refreshAll, refreshPrices, refreshRates, type RefreshSources } from '../../src/pricing/refresh.js';
import { createTestContext, newUser } from '../support.js';

const now = () => new Date('2026-11-16T09:00:00Z');

function provider(type: AssetType, source: string, fetchPrices: PriceProvider['fetchPrices'] = async () => new Map()) {
  return { supports: (t: AssetType) => t === type, source: () => source, fetchPrices: vi.fn(fetchPrices) };
}

async function setup(tracked: [AssetType, string][] = []) {
  const ctx = await createTestContext({ now });
  const userId = await newUser(ctx.db);
  if (tracked.length) {
    await ctx.db.insert(asset).values(tracked.map(([type, symbol]) => ({ userId, type, symbol, name: symbol, currency: 'TRY' })));
  }
  return ctx;
}

const prices = (entries: Record<string, Decimal | number | string>) =>
  new Map(Object.entries(entries).map(([k, v]) => [k, dec(v as string)] as const));

function sources(over: Partial<RefreshSources> & { all?: PriceProvider[] } = {}) {
  const yahoo = provider('BIST_STOCK', 'YAHOO');
  const finnhub = provider('US_STOCK', 'FINNHUB');
  const gold = provider('GOLD', 'GOLD');
  const tefas = provider('FUND', 'TEFAS');
  return {
    yahoo, finnhub, gold, tefas,
    src: { providers: over.providers ?? [yahoo, finnhub, gold, tefas], fetchRates: over.fetchRates ?? (async () => new Map()) } as RefreshSources,
  };
}

describe('PriceRefreshService', () => {
  it('refreshRates her kuru yazar ve sayar', async () => {
    const { deps, db } = await setup();
    const { src } = sources({ fetchRates: async () => prices({ USD: '34.1234', EUR: '36.5678' }) });
    const r = await refreshRates(deps, src);
    expect(r).toEqual({ updatedPrices: 0, updatedRates: 2, failed: [] });
    const rows = await db.select().from(exchangeRate);
    expect(rows.map((x) => [x.currency, x.rateTry, x.source, x.rateDate]).sort()).toEqual([
      ['EUR', '36.56780000', 'TCMB', '2026-11-16'],
      ['USD', '34.12340000', 'TCMB', '2026-11-16'],
    ]);
  });

  it('boş kur haritası RATES başarısız sayılır', async () => {
    const { deps, db } = await setup();
    const r = await refreshRates(deps, sources().src);
    expect(r.failed).toEqual(['RATES']);
    expect(await db.select().from(exchangeRate)).toHaveLength(0);
  });

  it('kur sağlayıcısı patlarsa yakalanır ve RATES raporlanır', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { deps } = await setup();
    const r = await refreshRates(deps, sources({ fetchRates: async () => { throw new Error('boom'); } }).src);
    expect(r.failed).toEqual(['RATES']);
  });

  it('bir sağlayıcı patlayınca diğerleri sürer', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { deps, db } = await setup([['BIST_STOCK', 'THYAO'], ['US_STOCK', 'AAPL']]);
    const s = sources();
    s.yahoo.fetchPrices.mockRejectedValue(new Error('boom'));
    s.finnhub.fetchPrices.mockResolvedValue(prices({ AAPL: '189.84' }));
    const r = await refreshPrices(deps, new Set<AssetType>(['BIST_STOCK', 'US_STOCK']), s.src);
    expect(r).toEqual({ updatedPrices: 1, updatedRates: 0, failed: ['BIST_STOCK:THYAO'] });
    const rows = await db.select().from(priceHistory);
    expect(rows).toHaveLength(1);
    expect([rows[0]!.assetType, rows[0]!.symbol, rows[0]!.price, rows[0]!.currency, rows[0]!.source])
      .toEqual(['US_STOCK', 'AAPL', '189.84000000', 'USD', 'FINNHUB']);
  });

  it('eksik sembol failed içinde raporlanır', async () => {
    const { deps, db } = await setup([['BIST_STOCK', 'THYAO'], ['BIST_STOCK', 'ASELS']]);
    const s = sources();
    s.yahoo.fetchPrices.mockResolvedValue(prices({ THYAO: '312.5' }));
    const r = await refreshPrices(deps, new Set<AssetType>(['BIST_STOCK']), s.src);
    expect(r.failed).toEqual(['BIST_STOCK:ASELS']);
    expect(r.updatedPrices).toBe(1);
    const rows = await db.select().from(priceHistory);
    expect([rows[0]!.symbol, rows[0]!.price, rows[0]!.currency, rows[0]!.source]).toEqual(['THYAO', '312.50000000', 'TRY', 'YAHOO']);
  });

  it('aynı varlığı izleyen birden çok kullanıcıda sembol bir kez çekilir', async () => {
    const { deps, db } = await setup([['BIST_STOCK', 'THYAO']]);
    const other = await newUser(db);
    await db.insert(asset).values({ userId: other, type: 'BIST_STOCK', symbol: 'THYAO', name: 'THY', currency: 'TRY' });
    const s = sources();
    s.yahoo.fetchPrices.mockResolvedValue(prices({ THYAO: 1 }));
    await refreshPrices(deps, new Set<AssetType>(['BIST_STOCK']), s.src);
    expect(s.yahoo.fetchPrices).toHaveBeenCalledWith(['THYAO']);
  });

  it('CURRENCY türü sessizce atlanır; istenmeyen türler çekilmez', async () => {
    const { deps } = await setup([['CURRENCY', 'USD'], ['BIST_STOCK', 'THYAO']]);
    const s = sources();
    const r = await refreshPrices(deps, new Set<AssetType>(['CURRENCY', 'FUND']), s.src);
    expect(r.failed).toEqual([]);
    expect(s.yahoo.fetchPrices).not.toHaveBeenCalled();
  });

  it('sağlayıcısı olmayan tür failed içinde raporlanır', async () => {
    const { deps } = await setup([['FUND', 'AFT']]);
    const r = await refreshPrices(deps, new Set<AssetType>(['FUND']), sources({ providers: [provider('BIST_STOCK', 'YAHOO')] }).src);
    expect(r.failed).toEqual(['FUND:AFT']);
  });

  it('altın TRY ve GOLD kaynağıyla yazılır', async () => {
    const { deps, db } = await setup([['GOLD', 'GRAM']]);
    const s = sources();
    s.gold.fetchPrices.mockResolvedValue(prices({ GRAM: '2907.84225891' }));
    await refreshPrices(deps, new Set<AssetType>(['GOLD']), s.src);
    const [row] = await db.select().from(priceHistory);
    expect([row!.price, row!.currency, row!.source]).toEqual(['2907.84225891', 'TRY', 'GOLD']);
  });

  it('izlenen varlık yoksa yalnız kurlar yenilenir', async () => {
    const { deps } = await setup();
    const s = sources({ fetchRates: async () => prices({ USD: 1 }) });
    const r = await refreshAll(deps, s.src);
    expect(r).toEqual({ updatedPrices: 0, updatedRates: 1, failed: [] });
    for (const p of [s.yahoo, s.finnhub, s.gold, s.tefas]) expect(p.fetchPrices).not.toHaveBeenCalled();
  });

  it('refreshAll kur başarısızlığını ve fiyat başarısızlıklarını birleştirir (RATES önce)', async () => {
    const { deps } = await setup([['BIST_STOCK', 'THYAO']]);
    const r = await refreshAll(deps, sources().src);
    expect(r.failed).toEqual(['RATES', 'BIST_STOCK:THYAO']);
  });

  it('sağlayıcılar paralel çalışır', async () => {
    const { deps } = await setup([['BIST_STOCK', 'THYAO'], ['FUND', 'AFT']]);
    const order: string[] = [];
    const slow = (name: string) => async () => {
      order.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, 20));
      order.push(`end ${name}`);
      return new Map<string, Decimal>();
    };
    const s = sources({ providers: [provider('BIST_STOCK', 'YAHOO', slow('bist')), provider('FUND', 'TEFAS', slow('fund'))] });
    await refreshPrices(deps, new Set<AssetType>(['BIST_STOCK', 'FUND']), s.src);
    expect(order.slice(0, 2).sort()).toEqual(['start bist', 'start fund']);
  });
});
