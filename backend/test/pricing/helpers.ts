// Pricing testleri için sahte fetch ve fixture okuyucu.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Deps } from '../../src/app-env.js';

export function fixture(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../fixtures/pricing/${name}`, import.meta.url)), 'utf8');
}

export interface Call { url: string; init: RequestInit }

/** Her çağrıyı kaydeder; handler Response döner veya fırlatır (ağ hatası). */
export function fakeFetch(handler: (url: string, init: RequestInit, call: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = (async (input: any, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    return handler(url, init, calls.length);
  }) as typeof fetch;
  return Object.assign(fn, { calls });
}

export const ok = (body: string) => new Response(body, { status: 200 });
export const status = (code: number) => new Response('', { status: code });
export const networkError = () => { throw new TypeError('fetch failed'); };

/** Yalnız fetch/now kullanan sağlayıcılar için hafif Deps (DB gerekmez). */
export function depsWith(fetchFn: typeof fetch, over: { now?: () => Date; usStockApiKey?: string } = {}): Deps {
  return {
    db: undefined as never,
    config: { jwtSecret: '', initialUsername: '', initialPassword: '', usStockApiKey: over.usStockApiKey ?? '', cronSecret: '' },
    fetch: fetchFn,
    now: over.now ?? (() => new Date('2026-11-16T09:00:00Z')),
  };
}
