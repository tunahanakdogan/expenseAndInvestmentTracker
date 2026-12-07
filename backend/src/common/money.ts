import { Decimal as DecimalBase } from 'decimal.js';

/**
 * Para hesapları için Decimal (Java'daki BigDecimal karşılığı). Varsayılan yuvarlama HALF_EVEN.
 * Kural: tutar, fiyat, kur ve adet asla JS number ile hesaplanmaz; DB'den string gelir, Decimal'e çevrilir,
 * API'ye string olarak (toFixed ile, üstel gösterim olmadan) çıkar.
 */
export const Decimal = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_EVEN, toExpNeg: -40, toExpPos: 40 });
export type Decimal = InstanceType<typeof Decimal>;

export const HALF_EVEN = DecimalBase.ROUND_HALF_EVEN;
export const ROUND_DOWN = DecimalBase.ROUND_DOWN;

export type DecimalValue = string | number | Decimal;

export function dec(value: DecimalValue): Decimal {
  return new Decimal(value);
}

/** Sabit ölçekli düz metin: plain(dec('10.005'), 2) → "10.00". Ölçek verilmezse gereksiz sıfırsız. */
export function plain(value: Decimal, scale?: number): string {
  return scale === undefined ? value.toFixed() : value.toFixed(scale, HALF_EVEN);
}

const ISO_CURRENCY = /^[A-Z]{3}$/;

/** Tutar + para birimi; Java'daki common.Money. */
export class Money {
  readonly amount: Decimal;

  constructor(amount: DecimalValue, readonly currency: string) {
    if (amount === null || amount === undefined) {
      throw new TypeError('amount');
    }
    if (typeof currency !== 'string' || !ISO_CURRENCY.test(currency)) {
      throw new RangeError(`Geçersiz para birimi: ${currency}`);
    }
    this.amount = new Decimal(amount);
  }

  add(other: Money): Money {
    if (other.currency !== this.currency) {
      throw new RangeError(`Farklı para birimleri toplanamaz: ${this.currency}, ${other.currency}`);
    }
    return new Money(this.amount.plus(other.amount), this.currency);
  }

  /** Gösterim/kayıt için 2 hane. */
  rounded(): Money {
    return new Money(this.amount.toDecimalPlaces(2, HALF_EVEN), this.currency);
  }

  equals(other: Money): boolean {
    return this.currency === other.currency && this.amount.eq(other.amount);
  }
}
