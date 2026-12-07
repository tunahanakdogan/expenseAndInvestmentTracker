// Entegrasyon testleri için ortak altyapı (Java'daki @IntegrationTest, TestAuth, ExpenseTestSupport karşılığı).
// Her test dosyası kendi bellek içi PostgreSQL'ini (PGlite) açar; migration'lar uygulanır. Docker gerekmez.
import { randomUUID } from 'node:crypto';
import { createApp, type App } from '../src/app.js';
import type { Config, Deps } from '../src/app-env.js';
import { signToken } from '../src/auth/jwt.js';
import type { Db } from '../src/db/db.js';
import { pgliteDb } from '../src/db/pglite.js';
import { appUser } from '../src/db/schema.js';

export const USERNAME = 'tunahan';
export const PASSWORD = 'gizli-sifre';
export const JWT_SECRET = 'test-secret-test-secret-test-secret-123';

export interface TestContext {
  app: App;
  db: Db;
  deps: Deps;
  /** Giriş yapılmış ilk kullanıcının "Bearer …" başlığı (POST /api/auth/login ile alınır). */
  bearer(): Promise<string>;
  /** İsteği gönderir; json verilirse gövde ve Content-Type ayarlanır. */
  request(method: string, path: string, opts?: { auth?: string; json?: unknown; headers?: Record<string, string> }): Promise<Response>;
}

/**
 * Test uygulaması. fetch verilmezse dış HTTP çağrısı hata fırlatır (testler dış servise gitmez).
 * Testler arasında DB paylaşılır; çakışmamak için her test `newUser` ile kendi kullanıcısını açar.
 */
export async function createTestContext(overrides: Partial<Omit<Deps, 'db' | 'config'>> & { config?: Partial<Config> } = {}): Promise<TestContext> {
  const db = await pgliteDb();
  const deps: Deps = {
    db,
    config: {
      jwtSecret: JWT_SECRET,
      initialUsername: USERNAME,
      initialPassword: PASSWORD,
      usStockApiKey: '',
      cronSecret: '',
      ...overrides.config,
    },
    fetch: overrides.fetch ?? (async (input) => {
      throw new Error(`Testte dış çağrı yapılmamalı: ${String(input)}`);
    }),
    now: overrides.now ?? (() => new Date()),
  };
  const app = createApp(deps);

  const request: TestContext['request'] = (method, path, opts = {}) => {
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.auth) headers.Authorization = opts.auth;
    let bodyText: string | undefined;
    if (opts.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyText = typeof opts.json === 'string' ? opts.json : JSON.stringify(opts.json);
    }
    return Promise.resolve(app.request(path, { method, headers, body: bodyText }));
  };

  let cached: string | undefined;
  const bearer = async () => {
    if (!cached) {
      const res = await request('POST', '/api/auth/login', { json: { username: USERNAME, password: PASSWORD } });
      if (res.status !== 200) throw new Error(`Test girişi başarısız: ${res.status}`);
      cached = `Bearer ${((await res.json()) as { token: string }).token}`;
    }
    return cached;
  };

  return { app, db, deps, bearer, request };
}

/** Benzersiz adla bir kullanıcı ekler (giriş yapılamaz; yalnız veri sahibi olarak). */
export async function newUser(db: Db): Promise<number> {
  const [row] = await db.insert(appUser).values({ username: `test-${randomUUID()}`, passwordHash: 'x' }).returning({ id: appUser.id });
  return row!.id;
}

/** Verilen kullanıcının kimliğiyle "Bearer …" başlığı (JWT subject = kullanıcı id). */
export async function bearerFor(userId: number, username = 'test'): Promise<string> {
  const { token } = await signToken(JWT_SECRET, userId, username, new Date());
  return `Bearer ${token}`;
}

/** Yanıt gövdesini JSON olarak okur. */
export async function json<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T;
}
