import { describe, expect, it } from 'vitest';
import { BusinessRuleError } from '../../src/common/errors.js';
import { Decimal, HALF_EVEN } from '../../src/common/money.js';
import { firstPeriod, periods, split } from '../../src/expense/payment-plan.js';

const plains = (parts: Decimal[]) => parts.map((p) => p.toFixed());

describe('PaymentPlan dönem kuralı', () => {
  it('kart harcaması kesim gününde ya da öncesinde harcama ayına düşer', () => {
    expect(firstPeriod('2026-11-10', 15)).toBe('2026-11');
    expect(firstPeriod('2026-11-15', 15)).toBe('2026-11');
  });

  it('kesim gününden sonraki kart harcaması sonraki aya düşer', () => {
    expect(firstPeriod('2026-11-16', 15)).toBe('2026-12');
  });

  it('kesim günü kısa aylarda ayın son gününe indirilir', () => {
    expect(firstPeriod('2027-02-28', 31)).toBe('2027-02');
    expect(firstPeriod('2026-11-30', 31)).toBe('2026-11');
    expect(firstPeriod('2028-02-29', 28)).toBe('2028-03');
  });

  it('dönemler yıl sonunu aşar', () => {
    expect(firstPeriod('2026-12-20', 15)).toBe('2027-01');
    expect(periods('2026-11-10', 15, 3)).toEqual(['2026-11', '2026-12', '2027-01']);
  });

  it('domain.md örneği: kesim günü 10, 15 Kasım, 3 taksit', () => {
    expect(periods('2026-11-15', 10, 3)).toEqual(['2026-12', '2027-01', '2027-02']);
  });

  it('nakit ve banka harcaması harcama ayına düşer', () => {
    expect(firstPeriod('2026-11-30', null)).toBe('2026-11');
    expect(periods('2026-11-30', null, 1)).toEqual(['2026-11']);
  });
});

describe('PaymentPlan taksit bölme', () => {
  it('yuvarlama farkı son taksite biner', () => {
    expect(plains(split('100', 3))).toEqual(['33.33', '33.33', '33.34']);
    expect(plains(split('0.05', 2))).toEqual(['0.02', '0.03']);
    expect(plains(split('250.50', 1))).toEqual(['250.5']);
  });

  it('HALF_EVEN son taksiti eksiye düşürecekse aşağı yuvarlanır', () => {
    // 1.00 / 36 = 0.0278 → HALF_EVEN 0.03 → son taksit 1.00 − 1.05 < 0; DOWN 0.02 → son 0.30
    const parts = split('1.00', 36);
    expect(parts).toHaveLength(36);
    expect(plains(parts.slice(0, 35))).toEqual(Array(35).fill('0.02'));
    expect(parts[35]!.eq('0.30')).toBe(true);
    expect(plains(split('0.36', 36))).toEqual(Array(36).fill('0.01'));
  });

  it('taksit başına 1 kuruş düşmüyorsa reddeder', () => {
    expect(() => split('0.35', 36)).toThrowError(new BusinessRuleError('Tutar bu taksit sayısına bölünemeyecek kadar küçük'));
    expect(() => split('0.26', 36)).toThrow(BusinessRuleError);
    expect(() => split('0.01', 2)).toThrow(BusinessRuleError);
  });

  it('taksitler her zaman toplama eşittir (10 000 rastgele vaka)', () => {
    let seed = 20261115;
    const random = (n: number) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    for (let round = 0; round < 10_000; round++) {
      // Yarısı küçük tutarlar: ret sınırı (toplam < 0.01 × N) ve aşağı yuvarlama dalı da sınansın.
      const kurus = 1 + (round % 2 === 0 ? random(100_000_000) : random(1_000));
      const total = new Decimal(kurus).div(100);
      const count = 1 + random(36);
      const tooSmall = kurus < count;

      let parts: Decimal[];
      try {
        parts = split(total, count);
      } catch (e) {
        expect(e).toBeInstanceOf(BusinessRuleError);
        expect(tooSmall, `${total} / ${count} reddedilmemeliydi`).toBe(true);
        continue;
      }
      expect(tooSmall, `${total} / ${count} reddedilmeliydi`).toBe(false);
      expect(parts).toHaveLength(count);
      expect(parts.reduce((a, b) => a.plus(b), new Decimal(0)).eq(total)).toBe(true);
      parts.forEach((p, i) => {
        expect(p.gt(0), `${total} / ${count}, taksit ${i + 1}`).toBe(true);
        expect(p.decimalPlaces()).toBeLessThanOrEqual(2);
        if (i < count - 1) expect(p.eq(parts[0]!)).toBe(true);
      });
      // Yuvarlama gerekmiyorsa ya da HALF_EVEN geçerliyse ilk taksitler HALF_EVEN bölümdür.
      const halfEven = total.div(count).toDecimalPlaces(2, HALF_EVEN);
      if (total.minus(halfEven.times(count - 1)).gt(0)) expect(parts[0]!.eq(halfEven)).toBe(true);
    }
  });
});
