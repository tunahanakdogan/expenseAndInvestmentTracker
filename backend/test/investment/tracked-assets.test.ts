import { beforeAll, describe, expect, it } from 'vitest';
import { asset } from '../../src/db/schema.js';
import { trackedAssets } from '../../src/investment/tracked-assets.js';
import { createApi, type Api } from './helpers.js';

describe('trackedAssets', () => {
  let api: Api;
  beforeAll(async () => {
    api = await createApi();
  });

  it('fiyatlanan her varlık bir kez görünür; döviz hariç', async () => {
    const { db } = api.ctx;
    const a = await api.user();
    const b = await api.user();
    await db.insert(asset).values([
      { userId: a.id, type: 'BIST_STOCK', symbol: 'THYAO', name: 'Türk Hava Yolları', currency: 'TRY' },
      { userId: b.id, type: 'BIST_STOCK', symbol: 'THYAO', name: 'THY', currency: 'TRY' },
      { userId: a.id, type: 'US_STOCK', symbol: 'AAPL', name: 'Apple', currency: 'USD' },
      { userId: a.id, type: 'GOLD', symbol: 'GRAM', name: 'Gram altın', currency: 'TRY' },
      { userId: a.id, type: 'CURRENCY', symbol: 'USD', name: 'Dolar', currency: 'TRY' },
    ]);
    const tracked = await trackedAssets(db);
    const key = (t: { type: string; symbol: string }) => `${t.type}:${t.symbol}`;
    const keys = tracked.map(key);
    // Test DB'si dosya içinde paylaşılır; yalnız bu testin eklediklerine bakılır.
    for (const k of ['BIST_STOCK:THYAO', 'US_STOCK:AAPL', 'GOLD:GRAM']) {
      expect(keys.filter((x) => x === k)).toHaveLength(1);
    }
    expect(keys).not.toContain('CURRENCY:USD');
  });
});
