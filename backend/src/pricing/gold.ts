// Gram altın (TL): Yahoo GC=F (ons USD) × USD/TRY ÷ 31.1035. Yalnızca "GRAM" sembolü.
import type { Deps } from '../app-env.js';
import { dec, HALF_EVEN, type Decimal } from '../common/money.js';
import { istanbulDate } from '../common/time.js';
import type { PriceProvider } from './provider.js';
import { rateToTry } from './query.js';
import { regularMarketPrice } from './yahoo.js';

const GRAM = 'GRAM';
const GRAMS_PER_OUNCE = dec('31.1035');

/** Önce çarp, sonra böl; ölçek 8, HALF_EVEN. */
export function gramTry(ouncesUsd: Decimal, usdTry: Decimal): Decimal {
  return ouncesUsd.mul(usdTry).div(GRAMS_PER_OUNCE).toDecimalPlaces(8, HALF_EVEN);
}

export function goldProvider(deps: Deps): PriceProvider {
  return {
    supports: (type) => type === 'GOLD',
    source: () => 'GOLD',
    async fetchPrices(symbols) {
      const prices = new Map<string, Decimal>();
      if (!symbols.includes(GRAM)) {
        return prices;
      }
      const usdTry = await rateToTry(deps.db, 'USD', istanbulDate(deps.now()));
      if (!usdTry) {
        console.warn('USD/TRY kuru yok, gram altın hesaplanamadı');
        return prices;
      }
      try {
        const ounce = await regularMarketPrice(deps, 'GC=F');
        if (ounce) {
          prices.set(GRAM, gramTry(ounce, usdTry));
        }
      } catch {
        console.warn('Yahoo erişilemiyor, gram altın alınamadı');
      }
      return prices;
    },
  };
}
