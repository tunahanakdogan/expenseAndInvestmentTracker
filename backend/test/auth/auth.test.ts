import { beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, json, USERNAME, type TestContext } from '../support.js';

describe('auth', () => {
  let t: TestContext;
  beforeAll(async () => {
    t = await createTestContext();
  });

  const login = (username: string, password: string) =>
    t.request('POST', '/api/auth/login', { json: { username, password } });

  it('geçerli girişte dönen token korunan ucu açar', async () => {
    const res = await t.request('GET', '/api/auth/me', { auth: await t.bearer() });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ username: USERNAME });
  });

  it('giriş yanıtı token ve 7 gün sonrası expiresAt döner', async () => {
    const res = await login(USERNAME, 'gizli-sifre');
    const body = await json(res);
    expect(typeof body.token).toBe('string');
    const days = (new Date(body.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('yanlış şifre 401 ProblemDetail döner', async () => {
    const res = await login(USERNAME, 'yanlis');
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    expect((await json(res)).detail).toBe('Kullanıcı adı veya şifre hatalı');
  });

  it('bilinmeyen kullanıcı 401 döner', async () => {
    expect((await login('baskasi', 'x')).status).toBe(401);
  });

  it('boş alanlar 400 döner', async () => {
    expect((await login('', '')).status).toBe(400);
    expect((await login('  ', 'x')).status).toBe(400);
  });

  it('bozuk JSON 400 döner', async () => {
    expect((await t.request('POST', '/api/auth/login', { json: '{bozuk' })).status).toBe(400);
  });

  it('token olmadan korunan uç 401 döner', async () => {
    expect((await t.request('GET', '/api/auth/me')).status).toBe(401);
  });

  it('sahte token 401 döner', async () => {
    expect((await t.request('GET', '/api/auth/me', { auth: 'Bearer abc.def.ghi' })).status).toBe(401);
  });

  it('bilinmeyen /api yolu giriş yapılmışsa 404 döner', async () => {
    expect((await t.request('GET', '/api/yok', { auth: await t.bearer() })).status).toBe(404);
  });
});
