import { SignJWT, jwtVerify } from 'jose';

const TTL_SECONDS = 7 * 24 * 60 * 60;

function key(secret: string): Uint8Array {
  const bytes = new TextEncoder().encode(secret);
  if (bytes.length < 32) {
    throw new Error('JWT_SECRET en az 32 bayt olmalı');
  }
  return bytes;
}

export async function signToken(secret: string, userId: number, username: string, now: Date) {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + TTL_SECONDS;
  const token = await new SignJWT({ username })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(key(secret));
  return { token, expiresAt: new Date(exp * 1000) };
}

/** Geçerliyse {userId, username}, değilse null. */
export async function verifyToken(secret: string, token: string) {
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ['HS256'] });
    const userId = Number(payload.sub);
    if (!Number.isSafeInteger(userId)) {
      return null;
    }
    return { userId, username: typeof payload.username === 'string' ? payload.username : '' };
  } catch {
    return null;
  }
}
