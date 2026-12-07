// price_history / exchange_rate için (tür, sembol, gün) başına upsert; gün içinde son değer kalır.
// Tek atomik INSERT ... ON CONFLICT: eşzamanlı yazmalar yarışta bile hata vermez.
import type { Deps } from '../app-env.js';
import type { AssetType } from '../common/asset-type.js';
import { plain, type Decimal } from '../common/money.js';
import { istanbulDate } from '../common/time.js';
import { exchangeRate, priceHistory } from '../db/schema.js';

export async function savePrice(
  deps: Deps, type: AssetType, symbol: string, price: Decimal, currency: string, source: string,
): Promise<void> {
  const value = plain(price, 8);
  const now = deps.now();
  await deps.db.insert(priceHistory)
    .values({ assetType: type, symbol, priceDate: istanbulDate(now), price: value, currency, source, fetchedAt: now })
    .onConflictDoUpdate({
      target: [priceHistory.assetType, priceHistory.symbol, priceHistory.priceDate],
      set: { price: value, source, fetchedAt: now },
    });
}

export async function saveRate(deps: Deps, currency: string, rateTry: Decimal, source: string): Promise<void> {
  const value = plain(rateTry, 8);
  const now = deps.now();
  await deps.db.insert(exchangeRate)
    .values({ currency, rateDate: istanbulDate(now), rateTry: value, source, fetchedAt: now })
    .onConflictDoUpdate({
      target: [exchangeRate.currency, exchangeRate.rateDate],
      set: { rateTry: value, source, fetchedAt: now },
    });
}
