// Vercel derlemesinde çalışır: DATABASE_URL'deki Neon veritabanına bekleyen migration'ları uygular.
import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';
import { fileURLToPath } from 'node:url';

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error('DATABASE_URL tanımlı değil');
}
const pool = new Pool({ connectionString: url });
await migrate(drizzle({ client: pool }), {
  migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)),
});
await pool.end();
console.log('Migration\'lar uygulandı');
