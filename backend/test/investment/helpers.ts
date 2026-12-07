// Yatırım API testlerinin ortak yardımcıları (Java'daki InvestmentApiTestBase karşılığı).
import { expect } from 'vitest';
import { bearerFor, createTestContext, json, newUser, type TestContext } from '../support.js';

export interface Api {
  ctx: TestContext;
  /** Yeni kullanıcı açar; dönen nesne o kullanıcı adına istek atar. */
  user(): Promise<User>;
}

export interface User {
  id: number;
  get(uri: string): Promise<Response>;
  post(uri: string, body: unknown): Promise<Response>;
  put(uri: string, body: unknown): Promise<Response>;
  delete(uri: string): Promise<Response>;
  postAsset(type: string, symbol: string, name: string): Promise<Response>;
  createAsset(type: string, symbol: string, name: string): Promise<number>;
  /** Null verilen alanlar gövdeye konmaz. */
  postTx(assetId: number, type: string, date: string, qty: string, price: string, commission: string | null, fx: string | null): Promise<Response>;
  tx(assetId: number, type: string, date: string, qty: string, price: string, commission: string | null, fx: string | null): Promise<number>;
}

export async function createApi(overrides: Parameters<typeof createTestContext>[0] = {}): Promise<Api> {
  const ctx = await createTestContext(overrides);
  return {
    ctx,
    async user() {
      const id = await newUser(ctx.db);
      const auth = await bearerFor(id);
      const u: User = {
        id,
        get: (uri) => ctx.request('GET', uri, { auth }),
        post: (uri, body) => ctx.request('POST', uri, { auth, json: body }),
        put: (uri, body) => ctx.request('PUT', uri, { auth, json: body }),
        delete: (uri) => ctx.request('DELETE', uri, { auth }),
        postAsset: (type, symbol, name) => u.post('/api/assets', { type, symbol, name }),
        async createAsset(type, symbol, name) {
          const res = await u.postAsset(type, symbol, name);
          expect(res.status).toBe(201);
          return (await json(res)).id;
        },
        postTx(assetId, type, date, qty, price, commission, fx) {
          const body: Record<string, unknown> = { assetId, type, tradeDate: date, quantity: qty, unitPrice: price };
          if (commission !== null) body.commission = commission;
          if (fx !== null) body.fxRateTry = fx;
          return u.post('/api/investments/transactions', body);
        },
        async tx(assetId, type, date, qty, price, commission, fx) {
          const res = await u.postTx(assetId, type, date, qty, price, commission, fx);
          expect(res.status).toBe(201);
          return (await json(res)).id;
        },
      };
      return u;
    },
  };
}

export async function expectRejected(res: Response, status: number, detail: string) {
  expect(res.status).toBe(status);
  expect((await json(res)).detail).toBe(detail);
}
