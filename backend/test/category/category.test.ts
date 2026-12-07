import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BusinessRuleError } from '../../src/common/errors.js';
import { DEFAULT_CATEGORY_NAMES, duplicateNameOrRethrow } from '../../src/category/service.js';
import { category } from '../../src/db/schema.js';
import { eq } from 'drizzle-orm';
import { clientFor, idOf, insertAccount, insertExpense, newUser } from '../expense/support.js';
import { createTestContext, json, type TestContext } from '../support.js';

const DEFAULTS = ['Market', 'Yeme-İçme', 'Ulaşım', 'Fatura', 'Kira', 'Sağlık', 'Giyim', 'Eğlence', 'Eğitim', 'Diğer'];

describe('kategoriler', () => {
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
  const names = async (a = api) => (await json(await a.get('/api/categories'))).map((c: any) => c.name);
  const count = async (userId: number) => (await t.db.select().from(category).where(eq(category.userId, userId))).length;

  it('varsayılan kategoriler sırasıyla tohumlanır', async () => {
    expect(DEFAULT_CATEGORY_NAMES).toEqual(DEFAULTS);
    const res = await api.get('/api/categories');
    expect(res.status).toBe(200);
    expect((await json(res)).map((c: any) => c.name)).toEqual(DEFAULTS);
  });

  it('ikinci istek yeniden tohumlamaz', async () => {
    await api.get('/api/categories');
    expect(await json(await api.get('/api/categories'))).toHaveLength(10);
    expect(await count(user)).toBe(10);
  });

  it('eşzamanlı iki ilk istek varsayılanları bir kez oluşturur', async () => {
    const [a, b] = await Promise.all([api.get('/api/categories'), api.get('/api/categories')]);
    for (const res of [a, b]) {
      expect((await json(res)).map((c: any) => c.name)).toEqual(DEFAULTS);
    }
    expect(await count(user)).toBe(10);
  });

  it('oluşturur, yeniden adlandırır ve siler', async () => {
    const created = await api.post('/api/categories', { name: 'Evcil Hayvan' });
    expect(created.status).toBe(201);
    expect((await json(created)).name).toBe('Evcil Hayvan');
    const id = await idOf(await api.post('/api/categories', { name: 'Geçici' }));

    const renamed = await api.put(`/api/categories/${id}`, { name: 'Kedi' });
    expect(renamed.status).toBe(200);
    expect((await json(renamed)).name).toBe('Kedi');
    expect((await api.delete(`/api/categories/${id}`)).status).toBe(204);
    expect(await names()).toEqual(['Evcil Hayvan']);
  });

  it('silme sonrası liste varsayılanları geri tohumlamaz (kayıt varken)', async () => {
    await api.get('/api/categories');
    const id = await idOf(await api.post('/api/categories', { name: 'Evcil Hayvan' }));
    await api.delete(`/api/categories/${id}`);
    expect(await names()).toEqual(DEFAULTS);
  });

  it('aynı ad 422 döner', async () => {
    await api.get('/api/categories');
    const pet = await idOf(await api.post('/api/categories', { name: 'Evcil Hayvan' }));

    for (const res of [
      await api.post('/api/categories', { name: ' Market ' }),
      await api.put(`/api/categories/${pet}`, { name: 'Market' }),
    ]) {
      expect(res.status).toBe(422);
      expect((await json(res)).detail).toBe('Bu adda bir kategori zaten var');
    }
    expect((await api.put(`/api/categories/${pet}`, { name: 'Evcil Hayvan' })).status).toBe(200);
  });

  it('boş ya da çok uzun ad 400 döner', async () => {
    expect((await api.post('/api/categories', { name: '' })).status).toBe(400);
    expect((await api.post('/api/categories', { name: 'a'.repeat(41) })).status).toBe(400);
  });

  it('harcaması olan kategori silinemez', async () => {
    const id = await idOf(await api.post('/api/categories', { name: 'Evcil Hayvan' }));
    await insertExpense(t.db, user, await insertAccount(t.db, user, 'Cüzdan'), id);

    const res = await api.delete(`/api/categories/${id}`);
    expect(res.status).toBe(422);
    expect((await json(res)).detail).toBe('Harcaması olan kategori silinemez');
  });

  it('başka kullanıcının kategorisi 404 döner', async () => {
    const id = await idOf(await api.post('/api/categories', { name: 'Evcil Hayvan' }));
    const other = clientFor(t, await newUser(t.db));

    expect((await other.put(`/api/categories/${id}`, { name: 'Kedi' })).status).toBe(404);
    expect((await other.delete(`/api/categories/${id}`)).status).toBe(404);
  });

  it('token olmadan 401 döner', async () => {
    expect((await t.request('GET', '/api/categories')).status).toBe(401);
  });
});

// Java CategoryServiceTest: eşzamanlı iki istek ön kontrolü birlikte geçerse unique kısıtı devreye girer, yanıt yine 422.
describe('kategori servisi: unique ihlali', () => {
  it('unique ihlali (23505) yinelenen ad hatasına çevrilir', () => {
    const e = new Error('failed query', { cause: Object.assign(new Error('duplicate key'), { code: '23505' }) });
    expect(() => duplicateNameOrRethrow(e)).toThrowError(new BusinessRuleError('Bu adda bir kategori zaten var'));
  });

  it('başka hatalar olduğu gibi fırlatılır', () => {
    const e = new Error('baska');
    expect(() => duplicateNameOrRethrow(e)).toThrow(e);
  });

  it('gerçek bir çakışma 422 döner', async () => {
    const t = await createTestContext();
    const api = clientFor(t, await newUser(t.db));
    const results = await Promise.all([
      api.post('/api/categories', { name: 'Yarış' }), api.post('/api/categories', { name: 'Yarış' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
  });
});
