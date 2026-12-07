import { describe, expect, it } from 'vitest';
import { currencyFor, normalizeSymbol } from '../../src/investment/assets.js';

describe('Asset sembol/para birimi', () => {
  it('normalizeSymbol kırpar ve büyütür', () => {
    expect(normalizeSymbol(' thyao ')).toBe('THYAO');
  });

  it('normalizeSymbol Türkçe i kuralından etkilenmez', () => {
    expect(normalizeSymbol('isctr')).toBe('ISCTR');
  });

  it('currencyFor: ABD hissesi USD, diğerleri TRY', () => {
    expect(currencyFor('US_STOCK')).toBe('USD');
    expect(currencyFor('BIST_STOCK')).toBe('TRY');
    expect(currencyFor('FUND')).toBe('TRY');
    expect(currencyFor('CURRENCY')).toBe('TRY');
    expect(currencyFor('GOLD')).toBe('TRY');
  });
});
