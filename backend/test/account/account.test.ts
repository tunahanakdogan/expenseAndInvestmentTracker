import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { duplicateNameOrRethrow } from '../../src/account/service.js';
import { BusinessRuleError } from '../../src/common/errors.js';
import { clientFor, idOf, insertCategory, insertExpense, newUser } from '../expense/support.js';
import { createTestContext, json, type TestContext } from '../support.js';

const CASH = { name: 'Cüzdan', type: 'CASH', currency: 'TRY' };
const CARD = { name: 'Bonus', type: 'CREDIT_CARD', currency: 'TRY', statementDay: 15 };
const LOCKED = 'Harcaması olan hesabın türü, para birimi veya kesim günü değiştirilemez';

describe('hesaplar', () => {
  let t: TestContext;
  let user: number;
  let api: ReturnType<typeof clientFor>;
  beforeAll(async () => {
    t = await createTestContext();
  });
  beforeEach(async () => {
    user = await newUser(t.db);
    api = clientFor(t, user);
  });
  const post = (body: unknown) => api.post('/api/accounts', body);
  const put = (id: number, body: unknown, a = api) => a.put(`/api/accounts/${id}`, body);

  it('nakit hesap oluşturur ve yalnız kendi hesaplarını listeler', async () => {
    const created = await post(CASH);
    expect(created.status).toBe(201);
    const body = await json(created);
    expect(body.id).not.toBeNull();
    expect(body.statementDay).toBeNull();

    expect((await json(await api.get('/api/accounts'))).map((a: any) => a.name)).toEqual(['Cüzdan']);
    const other = clientFor(t, await newUser(t.db));
    expect(await json(await other.get('/api/accounts'))).toHaveLength(0);
  });

  it('kesim günüyle kredi kartı oluşturur', async () => {
    const created = await post(CARD);
    expect(created.status).toBe(201);
    const body = await json(created);
    expect(body.statementDay).toBe(15);
    expect(body.type).toBe('CREDIT_CARD');
  });

  it('kesim günsüz kredi kartı 422 döner', async () => {
    const res = await post({ name: 'Bonus', type: 'CREDIT_CARD', currency: 'TRY' });
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Kredi kartı için kesim günü (1–31) zorunlu');
  });

  it('kesim günü aralık dışı 400 döner', async () => {
    for (const day of [0, 32]) {
      expect((await post({ name: 'Bonus', type: 'CREDIT_CARD', currency: 'TRY', statementDay: day })).status).toBe(400);
    }
  });

  it('kart olmayan hesapta kesim günü yok sayılır', async () => {
    const created = await post({ name: 'Vadesiz', type: 'BANK', currency: 'TRY', statementDay: 10 });
    expect(created.status).toBe(201);
    expect((await json(created)).statementDay).toBeNull();
  });

  it('frontend null kesim günü gönderebilir', async () => {
    expect((await post({ ...CASH, statementDay: null })).status).toBe(201);
  });

  it('desteklenmeyen para birimi, boş ya da çok uzun ad 400 döner', async () => {
    expect((await post({ name: 'Sterlin', type: 'BANK', currency: 'GBP' })).status).toBe(400);
    expect((await post({ name: ' ', type: 'CASH', currency: 'TRY' })).status).toBe(400);
    expect((await post({ name: 'a'.repeat(61), type: 'CASH', currency: 'TRY' })).status).toBe(400);
    expect((await post({ name: 'x', type: 'BILINMEYEN', currency: 'TRY' })).status).toBe(400);
  });

  it('aynı ad 422 döner, başka kullanıcı aynı adı kullanabilir', async () => {
    await post(CASH);
    const dup = await post(CASH);
    expect(dup.status).toBe(422);
    expect((await json(dup)).detail).toBe('Bu adda bir hesap zaten var');
    const trimmed = await post({ name: ' Cüzdan ', type: 'BANK', currency: 'TRY' });
    expect(trimmed.status).toBe(422);
    expect((await json(trimmed)).detail).toBe('Bu adda bir hesap zaten var');
    expect((await clientFor(t, await newUser(t.db)).post('/api/accounts', CASH)).status).toBe(201);
  });

  it('başka hesabın adına yeniden adlandırma 422, kendi adını korumak serbest', async () => {
    await post(CASH);
    const card = await idOf(await post(CARD));

    const res = await put(card, { ...CARD, name: 'Cüzdan' });
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Bu adda bir hesap zaten var');
    expect((await put(card, CARD)).status).toBe(200);
  });

  it('harcaması olan hesap yeniden adlandırılabilir', async () => {
    const card = await idOf(await post(CARD));
    await insertExpense(t.db, user, card, await insertCategory(t.db, user, 'Market'));

    const res = await put(card, { ...CARD, name: 'Bonus Platinum' });
    expect(res.status).toBe(200);
    expect((await json(res)).name).toBe('Bonus Platinum');
  });

  it('harcaması olan hesabın tür, para birimi ya da kesim günü değişemez (422)', async () => {
    const card = await idOf(await post(CARD));
    await insertExpense(t.db, user, card, await insertCategory(t.db, user, 'Market'));

    for (const change of [
      { name: 'Bonus', type: 'CREDIT_CARD', currency: 'TRY', statementDay: 20 },
      { name: 'Bonus', type: 'CREDIT_CARD', currency: 'USD', statementDay: 15 },
      { name: 'Bonus', type: 'BANK', currency: 'TRY' },
    ]) {
      const res = await put(card, change);
      expect(res.status).toBe(422);
      expect((await json(res)).detail).toBe(LOCKED);
    }
  });

  it('harcaması olmayan hesabın kesim günü değişebilir', async () => {
    const card = await idOf(await post(CARD));
    const res = await put(card, { ...CARD, statementDay: 20 });
    expect(res.status).toBe(200);
    expect((await json(res)).statementDay).toBe(20);
  });

  it('silme 204 döner, harcaması olan hesap 422', async () => {
    const cash = await idOf(await post(CASH));
    const card = await idOf(await post(CARD));
    await insertExpense(t.db, user, card, await insertCategory(t.db, user, 'Market'));

    expect((await api.delete(`/api/accounts/${cash}`)).status).toBe(204);
    expect((await json(await api.get('/api/accounts'))).map((a: any) => a.name)).toEqual(['Bonus']);
    const res = await api.delete(`/api/accounts/${card}`);
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Harcaması olan hesap silinemez');
  });

  it('başka kullanıcının hesabı 404 döner', async () => {
    const cash = await idOf(await post(CASH));
    const other = clientFor(t, await newUser(t.db));

    expect((await put(cash, CASH, other)).status).toBe(404);
    expect((await other.delete(`/api/accounts/${cash}`)).status).toBe(404);
    expect(await json(await api.get('/api/accounts'))).toHaveLength(1);
  });

  it('token olmadan 401 döner', async () => {
    expect((await t.request('GET', '/api/accounts')).status).toBe(401);
  });
});

// Java AccountServiceTest: eşzamanlı iki istek ön kontrolü birlikte geçerse unique kısıtı devreye girer, yanıt yine 422.
describe('hesap servisi: unique ihlali', () => {
  const violation = (code: string) => Object.assign(new Error('failed query', { cause: Object.assign(new Error('duplicate key'), { code }) }));

  it('unique ihlali (23505) yinelenen ad hatasına çevrilir', () => {
    expect(() => duplicateNameOrRethrow(violation('23505')))
      .toThrowError(new BusinessRuleError('Bu adda bir hesap zaten var'));
  });

  it('başka hatalar olduğu gibi fırlatılır', () => {
    const other = violation('23503');
    expect(() => duplicateNameOrRethrow(other)).toThrow(other);
  });

  it('gerçek bir çakışma 422 döner', async () => {
    const t = await createTestContext();
    const api = clientFor(t, await newUser(t.db));
    const results = await Promise.all([api.post('/api/accounts', CASH), api.post('/api/accounts', CASH)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
  });
});
