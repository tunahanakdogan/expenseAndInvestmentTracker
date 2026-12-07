// Diğer modüllerin fiyat ve kur okuduğu tek giriş noktası (Java'daki PriceQueryService).
import { and, desc, eq, lte } from 'drizzle-orm';
import type { AssetType } from '../common/asset-type.js';
import { dec, type Decimal } from '../common/money.js';
import type { DbOrTx } from '../db/db.js';
import { exchangeRate, priceHistory } from '../db/schema.js';

export interface PricePoint {
  price: Decimal;
  currency: string;
  /** YYYY-MM-DD */
  date: string;
}

/** Döviz varlığının "fiyatı" en son TCMB kurudur (TL); diğerleri fiyat geçmişinden. */
export async function latestPrice(db: DbOrTx, type: AssetType, symbol: string): Promise<PricePoint | null> {
  if (type === 'CURRENCY') {
    const [r] = await db.select().from(exchangeRate)
      .where(eq(exchangeRate.currency, symbol)).orderBy(desc(exchangeRate.rateDate)).limit(1);
    return r ? { price: dec(r.rateTry), currency: 'TRY', date: r.rateDate } : null;
  }
  const [p] = await db.select().from(priceHistory)
    .where(and(eq(priceHistory.assetType, type), eq(priceHistory.symbol, symbol)))
    .orderBy(desc(priceHistory.priceDate)).limit(1);
  return p ? { price: dec(p.price), currency: p.currency, date: p.priceDate } : null;
}

/** O gün kur yoksa (hafta sonu, tatil) önceki en yakın günün kuru. TRY için 1. */
export async function rateToTry(db: DbOrTx, currency: string, date: string): Promise<Decimal | null> {
  if (currency === 'TRY') {
    return dec(1);
  }
  const r = await rateRecord(db, currency, date);
  return r ? dec(r.rateTry) : null;
}

/** `date` gününe kadarki en yakın kur kaydı. */
export async function rateRecord(db: DbOrTx, currency: string, date: string) {
  const [r] = await db.select().from(exchangeRate)
    .where(and(eq(exchangeRate.currency, currency), lte(exchangeRate.rateDate, date)))
    .orderBy(desc(exchangeRate.rateDate)).limit(1);
  return r ?? null;
}
