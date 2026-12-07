import { beforeAll, describe, expect, it } from 'vitest';
import { NotFoundError } from '../../src/common/errors.js';
import { expense } from '../../src/db/schema.js';
import { deletedMeanwhile } from '../../src/expense/service.js';
import { createTestContext, type TestContext } from '../support.js';
import { insertAccount, insertCategory, newUser } from './support.js';

// Java ExpenseServiceTest: hesap ya da kategori, bulunduktan sonra ama harcama yazılmadan önce silinirse FK ihlali 404'e çevrilir.
const fkViolation = (constraint: string, code = '23503') => new Error('Failed query: insert into "expense"', {
  cause: Object.assign(new Error(`insert or update on table "expense" violates foreign key constraint "${constraint}"`), { code, constraint }),
});

describe('deletedMeanwhile', () => {
  it('hesap FK ihlalini 404 Hesap bulunamadı yapar', () => {
    expect(deletedMeanwhile(fkViolation('fk_expense_account'))).toEqual(new NotFoundError('Hesap bulunamadı'));
  });

  it('kategori FK ihlalini 404 Kategori bulunamadı yapar', () => {
    expect(deletedMeanwhile(fkViolation('fk_expense_category'))).toEqual(new NotFoundError('Kategori bulunamadı'));
  });

  it('diğer bütünlük ihlallerini gizlemez', () => {
    const other = fkViolation('uq_expense_payment_no', '23505');
    expect(deletedMeanwhile(other)).toBe(other);
    const otherFk = fkViolation('expense_user_id_app_user_id_fk');
    expect(deletedMeanwhile(otherFk)).toBe(otherFk);
  });
});

describe('gerçek FK ihlali', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });

  it('olmayan hesap/kategoriyle insert sürücüden gelen hatayı 404 yapar', async () => {
    const user = await newUser(t.db);
    const account = await insertAccount(t.db, user, 'Cüzdan');
    const category = await insertCategory(t.db, user, 'Market');
    const values = { userId: user, accountId: account, categoryId: category, expenseDate: '2026-11-10', totalAmount: '1', currency: 'TRY', installmentCount: 1 };

    const noAccount = await t.db.insert(expense).values({ ...values, accountId: 999_999_999 }).catch((e) => e);
    expect(deletedMeanwhile(noAccount)).toEqual(new NotFoundError('Hesap bulunamadı'));
    const noCategory = await t.db.insert(expense).values({ ...values, categoryId: 999_999_999 }).catch((e) => e);
    expect(deletedMeanwhile(noCategory)).toEqual(new NotFoundError('Kategori bulunamadı'));
  });
});
