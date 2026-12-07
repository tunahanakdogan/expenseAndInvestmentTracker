// Dönem kuralı (D-001) ve taksit bölme; bkz. docs/domain.md "Harcamalar ve taksitler".
import { BusinessRuleError } from '../common/errors.js';
import { Decimal, HALF_EVEN, ROUND_DOWN, type DecimalValue } from '../common/money.js';

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function format(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

/** Ay ekler; 'YYYY-MM' → 'YYYY-MM'. */
function plusMonths(period: string, months: number): string {
  const index = Number(period.slice(0, 4)) * 12 + (Number(period.slice(5, 7)) - 1) + months;
  return format(Math.floor(index / 12), (index % 12) + 1);
}

/**
 * İlk ödemenin dönemi. Nakit/banka (statementDay == null): harcama ayı.
 * Kredi kartı: harcama günü, o ayın etkin kesim gününden (kesim günü, ay kısaysa ayın son günü)
 * sonraysa bir sonraki ekstreye girer. expenseDate: 'YYYY-MM-DD'.
 */
export function firstPeriod(expenseDate: string, statementDay: number | null): string {
  const year = Number(expenseDate.slice(0, 4));
  const month = Number(expenseDate.slice(5, 7));
  const day = Number(expenseDate.slice(8, 10));
  const current = format(year, month);
  if (statementDay === null) return current;
  const effectiveStatementDay = Math.min(statementDay, daysInMonth(year, month));
  return day <= effectiveStatementDay ? current : plusMonths(current, 1);
}

/** Taksit i (1'den başlar) → ilk dönem + (i − 1) ay. */
export function periods(expenseDate: string, statementDay: number | null, count: number): string[] {
  const first = firstPeriod(expenseDate, statementDay);
  return Array.from({ length: count }, (_, i) => plusMonths(first, i));
}

/**
 * Toplamı count taksite böler: taksit = toplam / N (2 hane, HALF_EVEN), kuruş farkı son taksitte.
 * Yukarı yuvarlama son taksiti sıfıra ya da eksiye düşürüyorsa taksit aşağı yuvarlanır; o zaman son taksit
 * en az diğerleri kadardır. Taksitlerin toplamı her zaman total'e eşittir. Taksit başına 1 kuruş bile
 * düşmüyorsa (toplam < 0.01 × N) reddedilir.
 */
export function split(totalValue: DecimalValue, count: number): Decimal[] {
  const total = new Decimal(totalValue);
  let part = total.div(count).toDecimalPlaces(2, HALF_EVEN);
  let last = total.minus(part.times(count - 1));
  if (last.lte(0)) {
    part = total.div(count).toDecimalPlaces(2, ROUND_DOWN);
    last = total.minus(part.times(count - 1));
  }
  if (part.lte(0)) {
    throw new BusinessRuleError('Tutar bu taksit sayısına bölünemeyecek kadar küçük');
  }
  return [...Array.from({ length: count - 1 }, () => part), last];
}
