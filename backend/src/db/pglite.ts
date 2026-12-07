import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import * as schema from './schema.js';
import type { Db } from './db.js';

const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

/** Süreç içi PostgreSQL (testler ve yerel geliştirme). dataDir verilmezse bellekte. Migration'ları uygular. */
export async function pgliteDb(dataDir?: string): Promise<Db> {
  const db = drizzle({ client: new PGlite(dataDir), schema });
  await migrate(db, { migrationsFolder });
  return db as unknown as Db;
}
