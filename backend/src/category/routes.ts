import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';
import { body, idParam } from '../common/http.js';
import { categoryRequest, createCategory, deleteCategory, listCategories, renameCategory } from './service.js';

export const categoryRoutes = new Hono<AppEnv>();

categoryRoutes.get('/', async (c) => c.json(await listCategories(c.get('deps').db, c.get('userId'))));

categoryRoutes.post('/', async (c) => {
  const request = await body(c, categoryRequest);
  return c.json(await createCategory(c.get('deps').db, c.get('userId'), request), 201);
});

categoryRoutes.put('/:id', async (c) => {
  const id = idParam(c);
  const request = await body(c, categoryRequest);
  return c.json(await renameCategory(c.get('deps').db, c.get('userId'), id, request));
});

categoryRoutes.delete('/:id', async (c) => {
  await deleteCategory(c.get('deps').db, c.get('userId'), idParam(c));
  return c.body(null, 204);
});
