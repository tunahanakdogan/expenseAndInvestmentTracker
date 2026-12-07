// Bir fiyat kaynağı. Başarısız semboller sonuç haritasında yer almaz; istisna fırlatılmaz.
import type { AssetType } from '../common/asset-type.js';
import type { Decimal } from '../common/money.js';

export interface PriceProvider {
  supports(type: AssetType): boolean;
  fetchPrices(symbols: string[]): Promise<Map<string, Decimal>>;
  /** price_history.source değeri. */
  source(): string;
}
