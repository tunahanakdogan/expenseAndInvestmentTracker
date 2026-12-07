import { describe, expect, it } from 'vitest';
import { BusinessRuleError } from '../../src/common/errors.js';
import { dec } from '../../src/common/money.js';
import { calculate, type Trade } from '../../src/investment/position-calculator.js';

const trade = (type: 'BUY' | 'SELL', q: string, p: string, c: string, fx: string | null = null): Trade =>
  ({ type, quantity: dec(q), unitPrice: dec(p), commission: dec(c), fxRateTry: fx === null ? null : dec(fx) });
const buy = (q: string, p: string, c: string) => trade('BUY', q, p, c);
const sell = (q: string, p: string, c: string) => trade('SELL', q, p, c);
const buyFx = (q: string, p: string, c: string, fx: string) => trade('BUY', q, p, c, fx);
const sellFx = (q: string, p: string, c: string, fx: string) => trade('SELL', q, p, c, fx);

describe('PositionCalculator', () => {
  it('ağırlıklı ortalama komisyonu içerir', () => {
    const p = calculate([buy('10', '100', '5'), buy('10', '120', '7')], false);
    expect(p.quantity.toFixed()).toBe('20');
    expect(p.costBasis.toFixed()).toBe('2212');
    expect(p.averageCost.toFixed()).toBe('110.6');
    expect(p.realizedGain.toFixed()).toBe('0');
    expect(p.costBasisTry).toBeNull();
    expect(p.averageCostTry).toBeNull();
    expect(p.realizedGainTry).toBeNull();
  });

  it('satış ortalamayı değiştirmez, kârı gerçekleştirir', () => {
    const p = calculate([buy('10', '100', '5'), buy('10', '120', '7'), sell('5', '150', '3')], false);
    expect(p.quantity.toFixed()).toBe('15');
    expect(p.averageCost.toFixed()).toBe('110.6');
    expect(p.costBasis.toFixed()).toBe('1659');
    expect(p.realizedGain.toFixed()).toBe('194');
  });

  it('satıştan sonra yuvarlanmış ortalama aynen korunur', () => {
    const p = calculate([buy('3', '10', '1'), sell('1', '12', '0')], false);
    expect(p.averageCost.toFixed()).toBe('10.33333333');
    expect(p.quantity.toFixed()).toBe('2');
    expect(p.costBasis.toFixed()).toBe('20.66666666');
    expect(p.realizedGain.toFixed()).toBe('1.66666667');
  });

  it('eldekinden fazla satış reddedilir', () => {
    expect(() => calculate([buy('10', '100', '0'), sell('10.00000001', '100', '0')], false))
      .toThrow(new BusinessRuleError('Eldeki adetten fazla satılamaz'));
  });

  it('araya giren satış sonraki satışı karşılıksız bırakabilir', () => {
    expect(() => calculate([buy('10', '100', '0'), sell('5', '100', '0'), sell('10', '100', '0')], false))
      .toThrow(new BusinessRuleError('Eldeki adetten fazla satılamaz'));
  });

  it('kesirli adet 8 hane HALF_EVEN kullanır', () => {
    const p = calculate([buy('0.12345678', '150.25', '1')], false);
    expect(p.quantity.toFixed()).toBe('0.12345678');
    expect(p.costBasis.toFixed()).toBe('19.5493812'); // 19.549381195 -> HALF_EVEN
    expect(p.averageCost.toFixed()).toBe('158.3500007');
  });

  it('ABD hissesinde maliyet USD ve TL olarak izlenir', () => {
    const p = calculate([buyFx('2', '200', '1', '30'), buyFx('2', '250', '1', '34'), sellFx('1', '300', '2', '40')], true);
    expect(p.quantity.toFixed()).toBe('3');
    expect(p.costBasis.toFixed()).toBe('676.5');
    expect(p.averageCost.toFixed()).toBe('225.5');
    expect(p.realizedGain.toFixed()).toBe('72.5');
    expect(p.costBasisTry!.toFixed()).toBe('21798');
    expect(p.averageCostTry!.toFixed()).toBe('7266');
    expect(p.realizedGainTry!.toFixed()).toBe('4654');
  });

  it('tamamen satılan pozisyon ortalamayı sıfırlar, kârı korur', () => {
    const sold = calculate([buy('10', '100', '5'), sell('10', '110', '0')], false);
    expect(sold.quantity.toFixed()).toBe('0');
    expect(sold.costBasis.toFixed()).toBe('0');
    expect(sold.averageCost.toFixed()).toBe('0');
    expect(sold.realizedGain.toFixed()).toBe('95');

    const rebought = calculate([buy('10', '100', '5'), sell('10', '110', '0'), buy('2', '50', '0')], false);
    expect(rebought.quantity.toFixed()).toBe('2');
    expect(rebought.costBasis.toFixed()).toBe('100');
    expect(rebought.averageCost.toFixed()).toBe('50');
    expect(rebought.realizedGain.toFixed()).toBe('95');
  });

  it('işlem yoksa sıfır pozisyon', () => {
    const p = calculate([], true);
    for (const v of [p.quantity, p.costBasis, p.averageCost, p.realizedGain, p.costBasisTry, p.averageCostTry, p.realizedGainTry]) {
      expect(v!.toFixed()).toBe('0');
    }
  });
});
