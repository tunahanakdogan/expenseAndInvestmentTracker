import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type * as schema from './schema.js';

/** Üretimde Neon (sunucusuz), test ve yerelde PGlite; ikisi de aynı Drizzle arayüzünü verir. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** `db.transaction(tx => …)` içindeki tx. Servisler hem Db hem Tx kabul edebilir. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;
