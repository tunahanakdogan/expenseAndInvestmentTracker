// Portföy saklanmaz; eldeki adet ve ağırlıklı ortalama maliyet işlemlerden hesaplanır (docs/domain.md).
// Ortalama yalnız alışta değişir; satış adedi azaltır ve kâr/zararı gerçekleştirir.
import { BusinessRuleError } from '../common/errors.js';
import { dec, HALF_EVEN, type Decimal } from '../common/money.js';

/** Ara hesap ölçeği; API'ye yazarken 4 haneye yuvarlanır. */
const SCALE = 8;

export type TransactionType = 'BUY' | 'SELL';

export interface Trade {
  type: TransactionType;
  quantity: Decimal;
  unitPrice: Decimal;
  commission: Decimal;
  /** Yalnız trackTry iken okunur (ABD hissesi). */
  fxRateTry: Decimal | null;
}

/** trackTry false ise son üç alan null. */
export interface Position {
  quantity: Decimal;
  costBasis: Decimal;
  averageCost: Decimal;
  realizedGain: Decimal;
  costBasisTry: Decimal | null;
  averageCostTry: Decimal | null;
  realizedGainTry: Decimal | null;
}

const scaled = (v: Decimal): Decimal => v.toDecimalPlaces(SCALE, HALF_EVEN);
const divide = (a: Decimal, b: Decimal): Decimal => scaled(a.div(b));

/** trades işlem tarihi, sonra id sırasında gelmelidir. */
export function calculate(trades: Trade[], trackTry: boolean): Position {
  let qty = scaled(dec(0));
  let cost = qty, avg = qty, realized = qty;
  let costTry = qty, avgTry = qty, realizedTry = qty;

  for (const t of trades) {
    const q = t.quantity;
    const gross = q.mul(t.unitPrice);
    if (t.type === 'BUY') {
      const total = gross.plus(t.commission);
      qty = scaled(qty.plus(q));
      cost = scaled(cost.plus(total));
      avg = divide(cost, qty);
      if (trackTry) {
        costTry = scaled(costTry.plus(total.mul(t.fxRateTry!)));
        avgTry = divide(costTry, qty);
      }
    } else {
      if (q.gt(qty)) {
        throw new BusinessRuleError('Eldeki adetten fazla satılamaz');
      }
      const net = gross.minus(t.commission);
      realized = scaled(realized.plus(net).minus(avg.mul(q)));
      if (trackTry) {
        realizedTry = scaled(realizedTry.plus(net.mul(t.fxRateTry!)).minus(avgTry.mul(q)));
      }
      qty = scaled(qty.minus(q));
      if (qty.isZero()) {
        cost = costTry = avg = avgTry = scaled(dec(0));
      } else {
        cost = scaled(avg.mul(qty));
        costTry = scaled(avgTry.mul(qty));
      }
    }
  }
  return trackTry
    ? { quantity: qty, costBasis: cost, averageCost: avg, realizedGain: realized, costBasisTry: costTry, averageCostTry: avgTry, realizedGainTry: realizedTry }
    : { quantity: qty, costBasis: cost, averageCost: avg, realizedGain: realized, costBasisTry: null, averageCostTry: null, realizedGainTry: null };
}
