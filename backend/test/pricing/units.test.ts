import { describe, expect, it } from 'vitest';
import { positive } from '../../src/pricing/pricing-json.js';
import { matches, normalize } from '../../src/pricing/search-text.js';

describe('positive (PricingJsonTest)', () => {
  it('normal pozitif sayıları kabul eder', () => {
    expect(positive(312.5)?.toFixed()).toBe('312.5');
  });

  it('sıfır, negatif ve sayı olmayanları reddeder', () => {
    expect(positive(0)).toBeNull();
    expect(positive(-1)).toBeNull();
    expect(positive('12')).toBeNull();
    expect(positive(null)).toBeNull();
    expect(positive(undefined)).toBeNull();
  });

  it('NUMBER(19,8) sütununa sığmayan değerleri reddeder', () => {
    expect(positive(1e11)).toBeNull();
    expect(positive(99999999999.5)).not.toBeNull();
  });

  it('aşırı büyük ve küçük üsleri patlamadan reddeder', () => {
    expect(positive(JSON.parse('1e999999999'))).toBeNull();
    expect(positive(JSON.parse('1e-999999999'))).toBeNull();
    expect(positive(1e-9)).toBeNull();
  });
});

describe('SearchText', () => {
  it('büyük/küçük harf ve Türkçe karakterleri yok sayar', () => {
    expect(normalize('ATA PORTFÖY')).toBe(normalize('ata portfoy'));
    expect(normalize('İŞ PORTFÖY')).toBe('is portfoy');
    expect(normalize('Türk Hava Yolları')).toBe('turk hava yollari');
    expect(normalize('  ÇİMSA  ')).toBe('cimsa');
  });

  it('her kelime bir kelimenin başıyla eşleşirse true', () => {
    expect(matches('Türk Hava Yolları Anonim', 'hava türk')).toBe(true);
    expect(matches('Türk Hava Yolları Anonim', 'pegasus')).toBe(false);
  });
});
