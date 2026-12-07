// Tablolar Java/Oracle sürümündeki V1–V5 migration'larının PostgreSQL karşılığıdır.
// Tutarlar NUMERIC(19,4); birim fiyat, kur ve adet NUMERIC(19,8) (D-007). Drizzle NUMERIC'i string döndürür:
// para değerleri hiçbir zaman JS number'a çevrilmez, decimal.js ile hesaplanır.
import { sql } from 'drizzle-orm';
import {
  bigint, check, date, foreignKey, index, numeric, pgTable, smallint, timestamp, unique, varchar,
} from 'drizzle-orm/pg-core';

const id = () => bigint('id', { mode: 'number' }).primaryKey().generatedByDefaultAsIdentity();
const userId = () => bigint('user_id', { mode: 'number' }).notNull().references(() => appUser.id);
const createdAt = () => timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow();
const amount = (name: string) => numeric(name, { precision: 19, scale: 4 });
const unitValue = (name: string) => numeric(name, { precision: 19, scale: 8 });

export const appUser = pgTable('app_user', {
  id: id(),
  username: varchar('username', { length: 100 }).notNull().unique('uq_app_user_username'),
  passwordHash: varchar('password_hash', { length: 100 }).notNull(),
  createdAt: createdAt(),
});

export const priceHistory = pgTable('price_history', {
  id: id(),
  assetType: varchar('asset_type', { length: 20 }).notNull(),
  symbol: varchar('symbol', { length: 30 }).notNull(),
  priceDate: date('price_date', { mode: 'string' }).notNull(),
  price: unitValue('price').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  source: varchar('source', { length: 20 }).notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull(),
}, (t) => [unique('uq_price_history').on(t.assetType, t.symbol, t.priceDate)]);

export const exchangeRate = pgTable('exchange_rate', {
  id: id(),
  currency: varchar('currency', { length: 3 }).notNull(),
  rateDate: date('rate_date', { mode: 'string' }).notNull(),
  rateTry: unitValue('rate_try').notNull(),
  source: varchar('source', { length: 20 }).notNull(),
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' }).notNull(),
}, (t) => [unique('uq_exchange_rate').on(t.currency, t.rateDate)]);

// Kesim günü yalnız kredi kartında vardır ve orada zorunludur (D-001).
export const account = pgTable('account', {
  id: id(),
  userId: userId(),
  name: varchar('name', { length: 60 }).notNull(),
  type: varchar('type', { length: 20 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  statementDay: smallint('statement_day'),
  createdAt: createdAt(),
}, (t) => [
  unique('uq_account_user_name').on(t.userId, t.name),
  check('ck_account_type', sql`${t.type} IN ('CASH', 'BANK', 'CREDIT_CARD')`),
  check('ck_account_currency', sql`${t.currency} IN ('TRY', 'USD', 'EUR')`),
  check('ck_account_statement_day', sql`(${t.type} = 'CREDIT_CARD' AND ${t.statementDay} BETWEEN 1 AND 31)
        OR (${t.type} <> 'CREDIT_CARD' AND ${t.statementDay} IS NULL)`),
]);

export const category = pgTable('category', {
  id: id(),
  userId: userId(),
  name: varchar('name', { length: 40 }).notNull(),
  createdAt: createdAt(),
}, (t) => [unique('uq_category_user_name').on(t.userId, t.name)]);

// Her harcama en az bir ödeme üretir; aylık liste ödemelerin dönemine (YYYY-MM) göredir.
export const expense = pgTable('expense', {
  id: id(),
  userId: userId(),
  accountId: bigint('account_id', { mode: 'number' }).notNull(),
  categoryId: bigint('category_id', { mode: 'number' }).notNull(),
  description: varchar('description', { length: 200 }),
  expenseDate: date('expense_date', { mode: 'string' }).notNull(),
  totalAmount: amount('total_amount').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  installmentCount: smallint('installment_count').notNull(),
  createdAt: createdAt(),
}, (t) => [
  // Adlı FK'ler: hesap/kategori silinirken "kullanımda" hatası bu adlarla ayırt edilir.
  foreignKey({ name: 'fk_expense_account', columns: [t.accountId], foreignColumns: [account.id] }),
  foreignKey({ name: 'fk_expense_category', columns: [t.categoryId], foreignColumns: [category.id] }),
  index('ix_expense_account').on(t.accountId),
  index('ix_expense_category').on(t.categoryId),
]);

export const expensePayment = pgTable('expense_payment', {
  id: id(),
  expenseId: bigint('expense_id', { mode: 'number' }).notNull().references(() => expense.id),
  installmentNo: smallint('installment_no').notNull(),
  period: varchar('period', { length: 7 }).notNull(),
  amount: amount('amount').notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
}, (t) => [
  unique('uq_expense_payment_no').on(t.expenseId, t.installmentNo),
  index('ix_expense_payment_period').on(t.period),
]);

export const asset = pgTable('asset', {
  id: id(),
  userId: userId(),
  type: varchar('type', { length: 20 }).notNull(),
  symbol: varchar('symbol', { length: 30 }).notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  currency: varchar('currency', { length: 3 }).notNull(),
  createdAt: createdAt(),
}, (t) => [
  unique('uq_asset_user_type_symbol').on(t.userId, t.type, t.symbol),
  check('ck_asset_type', sql`${t.type} IN ('BIST_STOCK', 'US_STOCK', 'FUND', 'CURRENCY', 'GOLD')`),
]);

export const investmentTransaction = pgTable('investment_transaction', {
  id: id(),
  userId: userId(),
  assetId: bigint('asset_id', { mode: 'number' }).notNull().references(() => asset.id),
  type: varchar('type', { length: 10 }).notNull(),
  tradeDate: date('trade_date', { mode: 'string' }).notNull(),
  quantity: unitValue('quantity').notNull(),
  unitPrice: unitValue('unit_price').notNull(),
  commission: amount('commission').notNull().default('0'),
  currency: varchar('currency', { length: 3 }).notNull(),
  fxRateTry: unitValue('fx_rate_try'),
  createdAt: createdAt(),
}, (t) => [
  check('ck_inv_tx_type', sql`${t.type} IN ('BUY', 'SELL')`),
  check('ck_inv_tx_quantity', sql`${t.quantity} > 0`),
  check('ck_inv_tx_unit_price', sql`${t.unitPrice} > 0`),
  check('ck_inv_tx_commission', sql`${t.commission} >= 0`),
  index('ix_inv_tx_asset_date').on(t.assetId, t.tradeDate, t.id),
]);

