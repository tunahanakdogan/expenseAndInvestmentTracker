import { beforeAll, describe, expect, it } from 'vitest';
import { json } from '../support.js';
import { createApi, expectRejected, type Api } from './helpers.js';

describe('AssetController', () => {
  let api: Api;
  beforeAll(async () => {
    api = await createApi();
  });

  it('oluştururken sembolü normalleştirir ve para birimini belirler', async () => {
    const u = await api.user();
    const bist = await u.postAsset('BIST_STOCK', ' thyao ', 'Türk Hava Yolları');
    expect(bist.status).toBe(201);
    expect(await json(bist)).toMatchObject({ symbol: 'THYAO', currency: 'TRY', name: 'Türk Hava Yolları' });

    const us = await u.postAsset('US_STOCK', 'aapl', 'Apple');
    expect(us.status).toBe(201);
    expect((await json(us)).currency).toBe('USD');

    const cur = await u.postAsset('CURRENCY', 'usd', 'Dolar');
    expect(cur.status).toBe(201);
    expect(await json(cur)).toMatchObject({ symbol: 'USD', currency: 'TRY' });

    expect((await u.postAsset('GOLD', 'gram', 'Gram altın')).status).toBe(201);
  });

  it('geçersiz sembolleri reddeder', async () => {
    const u = await api.user();
    await expectRejected(await u.postAsset('BIST_STOCK', 'THYAO.IS', 'x'), 422, 'BIST sembolüne .IS ekleme (ör. THYAO)');
    await expectRejected(await u.postAsset('GOLD', 'XAU', 'x'), 422, 'Altın için sembol GRAM olmalı');
    const cur = 'Döviz sembolü TRY dışında geçerli bir para birimi kodu olmalı (ör. USD)';
    await expectRejected(await u.postAsset('CURRENCY', 'TRY', 'x'), 422, cur);
    await expectRejected(await u.postAsset('CURRENCY', 'ABC', 'x'), 422, cur);
    await expectRejected(await u.postAsset('FUND', 'A-B', 'x'), 422, 'Sembol yalnız harf, rakam ve nokta içerebilir');
  });

  it('aynı varlık ikinci kez 422', async () => {
    const u = await api.user();
    await u.createAsset('BIST_STOCK', 'THYAO', 'THY');
    await expectRejected(await u.postAsset('BIST_STOCK', 'thyao', 'THY 2'), 422, 'Bu varlık zaten kayıtlı');
  });

  it('eşzamanlı aynı varlık ekleme: biri 201, diğeri 422 (500 değil)', async () => {
    const u = await api.user();
    const results = await Promise.all([1, 2, 3].map(() => u.postAsset('FUND', 'AFT', 'Fon')));
    expect(results.map((r) => r.status).sort()).toEqual([201, 422, 422]);
  });

  it('boş ad veya bilinmeyen tür 400', async () => {
    const u = await api.user();
    expect((await u.postAsset('BIST_STOCK', 'THYAO', '')).status).toBe(400);
    expect((await u.postAsset('CRYPTO', 'BTC', 'Bitcoin')).status).toBe(400);
  });

  it('yalnız kendi varlıklarını ada göre sıralı listeler', async () => {
    const a = await api.user();
    const b = await api.user();
    await a.createAsset('BIST_STOCK', 'ZZZ', 'Zeta');
    await a.createAsset('BIST_STOCK', 'AAA', 'Alfa');
    await b.createAsset('BIST_STOCK', 'BBB', 'Beta');
    const list = await json(await a.get('/api/assets'));
    expect(list).toHaveLength(2);
    expect(list[0].name).toBe('Alfa');
  });

  it('Türkçe sıralama kullanır', async () => {
    const u = await api.user();
    await u.createAsset('BIST_STOCK', 'SISE', 'Şişecam');
    await u.createAsset('BIST_STOCK', 'ZOREN', 'Zorlu');
    await u.createAsset('BIST_STOCK', 'ASELS', 'Aselsan');
    await u.createAsset('BIST_STOCK', 'CIMSA', 'Çimsa');
    const list = await json(await u.get('/api/assets'));
    expect(list.map((a: { name: string }) => a.name)).toEqual(['Aselsan', 'Çimsa', 'Şişecam', 'Zorlu']);
  });

  it('yeniden adlandırma yalnız adı değiştirir', async () => {
    const u = await api.user();
    const id = await u.createAsset('BIST_STOCK', 'THYAO', 'Türk Hava Yolları');
    const res = await u.put(`/api/assets/${id}`, { name: 'THY' });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ name: 'THY', symbol: 'THYAO' });
  });

  it('başkasının varlığı 404', async () => {
    const a = await api.user();
    const b = await api.user();
    const id = await a.createAsset('BIST_STOCK', 'THYAO', 'THY');
    await expectRejected(await b.put(`/api/assets/${id}`, { name: 'Benim' }), 404, 'Varlık bulunamadı');
    await expectRejected(await b.delete(`/api/assets/${id}`), 404, 'Varlık bulunamadı');
  });

  it('silme varlığı kaldırır', async () => {
    const u = await api.user();
    const id = await u.createAsset('BIST_STOCK', 'THYAO', 'THY');
    expect((await u.delete(`/api/assets/${id}`)).status).toBe(204);
    expect(await json(await u.get('/api/assets'))).toHaveLength(0);
  });

  it('işlemi olan varlık silinemez (422)', async () => {
    const u = await api.user();
    const id = await u.createAsset('BIST_STOCK', 'THYAO', 'THY');
    await u.tx(id, 'BUY', '2026-01-10', '1', '100', null, null);
    await expectRejected(await u.delete(`/api/assets/${id}`), 422, 'İşlemi olan varlık silinemez');
  });

  it('token olmadan 401', async () => {
    expect((await api.ctx.request('GET', '/api/assets')).status).toBe(401);
  });
});
