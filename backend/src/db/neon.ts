import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import * as schema from './schema.js';
import type { Db } from './db.js';

/** Neon'a WebSocket havuzu (etkileşimli transaction destekler). Fonksiyon örneği başına bir havuz. */
export function neonDb(connectionString: string): Db {
  return drizzle({ client: new Pool({ connectionString, max: 3 }), schema }) as unknown as Db;
}
