import { describe, expect, it } from 'vitest';
import { dec, Money, plain } from '../../src/common/money.js';

describe('Money', () => {
  it('boş tutar ve para birimini reddeder', () => {
    expect(() => new Money(null as never, 'TRY')).toThrow(TypeError);
    expect(() => new Money('1', null as never)).toThrow(RangeError);
  });

  it('ISO olmayan para birimini reddeder', () => {
    expect(() => new Money('1', 'XYZ1')).toThrow(RangeError);
    expect(() => new Money('1', 'try')).toThrow(RangeError);
  });

  it('2 haneye HALF_EVEN yuvarlar', () => {
    expect(plain(new Money('10.005', 'TRY').rounded().amount, 2)).toBe('10.00');
    expect(plain(new Money('10.015', 'TRY').rounded().amount, 2)).toBe('10.02');
  });

  it('aynı para birimini toplar', () => {
    expect(new Money('10.10', 'USD').add(new Money('0.05', 'USD')).equals(new Money('10.15', 'USD'))).toBe(true);
  });

  it('farklı para birimlerini toplamaz', () => {
    expect(() => new Money('1', 'TRY').add(new Money('1', 'USD'))).toThrow(RangeError);
  });

  it('düz metin üstel gösterim kullanmaz', () => {
    expect(plain(dec('1E+3'))).toBe('1000');
    expect(plain(dec('1234.56'), 4)).toBe('1234.5600');
    expect(plain(dec('0.00000001'))).toBe('0.00000001');
  });
});
