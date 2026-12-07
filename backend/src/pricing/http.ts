// Fiyat kaynaklarına giden HTTP çağrıları: User-Agent, sıkıştırmasız yanıt, zaman aşımı.
import type { Deps } from '../app-env.js';

const USER_AGENT = 'finans-takip/0.0.1';
const TIMEOUT_MS = 10_000;

/** Ağ hatası veya zaman aşımı: sağlayıcılar kalan sembolleri denemeyi bırakır. */
export class NetworkError extends Error {}

/** 4xx/5xx yanıt: yalnız o sembol atlanır. */
export class HttpStatusError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`);
  }
}

/**
 * Yanıt gövdesini metin olarak döner. URL (token içerebilir) hata mesajına girmez.
 * TCMB sıkıştırma istenince çözülemeyen gövde döndürdüğü için `Accept-Encoding: identity` gönderilir.
 * Gövde string verilirse Content-Length dolu gider (TEFAS chunked isteğe 500 döner).
 */
export async function fetchText(deps: Deps, url: string, init: { method?: string; json?: unknown } = {}): Promise<string> {
  const headers: Record<string, string> = { 'User-Agent': USER_AGENT, 'Accept-Encoding': 'identity' };
  let body: string | undefined;
  if (init.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.json);
  }
  let res: Response;
  try {
    res = await deps.fetch(url, {
      method: init.method ?? 'GET', headers, body, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.name : 'fetch');
  }
  if (!res.ok) {
    throw new HttpStatusError(res.status);
  }
  try {
    return await res.text();
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.name : 'body');
  }
}

/** Log için güvenli açıklama: yalnız sınıf adı (yığın ve URL yok). */
export function describe(e: unknown): string {
  return e instanceof HttpStatusError ? `HTTP ${e.status}` : e instanceof Error ? e.constructor.name : 'hata';
}
