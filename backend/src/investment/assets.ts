import { and, eq, sql } from 'drizzle-orm';
import type { AssetType } from '../common/asset-type.js';
import { BusinessRuleError, NotFoundError } from '../common/errors.js';
import type { Db, DbOrTx } from '../db/db.js';
import { asset, investmentTransaction } from '../db/schema.js';

export type AssetRow = typeof asset.$inferSelect;

const turkish = new Intl.Collator('tr-TR');
const CURRENCY_CODES = new Set(Intl.supportedValuesOf('currency'));

/** İşlem para birimi: ABD hissesi USD; döviz dahil diğer her tür TRY (D-008). */
export function currencyFor(type: AssetType): string {
  return type === 'US_STOCK' ? 'USD' : 'TRY';
}

/** toUpperCase yerel ayardan bağımsızdır: "isctr" → "ISCTR". */
export function normalizeSymbol(raw: string): string {
  return raw.trim().toUpperCase();
}

/** Sembol, fiyat tablosunun anahtarıdır; fiyat sağlayıcının tanıyacağı biçimde olmalı. */
function validateSymbol(type: AssetType, symbol: string): void {
  if (!/^[A-Z0-9.]{1,30}$/.test(symbol)) {
    throw new BusinessRuleError('Sembol yalnız harf, rakam ve nokta içerebilir');
  }
  if (type === 'BIST_STOCK' && symbol.endsWith('.IS')) {
    throw new BusinessRuleError('BIST sembolüne .IS ekleme (ör. THYAO)');
  }
  if (type === 'GOLD' && symbol !== 'GRAM') {
    throw new BusinessRuleError('Altın için sembol GRAM olmalı');
  }
  if (type === 'CURRENCY' && (symbol === 'TRY' || !CURRENCY_CODES.has(symbol))) {
    throw new BusinessRuleError('Döviz sembolü TRY dışında geçerli bir para birimi kodu olmalı (ör. USD)');
  }
}

/** Ada göre, Türkçe sıralamayla (Ç, Ş, İ alfabedeki yerinde; Z'den sonra değil). */
export async function listAssets(db: DbOrTx, userId: number): Promise<AssetRow[]> {
  const rows = await db.select().from(asset).where(eq(asset.userId, userId));
  return rows.sort((a, b) => turkish.compare(a.name, b.name));
}

export async function getAsset(db: DbOrTx, userId: number, id: number): Promise<AssetRow> {
  const [row] = await db.select().from(asset).where(and(eq(asset.id, id), eq(asset.userId, userId)));
  if (!row) throw new NotFoundError('Varlık bulunamadı');
  return row;
}

/**
 * Varlığı kilitleyerek okur: aynı varlığın işlem zincirini değiştiren istekler sıraya girer,
 * böylece eşzamanlı iki satış aynı adedi iki kez satamaz. Çağıranın transaction'ı içinde kullanılır.
 */
export async function getAssetForUpdate(tx: DbOrTx, userId: number, id: number): Promise<AssetRow> {
  const [row] = await tx.select().from(asset).where(and(eq(asset.id, id), eq(asset.userId, userId))).for('update');
  if (!row) throw new NotFoundError('Varlık bulunamadı');
  return row;
}

export async function createAsset(db: DbOrTx, userId: number, type: AssetType, rawSymbol: string, name: string): Promise<AssetRow> {
  const symbol = normalizeSymbol(rawSymbol);
  validateSymbol(type, symbol);
  // Eşzamanlı iki istekte unique kısıtı ikincisini durdurur; ikisi de 422 olarak döner.
  const [row] = await db.insert(asset)
    .values({ userId, type, symbol, name: name.trim(), currency: currencyFor(type) })
    .onConflictDoNothing()
    .returning();
  if (!row) throw new BusinessRuleError('Bu varlık zaten kayıtlı');
  return row;
}

export async function renameAsset(db: DbOrTx, userId: number, id: number, name: string): Promise<AssetRow> {
  await getAsset(db, userId, id);
  const [row] = await db.update(asset).set({ name: name.trim() }).where(eq(asset.id, id)).returning();
  return row!;
}

export async function deleteAsset(db: Db, userId: number, id: number): Promise<void> {
  await db.transaction(async (tx) => {
    // Kilit: silme ile eşzamanlı işlem eklemesi yarışamaz.
    const row = await getAssetForUpdate(tx, userId, id);
    const [used] = await tx.select({ n: sql<number>`1` }).from(investmentTransaction)
      .where(eq(investmentTransaction.assetId, row.id)).limit(1);
    if (used) throw new BusinessRuleError('İşlemi olan varlık silinemez');
    await tx.delete(asset).where(eq(asset.id, row.id));
  });
}
