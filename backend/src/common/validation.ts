import { z } from 'zod';

/** Ondalık tutar: API'de string (bugünkü sözleşme) ya da sayı kabul edilir, string'e çevrilir. */
export const decimalString = z
  .union([z.string(), z.number()])
  .transform((v) => (typeof v === 'number' ? String(v) : v.trim()))
  .refine((v) => /^-?\d+(\.\d+)?$/.test(v), 'Geçersiz sayı');

/** YYYY-MM-DD ve gerçek bir takvim günü. */
export const isoDate = z.string().refine((v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}, 'Geçersiz tarih');

/** Boş olmayan (yalnız boşluk değil) metin; jakarta @NotBlank karşılığı. */
export const notBlank = z.string().refine((v) => v.trim().length > 0, 'Boş olamaz');
