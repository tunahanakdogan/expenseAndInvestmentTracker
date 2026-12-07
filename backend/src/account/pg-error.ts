// PostgreSQL hata ayrıştırma: Drizzle sürücü hatasını `cause` zincirinde taşır (Java'daki getMostSpecificCause karşılığı).

export interface PgErrorInfo {
  code?: string;
  constraint?: string;
  /** Zincirdeki tüm iletiler, büyük harfe çevrilmiş (kısıt adı eşleşmesi için yedek). */
  text: string;
}

export function pgErrorInfo(error: unknown): PgErrorInfo {
  const info: PgErrorInfo = { text: '' };
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current instanceof Error; depth++) {
    const e = current as Error & { code?: unknown; constraint?: unknown };
    if (typeof e.code === 'string' && info.code === undefined && /^[0-9A-Z]{5}$/.test(e.code)) info.code = e.code;
    if (typeof e.constraint === 'string') info.constraint = e.constraint;
    info.text += ` ${e.message}`.toUpperCase();
    current = e.cause;
  }
  return info;
}

/** Benzersizlik kısıtı ihlali (23505). */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorInfo(error).code === '23505';
}
