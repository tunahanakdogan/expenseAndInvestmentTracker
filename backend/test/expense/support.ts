// Hesap, kategori ve harcama testleri için (Java ExpenseTestSupport karşılığı): her test kendi kullanıcısını açar.
import type { Db } from '../../src/db/db.js';
import { account, category, expense, expensePayment } from '../../src/db/schema.js';
import { bearerFor, json, newUser, type TestContext } from '../support.js';

export { newUser };

/** Ham insert ile tek ödemeli bir harcama ekler; harcama id'sini döner. */
export async function insertExpense(db: Db, userId: number, accountId: number, categoryId: number): Promise<number> {
  const [row] = await db.insert(expense).values({
    userId, accountId, categoryId, description: crypto.randomUUID(), expenseDate: '2026-11-10',
    totalAmount: '10', currency: 'TRY', installmentCount: 1,
  }).returning({ id: expense.id });
  await db.insert(expensePayment).values({ expenseId: row!.id, installmentNo: 1, period: '2026-11', amount: '10', currency: 'TRY' });
  return row!.id;
}

/** Ham insert ile kategori ekler (varsayılan tohumlamayı tetiklemeden). */
export async function insertCategory(db: Db, userId: number, name: string): Promise<number> {
  const [row] = await db.insert(category).values({ userId, name }).returning({ id: category.id });
  return row!.id;
}

/** Ham insert ile nakit TRY hesabı ekler. */
export async function insertAccount(db: Db, userId: number, name: string): Promise<number> {
  const [row] = await db.insert(account).values({ userId, name, type: 'CASH', currency: 'TRY' }).returning({ id: account.id });
  return row!.id;
}

/** Belirli bir kullanıcı adına istek atan küçük istemci. */
export function clientFor(t: TestContext, userId: number) {
  const authP = bearerFor(userId);
  const call = async (method: string, path: string, body?: unknown) =>
    t.request(method, path, { auth: await authP, json: body });
  return {
    get: (path: string) => call('GET', path),
    post: (path: string, body: unknown) => call('POST', path, body),
    put: (path: string, body: unknown) => call('PUT', path, body),
    delete: (path: string) => call('DELETE', path),
  };
}

/** Yanıt gövdesindeki id. */
export async function idOf(res: Response): Promise<number> {
  const body = await json(res);
  if (typeof body.id !== 'number') throw new Error(`Yanıtta id yok: ${res.status}`);
  return body.id;
}
