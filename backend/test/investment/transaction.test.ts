import { beforeAll, describe, expect, it } from 'vitest';
import { istanbulDate } from '../../src/common/time.js';
import { json } from '../support.js';
import { createApi, expectRejected, type Api, type User } from './helpers.js';

const TX = '/api/investments/transactions';

describe('InvestmentTransactionController', () => {
  let api: Api;
  beforeAll(async () => {
    api = await createApi();
  });

  const thyao = (u: User) => u.createAsset('BIST_STOCK', 'THYAO', 'Türk Hava Yolları');
  const count = async (res: Response) => (await json(res)).length as number;

  it('alış 201 döner, sabit ölçekli string alanlar', async () => {
    const u = await api.user();
    const res = await u.postTx(await thyao(u), 'BUY', '2026-01-10', '10', '100', '5', null);
    expect(res.status).toBe(201);
    expect(await json(res)).toMatchObject({
      quantity: '10.00000000', unitPrice: '100.00000000', commission: '5.0000', currency: 'TRY',
      fxRateTry: null, tradeDate: '2026-01-10', type: 'BUY',
    });
  });

  it('komisyon verilmezse 0', async () => {
    const u = await api.user();
    const res = await u.postTx(await thyao(u), 'BUY', '2026-01-10', '10', '100', null, null);
    expect(res.status).toBe(201);
    expect((await json(res)).commission).toBe('0.0000');
  });

  it('kesirli adet aynen saklanır', async () => {
    const u = await api.user();
    const id = await thyao(u);
    const res = await u.postTx(id, 'BUY', '2026-01-10', '0.12345678', '150.25', '1', null);
    expect(res.status).toBe(201);
    expect((await json(res)).quantity).toBe('0.12345678');
    expect((await json(await u.get(`${TX}?assetId=${id}`)))[0].quantity).toBe('0.12345678');
  });

  it('eldekinden fazla satış 422', async () => {
    const u = await api.user();
    const id = await thyao(u);
    await u.tx(id, 'BUY', '2026-01-10', '10', '100', null, null);
    await expectRejected(await u.postTx(id, 'SELL', '2026-01-11', '10.5', '100', null, null), 422, 'Eldeki adetten fazla satılamaz');
  });

  it('hiç pozisyon yokken satış 422', async () => {
    const u = await api.user();
    await expectRejected(await u.postTx(await thyao(u), 'SELL', '2026-01-11', '1', '100', null, null), 422, 'Eldeki adetten fazla satılamaz');
  });

  it('geriye tarihli satış sonraki satışı bozuyorsa 422 ve kayıt eklenmez', async () => {
    const u = await api.user();
    const id = await thyao(u);
    await u.tx(id, 'BUY', '2026-01-10', '10', '100', null, null);
    await u.tx(id, 'SELL', '2026-02-10', '10', '110', null, null);
    await expectRejected(await u.postTx(id, 'SELL', '2026-01-20', '5', '105', null, null), 422, 'Eldeki adetten fazla satılamaz');
    expect(await count(await u.get(`${TX}?assetId=${id}`))).toBe(2);
  });

  it('geriye tarihli alış kabul edilir', async () => {
    const u = await api.user();
    const id = await thyao(u);
    await u.tx(id, 'BUY', '2026-02-01', '5', '100', null, null);
    await u.tx(id, 'BUY', '2026-01-01', '5', '90', null, null);
  });

  it('aynı gün alıştan sonra satış kabul edilir', async () => {
    const u = await api.user();
    const id = await thyao(u);
    await u.tx(id, 'BUY', '2026-01-10', '10', '100', null, null);
    await u.tx(id, 'SELL', '2026-01-10', '10', '101', null, null);
  });

  it('sonraki satışın ihtiyaç duyduğu alışı silmek 422', async () => {
    const u = await api.user();
    const id = await thyao(u);
    const buy = await u.tx(id, 'BUY', '2026-01-10', '10', '100', null, null);
    const sell = await u.tx(id, 'SELL', '2026-02-10', '10', '110', null, null);

    await expectRejected(await u.delete(`${TX}/${buy}`), 422, 'Bu işlem silinirse eldeki adet eksiye düşer');
    expect(await count(await u.get(`${TX}?assetId=${id}`))).toBe(2);

    expect((await u.delete(`${TX}/${sell}`)).status).toBe(204);
    expect((await u.delete(`${TX}/${buy}`)).status).toBe(204);
    expect(await count(await u.get(`${TX}?assetId=${id}`))).toBe(0);
  });

  it('ABD hissesinde de alış silme zinciri korunur', async () => {
    const u = await api.user();
    const aapl = await u.createAsset('US_STOCK', 'AAPL', 'Apple');
    const buy = await u.tx(aapl, 'BUY', '2026-01-10', '2', '200', '1', '30');
    const sell = await u.tx(aapl, 'SELL', '2026-02-10', '2', '250', '1', '34');
    await expectRejected(await u.delete(`${TX}/${buy}`), 422, 'Bu işlem silinirse eldeki adet eksiye düşer');
    expect((await u.delete(`${TX}/${sell}`)).status).toBe(204);
    expect((await u.delete(`${TX}/${buy}`)).status).toBe(204);
  });

  it('ABD hissesi zincirinde geriye tarihli satış 422', async () => {
    const u = await api.user();
    const aapl = await u.createAsset('US_STOCK', 'AAPL', 'Apple');
    await u.tx(aapl, 'BUY', '2026-01-10', '2', '200', '1', '30');
    await u.tx(aapl, 'SELL', '2026-02-10', '2', '250', '1', '34');
    await expectRejected(await u.postTx(aapl, 'SELL', '2026-01-20', '1', '220', '1', '32'), 422, 'Eldeki adetten fazla satılamaz');
    expect(await count(await u.get(`${TX}?assetId=${aapl}`))).toBe(2);
  });

  it('aynı günkü yeni alış, aynı günkü mevcut satıştan sonra işlenir', async () => {
    const u = await api.user();
    const id = await thyao(u);
    await u.tx(id, 'BUY', '2026-01-10', '10', '100', null, null);
    await u.tx(id, 'SELL', '2026-02-10', '10', '110', null, null);
    await u.tx(id, 'BUY', '2026-02-10', '5', '50', null, null);

    // Satış önce işlenir: pozisyon kapanır, ortalama yeni alıştan kurulur (alış önce olsaydı 83,33 olurdu).
    const a = (await json(await u.get('/api/portfolio'))).assets[0];
    expect(a.quantity).toBe('5.00000000');
    expect(a.averageCost).toBe('50.0000');
    expect(a.realizedGain).toBe('100.0000');
  });

  it('İstanbul bugünü kabul edilir', async () => {
    const u = await api.user();
    await u.tx(await thyao(u), 'BUY', istanbulDate(new Date()), '1', '100', null, null);
  });

  it('ABD hissesinde kur zorunlu', async () => {
    const u = await api.user();
    const aapl = await u.createAsset('US_STOCK', 'AAPL', 'Apple');
    await expectRejected(await u.postTx(aapl, 'BUY', '2026-01-10', '2', '200', '1', null), 422, 'ABD hissesi işleminde USD/TRY kuru zorunlu');
    const res = await u.postTx(aapl, 'BUY', '2026-01-10', '2', '200', '1', '34.1234');
    expect(res.status).toBe(201);
    expect(await json(res)).toMatchObject({ fxRateTry: '34.12340000', currency: 'USD' });
  });

  it('ABD dışı varlıkta kur yok sayılır', async () => {
    const u = await api.user();
    const res = await u.postTx(await thyao(u), 'BUY', '2026-01-10', '10', '100', null, '34');
    expect(res.status).toBe(201);
    expect((await json(res)).fxRateTry).toBeNull();
  });

  it('geçersiz sayılar 400', async () => {
    const u = await api.user();
    const id = await thyao(u);
    expect((await u.postTx(id, 'BUY', '2026-01-10', '0', '100', null, null)).status).toBe(400);
    expect((await u.postTx(id, 'BUY', '2026-01-10', '-1', '100', null, null)).status).toBe(400);
    expect((await u.postTx(id, 'BUY', '2026-01-10', '1.123456789', '100', null, null)).status).toBe(400);
    expect((await u.postTx(id, 'BUY', '2026-01-10', '1', '0', null, null)).status).toBe(400);
    expect((await u.postTx(id, 'BUY', '2026-01-10', '1', '100', '-1', null)).status).toBe(400);
  });

  it('gelecek tarih 422', async () => {
    const u = await api.user();
    await expectRejected(await u.postTx(await thyao(u), 'BUY', '2999-01-01', '1', '100', null, null), 422, 'İşlem tarihi gelecekte olamaz');
  });

  it('liste en yeni üstte ve varlığa göre süzülür', async () => {
    const u = await api.user();
    const t = await thyao(u);
    const garan = await u.createAsset('BIST_STOCK', 'GARAN', 'Garanti');
    await u.tx(t, 'BUY', '2026-01-10', '10', '100', null, null);
    await u.tx(t, 'BUY', '2026-03-01', '5', '120', null, null);
    await u.tx(garan, 'BUY', '2026-02-01', '1', '50', null, null);

    const filtered = await u.get(`${TX}?assetId=${t}`);
    expect(filtered.status).toBe(200);
    const rows = await json(filtered);
    expect(rows).toHaveLength(2);
    expect(rows[0].tradeDate).toBe('2026-03-01');
    expect(await count(await u.get(TX))).toBe(3);
  });

  it('başkasının verisi 404', async () => {
    const a = await api.user();
    const b = await api.user();
    const t = await thyao(a);
    const tx = await a.tx(t, 'BUY', '2026-01-10', '10', '100', null, null);
    await expectRejected(await b.postTx(t, 'BUY', '2026-01-10', '1', '100', null, null), 404, 'Varlık bulunamadı');
    await expectRejected(await b.delete(`${TX}/${tx}`), 404, 'İşlem bulunamadı');
    expect((await b.get(`${TX}?assetId=${t}`)).status).toBe(404);
  });
});

// Java'daki InvestmentTransactionConcurrencyTest karşılığı. PGlite tek bağlantılı olduğundan sorgular
// zaten sıraya girer; gerçek satır kilidi yarışı burada sınanamaz. Yine de paralel isteklerin
// tutarlı sonuç verdiği (fazla satış olmadığı) doğrulanır; kilit kodu transaction içinde FOR UPDATE ile durur.
describe('InvestmentTransaction eşzamanlılık', () => {
  it('paralel iki satış fazla satış yapamaz', async () => {
    const api = await createApi();
    const u = await api.user();
    for (let round = 0; round < 8; round++) {
      const asset = await u.createAsset('BIST_STOCK', `R${round}`, `Tur ${round}`);
      await u.tx(asset, 'BUY', '2026-01-10', '10', '100', null, null);

      const results = await Promise.all([1, 2].map(() => u.postTx(asset, 'SELL', '2026-01-11', '6', '100', null, null)));
      expect(results.map((r) => r.status).sort(), `tur ${round}`).toEqual([201, 422]);
      expect(await json(await u.get(`${TX}?assetId=${asset}`))).toHaveLength(2);
    }
  });
});
