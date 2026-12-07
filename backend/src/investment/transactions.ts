import { and, asc, desc, eq } from 'drizzle-orm';
import { BusinessRuleError, NotFoundError } from '../common/errors.js';
import { dec, plain, type Decimal } from '../common/money.js';
import type { Db, DbOrTx } from '../db/db.js';
import { investmentTransaction } from '../db/schema.js';
import { getAsset, getAssetForUpdate } from './assets.js';
import { calculate, type Trade, type TransactionType } from './position-calculator.js';

export type TransactionRow = typeof investmentTransaction.$inferSelect;

export interface NewTransaction {
  assetId: number;
  type: TransactionType;
  tradeDate: string;
  quantity: string;
  unitPrice: string;
  commission: string | null;
  fxRateTry: string | null;
}

export function toTrade(t: Pick<TransactionRow, 'type' | 'quantity' | 'unitPrice' | 'commission' | 'fxRateTry'>): Trade {
  return {
    type: t.type as TransactionType,
    quantity: dec(t.quantity),
    unitPrice: dec(t.unitPrice),
    commission: dec(t.commission),
    fxRateTry: t.fxRateTry === null ? null : dec(t.fxRateTry),
  };
}

/** En yeni işlem üstte; assetId null ise kullanıcının tüm işlemleri. */
export async function listTransactions(db: DbOrTx, userId: number, assetId: number | null): Promise<TransactionRow[]> {
  if (assetId !== null) await getAsset(db, userId, assetId);
  const where = assetId === null
    ? eq(investmentTransaction.userId, userId)
    : and(eq(investmentTransaction.userId, userId), eq(investmentTransaction.assetId, assetId));
  return db.select().from(investmentTransaction).where(where)
    .orderBy(desc(investmentTransaction.tradeDate), desc(investmentTransaction.id));
}

/** Varlığın işlemleri hesap sırasında (işlem tarihi, sonra id). */
export async function chainOf(db: DbOrTx, userId: number, assetId: number): Promise<TransactionRow[]> {
  return db.select().from(investmentTransaction)
    .where(and(eq(investmentTransaction.userId, userId), eq(investmentTransaction.assetId, assetId)))
    .orderBy(asc(investmentTransaction.tradeDate), asc(investmentTransaction.id));
}

export async function addTransaction(db: Db, userId: number, today: string, tx: NewTransaction): Promise<TransactionRow> {
  return db.transaction(async (t) => {
    // Kilit: zincir doğrulaması ile kayıt arasında başka bir istek araya giremez.
    const asset = await getAssetForUpdate(t, userId, tx.assetId);
    if (tx.tradeDate > today) {
      throw new BusinessRuleError('İşlem tarihi gelecekte olamaz');
    }
    const usStock = asset.type === 'US_STOCK';
    if (usStock && tx.fxRateTry === null) {
      throw new BusinessRuleError('ABD hissesi işleminde USD/TRY kuru zorunlu');
    }
    const values = {
      userId,
      assetId: asset.id,
      type: tx.type,
      tradeDate: tx.tradeDate,
      quantity: tx.quantity,
      unitPrice: tx.unitPrice,
      commission: tx.commission ?? '0',
      currency: asset.currency,
      fxRateTry: usStock ? tx.fxRateTry : null,
    };

    // Geriye tarihli işlem sonrakileri de etkiler: zincirin tamamı yeniden doğrulanır.
    // Yeni kayıt en büyük id'yi alacağı için aynı gündeki işlemlerin ardına girer.
    const existing = await chainOf(t, userId, asset.id);
    const before = existing.filter((e) => e.tradeDate <= tx.tradeDate);
    const after = existing.filter((e) => e.tradeDate > tx.tradeDate);
    calculate([...before.map(toTrade), toTrade(values), ...after.map(toTrade)], usStock);

    const [row] = await t.insert(investmentTransaction).values(values).returning();
    return row!;
  });
}

export async function deleteTransaction(db: Db, userId: number, id: number): Promise<void> {
  await db.transaction(async (t) => {
    const [tx] = await t.select().from(investmentTransaction)
      .where(and(eq(investmentTransaction.id, id), eq(investmentTransaction.userId, userId)));
    if (!tx) throw new NotFoundError('İşlem bulunamadı');
    await getAssetForUpdate(t, userId, tx.assetId);
    const chain = await chainOf(t, userId, tx.assetId);
    if (!chain.some((c) => c.id === id)) {
      // Kilidi beklerken başka bir istek aynı işlemi silmiş.
      throw new NotFoundError('İşlem bulunamadı');
    }
    try {
      calculate(chain.filter((c) => c.id !== id).map(toTrade), tx.fxRateTry !== null);
    } catch (e) {
      if (e instanceof BusinessRuleError) {
        throw new BusinessRuleError('Bu işlem silinirse eldeki adet eksiye düşer');
      }
      throw e;
    }
    await t.delete(investmentTransaction).where(eq(investmentTransaction.id, id));
  });
}

const fixed = (v: string | null, scale: number): string | null => (v === null ? null : plain(dec(v) as Decimal, scale));

/** Ölçekler açıkça verilir: adet/fiyat/kur 8, komisyon 4 hane. */
export function transactionResponse(t: TransactionRow) {
  return {
    id: t.id,
    assetId: t.assetId,
    type: t.type,
    tradeDate: t.tradeDate,
    quantity: fixed(t.quantity, 8),
    unitPrice: fixed(t.unitPrice, 8),
    commission: fixed(t.commission, 4),
    currency: t.currency,
    fxRateTry: fixed(t.fxRateTry, 8),
  };
}
