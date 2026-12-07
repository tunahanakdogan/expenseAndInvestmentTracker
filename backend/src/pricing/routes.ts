import { Hono } from 'hono';
import type { AppEnv } from '../app-env.js';

// TODO(ajan): Java karşılığını taşı.
export const pricingRoutes = new Hono<AppEnv>();
