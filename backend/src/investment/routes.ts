import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';

// TODO(ajan): Java karşılığını taşı.
export const assetRoutes = new Hono<AppEnv>();
// TODO(ajan): Java karşılığını taşı.
export const transactionRoutes = new Hono<AppEnv>();
// TODO(ajan): Java karşılığını taşı.
export const portfolioRoutes = new Hono<AppEnv>();
