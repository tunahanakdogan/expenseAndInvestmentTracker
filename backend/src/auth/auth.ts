import bcrypt from 'bcryptjs';
import { count, eq } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { AppEnv, Deps } from '../app-env.js';
import { appUser } from '../db/schema.js';
import { UnauthorizedError } from '../common/errors.js';
import { body } from '../common/http.js';
import { notBlank } from '../common/validation.js';
import { signToken, verifyToken } from './jwt.js';

/** Bu yollar JWT istemez; diğer her /api isteği Bearer token ister. */
const PUBLIC = new Set(['POST /api/auth/login', 'POST /api/pricing/scheduled-refresh']);

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (PUBLIC.has(`${c.req.method} ${c.req.path}`)) {
    return next();
  }
  const header = c.req.header('Authorization') ?? '';
  const match = /^Bearer (\S+)$/.exec(header);
  const claims = match?.[1] ? await verifyToken(c.get('deps').config.jwtSecret, match[1]) : null;
  if (!claims) {
    c.header('WWW-Authenticate', 'Bearer');
    throw new UnauthorizedError();
  }
  c.set('userId', claims.userId);
  c.set('username', claims.username);
  return next();
};

/** Tabloda hiç kullanıcı yoksa ve APP_USERNAME/APP_PASSWORD verilmişse ilk kullanıcıyı açar. */
async function ensureInitialUser({ db, config }: Deps) {
  const [row] = await db.select({ n: count() }).from(appUser);
  if ((row?.n ?? 0) > 0 || !config.initialUsername.trim() || !config.initialPassword.trim()) {
    return;
  }
  await db.insert(appUser)
    .values({ username: config.initialUsername, passwordHash: await bcrypt.hash(config.initialPassword, 10) })
    .onConflictDoNothing();
}

const loginRequest = z.object({ username: notBlank, password: notBlank });

export const authRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const { username, password } = await body(c, loginRequest);
    const deps = c.get('deps');
    await ensureInitialUser(deps);
    const [user] = await deps.db.select().from(appUser).where(eq(appUser.username, username));
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedError('Kullanıcı adı veya şifre hatalı');
    }
    const { token, expiresAt } = await signToken(deps.config.jwtSecret, user.id, user.username, deps.now());
    return c.json({ token, expiresAt: expiresAt.toISOString() });
  })
  .get('/me', (c) => c.json({ username: c.get('username') }));
