import { describe, expect, it } from 'vitest';
import { dec } from '../../src/common/money.js';
import { goldProvider, gramTry } from '../../src/pricing/gold.js';
import { exchangeRate } from '../../src/db/schema.js';
import { createTestContext } from '../support.js';
import { fakeFetch, fixture, networkError, ok, status } from './helpers.js';

// 2026-11-16 09:00Z = İstanbul'da 16 Kasım
const NOW = () => new Date('2026-11-16T09:00:00Z');

async function setup(fetchFn: typeof fetch, usdTry?: string) {
  const ctx = await createTestContext({ fetch: fetchFn, now: NOW });
  if (usdTry) {
    await ctx.db.insert(exchangeRate).values({
      currency: 'USD', rateDate: '2026-11-16', rateTry: usdTry, source: 'TEST', fetchedAt: new Date(),
    });
  }
  return goldProvider(ctx.deps);
}

describe('GoldPriceProvider', () => {
  it('gramTry formülü: önce çarp sonra böl, ölçek 8', () => {
    expect(gramTry(dec('2000'), dec('34')).toFixed(8)).toBe('2186.24913595');
  });

  it('yalnız altını destekler', async () => {
    const p = await setup(fakeFetch(() => ok('')));
    expect(p.supports('GOLD')).toBe(true);
    expect(p.supports('FUND')).toBe(false);
    expect(p.source()).toBe('GOLD');
  });

  it('ons fiyatı ile USD/TRY kurunu birleştirir', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-gold.json')));
    const p = await setup(f, '34.12340000');
    const result = await p.fetchPrices(['GRAM']);
    expect([...result.keys()]).toEqual(['GRAM']);
    expect(result.get('GRAM')!.toFixed(8)).toBe('2907.84225891');
    expect(f.calls[0]!.url).toBe('https://query1.finance.yahoo.com/v8/finance/chart/GC=F');
  });

  it('bilinmeyen semboller atlanır', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-gold.json')));
    const p = await setup(f, '34.12340000');
    expect([...(await p.fetchPrices(['GRAM', 'XAU'])).keys()]).toEqual(['GRAM']);
    expect((await p.fetchPrices(['XAU'])).size).toBe(0);
    expect(f.calls).toHaveLength(1);
  });

  it('USD kuru yoksa boş döner, Yahoo çağrılmaz', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-gold.json')));
    const p = await setup(f);
    expect((await p.fetchPrices(['GRAM'])).size).toBe(0);
    expect(f.calls).toHaveLength(0);
  });

  it('Yahoo HTTP hatasında boş döner', async () => {
    const p = await setup(fakeFetch(() => status(500)), '34');
    expect((await p.fetchPrices(['GRAM'])).size).toBe(0);
  });

  it('ağ hatasında boş döner', async () => {
    const p = await setup(fakeFetch(networkError), '34');
    expect((await p.fetchPrices(['GRAM'])).size).toBe(0);
  });
});
