// ABD hisseleri: Finnhub quote ucu, değer "c" (güncel fiyat). Anahtar ve URL asla loglanmaz.
import type { Deps } from '../app-env.js';
import type { Decimal } from '../common/money.js';
import { describe, fetchText, NetworkError } from './http.js';
import { parseJson, positive } from './pricing-json.js';
import type { PriceProvider } from './provider.js';

let warnedMissingKey = false;

export function finnhubProvider(deps: Deps): PriceProvider {
  const apiKey = deps.config.usStockApiKey;

  async function quote(symbol: string): Promise<Decimal | null> {
    try {
      const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${encodeURIComponent(apiKey)}`;
      const price = positive(parseJson(await fetchText(deps, url))?.c);
      if (!price) {
        console.warn(`Finnhub ${symbol} için geçerli fiyat dönmedi`);
      }
      return price;
    } catch (e) {
      if (e instanceof NetworkError) {
        throw e;
      }
      console.warn(`Finnhub ${symbol} alınamadı: ${describe(e)}`);
      return null;
    }
  }

  return {
    supports: (type) => type === 'US_STOCK',
    source: () => 'FINNHUB',
    async fetchPrices(symbols) {
      const prices = new Map<string, Decimal>();
      if (!apiKey.trim()) {
        if (!warnedMissingKey) {
          warnedMissingKey = true;
          console.warn('US_STOCK_API_KEY tanımlı değil, ABD hisse fiyatları atlanıyor');
        }
        return prices;
      }
      for (const symbol of symbols) {
        try {
          const price = await quote(symbol);
          if (price) {
            prices.set(symbol, price);
          }
        } catch {
          console.warn('Finnhub erişilemiyor, kalan ABD sembolleri atlandı');
          break;
        }
      }
      return prices;
    },
  };
}
