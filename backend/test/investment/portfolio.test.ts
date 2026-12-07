import { beforeAll, describe, expect, it } from 'vitest';
import { exchangeRate, priceHistory } from '../../src/db/schema.js';
import { json } from '../support.js';
import { createApi, type Api, type User } from './helpers.js';

const PRICE_DATE = '2026-11-13';

describe('PortfolioController', () => {
  let api: Api;
  beforeAll(async () => {
    api = await createApi();
  });

  // Fiyat/kur tabloları kullanıcıdan bağımsızdır ve dosya içinde paylaşılır; çakışmayı önlemek için
  // her test kendine özgü sembol kullanır ve yalnız o sembolün fiyatını ekler. USD kuru (ABD hissesi) ve
  // döviz varlığı testleri ortak USD kurunu kullandığı için o satırlar tek yerde, sıralı eklenir.
  const price = (type: string, symbol: string, p: string, currency: string) =>
    api.ctx.db.insert(priceHistory).values({
      assetType: type, symbol, priceDate: PRICE_DATE, price: p, currency, source: 'TEST', fetchedAt: new Date(),
    });
  const portfolio = async (u: User) => {
    const res = await u.get('/api/portfolio');
    expect(res.status).toBe(200);
    return json(res);
  };

  async function seed(u: User, thyaoSymbol: string, aaplSymbol: string) {
    const thyao = await u.createAsset('BIST_STOCK', thyaoSymbol, 'Türk Hava Yolları');
    await u.tx(thyao, 'BUY', '2026-01-05', '10', '100', '5', null);
    await u.tx(thyao, 'BUY', '2026-01-12', '10', '120', '7', null);
    await u.tx(thyao, 'SELL', '2026-02-02', '5', '150', '3', null);
    const aapl = await u.createAsset('US_STOCK', aaplSymbol, 'Apple');
    await u.tx(aapl, 'BUY', '2026-01-05', '2', '200', '1', '30');
    await u.tx(aapl, 'BUY', '2026-01-12', '2', '250', '1', '34');
    await u.tx(aapl, 'SELL', '2026-02-02', '1', '300', '2', '40');
  }

  // Kur satırı tek bir testte (USD, PRICE_DATE) eklenir; sonraki testler kurun yokluğunu varsaymaz.
  // Kur gerektirmeyen ("kur yok") testler kur eklenmeden ÖNCE çalışacak şekilde dosyada öne alınmıştır.

  it('kur yokken ABD hissesi yalnız USD değerlenir', async () => {
    const u = await api.user();
    await seed(u, 'TH1', 'AP1');
    await price('BIST_STOCK', 'TH1', '130', 'TRY');
    await price('US_STOCK', 'AP1', '310', 'USD');

    const r = await portfolio(u);
    const aapl = r.assets[0];
    expect(aapl.marketValue).toBe('930.0000');
    expect(aapl.unrealizedGainPct).toBe('37.47');
    expect(aapl.costBasisTry).toBe('21798.0000');
    for (const f of ['marketValueTry', 'unrealizedGainTry', 'unrealizedGainPctTry']) expect(aapl[f]).toBeNull();
    expect(r.totalMarketValueTry).toBe('1950.0000');
    expect(r.totalUnrealizedGainTry).toBe('291.0000');
    expect(r.totalUnrealizedGainPctTry).toBe('17.54');
    expect(r.missingPrices).toBe(true);
  });

  it('hiç fiyat yokken toplam değerler null', async () => {
    const u = await api.user();
    await seed(u, 'TH2', 'AP2');

    const r = await portfolio(u);
    expect(r.totalCostTry).toBe('23457.0000');
    expect(r.totalMarketValueTry).toBeNull();
    expect(r.totalUnrealizedGainTry).toBeNull();
    expect(r.totalUnrealizedGainPctTry).toBeNull();
    expect(r.missingPrices).toBe(true);
    expect(r.allocation).toEqual([]);
  });

  it('boş portföy sıfır toplam döner', async () => {
    const r = await portfolio(await api.user());
    expect(r.assets).toHaveLength(0);
    expect(r.totalCostTry).toBe('0.0000');
    expect(r.totalMarketValueTry).toBe('0.0000');
    expect(r.totalUnrealizedGainTry).toBe('0.0000');
    expect(r.totalUnrealizedGainPctTry).toBeNull();
    expect(r.missingPrices).toBe(false);
  });

  it('tamamen satılmış varlık sıfırlarla listelenir', async () => {
    const u = await api.user();
    const aft = await u.createAsset('FUND', 'AFT', 'Ak Portföy Yeni Teknolojiler');
    await u.tx(aft, 'BUY', '2026-01-05', '10', '100', '5', null);
    await u.tx(aft, 'SELL', '2026-02-02', '10', '110', '0', null);

    const r = await portfolio(u);
    const a = r.assets[0];
    expect(a.quantity).toBe('0.00000000');
    expect(a.averageCost).toBe('0.0000');
    expect(a.costBasis).toBe('0.0000');
    expect(a.marketValue).toBe('0.0000');
    expect(a.unrealizedGain).toBe('0.0000');
    expect(a.unrealizedGainPct).toBeNull();
    expect(a.realizedGain).toBe('95.0000');
    expect(r.missingPrices).toBe(false);
    expect(r.totalMarketValueTry).toBe('0.0000');
  });

  it('işlemi olmayan varlık listelenir', async () => {
    const u = await api.user();
    await u.createAsset('BIST_STOCK', 'THYAO', 'Türk Hava Yolları');
    const r = await portfolio(u);
    expect(r.assets).toHaveLength(1);
    expect(r.assets[0].quantity).toBe('0.00000000');
    expect(r.missingPrices).toBe(false);
  });

  it('farklı para biriminde fiyat "fiyat yok" sayılır', async () => {
    const u = await api.user();
    const thyao = await u.createAsset('BIST_STOCK', 'TH3', 'Türk Hava Yolları');
    await u.tx(thyao, 'BUY', '2026-01-05', '10', '100', '0', null);
    // TRY varlığa USD fiyat: adetle çarpılırsa anlamsız bir TL değeri çıkar.
    await price('BIST_STOCK', 'TH3', '3', 'USD');

    const r = await portfolio(u);
    const a = r.assets[0];
    expect(a.costBasis).toBe('1000.0000');
    for (const f of ['currentPrice', 'priceDate', 'marketValue', 'unrealizedGain', 'unrealizedGainPct']) expect(a[f]).toBeNull();
    expect(r.totalMarketValueTry).toBeNull();
    expect(r.missingPrices).toBe(true);
  });

  it('portföy kullanıcıya özeldir', async () => {
    await seed(await api.user(), 'TH4', 'AP4');
    expect((await portfolio(await api.user())).assets).toHaveLength(0);
  });

  it('fiyat ve kurla pozisyonlar ve TL toplamları hesaplanır; dağılım değere göre azalan', async () => {
    const u = await api.user();
    await seed(u, 'THYAO', 'AAPL');
    await price('BIST_STOCK', 'THYAO', '130', 'TRY');
    await price('US_STOCK', 'AAPL', '310', 'USD');
    await api.ctx.db.insert(exchangeRate).values({ currency: 'USD', rateDate: PRICE_DATE, rateTry: '41', source: 'TEST', fetchedAt: new Date() });

    const r = await portfolio(u);

    const t = r.assets[1];
    expect(t).toMatchObject({
      symbol: 'THYAO', quantity: '15.00000000', averageCost: '110.6000', costBasis: '1659.0000',
      currentPrice: '130.00000000', priceDate: '2026-11-13', marketValue: '1950.0000',
      unrealizedGain: '291.0000', unrealizedGainPct: '17.54', realizedGain: '194.0000',
      costBasisTry: null, averageCostTry: null, marketValueTry: null, unrealizedGainTry: null,
      unrealizedGainPctTry: null, realizedGainTry: null,
    });

    expect(r.assets[0]).toMatchObject({
      symbol: 'AAPL', currency: 'USD', quantity: '3.00000000', averageCost: '225.5000', costBasis: '676.5000',
      currentPrice: '310.00000000', marketValue: '930.0000', unrealizedGain: '253.5000', unrealizedGainPct: '37.47',
      realizedGain: '72.5000', costBasisTry: '21798.0000', averageCostTry: '7266.0000',
      marketValueTry: '38130.0000', unrealizedGainTry: '16332.0000', unrealizedGainPctTry: '74.92',
      realizedGainTry: '4654.0000',
    });

    expect(r).toMatchObject({
      totalCostTry: '23457.0000', totalMarketValueTry: '40080.0000', totalUnrealizedGainTry: '16623.0000',
      totalUnrealizedGainPctTry: '70.87', missingPrices: false,
    });
    // 38130 / 40080 = %95,13; 1950 / 40080 = %4,87
    expect(r.allocation).toEqual([
      { type: 'US_STOCK', valueTry: '38130.0000', sharePct: '95.13' },
      { type: 'BIST_STOCK', valueTry: '1950.0000', sharePct: '4.87' },
    ]);
  });

  it('fiyatı olmayan varlık değersiz listelenir, toplama ve dağılıma girmez', async () => {
    const u = await api.user();
    await seed(u, 'TH5', 'AAPL'); // AAPL fiyatı ve USD kuru önceki testte eklendi
    const r = await portfolio(u);

    expect(r.assets[1]).toMatchObject({ quantity: '15.00000000', costBasis: '1659.0000', realizedGain: '194.0000' });
    for (const f of ['currentPrice', 'priceDate', 'marketValue', 'unrealizedGain', 'unrealizedGainPct']) expect(r.assets[1][f]).toBeNull();
    expect(r).toMatchObject({
      totalCostTry: '23457.0000', totalMarketValueTry: '38130.0000', totalUnrealizedGainTry: '16332.0000',
      totalUnrealizedGainPctTry: '74.92', missingPrices: true,
    });
    expect(r.allocation).toEqual([{ type: 'US_STOCK', valueTry: '38130.0000', sharePct: '100.00' }]);
  });

  it('döviz varlığı kurla değerlenir', async () => {
    const u = await api.user();
    const usd = await u.createAsset('CURRENCY', 'USD', 'Dolar');
    await u.tx(usd, 'BUY', '2026-01-05', '1000', '34.5', '0', null);

    const a = (await portfolio(u)).assets[0]; // son kur: 41 (önceki testte eklendi)
    expect(a).toMatchObject({
      currency: 'TRY', costBasis: '34500.0000', averageCost: '34.5000', marketValue: '41000.0000',
      unrealizedGain: '6500.0000', unrealizedGainPct: '18.84', costBasisTry: null,
    });
    expect((await portfolio(u)).totalMarketValueTry).toBe('41000.0000');
  });
});

