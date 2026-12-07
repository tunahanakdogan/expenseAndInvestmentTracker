import { describe, expect, it } from 'vitest';
import { exchangeRate } from '../../src/db/schema.js';
import { createTestContext, json } from '../support.js';
import { fakeFetch, fixture, ok } from './helpers.js';

describe('GET /api/pricing/rate (PricingControllerTest)', () => {
  it('kuru string olarak döner (en yakın önceki gün)', async () => {
    const { db, request, bearer } = await createTestContext();
    await db.insert(exchangeRate).values({ currency: 'USD', rateDate: '2026-11-14', rateTry: '34.12340000', source: 'TEST', fetchedAt: new Date() });
    const res = await request('GET', '/api/pricing/rate?currency=USD&date=2026-11-16', { auth: await bearer() });
    expect(res.status).toBe(200);
    expect(await json(res)).toEqual({ currency: 'USD', date: '2026-11-14', rateTry: '34.12340000' });
  });

  it('kur yoksa 404 ProblemDetail', async () => {
    const { request, bearer } = await createTestContext();
    const res = await request('GET', '/api/pricing/rate?currency=EUR&date=2026-11-16', { auth: await bearer() });
    expect(res.status).toBe(404);
    expect((await json(res)).detail).toBe('EUR için 16.11.2026 veya öncesine ait kur bulunamadı');
  });

  it('parametre eksik veya tarih bozuksa 400', async () => {
    const { request, bearer } = await createTestContext();
    const auth = await bearer();
    expect((await request('GET', '/api/pricing/rate?date=2026-11-16', { auth })).status).toBe(400);
    expect((await request('GET', '/api/pricing/rate?currency=USD', { auth })).status).toBe(400);
    expect((await request('GET', '/api/pricing/rate?currency=USD&date=16.11.2026', { auth })).status).toBe(400);
  });

  it('token olmadan 401', async () => {
    const { request } = await createTestContext();
    expect((await request('GET', '/api/pricing/rate?currency=USD&date=2026-11-16')).status).toBe(401);
  });
});

describe('GET /api/pricing/instruments (InstrumentControllerTest)', () => {
  it('eşleşen varlıkları döner', async () => {
    const f = fakeFetch((url) => {
      if (url.includes('finance/search')) return ok(fixture('yahoo-search.json'));
      return ok('{"resultList":[]}');
    });
    const { request, bearer } = await createTestContext({ fetch: f });
    const res = await request('GET', '/api/pricing/instruments?q=' + encodeURIComponent('türk hava'), { auth: await bearer() });
    expect(res.status).toBe(200);
    const body = await json<{ symbol: string }[]>(res);
    expect(body[0]).toEqual({ type: 'BIST_STOCK', symbol: 'THYAO', name: 'Türk Hava Yollari Anonim Ortakligi', exchange: 'IST' });
  });

  it('q yoksa veya kısaysa boş liste', async () => {
    const { request, bearer } = await createTestContext();
    const auth = await bearer();
    expect(await json(await request('GET', '/api/pricing/instruments', { auth }))).toEqual([]);
    expect(await json(await request('GET', '/api/pricing/instruments?q=a', { auth }))).toEqual([]);
  });

  it('token olmadan 401', async () => {
    const { request } = await createTestContext();
    expect((await request('GET', '/api/pricing/instruments?q=thy')).status).toBe(401);
  });
});
