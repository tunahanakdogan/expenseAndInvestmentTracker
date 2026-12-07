// Vercel fonksiyonunun kullandığı uygulama: Neon veritabanı + ortam değişkenleri.
import { handle } from 'hono/vercel';
import { createApp } from './app.js';
import { configFromEnv } from './config.js';
import { neonDb } from './db/neon.js';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL tanımlı değil');
}

const app = createApp({
  db: neonDb(url),
  config: configFromEnv(),
  fetch: globalThis.fetch.bind(globalThis),
  now: () => new Date(),
});

/** Vercel'in Web standardı (Request → Response) işleyicisi. */
export const handler = handle(app);
