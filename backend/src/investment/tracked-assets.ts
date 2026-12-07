// Fiyat modülüne hangi varlıkların fiyatının çekileceğini söyler (tüm kullanıcılar, tekil).
// Döviz varlıkları hariç: onların değeri TCMB kurundan gelir, ayrı bir fiyat sağlayıcısı yoktur.
import { ne } from 'drizzle-orm';
import type { AssetType } from '../common/asset-type.js';
import type { DbOrTx } from '../db/db.js';
import { asset } from '../db/schema.js';

export interface TrackedAsset {
  type: AssetType;
  symbol: string;
}

export async function trackedAssets(db: DbOrTx): Promise<TrackedAsset[]> {
  const rows = await db.selectDistinct({ type: asset.type, symbol: asset.symbol }).from(asset)
    .where(ne(asset.type, 'CURRENCY'));
  return rows.map((r) => ({ type: r.type as AssetType, symbol: r.symbol }));
}
