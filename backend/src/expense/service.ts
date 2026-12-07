import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { pgErrorInfo } from '../account/pg-error.js';
import { getAccount } from '../account/service.js';
import { getCategory } from '../category/service.js';
import { BadRequestError, BusinessRuleError, NotFoundError } from '../common/errors.js';
import { Decimal, HALF_EVEN, dec, plain } from '../common/money.js';
import { isoDate } from '../common/validation.js';
import type { Db, DbOrTx } from '../db/db.js';
import { account, category, expense, expensePayment } from '../db/schema.js';
import { periods, split } from './payment-plan.js';

/** API'ye dönen tutarların ölçeği (DB kolonu NUMERIC(19,4)). */
const AMOUNT_SCALE = 4;

/** Pozitif, en çok 15 tam + 2 ondalık basamak (jakarta @Positive @Digits(15, 2) karşılığı). */
const moneyAmount = z.union([z.string(), z.number()])
  .transform((v) => (typeof v === 'number' ? String(v) : v.trim()))
  .refine((v) => /^\d{1,15}(\.\d{1,2})?$/.test(v) && dec(v).gt(0), 'Geçersiz tutar');

const id64 = z.number().int().safe();

export const expenseRequest = z.object({
  accountId: id64,
  categoryId: id64,
  amount: moneyAmount,
  date: isoDate,
  installmentCount: z.number().int().min(1).max(36),
  description: z.string().max(200).nullish(),
});
export type ExpenseRequest = z.infer<typeof expenseRequest>;

export const paymentAmountRequest = z.object({ amount: moneyAmount });

export interface PaymentResponse {
  installmentNo: number;
  period: string;
  amount: string;
  status: string;
}

export interface ExpenseResponse {
  id: number;
  accountId: number;
  accountName: string;
  categoryId: number;
  categoryName: string;
  description: string | null;
  date: string;
  totalAmount: string;
  currency: string;
  installmentCount: number;
  payments: PaymentResponse[];
}

export interface PaymentRow {
  expenseId: number;
  installmentNo: number;
  installmentCount: number;
  amount: string;
  currency: string;
  expenseDate: string;
  description: string | null;
  categoryName: string;
  accountName: string;
}

export interface CategoryTotal {
  categoryId: number;
  name: string;
  currency: string;
  amount: string;
  sharePct: string;
}

export interface PeriodPaymentsResponse {
  period: string;
  payments: PaymentRow[];
  totals: { currency: string; amount: string }[];
  categoryTotals: CategoryTotal[];
}

const scaled = (value: string | Decimal) => plain(dec(value), AMOUNT_SCALE);

/** "YYYY-MM"; Spring'in YearMonth dönüşümü gibi geçersiz/eksik değer → 400. */
export function parsePeriod(value: string | undefined): string {
  if (value === undefined || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw new BadRequestError("Method parameter 'period': Failed to convert value");
  }
  return value;
}

/**
 * Hesap ya da kategori, bulunduktan sonra başka bir istekle silinmişse FK ihlali (23503) olur; kayıt artık
 * yoktur, yanıt 404'tür. Başka bir ihlal ise olduğu gibi bırakılır.
 */
export function deletedMeanwhile(error: unknown): unknown {
  const { code, constraint, text } = pgErrorInfo(error);
  if (code !== '23503') return error;
  const name = (constraint ?? '').toUpperCase();
  if (name === 'FK_EXPENSE_ACCOUNT' || text.includes('FK_EXPENSE_ACCOUNT')) return new NotFoundError('Hesap bulunamadı');
  if (name === 'FK_EXPENSE_CATEGORY' || text.includes('FK_EXPENSE_CATEGORY')) return new NotFoundError('Kategori bulunamadı');
  return error;
}

export async function createExpense(db: Db, userId: number, request: ExpenseRequest): Promise<ExpenseResponse> {
  try {
    return await db.transaction(async (tx) => {
      const acc = await getAccount(tx, userId, request.accountId);
      await getCategory(tx, userId, request.categoryId);
      const count = request.installmentCount;
      if (count > 1 && acc.type !== 'CREDIT_CARD') {
        throw new BusinessRuleError('Taksit yalnız kredi kartında yapılabilir');
      }
      const amounts = split(request.amount, count);
      const months = periods(request.date, acc.statementDay, count);
      const description = request.description == null || request.description.trim() === ''
        ? null : request.description.trim();

      const [created] = await tx.insert(expense).values({
        userId,
        accountId: acc.id,
        categoryId: request.categoryId,
        description,
        expenseDate: request.date,
        totalAmount: plain(dec(request.amount), 2),
        currency: acc.currency,
        installmentCount: count,
      }).returning({ id: expense.id });
      await tx.insert(expensePayment).values(amounts.map((amount, i) => ({
        expenseId: created!.id,
        installmentNo: i + 1,
        period: months[i]!,
        amount: plain(amount, 2),
        currency: acc.currency,
        status: 'ACTIVE',
      })));
      return await loadExpense(tx, userId, created!.id);
    });
  } catch (e) {
    throw deletedMeanwhile(e);
  }
}

async function loadExpense(db: DbOrTx, userId: number, id: number, lock = false): Promise<ExpenseResponse> {
  const query = db.select({ e: expense, accountName: account.name, categoryName: category.name })
    .from(expense)
    .innerJoin(account, eq(account.id, expense.accountId))
    .innerJoin(category, eq(category.id, expense.categoryId))
    .where(and(eq(expense.id, id), eq(expense.userId, userId)));
  const [row] = await (lock ? query.for('update', { of: expense }) : query);
  if (!row) throw new NotFoundError('Harcama bulunamadı');
  const payments = await db.select().from(expensePayment)
    .where(eq(expensePayment.expenseId, id)).orderBy(asc(expensePayment.installmentNo));
  return {
    id: row.e.id,
    accountId: row.e.accountId,
    accountName: row.accountName,
    categoryId: row.e.categoryId,
    categoryName: row.categoryName,
    description: row.e.description,
    date: row.e.expenseDate,
    totalAmount: scaled(row.e.totalAmount),
    currency: row.e.currency,
    installmentCount: row.e.installmentCount,
    payments: payments.map((p) => ({
      installmentNo: p.installmentNo, period: p.period, amount: scaled(p.amount), status: p.status,
    })),
  };
}

export const getExpense = (db: DbOrTx, userId: number, id: number) => loadExpense(db, userId, id);

export async function listByPeriod(db: DbOrTx, userId: number, period: string): Promise<PeriodPaymentsResponse> {
  const rows = await db.select({
    expenseId: expense.id,
    installmentNo: expensePayment.installmentNo,
    installmentCount: expense.installmentCount,
    amount: expensePayment.amount,
    currency: expensePayment.currency,
    expenseDate: expense.expenseDate,
    description: expense.description,
    categoryId: category.id,
    categoryName: category.name,
    accountName: account.name,
  })
    .from(expensePayment)
    .innerJoin(expense, eq(expense.id, expensePayment.expenseId))
    .innerJoin(account, eq(account.id, expense.accountId))
    .innerJoin(category, eq(category.id, expense.categoryId))
    .where(and(eq(expense.userId, userId), eq(expensePayment.period, period)))
    .orderBy(desc(expense.expenseDate), desc(expense.id));

  const totals = new Map<string, Decimal>();
  const byCategory = new Map<string, { categoryId: number; name: string; currency: string; amount: Decimal }>();
  for (const r of rows) {
    const amount = dec(r.amount);
    totals.set(r.currency, (totals.get(r.currency) ?? dec(0)).plus(amount));
    const key = `${r.currency}|${r.categoryId}`;
    const entry = byCategory.get(key);
    if (entry) entry.amount = entry.amount.plus(amount);
    else byCategory.set(key, { categoryId: r.categoryId, name: r.categoryName, currency: r.currency, amount });
  }
  const categoryTotals = [...byCategory.values()]
    .sort((a, b) => cmp(a.currency, b.currency) || b.amount.cmp(a.amount) || cmp(a.name, b.name))
    .map((t) => ({
      categoryId: t.categoryId,
      name: t.name,
      currency: t.currency,
      amount: scaled(t.amount),
      sharePct: plain(t.amount.times(100).div(totals.get(t.currency)!).toDecimalPlaces(2, HALF_EVEN), 2),
    }));
  return {
    period,
    payments: rows.map((r) => ({
      expenseId: r.expenseId,
      installmentNo: r.installmentNo,
      installmentCount: r.installmentCount,
      amount: scaled(r.amount),
      currency: r.currency,
      expenseDate: r.expenseDate,
      description: r.description,
      categoryName: r.categoryName,
      accountName: r.accountName,
    })),
    totals: [...totals.entries()].sort(([a], [b]) => cmp(a, b)).map(([currency, amount]) => ({ currency, amount: scaled(amount) })),
    categoryTotals,
  };
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Tek taksitin tutarını değiştirir; harcama toplamı ödemelerin toplamı olarak yeniden hesaplanır. */
export async function updatePayment(db: Db, userId: number, expenseId: number, installmentNo: number, amount: string): Promise<ExpenseResponse> {
  return await db.transaction(async (tx) => {
    await loadExpense(tx, userId, expenseId, true);
    const payments = await tx.select().from(expensePayment).where(eq(expensePayment.expenseId, expenseId));
    const target = payments.find((p) => p.installmentNo === installmentNo);
    if (!target) throw new NotFoundError('Taksit bulunamadı');
    await tx.update(expensePayment).set({ amount: plain(dec(amount), 2) }).where(eq(expensePayment.id, target.id));
    const total = payments.reduce((sum, p) => sum.plus(p.id === target.id ? dec(amount) : dec(p.amount)), dec(0));
    await tx.update(expense).set({ totalAmount: plain(total, 2) }).where(eq(expense.id, expenseId));
    return await loadExpense(tx, userId, expenseId);
  });
}

export async function deleteExpense(db: Db, userId: number, id: number): Promise<void> {
  await db.transaction(async (tx) => {
    await loadExpense(tx, userId, id, true);
    await tx.delete(expensePayment).where(eq(expensePayment.expenseId, id));
    await tx.delete(expense).where(eq(expense.id, id));
  });
}
