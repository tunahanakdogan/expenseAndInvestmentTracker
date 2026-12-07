import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';
import { body, idParam } from '../common/http.js';
import { accountRequest, createAccount, deleteAccount, listAccounts, updateAccount } from './service.js';

export const accountRoutes = new Hono<AppEnv>();

accountRoutes.get('/', async (c) => c.json(await listAccounts(c.get('deps').db, c.get('userId'))));

accountRoutes.post('/', async (c) => {
  const request = await body(c, accountRequest);
  return c.json(await createAccount(c.get('deps').db, c.get('userId'), request), 201);
});

accountRoutes.put('/:id', async (c) => {
  const id = idParam(c);
  const request = await body(c, accountRequest);
  return c.json(await updateAccount(c.get('deps').db, c.get('userId'), id, request));
});

accountRoutes.delete('/:id', async (c) => {
  await deleteAccount(c.get('deps').db, c.get('userId'), idParam(c));
  return c.body(null, 204);
});
