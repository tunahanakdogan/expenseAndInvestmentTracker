import { describe, expect, it } from 'vitest';
import { exchangeRate } from '../../src/db/schema.js';
import { searchInstruments } from '../../src/pricing/instruments.js';
import { createTestContext } from '../support.js';
import { fakeFetch, fixture, ok, status } from './helpers.js';

const yahooQuote = (n: number) => ({ exchange: 'IST', quoteType: 'EQUITY', symbol: `S${n}.IS`, longname: `Hisse ${n}`, exchDisp: 'IST' });

/** Yahoo ve TEFAS'a verilen yanıtlarla bir arama bağlamı; kurlar USD, EUR, GBP. */
async function setup(yahoo: unknown[], funds: unknown[]) {
  const f = fakeFetch((url) => {
    if (url.includes('finance/search')) return ok(JSON.stringify({ quotes: yahoo }));
    if (url.includes('fonGnlBlgSiraliGetir')) return ok(JSON.stringify({ resultList: funds }));
    return status(404);
  });
  const ctx = await createTestContext({ fetch: f });
  await ctx.db.insert(exchangeRate).values(['USD', 'EUR', 'GBP'].map((currency) => (
    { currency, rateDate: '2026-11-14', rateTry: '10', source: 'TEST', fetchedAt: new Date() })));
  return ctx.deps;
}

describe('InstrumentSearchService', () => {
  it('kısa sorgu kaynaklara gitmeden boş döner', async () => {
    const f = fakeFetch(() => ok('{}'));
    const { deps } = await createTestContext({ fetch: f });
    expect(await searchInstruments(deps, ' a ')).toEqual([]);
    expect(f.calls).toHaveLength(0);
  });

  it('kaynakları sırayla birleştirir, kodu birebir eşleşen önce gelir', async () => {
    const deps = await setup(
      [{ exchange: 'PCX', quoteType: 'ETF', symbol: 'USDX', longname: 'Usd Index Fund', exchDisp: 'NYSEArca' }],
      [{ fonKodu: 'USD', fonUnvan: 'USD Fonu' }],
    );
    expect(await searchInstruments(deps, 'usd')).toEqual([
      { type: 'FUND', symbol: 'USD', name: 'USD Fonu', exchange: 'TEFAS' },
      { type: 'CURRENCY', symbol: 'USD', name: 'ABD Doları', exchange: 'TCMB' },
      { type: 'US_STOCK', symbol: 'USDX', name: 'Usd Index Fund', exchange: 'NYSEArca' },
    ]);
  });

  it('dövizler Türkçe adla, karakter duyarsız eşleşir', async () => {
    const deps = await setup([], []);
    expect(await searchInstruments(deps, 'dolar')).toEqual([{ type: 'CURRENCY', symbol: 'USD', name: 'ABD Doları', exchange: 'TCMB' }]);
    expect((await searchInstruments(deps, 'ingiliz')).map((i) => i.symbol)).toEqual(['GBP']);
  });

  it('altın anahtar kelimelerle eşleşir', async () => {
    const deps = await setup([], []);
    const gram = { type: 'GOLD', symbol: 'GRAM', name: 'Gram altın', exchange: '' };
    expect(await searchInstruments(deps, 'altin')).toEqual([gram]);
    expect(await searchInstruments(deps, 'gram')).toEqual([gram]);
    expect(await searchInstruments(deps, 'gold')).toEqual([gram]);
  });

  it('en fazla yirmi sonuç döner', async () => {
    const deps = await setup(Array.from({ length: 30 }, (_, i) => yahooQuote(i)), []);
    expect(await searchInstruments(deps, 'hisse')).toHaveLength(20);
  });

  it('Yahoo sonuçları (fixture) ile birlikte çalışır', async () => {
    const f = fakeFetch((url) => (url.includes('finance/search') ? ok(fixture('yahoo-search.json')) : status(500)));
    const { deps } = await createTestContext({ fetch: f });
    expect((await searchInstruments(deps, 'türk hava')).map((i) => i.symbol)).toEqual(['THYAO', 'AAPL', 'SPY', 'ISCTR']);
  });
});
