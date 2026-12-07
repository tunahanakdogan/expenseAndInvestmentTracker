import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../app-env.js';
import { ASSET_TYPES } from '../common/asset-type.js';
import { BadRequestError } from '../common/errors.js';
import { body, idParam } from '../common/http.js';
import { istanbulDate } from '../common/time.js';
import { decimalString, isoDate, notBlank } from '../common/validation.js';
import { createAsset, deleteAsset, listAssets, renameAsset, type AssetRow } from './assets.js';
import { portfolio } from './portfolio.js';
import { addTransaction, deleteTransaction, listTransactions, transactionResponse } from './transactions.js';

function assetResponse(a: AssetRow) {
  return { id: a.id, type: a.type, symbol: a.symbol, name: a.name, currency: a.currency };
}

const createAssetRequest = z.object({
  type: z.enum(ASSET_TYPES),
  symbol: notBlank.pipe(z.string().max(30)),
  name: notBlank.pipe(z.string().max(100)),
});
const updateAssetRequest = z.object({ name: notBlank.pipe(z.string().max(100)) });

export const assetRoutes = new Hono<AppEnv>();

assetRoutes.get('/', async (c) => {
  const rows = await listAssets(c.get('deps').db, c.get('userId'));
  return c.json(rows.map(assetResponse));
});

assetRoutes.post('/', async (c) => {
  const r = await body(c, createAssetRequest);
  const row = await createAsset(c.get('deps').db, c.get('userId'), r.type, r.symbol, r.name);
  return c.json(assetResponse(row), 201);
});

// Yalnız ad değişir; tür ve sembol fiyat anahtarıdır, yanlış girilen varlık silinip yeniden açılır.
assetRoutes.put('/:id', async (c) => {
  const id = idParam(c);
  const r = await body(c, updateAssetRequest);
  return c.json(assetResponse(await renameAsset(c.get('deps').db, c.get('userId'), id, r.name)));
});

assetRoutes.delete('/:id', async (c) => {
  await deleteAsset(c.get('deps').db, c.get('userId'), idParam(c));
  return c.body(null, 204);
});

/** @Digits(integer, fraction) karşılığı: sondaki sıfırlar sayılmaz. */
function digits(integer: number, fraction: number) {
  return (v: string) => {
    const [i = '', f = ''] = v.replace(/^-/, '').split('.');
    return i.replace(/^0+(?=\d)/, '').length <= integer && f.replace(/0+$/, '').length <= fraction;
  };
}
const positive = (v: string) => Number(v) > 0;

const longId = z.union([z.number().int(), z.string().regex(/^\d{1,15}$/)]).transform(Number);
const nullable = <T extends z.ZodType>(s: T) => z.union([z.null(), s]).optional().transform((v) => v ?? null);

const createTransactionRequest = z.object({
  assetId: longId,
  type: z.enum(['BUY', 'SELL']),
  tradeDate: isoDate,
  quantity: decimalString.refine(positive).refine(digits(11, 8)),
  unitPrice: decimalString.refine(positive).refine(digits(11, 8)),
  commission: nullable(decimalString.refine((v) => Number(v) >= 0).refine(digits(15, 4))),
  fxRateTry: nullable(decimalString.refine(positive).refine(digits(11, 8))),
});

export const transactionRoutes = new Hono<AppEnv>();

transactionRoutes.get('/', async (c) => {
  const raw = c.req.query('assetId');
  if (raw !== undefined && !/^\d{1,15}$/.test(raw)) {
    throw new BadRequestError(`Method parameter 'assetId': Failed to convert value`);
  }
  const rows = await listTransactions(c.get('deps').db, c.get('userId'), raw === undefined ? null : Number(raw));
  return c.json(rows.map(transactionResponse));
});

transactionRoutes.post('/', async (c) => {
  const r = await body(c, createTransactionRequest);
  const deps = c.get('deps');
  const row = await addTransaction(deps.db, c.get('userId'), istanbulDate(deps.now()), r);
  return c.json(transactionResponse(row), 201);
});

transactionRoutes.delete('/:id', async (c) => {
  await deleteTransaction(c.get('deps').db, c.get('userId'), idParam(c));
  return c.body(null, 204);
});

export const portfolioRoutes = new Hono<AppEnv>();

portfolioRoutes.get('/', async (c) => {
  const deps = c.get('deps');
  return c.json(await portfolio(deps.db, c.get('userId'), istanbulDate(deps.now())));
});
