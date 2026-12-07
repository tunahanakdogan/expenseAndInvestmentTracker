import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { expensePayment } from '../../src/db/schema.js';
import { createTestContext, json, type TestContext } from '../support.js';
import { clientFor, idOf, newUser } from './support.js';

const CASH = { name: 'Cüzdan', type: 'CASH', currency: 'TRY' };
const CARD_15 = { name: 'Bonus', type: 'CREDIT_CARD', currency: 'TRY', statementDay: 15 };
const USD_BANK = { name: 'Dolar', type: 'BANK', currency: 'USD' };

describe('harcamalar', () => {
  let t: TestContext;
  let user: number;
  let category: number;
  let api: ReturnType<typeof clientFor>;
  beforeAll(async () => {
    t = await createTestContext();
  });
  beforeEach(async () => {
    user = await newUser(t.db);
    api = clientFor(t, user);
    category = await createCategory(api, 'Elektronik');
  });

  const createAccount = async (body: unknown, a = api) => idOf(await a.post('/api/accounts', body));
  const createCategory = async (a: ReturnType<typeof clientFor>, name: string) => idOf(await a.post('/api/categories', { name }));
  const post = (body: unknown, a = api) => a.post('/api/expenses', body);
  const createExpense = (accountId: number, categoryId: number, amount: string, date: string, installmentCount: number, a = api) =>
    post({ accountId, categoryId, amount, date, installmentCount }, a);
  const list = (period: string, a = api) => a.get(`/api/expenses?period=${period}`);
  const putPayment = (id: number, no: number, amount: string, a = api) =>
    a.put(`/api/expenses/${id}/payments/${no}`, { amount });

  it('nakit harcama harcama ayında tek ödeme üretir', async () => {
    const cash = await createAccount(CASH);

    const created = await post({ accountId: cash, categoryId: category, amount: '250.50', date: '2026-11-30', installmentCount: 1, description: 'Haftalık' });

    expect(created.status).toBe(201);
    const b = await json(created);
    expect(b.id).toEqual(expect.any(Number));
    expect(b).toMatchObject({
      totalAmount: '250.5000', currency: 'TRY', date: '2026-11-30', installmentCount: 1, description: 'Haftalık',
      accountId: cash, accountName: 'Cüzdan', categoryId: category, categoryName: 'Elektronik',
    });
    expect(b.payments).toEqual([{ installmentNo: 1, period: '2026-11', amount: '250.5000', status: 'ACTIVE' }]);
  });

  it('kredi kartı taksitleri kesim gününü izler ve yıl sonunu aşar', async () => {
    const card = await createAccount(CARD_15);

    const created = await createExpense(card, category, '100.00', '2026-12-20', 3);

    expect(created.status).toBe(201);
    const b = await json(created);
    expect(b.payments.map((p: any) => p.period)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect(b.payments.map((p: any) => p.amount)).toEqual(['33.3300', '33.3300', '33.3400']);
    expect(b.totalAmount).toBe('100.0000');
  });

  it('kesimden sonraki tek ödeme sonraki aya düşer', async () => {
    const card = await createAccount(CARD_15);
    expect((await json(await createExpense(card, category, '80.00', '2026-11-16', 1))).payments[0].period).toBe('2026-12');
  });

  it('harcamanın para birimi hesaptan gelir', async () => {
    const bank = await createAccount(USD_BANK);

    const created = await createExpense(bank, category, '20.00', '2026-11-05', 1);
    expect(created.status).toBe(201);
    const b = await json(created);
    expect(b.currency).toBe('USD');

    expect((await json(await api.get(`/api/expenses/${b.id}`))).currency).toBe('USD');
    const [payment] = await t.db.select().from(expensePayment).where(eq(expensePayment.expenseId, b.id));
    expect(payment!.currency).toBe('USD');
  });

  it('nakit hesapta taksit 422 döner', async () => {
    const cash = await createAccount(CASH);
    const res = await createExpense(cash, category, '100.00', '2026-11-10', 2);
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Taksit yalnız kredi kartında yapılabilir');
  });

  it('taksite bölünemeyecek kadar küçük tutar 422 döner', async () => {
    const card = await createAccount(CARD_15);
    const res = await createExpense(card, category, '0.26', '2026-11-10', 36);
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Tutar bu taksit sayısına bölünemeyecek kadar küçük');
  });

  it('geçersiz istek 400 döner', async () => {
    const card = await createAccount(CARD_15);

    expect((await createExpense(card, category, '10.00', '2026-11-10', 0)).status).toBe(400);
    expect((await createExpense(card, category, '10.00', '2026-11-10', 37)).status).toBe(400);
    for (const amount of ['0', '-5', '10.005']) {
      expect((await createExpense(card, category, amount, '2026-11-10', 1)).status, amount).toBe(400);
    }
    expect((await post({ accountId: card, categoryId: category, amount: '10.00', installmentCount: 1 })).status).toBe(400);
    expect((await post({
      accountId: card, categoryId: category, amount: '10.00', date: '2026-11-10', installmentCount: 1, description: 'a'.repeat(201),
    })).status).toBe(400);
  });

  it('tutar JSON sayısı olarak da kabul edilir', async () => {
    const cash = await createAccount(CASH);
    const res = await post({ accountId: cash, categoryId: category, amount: 12.5, date: '2026-11-10', installmentCount: 1 });
    expect(res.status).toBe(201);
    expect((await json(res)).totalAmount).toBe('12.5000');
  });

  it('boş açıklama null saklanır', async () => {
    const cash = await createAccount(CASH);
    const created = await post({ accountId: cash, categoryId: category, amount: '10.00', date: '2026-11-10', installmentCount: 1, description: '  ' });
    expect(created.status).toBe(201);
    expect((await json(created)).description).toBeNull();
  });

  it('başka kullanıcının hesabı ya da kategorisi 404 döner', async () => {
    const cash = await createAccount(CASH);
    const other = clientFor(t, await newUser(t.db));
    const othersAccount = await createAccount(CASH, other);
    const othersCategory = await createCategory(other, 'Elektronik');

    expect((await createExpense(othersAccount, category, '10.00', '2026-11-10', 1)).status).toBe(404);
    expect((await createExpense(cash, othersCategory, '10.00', '2026-11-10', 1)).status).toBe(404);
  });

  it('GET tüm taksitleriyle harcamayı döner', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '600.00', '2026-10-10', 6));

    const found = await api.get(`/api/expenses/${id}`);

    expect(found.status).toBe(200);
    const b = await json(found);
    expect(b.payments.map((p: any) => p.installmentNo)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(b.payments[5].period).toBe('2027-03');
    expect(b.totalAmount).toBe('600.0000');
    expect(b.accountName).toBe('Bonus');
  });

  it('başka kullanıcının harcaması 404 döner', async () => {
    const cash = await createAccount(CASH);
    const id = await idOf(await createExpense(cash, category, '10.00', '2026-11-10', 1));
    const other = clientFor(t, await newUser(t.db));

    expect((await other.get(`/api/expenses/${id}`)).status).toBe(404);
    expect((await other.delete(`/api/expenses/${id}`)).status).toBe(404);
    expect((await api.get(`/api/expenses/${id}`)).status).toBe(200);
  });

  it('silme harcamayı ve ödemelerini kaldırır', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '100.00', '2026-11-10', 3));

    expect((await api.delete(`/api/expenses/${id}`)).status).toBe(204);

    expect((await api.get(`/api/expenses/${id}`)).status).toBe(404);
    expect(await t.db.select().from(expensePayment).where(eq(expensePayment.expenseId, id))).toHaveLength(0);
  });

  it('harcaması olan hesap ve kategori silinemez', async () => {
    const cash = await createAccount(CASH);
    await createExpense(cash, category, '10.00', '2026-11-10', 1);

    expect((await api.delete(`/api/accounts/${cash}`)).status).toBe(422);
    expect((await api.delete(`/api/categories/${category}`)).status).toBe(422);
  });

  it('dönem listesi o ayın ödemelerini yeniden eskiye, para birimi toplamlarıyla döner', async () => {
    const card = await createAccount(CARD_15);
    const cash = await createAccount(CASH);
    const bank = await createAccount(USD_BANK);
    const phone = await idOf(await post({ accountId: card, categoryId: category, amount: '600.00', date: '2026-10-10', installmentCount: 6, description: 'Telefon' }));
    const b = await idOf(await createExpense(cash, category, '50.00', '2026-11-20', 1));
    const c = await idOf(await createExpense(bank, category, '20.00', '2026-11-05', 1));
    await createExpense(cash, category, '999.00', '2026-12-01', 1);

    const listed = await list('2026-11');

    expect(listed.status).toBe(200);
    const body = await json(listed);
    expect(body.period).toBe('2026-11');
    expect(body.payments.map((p: any) => p.expenseId)).toEqual([b, c, phone]);
    expect(body.payments.map((p: any) => p.expenseDate)).toEqual(['2026-11-20', '2026-11-05', '2026-10-10']);
    expect(body.payments[2]).toEqual({
      expenseId: phone, installmentNo: 2, installmentCount: 6, amount: '100.0000', currency: 'TRY',
      expenseDate: '2026-10-10', description: 'Telefon', categoryName: 'Elektronik', accountName: 'Bonus',
    });
    expect(body.payments[1].currency).toBe('USD');
    expect(body.totals.map((x: any) => x.currency)).toEqual(['TRY', 'USD']);
    expect(body.totals.map((x: any) => x.amount)).toEqual(['150.0000', '20.0000']);
  });

  it('dönem listesi para birimi başına kategori toplamı ve yüzdesini verir', async () => {
    const cash = await createAccount(CASH);
    const bank = await createAccount(USD_BANK);
    const market = await createCategory(api, 'Market');
    await createExpense(cash, market, '200.00', '2026-11-03', 1);
    await createExpense(cash, market, '100.00', '2026-11-04', 1);
    await createExpense(cash, category, '50.00', '2026-11-05', 1);
    await createExpense(cash, category, '50.00', '2026-11-06', 1);
    await createExpense(bank, market, '20.00', '2026-11-07', 1);
    await createExpense(cash, category, '1.00', '2026-11-08', 1);

    const body = await json(await list('2026-11'));

    // TRY: Market 300 / 401 = %74,81; Elektronik 101 / 401 = %25,19. USD: Market %100.
    expect(body.categoryTotals).toEqual([
      { categoryId: market, name: 'Market', currency: 'TRY', amount: '300.0000', sharePct: '74.81' },
      { categoryId: category, name: 'Elektronik', currency: 'TRY', amount: '101.0000', sharePct: '25.19' },
      { categoryId: market, name: 'Market', currency: 'USD', amount: '20.0000', sharePct: '100.00' },
    ]);
  });

  it('aynı gün harcamalar en yeni önce listelenir', async () => {
    const cash = await createAccount(CASH);
    const first = await idOf(await createExpense(cash, category, '1.00', '2026-11-10', 1));
    const second = await idOf(await createExpense(cash, category, '2.00', '2026-11-10', 1));

    expect((await json(await list('2026-11'))).payments.map((p: any) => p.expenseId)).toEqual([second, first]);
  });

  it('boş dönem boş listeler döner', async () => {
    const listed = await list('2030-01');
    expect(listed.status).toBe(200);
    const body = await json(listed);
    expect(body.payments).toHaveLength(0);
    expect(body.totals).toHaveLength(0);
    expect(body.categoryTotals).toHaveLength(0);
  });

  it('eksik ya da geçersiz dönem 400 döner', async () => {
    expect((await api.get('/api/expenses')).status).toBe(400);
    expect((await list('2026-13')).status).toBe(400);
    expect((await list('kasim')).status).toBe(400);
  });

  it('başka kullanıcının ödemeleri listelenmez', async () => {
    const cash = await createAccount(CASH);
    await createExpense(cash, category, '50.00', '2026-11-20', 1);

    const other = clientFor(t, await newUser(t.db));
    const listed = await list('2026-11', other);
    expect(listed.status).toBe(200);
    expect((await json(listed)).payments).toHaveLength(0);
  });

  it('taksit düzenleme toplamı yeniden hesaplar', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '100.00', '2026-11-10', 3));

    const edited = await putPayment(id, 3, '40.00');

    expect(edited.status).toBe(200);
    const body = await json(edited);
    expect(body.totalAmount).toBe('106.6600');
    expect(body.payments.map((p: any) => p.amount)).toEqual(['33.3300', '33.3300', '40.0000']);

    const found = await json(await api.get(`/api/expenses/${id}`));
    expect(found.totalAmount).toBe('106.6600');
    expect(found.payments[2].amount).toBe('40.0000');
    expect(found.payments[0].amount).toBe('33.3300');
    expect((await json(await list('2027-01'))).totals[0].amount).toBe('40.0000');
  });

  it('geçersiz taksit tutarı 400 döner', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '100.00', '2026-11-10', 3));

    for (const amount of ['0', '-1', '1.005']) {
      expect((await putPayment(id, 1, amount)).status, amount).toBe(400);
    }
  });

  it('olmayan taksit 404 döner', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '100.00', '2026-11-10', 3));

    const res = await putPayment(id, 9, '40.00');
    expect(res.status).toBe(404);
    expect((await json(res)).detail).toBe('Taksit bulunamadı');
  });

  it('başka kullanıcının harcamasını düzenlemek 404 döner', async () => {
    const card = await createAccount(CARD_15);
    const id = await idOf(await createExpense(card, category, '100.00', '2026-11-10', 3));

    expect((await putPayment(id, 1, '40.00', clientFor(t, await newUser(t.db)))).status).toBe(404);
  });

  it('token olmadan 401 döner', async () => {
    expect((await t.request('GET', '/api/expenses?period=2026-11')).status).toBe(401);
  });
});
