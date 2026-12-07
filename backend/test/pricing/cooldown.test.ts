// RefreshCooldownTest + PriceRefreshControllerTest karşılığı. Bekleme durumu DB'den türetilir.
import { describe, expect, it } from 'vitest';
import { asset, priceHistory } from '../../src/db/schema.js';
import { bearerFor, createTestContext, json, newUser } from '../support.js';
import { fakeFetch, fixture, ok } from './helpers.js';

const T0 = new Date('2026-11-16T09:00:00Z');

async function setup(clock: { t: Date }, fetchFn = fakeFetch(() => ok(fixture('tcmb-today.xml')))) {
  const ctx = await createTestContext({ fetch: fetchFn, now: () => clock.t });
  // Giriş sabit saatle imzalanırdı (süresi dolmuş sayılır); jetonu gerçek saatle üret.
  return { ...ctx, auth: await bearerFor(await newUser(ctx.db)), fetchFn };
}

describe('POST /api/pricing/refresh', () => {
  it('kur ve fiyat sayılarını döner', async () => {
    const f = fakeFetch((url) => {
      if (url.includes('tcmb')) return ok(fixture('tcmb-today.xml'));
      if (url.includes('chart/THYAO.IS')) return ok(fixture('yahoo-thyao.json'));
      return ok('{}');
    });
    const clock = { t: T0 };
    const { request, auth, db } = await setup(clock, f);
    const userId = await newUser(db);
    await db.insert(asset).values([
      { userId, type: 'BIST_STOCK', symbol: 'THYAO', name: 'THY', currency: 'TRY' },
      { userId, type: 'BIST_STOCK', symbol: 'ASELS', name: 'Aselsan', currency: 'TRY' },
    ]);
    const res = await request('POST', '/api/pricing/refresh', { auth });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.updatedPrices).toBe(1);
    expect(body.updatedRates).toBeGreaterThan(1);
    expect(body.failed).toEqual(['BIST_STOCK:ASELS']);
  });

  it('bekleme içinde 429 ProblemDetail ve Retry-After', async () => {
    const clock = { t: T0 };
    const { request, auth, db } = await setup(clock);
    await db.insert(priceHistory).values({
      assetType: 'BIST_STOCK', symbol: 'X', priceDate: '2026-11-16', price: '1', currency: 'TRY', source: 'T',
      fetchedAt: new Date(T0.getTime() - 18_000),
    });
    const res = await request('POST', '/api/pricing/refresh', { auth });
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(res.headers.get('Content-Type')).toContain('application/problem+json');
    const body = await json(res);
    expect(body.status).toBe(429);
    expect(body.detail).toBe('Biraz bekleyip tekrar dene');
  });

  it('59 sn sonra reddedilir (Retry-After 1), 60 sn sonra kabul edilir', async () => {
    const clock = { t: T0 };
    const { request, auth, fetchFn } = await setup(clock);
    expect((await request('POST', '/api/pricing/refresh', { auth })).status).toBe(200); // kurlar yazılır
    const calls = fetchFn.calls.length;

    clock.t = new Date(T0.getTime() + 59_000);
    const denied = await request('POST', '/api/pricing/refresh', { auth });
    expect(denied.status).toBe(429);
    expect(denied.headers.get('Retry-After')).toBe('1');
    expect(fetchFn.calls.length).toBe(calls); // reddedilen istek sağlayıcıya gitmez

    clock.t = new Date(T0.getTime() + 60_000);
    expect((await request('POST', '/api/pricing/refresh', { auth })).status).toBe(200);
  });

  it('reddedilen istek pencereyi yeniden başlatmaz', async () => {
    const clock = { t: T0 };
    const { request, auth } = await setup(clock);
    await request('POST', '/api/pricing/refresh', { auth });
    clock.t = new Date(T0.getTime() + 30_000);
    expect((await request('POST', '/api/pricing/refresh', { auth })).status).toBe(429);
    clock.t = new Date(T0.getTime() + 60_000);
    expect((await request('POST', '/api/pricing/refresh', { auth })).status).toBe(200);
  });

  it('token olmadan 401', async () => {
    const { request } = await createTestContext();
    expect((await request('POST', '/api/pricing/refresh')).status).toBe(401);
  });
});

describe('POST /api/pricing/scheduled-refresh', () => {
  const ctx = (secret: string) => createTestContext({
    fetch: fakeFetch(() => ok(fixture('tcmb-today.xml'))), config: { cronSecret: secret },
  });

  it('doğru sırla JWT olmadan çalışır ve özet döner', async () => {
    const { request } = await ctx('gizli-cron');
    const res = await request('POST', '/api/pricing/scheduled-refresh', { headers: { 'X-Cron-Secret': 'gizli-cron' } });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.updatedRates).toBeGreaterThan(1);
    expect(body.updatedPrices).toBe(0);
    expect(body.failed).toEqual([]);
  });

  it('bekleme süresi uygulanmaz', async () => {
    const { request } = await ctx('gizli-cron');
    const headers = { 'X-Cron-Secret': 'gizli-cron' };
    expect((await request('POST', '/api/pricing/scheduled-refresh', { headers })).status).toBe(200);
    expect((await request('POST', '/api/pricing/scheduled-refresh', { headers })).status).toBe(200);
  });

  it('yanlış sır 401', async () => {
    const { request } = await ctx('gizli-cron');
    const res = await request('POST', '/api/pricing/scheduled-refresh', { headers: { 'X-Cron-Secret': 'yanlis' } });
    expect(res.status).toBe(401);
  });

  it('sır başlığı eksikse 401', async () => {
    const { request } = await ctx('gizli-cron');
    expect((await request('POST', '/api/pricing/scheduled-refresh')).status).toBe(401);
  });

  it('yapılandırılmış sır boşsa boş başlık bile 401', async () => {
    const { request } = await ctx('');
    expect((await request('POST', '/api/pricing/scheduled-refresh', { headers: { 'X-Cron-Secret': '' } })).status).toBe(401);
    expect((await request('POST', '/api/pricing/scheduled-refresh')).status).toBe(401);
  });

  it('veri yazmadan reddeder', async () => {
    const f = fakeFetch(() => ok(fixture('tcmb-today.xml')));
    const { request } = await createTestContext({ fetch: f, config: { cronSecret: 'gizli-cron' } });
    await request('POST', '/api/pricing/scheduled-refresh', { headers: { 'X-Cron-Secret': 'x' } });
    expect(f.calls).toHaveLength(0);
  });
});
