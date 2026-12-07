import { afterEach, describe, expect, it, vi } from 'vitest';
import { finnhubProvider } from '../../src/pricing/finnhub.js';
import { yahooPriceProvider, searchYahoo } from '../../src/pricing/yahoo.js';
import { tefasPriceProvider } from '../../src/pricing/tefas.js';
import { fetchTcmbRates } from '../../src/pricing/tcmb.js';
import { depsWith, fakeFetch, fixture, networkError, ok, status } from './helpers.js';

afterEach(() => vi.restoreAllMocks());

describe('FinnhubPriceProvider', () => {
  const BASE = 'https://finnhub.io/api/v1/quote?symbol=';
  const KEY = { usStockApiKey: 'test-key' };

  it('güncel fiyatı (c) okur', async () => {
    const f = fakeFetch(() => ok(fixture('finnhub-aapl.json')));
    const p = finnhubProvider(depsWith(f, KEY));
    const prices = await p.fetchPrices(['AAPL']);
    expect([...prices.keys()]).toEqual(['AAPL']);
    expect(prices.get('AAPL')!.toFixed()).toBe('189.84');
    expect(f.calls[0]!.url).toBe(`${BASE}AAPL&token=test-key`);
    expect(p.supports('US_STOCK')).toBe(true);
    expect(p.supports('BIST_STOCK')).toBe(false);
    expect(p.source()).toBe('FINNHUB');
  });

  it('sıfır fiyat yok sayılır', async () => {
    const p = finnhubProvider(depsWith(fakeFetch(() => ok(fixture('finnhub-zero.json'))), KEY));
    expect((await p.fetchPrices(['AAPL'])).size).toBe(0);
  });

  it('negatif ve sayısal olmayan fiyatlar yok sayılır', async () => {
    const f = fakeFetch((url) => ok(url.includes('AAPL') ? '{"c":-5}' : '{"c":"abc"}'));
    expect((await finnhubProvider(depsWith(f, KEY)).fetchPrices(['AAPL', 'MSFT'])).size).toBe(0);
  });

  it('aşırı büyük üslü fiyat yok sayılır', async () => {
    const p = finnhubProvider(depsWith(fakeFetch(() => ok('{"c":1e999999999}')), KEY));
    expect((await p.fetchPrices(['AAPL'])).size).toBe(0);
  });

  it('HTML gövde atlanır', async () => {
    const p = finnhubProvider(depsWith(fakeFetch(() => ok('<html>hata</html>')), KEY));
    expect((await p.fetchPrices(['AAPL'])).size).toBe(0);
  });

  it('anahtar boşsa hiç istek atılmaz', async () => {
    const f = fakeFetch(() => ok(fixture('finnhub-aapl.json')));
    const p = finnhubProvider(depsWith(f, { usStockApiKey: '  ' }));
    expect((await p.fetchPrices(['AAPL'])).size).toBe(0);
    expect(f.calls).toHaveLength(0);
  });

  it('& içeren sembol kodlanır', async () => {
    const f = fakeFetch(() => ok(fixture('finnhub-aapl.json')));
    const prices = await finnhubProvider(depsWith(f, KEY)).fetchPrices(['A&B']);
    expect([...prices.keys()]).toEqual(['A&B']);
    expect(f.calls[0]!.url).toBe(`${BASE}A%26B&token=test-key`);
  });

  it('HTTP hatası atlanır, diğerleri sürer', async () => {
    const f = fakeFetch((url) => (url.includes('symbol=AAPL') ? status(429) : ok(fixture('finnhub-aapl.json'))));
    const prices = await finnhubProvider(depsWith(f, KEY)).fetchPrices(['AAPL', 'MSFT']);
    expect([...prices.keys()]).toEqual(['MSFT']);
  });

  it('ağ hatasında kalan semboller denenmez', async () => {
    const f = fakeFetch(networkError);
    expect((await finnhubProvider(depsWith(f, KEY)).fetchPrices(['A', 'B', 'C'])).size).toBe(0);
    expect(f.calls).toHaveLength(1);
  });

  it('API anahtarı loglarda görünmez', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const f = fakeFetch((url) => {
      if (url.includes('symbol=AAPL')) return status(500);
      throw new TypeError('test-key');
    });
    await finnhubProvider(depsWith(f, KEY)).fetchPrices(['AAPL', 'MSFT']);
    expect(warn).toHaveBeenCalled();
    for (const call of warn.mock.calls) {
      expect(call.map(String).join(' ')).not.toContain('test-key');
    }
  });

  it('fetch çağrısına zaman aşımı sinyali ve User-Agent eklenir', async () => {
    const f = fakeFetch(() => ok(fixture('finnhub-aapl.json')));
    await finnhubProvider(depsWith(f, KEY)).fetchPrices(['AAPL']);
    const init = f.calls[0]!.init;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const h = init.headers as Record<string, string>;
    expect(h['User-Agent']).toBe('finans-takip/0.0.1');
    expect(h['Accept-Encoding']).toBe('identity');
  });
});

describe('YahooPriceProvider', () => {
  const BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
  const provider = (f: typeof fetch) => yahooPriceProvider(depsWith(f));

  it('yalnız BIST hissesini destekler', () => {
    const p = provider(fakeFetch(() => ok('')));
    expect(p.supports('BIST_STOCK')).toBe(true);
    expect(p.supports('US_STOCK')).toBe(false);
    expect(p.supports('CURRENCY')).toBe(false);
    expect(p.supports('GOLD')).toBe(false);
    expect(p.source()).toBe('YAHOO');
  });

  it('regularMarketPrice okur, .IS ekler, anahtarı sembolsüz verir', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-thyao.json')));
    const prices = await provider(f).fetchPrices(['THYAO']);
    expect([...prices.keys()]).toEqual(['THYAO']);
    expect(prices.get('THYAO')!.toFixed()).toBe('312.5');
    expect(f.calls[0]!.url).toBe(`${BASE}THYAO.IS`);
  });

  it.each([
    ['sonuç yok', fixture('yahoo-no-result.json')],
    ['sıfır fiyat', '{"chart":{"result":[{"meta":{"regularMarketPrice":0}}]}}'],
    ['negatif fiyat', '{"chart":{"result":[{"meta":{"regularMarketPrice":-1}}]}}'],
    ['meta yok', '{"chart":{"result":[{}]}}'],
    ['HTML gövde', '<html>bakimda</html>'],
  ])('%s atlanır', async (_n, body) => {
    expect((await provider(fakeFetch(() => ok(body))).fetchPrices(['THYAO'])).size).toBe(0);
  });

  it('bir sembolün hatası diğerlerini engellemez', async () => {
    const f = fakeFetch((url) => (url.includes('THYAO') ? status(404) : ok(fixture('yahoo-thyao.json'))));
    const prices = await provider(f).fetchPrices(['THYAO', 'ASELS']);
    expect([...prices.keys()]).toEqual(['ASELS']);
  });

  it('ağ hatasında kalan semboller denenmez', async () => {
    const f = fakeFetch(networkError);
    expect((await provider(f).fetchPrices(['A', 'B', 'C'])).size).toBe(0);
    expect(f.calls).toHaveLength(1);
  });

  it('özel karakterli sembol kodlanır', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-thyao.json')));
    const prices = await provider(f).fetchPrices(['A/B']);
    expect([...prices.keys()]).toEqual(['A/B']);
    expect(f.calls[0]!.url).toBe(`${BASE}A%2FB.IS`);
  });
});

describe('YahooSymbolSearch', () => {
  it('BIST ve ABD kayıtlarını eşler, diğerlerini eler; sorgu ASCII katlanır', async () => {
    const f = fakeFetch(() => ok(fixture('yahoo-search.json')));
    const result = await searchYahoo(depsWith(f), 'türk hava');
    const url = new URL(f.calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://query2.finance.yahoo.com/v1/finance/search');
    expect(f.calls[0]!.url).toContain('q=turk%20hava');
    expect(url.searchParams.get('newsCount')).toBe('0');
    expect(result).toEqual([
      { type: 'BIST_STOCK', symbol: 'THYAO', name: 'Türk Hava Yollari Anonim Ortakligi', exchange: 'IST' },
      { type: 'US_STOCK', symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ' },
      { type: 'US_STOCK', symbol: 'SPY', name: 'SPDR S&P 500', exchange: 'NYSEArca' },
      { type: 'BIST_STOCK', symbol: 'ISCTR', name: 'ISBANK', exchange: 'IST' },
    ]);
  });

  it('HTTP hatası, ağ hatası ve JSON olmayan gövde boş liste verir', async () => {
    expect(await searchYahoo(depsWith(fakeFetch(() => status(429))), 'apple')).toEqual([]);
    expect(await searchYahoo(depsWith(fakeFetch(networkError)), 'apple')).toEqual([]);
    expect(await searchYahoo(depsWith(fakeFetch(() => ok('<html></html>'))), 'apple')).toEqual([]);
  });
});

describe('TefasPriceProvider', () => {
  const URL = 'https://www.tefas.gov.tr/api/funds/fonFiyatBilgiGetir';
  const provider = (f: typeof fetch) => tefasPriceProvider(depsWith(f));

  it('istenen fonun en yeni tarihli fiyatını seçer; gövde string (Content-Length) gider', async () => {
    const f = fakeFetch(() => ok(fixture('tefas-aft.json')));
    const p = provider(f);
    const prices = await p.fetchPrices(['AFT']);
    expect([...prices.keys()]).toEqual(['AFT']);
    expect(prices.get('AFT')!.toFixed()).toBe('0.523456');
    const { url, init } = f.calls[0]!;
    expect(url).toBe(URL);
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init.body).toBe('{"fonKodu":"AFT","dil":"TR","periyod":1}');
    expect((init.body as string).length).toBe(40);
    expect(p.supports('FUND')).toBe(true);
    expect(p.supports('GOLD')).toBe(false);
    expect(p.source()).toBe('TEFAS');
  });

  it.each([
    ['boş sonuç', fixture('tefas-empty.json')],
    ['errorMessage', '{"errorCode":"E1","errorMessage":"Sistem Hatası!!"}'],
    ['JSON olmayan gövde', '<html>bakımda</html>'],
    ['sıfır fiyat ve bozuk tarih', `{"resultList":[
      {"fonKodu":"AFT","tarih":"2026-11-13","fiyat":0},
      {"fonKodu":"AFT","tarih":"13.11.2026","fiyat":1.5},
      {"fonKodu":"AFT","fiyat":1.6}]}`],
  ])('%s atlanır', async (_n, body) => {
    expect((await provider(fakeFetch(() => ok(body))).fetchPrices(['AFT'])).size).toBe(0);
  });

  it('HTTP hatası atlanır, diğerleri sürer', async () => {
    const f = fakeFetch((_u, _i, n) => (n === 1 ? status(404) : ok(fixture('tefas-aft.json'))));
    const prices = await provider(f).fetchPrices(['AAA', 'AFT']);
    expect([...prices.keys()]).toEqual(['AFT']);
  });

  it('ağ hatasında kalan semboller denenmez', async () => {
    const f = fakeFetch(networkError);
    expect((await provider(f).fetchPrices(['A', 'B', 'C'])).size).toBe(0);
    expect(f.calls).toHaveLength(1);
  });

  it('fon kodu JSON olarak kaçırılır', async () => {
    const f = fakeFetch(() => ok(fixture('tefas-empty.json')));
    await provider(f).fetchPrices(['A"B']);
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ fonKodu: 'A"B', dil: 'TR', periyod: 1 });
  });
});

describe('TcmbExchangeRateProvider', () => {
  it('ForexSelling ÷ Unit okur; değeri olmayanları (XDR) atlar', async () => {
    const f = fakeFetch(() => ok(fixture('tcmb-today.xml')));
    const rates = await fetchTcmbRates(depsWith(f));
    expect(f.calls[0]!.url).toBe('https://www.tcmb.gov.tr/kurlar/today.xml');
    expect(rates.get('USD')!.toFixed()).toBe('34.1234');
    expect(rates.get('EUR')!.toFixed()).toBe('36.5678');
    expect(rates.get('JPY')!.toFixed()).toBe('0.221234');
    expect(rates.has('XDR')).toBe(false);
  });

  it('HTTP hatası, ağ hatası, bozuk XML ve DOCTYPE boş harita verir', async () => {
    expect((await fetchTcmbRates(depsWith(fakeFetch(() => status(500))))).size).toBe(0);
    expect((await fetchTcmbRates(depsWith(fakeFetch(networkError)))).size).toBe(0);
    expect((await fetchTcmbRates(depsWith(fakeFetch(() => ok('<html>hata</html>'))))).size).toBe(0);
    expect((await fetchTcmbRates(depsWith(fakeFetch(() => ok(fixture('tcmb-doctype.xml')))))).size).toBe(0);
  });
});
