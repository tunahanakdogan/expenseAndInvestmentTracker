import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';

// TODO(ajan): Java karşılığını taşı.
export const accountRoutes = new Hono<AppEnv>();
