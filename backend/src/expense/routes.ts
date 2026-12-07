import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';
import { BadRequestError } from '../common/errors.js';
import { body, idParam } from '../common/http.js';
import {
  createExpense, deleteExpense, expenseRequest, getExpense, listByPeriod, parsePeriod, paymentAmountRequest, updatePayment,
} from './service.js';

export const expenseRoutes = new Hono<AppEnv>();

expenseRoutes.post('/', async (c) => {
  const request = await body(c, expenseRequest);
  return c.json(await createExpense(c.get('deps').db, c.get('userId'), request), 201);
});

/** Dönemin ödemeleri (period: "YYYY-MM"); harcama tarihine göre değil, ödeme ayına göre. */
expenseRoutes.get('/', async (c) => {
  const period = parsePeriod(c.req.query('period'));
  return c.json(await listByPeriod(c.get('deps').db, c.get('userId'), period));
});

expenseRoutes.get('/:id', async (c) => c.json(await getExpense(c.get('deps').db, c.get('userId'), idParam(c))));

expenseRoutes.put('/:id/payments/:installmentNo', async (c) => {
  const id = idParam(c);
  const no = c.req.param('installmentNo');
  if (!/^-?\d{1,9}$/.test(no)) throw new BadRequestError("Method parameter 'installmentNo': Failed to convert value");
  const request = await body(c, paymentAmountRequest);
  return c.json(await updatePayment(c.get('deps').db, c.get('userId'), id, Number(no), request.amount));
});

expenseRoutes.delete('/:id', async (c) => {
  await deleteExpense(c.get('deps').db, c.get('userId'), idParam(c));
  return c.body(null, 204);
});
