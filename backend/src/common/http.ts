import type { Context } from 'hono';
import type { z } from 'zod';
import { BadRequestError } from './errors.js';

/** JSON gövdeyi zod şemasıyla doğrular; bozuk JSON veya kural ihlali → 400. */
export async function body<T extends z.ZodType>(c: Context, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    throw new BadRequestError('Failed to read request');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new BadRequestError();
  }
  return result.data;
}

/** Yol parametresini pozitif tam sayı olarak okur; değilse 400 (Spring'deki Long path değişkeni gibi). */
export function idParam(c: Context, name = 'id'): number {
  const value = c.req.param(name);
  if (value === undefined || !/^\d{1,15}$/.test(value)) {
    throw new BadRequestError(`Method parameter '${name}': Failed to convert value`);
  }
  return Number(value);
}
