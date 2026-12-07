import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { BusinessRuleError, NotFoundError } from '../common/errors.js';
import { notBlank } from '../common/validation.js';
import type { DbOrTx } from '../db/db.js';
import { account, expense } from '../db/schema.js';
import { isUniqueViolation } from './pg-error.js';

export const ACCOUNT_TYPES = ['CASH', 'BANK', 'CREDIT_CARD'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

const DUPLICATE_NAME = 'Bu adda bir hesap zaten var';

export const accountRequest = z.object({
  name: notBlank.pipe(z.string().max(60)),
  type: z.enum(ACCOUNT_TYPES),
  currency: z.enum(['TRY', 'USD', 'EUR']),
  statementDay: z.number().int().min(1).max(31).nullish(),
});
export type AccountRequest = z.infer<typeof accountRequest>;

export interface AccountResponse {
  id: number;
  name: string;
  type: AccountType;
  currency: string;
  statementDay: number | null;
}

export type AccountRow = typeof account.$inferSelect;

function toResponse(row: AccountRow): AccountResponse {
  return { id: row.id, name: row.name, type: row.type as AccountType, currency: row.currency, statementDay: row.statementDay };
}

/** Başka kullanıcının hesabı da "bulunamadı" sayılır. */
export async function getAccount(db: DbOrTx, userId: number, id: number): Promise<AccountRow> {
  const [row] = await db.select().from(account).where(and(eq(account.id, id), eq(account.userId, userId)));
  if (!row) throw new NotFoundError('Hesap bulunamadı');
  return row;
}

export async function listAccounts(db: DbOrTx, userId: number): Promise<AccountResponse[]> {
  const rows = await db.select().from(account).where(eq(account.userId, userId)).orderBy(asc(account.id));
  return rows.map(toResponse);
}

/** Kesim günü yalnız kredi kartında anlamlıdır; diğer türlerde gelen değer yok sayılır. */
function statementDayOf(request: AccountRequest): number | null {
  if (request.type !== 'CREDIT_CARD') return null;
  if (request.statementDay == null) throw new BusinessRuleError('Kredi kartı için kesim günü (1–31) zorunlu');
  return request.statementDay;
}

async function hasExpenses(db: DbOrTx, accountId: number): Promise<boolean> {
  const rows = await db.select({ id: expense.id }).from(expense).where(eq(expense.accountId, accountId)).limit(1);
  return rows.length > 0;
}

async function requireUniqueName(db: DbOrTx, userId: number, name: string, ownId: number | null) {
  const [existing] = await db.select({ id: account.id }).from(account)
    .where(and(eq(account.userId, userId), eq(account.name, name)));
  if (existing && existing.id !== ownId) throw new BusinessRuleError(DUPLICATE_NAME);
}

/** Ad ön kontrolü eşzamanlı iki isteği ayıramaz; ikincisi unique kısıtına takılır, aynı 422'ye çevrilir. */
export function duplicateNameOrRethrow(error: unknown): never {
  if (isUniqueViolation(error)) throw new BusinessRuleError(DUPLICATE_NAME);
  throw error;
}

export async function createAccount(db: DbOrTx, userId: number, request: AccountRequest): Promise<AccountResponse> {
  const name = request.name.trim();
  await requireUniqueName(db, userId, name, null);
  const statementDay = statementDayOf(request);
  try {
    const [row] = await db.insert(account)
      .values({ userId, name, type: request.type, currency: request.currency, statementDay })
      .returning();
    return toResponse(row!);
  } catch (e) {
    return duplicateNameOrRethrow(e);
  }
}

export async function updateAccount(db: DbOrTx, userId: number, id: number, request: AccountRequest): Promise<AccountResponse> {
  const current = await getAccount(db, userId, id);
  const name = request.name.trim();
  await requireUniqueName(db, userId, name, id);
  const statementDay = statementDayOf(request);

  // Dönemler bu üç alandan türetilir; harcama varken değişirlerse eski ödemeler sessizce yanlış kalır.
  const periodFieldsChanged = current.type !== request.type
    || current.currency !== request.currency
    || current.statementDay !== statementDay;
  if (periodFieldsChanged && await hasExpenses(db, id)) {
    throw new BusinessRuleError('Harcaması olan hesabın türü, para birimi veya kesim günü değiştirilemez');
  }
  try {
    const [row] = await db.update(account)
      .set({ name, type: request.type, currency: request.currency, statementDay })
      .where(eq(account.id, id))
      .returning();
    return toResponse(row!);
  } catch (e) {
    return duplicateNameOrRethrow(e);
  }
}

export async function deleteAccount(db: DbOrTx, userId: number, id: number): Promise<void> {
  await getAccount(db, userId, id);
  if (await hasExpenses(db, id)) throw new BusinessRuleError('Harcaması olan hesap silinemez');
  await db.delete(account).where(eq(account.id, id));
}
