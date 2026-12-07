// Yahoo Finance: chart ucu (BIST hisseleri, altın için ons fiyatı) ve sembol arama.
import type { Deps } from '../app-env.js';
import type { AssetType } from '../common/asset-type.js';
import type { Decimal } from '../common/money.js';
import { fetchText, describe, NetworkError } from './http.js';
import { parseJson, positive } from './pricing-json.js';
import type { PriceProvider } from './provider.js';
import { normalize } from './search-text.js';

const CHART_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/';
const SEARCH_URL = 'https://query2.finance.yahoo.com/v1/finance/search';

export interface Instrument {
  type: AssetType;
  symbol: string;
  name: string;
  exchange: string;
}

/** Sembol tek bir path segmenti olarak kodlanır; "/" gibi karakterler yola sızmaz ("=" korunur: GC=F). */
export function chartUrl(yahooSymbol: string): string {
  return CHART_BASE + encodeURIComponent(yahooSymbol).replaceAll('%3D', '=');
}

/**
 * `chart.result[0].meta.regularMarketPrice`. Ağ hatası (NetworkError) çağırana atılır ki sağlayıcı kalan
 * sembolleri denemesin; sembole özgü hatalar null döner.
 */
export async function regularMarketPrice(deps: Deps, yahooSymbol: string): Promise<Decimal | null> {
  try {
    const root = parseJson(await fetchText(deps, chartUrl(yahooSymbol)));
    const price = positive(root?.chart?.result?.[0]?.meta?.regularMarketPrice);
    if (!price) {
      console.warn(`Yahoo ${yahooSymbol} için geçerli fiyat dönmedi`);
    }
    return price;
  } catch (e) {
    if (e instanceof NetworkError) {
      throw e;
    }
    console.warn(`Yahoo ${yahooSymbol} alınamadı: ${describe(e)}`);
    return null;
  }
}

/** BIST hisseleri: Yahoo'da SEMBOL.IS. */
export function yahooPriceProvider(deps: Deps): PriceProvider {
  return {
    supports: (type) => type === 'BIST_STOCK',
    source: () => 'YAHOO',
    async fetchPrices(symbols) {
      const prices = new Map<string, Decimal>();
      for (const symbol of symbols) {
        try {
          const price = await regularMarketPrice(deps, `${symbol}.IS`);
          if (price) {
            prices.set(symbol, price);
          }
        } catch {
          console.warn('Yahoo erişilemiyor, kalan BIST sembolleri atlandı');
          break;
        }
      }
      return prices;
    },
  };
}

const QUOTE_TYPES = new Set(['EQUITY', 'ETF']);
const US_EXCHANGES = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS']);

const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);

function toInstrument(quote: any): Instrument | null {
  const symbol = str(quote?.symbol, '');
  const exchange = str(quote?.exchange, '');
  if (!symbol || !QUOTE_TYPES.has(str(quote?.quoteType, ''))) {
    return null;
  }
  const name = str(quote.longname, str(quote.shortname, symbol));
  const display = str(quote.exchDisp, exchange);
  if (exchange === 'IST' && symbol.endsWith('.IS')) {
    return { type: 'BIST_STOCK', symbol: symbol.slice(0, -3), name, exchange: display };
  }
  if (US_EXCHANGES.has(exchange)) {
    return { type: 'US_STOCK', symbol, name, exchange: display };
  }
  return null;
}

/** BIST ve ABD hisse/ETF araması (resmi olmayan uç). Hata olursa boş liste. */
export async function searchYahoo(deps: Deps, query: string): Promise<Instrument[]> {
  try {
    // Yahoo Türkçe karakterli sorguda sonuç vermiyor ("türk hava" → boş, "turk hava" → THYAO).
    const url = `${SEARCH_URL}?q=${encodeURIComponent(normalize(query))}&quotesCount=10&newsCount=0`;
    const root = parseJson(await fetchText(deps, url));
    const quotes: unknown[] = Array.isArray(root?.quotes) ? root.quotes : [];
    return quotes.map(toInstrument).filter((i): i is Instrument => i !== null);
  } catch (e) {
    console.warn(`Yahoo araması başarısız: ${describe(e)}`);
    return [];
  }
}

