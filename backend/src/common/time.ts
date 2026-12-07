/** Kullanıcı saat dilimi. "Bugün" ve dönem hesapları bu dilime göre yapılır. */
export const USER_ZONE = 'Europe/Istanbul';

/** Verilen anın İstanbul'daki takvim günü (YYYY-MM-DD). */
export function istanbulDate(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: USER_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(instant);
}
