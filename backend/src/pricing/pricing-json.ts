// Sağlayıcı yanıtları için ortak yardımcılar (Java'daki PricingJson).
import { dec, type Decimal } from '../common/money.js';

const MAX_EXCLUSIVE = dec('1e11'); // NUMERIC(19,8) kolonuna sığmayan değerler geçersiz
const MIN = dec('1e-8'); // 8 haneye yuvarlanınca 0 olacak kadar küçükler geçersiz

/** Geçersiz JSON'da SyntaxError fırlatır. */
export function parseJson(text: string): any {
  return JSON.parse(text);
}

/**
 * Yalnızca sayı ve [1e-8, 1e11) aralığındaysa değer; null, metin, 0, negatif, sonsuz/aşırı büyük
 * veya küçük değerler null döner.
 */
export function positive(value: unknown): Decimal | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const d = dec(String(value));
  return d.lte(0) || d.lt(MIN) || d.gte(MAX_EXCLUSIVE) ? null : d;
}
