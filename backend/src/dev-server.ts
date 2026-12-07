// Yerel geliştirme: http://localhost:8080 (frontend proxy'si buraya yönlendirir).
// Veritabanı: DATABASE_URL varsa Neon, yoksa backend/.pglite klasöründe kalıcı yerel PostgreSQL (PGlite).
import { serve } from '@hono/node-server';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { configFromEnv } from './config.js';
import { neonDb } from './db/neon.js';
import { pgliteDb } from './db/pglite.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const db = process.env.DATABASE_URL
  ? neonDb(process.env.DATABASE_URL)
  : await pgliteDb(fileURLToPath(new URL('../.pglite', import.meta.url)));

const app = createApp({ db, config: configFromEnv(), fetch: globalThis.fetch.bind(globalThis), now: () => new Date() });
serve({ fetch: app.fetch, port: 8080 }, (info) => console.log(`API: http://localhost:${info.port}`));
