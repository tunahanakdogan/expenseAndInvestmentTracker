import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { isUniqueViolation } from '../account/pg-error.js';
import { BusinessRuleError, NotFoundError } from '../common/errors.js';
import { notBlank } from '../common/validation.js';
import type { DbOrTx } from '../db/db.js';
import { category, expense } from '../db/schema.js';

export const DEFAULT_CATEGORY_NAMES = [
  'Market', 'Yeme-İçme', 'Ulaşım', 'Fatura', 'Kira', 'Sağlık', 'Giyim', 'Eğlence', 'Eğitim', 'Diğer',
];

const DUPLICATE_NAME = 'Bu adda bir kategori zaten var';

export const categoryRequest = z.object({ name: notBlank.pipe(z.string().max(40)) });
export type CategoryRequest = z.infer<typeof categoryRequest>;

export interface CategoryResponse {
  id: number;
  name: string;
}

export type CategoryRow = typeof category.$inferSelect;

function toResponse(row: Pick<CategoryRow, 'id' | 'name'>): CategoryResponse {
  return { id: row.id, name: row.name };
}

/** Başka kullanıcının kategorisi de "bulunamadı" sayılır. */
export async function getCategory(db: DbOrTx, userId: number, id: number): Promise<CategoryRow> {
  const [row] = await db.select().from(category).where(and(eq(category.id, id), eq(category.userId, userId)));
  if (!row) throw new NotFoundError('Kategori bulunamadı');
  return row;
}

/**
 * Kullanıcının hiç kategorisi yoksa varsayılanları oluşturur. Tek INSERT ... ON CONFLICT DO NOTHING:
 * eşzamanlı iki ilk istekten biri çakışır, yazmadan geçer ve diğerinin oluşturduğu liste okunur.
 */
export async function listCategories(db: DbOrTx, userId: number): Promise<CategoryResponse[]> {
  const read = () => db.select().from(category).where(eq(category.userId, userId)).orderBy(asc(category.id));
  let found = await read();
  if (found.length === 0) {
    await db.insert(category)
      .values(DEFAULT_CATEGORY_NAMES.map((name) => ({ userId, name })))
      .onConflictDoNothing();
    found = await read();
  }
  return found.map(toResponse);
}

async function requireUniqueName(db: DbOrTx, userId: number, name: string, ownId: number | null) {
  const [existing] = await db.select({ id: category.id }).from(category)
    .where(and(eq(category.userId, userId), eq(category.name, name)));
  if (existing && existing.id !== ownId) throw new BusinessRuleError(DUPLICATE_NAME);
}

/** Ad ön kontrolü eşzamanlı iki isteği ayıramaz; ikincisi unique kısıtına takılır, aynı 422'ye çevrilir. */
export function duplicateNameOrRethrow(error: unknown): never {
  if (isUniqueViolation(error)) throw new BusinessRuleError(DUPLICATE_NAME);
  throw error;
}

export async function createCategory(db: DbOrTx, userId: number, request: CategoryRequest): Promise<CategoryResponse> {
  const name = request.name.trim();
  await requireUniqueName(db, userId, name, null);
  try {
    const [row] = await db.insert(category).values({ userId, name }).returning();
    return toResponse(row!);
  } catch (e) {
    return duplicateNameOrRethrow(e);
  }
}

export async function renameCategory(db: DbOrTx, userId: number, id: number, request: CategoryRequest): Promise<CategoryResponse> {
  await getCategory(db, userId, id);
  const name = request.name.trim();
  await requireUniqueName(db, userId, name, id);
  try {
    const [row] = await db.update(category).set({ name }).where(eq(category.id, id)).returning();
    return toResponse(row!);
  } catch (e) {
    return duplicateNameOrRethrow(e);
  }
}

export async function deleteCategory(db: DbOrTx, userId: number, id: number): Promise<void> {
  await getCategory(db, userId, id);
  const used = await db.select({ id: expense.id }).from(expense).where(eq(expense.categoryId, id)).limit(1);
  if (used.length > 0) throw new BusinessRuleError('Harcaması olan kategori silinemez');
  await db.delete(category).where(eq(category.id, id));
}
