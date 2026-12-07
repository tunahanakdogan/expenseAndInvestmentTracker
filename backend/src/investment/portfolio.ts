// Portföy saklanmaz: her istekte işlemlerden hesaplanır, güncel fiyatla değerlenir.
// Hesaplar 8 haneli ara değerlerle yapılır; 4 (tutar) ve 2 (yüzde) haneye yalnız yanıta yazarken yuvarlanır.
import { ASSET_TYPES, type AssetType } from '../common/asset-type.js';
import { dec, HALF_EVEN, plain, type Decimal } from '../common/money.js';
import type { DbOrTx } from '../db/db.js';
import { latestPrice, rateToTry } from '../pricing/query.js';
import { listAssets } from './assets.js';
import { calculate } from './position-calculator.js';
import { chainOf, toTrade } from './transactions.js';

const HUNDRED = dec(100);

const amount = (v: Decimal | null): string | null => (v === null ? null : plain(v, 4));
const gain = (marketValue: Decimal | null, costBasis: Decimal): Decimal | null =>
  marketValue === null ? null : marketValue.minus(costBasis);

/** Maliyet 0 ise (pozisyon kapalı) yüzde tanımsız. */
function pct(g: Decimal | null, costBasis: Decimal): string | null {
  if (g === null || costBasis.isZero()) return null;
  return plain(g.mul(HUNDRED).div(costBasis), 2);
}

/** Toplamlar TRY; değeri hesaplanamayan varlık değer ve getiri toplamına katılmaz (missingPrices). */
export async function portfolio(db: DbOrTx, userId: number, today: string) {
  const userAssets = await listAssets(db, userId);
  // Kur yalnız ABD hissesi varsa ve istek başına bir kez sorulur.
  const usdTry = userAssets.some((a) => a.type === 'US_STOCK') ? await rateToTry(db, 'USD', today) : null;

  const items = [];
  let totalCost = dec(0);
  let valuedCost = dec(0);
  let totalValue = dec(0);
  let anyHeld = false;
  let anyHeldValued = false;
  let missingPrices = false;
  const valueByType = new Map<AssetType, Decimal>();

  for (const a of userAssets) {
    const usStock = a.type === 'US_STOCK';
    const pos = calculate((await chainOf(db, userId, a.id)).map(toTrade), usStock);
    const held = pos.quantity.gt(0);
    // Fiyat varlığın para biriminde değilse adetle çarpmak yanlış tutar üretir; "fiyat yok" sayılır.
    const found = await latestPrice(db, a.type as AssetType, a.symbol);
    const price = found && found.currency === a.currency ? found : null;

    const marketValue = !held ? dec(0) : price ? pos.quantity.mul(price.price) : null;
    const g = gain(marketValue, pos.costBasis);

    let marketValueTry: Decimal | null = null;
    if (usStock) {
      marketValueTry = !held ? dec(0) : marketValue === null || usdTry === null ? null : marketValue.mul(usdTry);
    }
    const gTry = usStock ? gain(marketValueTry, pos.costBasisTry!) : null;

    const costInTry = usStock ? pos.costBasisTry! : pos.costBasis;
    const valueInTry = usStock ? marketValueTry : marketValue;
    totalCost = totalCost.plus(costInTry);
    if (valueInTry !== null) {
      totalValue = totalValue.plus(valueInTry);
      valuedCost = valuedCost.plus(costInTry);
    }
    if (held) {
      anyHeld = true;
      if (valueInTry !== null) anyHeldValued = true;
      else missingPrices = true;
      if (valueInTry !== null && valueInTry.gt(0)) {
        valueByType.set(a.type as AssetType, (valueByType.get(a.type as AssetType) ?? dec(0)).plus(valueInTry));
      }
    }

    items.push({
      assetId: a.id,
      type: a.type,
      symbol: a.symbol,
      name: a.name,
      currency: a.currency,
      quantity: plain(pos.quantity, 8),
      averageCost: amount(pos.averageCost),
      costBasis: amount(pos.costBasis),
      currentPrice: price ? plain(price.price, 8) : null,
      priceDate: price ? price.date : null,
      marketValue: amount(marketValue),
      unrealizedGain: amount(g),
      unrealizedGainPct: pct(g, pos.costBasis),
      realizedGain: amount(pos.realizedGain),
      costBasisTry: amount(pos.costBasisTry),
      averageCostTry: amount(pos.averageCostTry),
      marketValueTry: amount(marketValueTry),
      unrealizedGainTry: amount(gTry),
      unrealizedGainPctTry: usStock ? pct(gTry, pos.costBasisTry!) : null,
      realizedGainTry: amount(pos.realizedGainTry),
    });
  }

  // Elde varlık varken hiçbiri değerlenemiyorsa "0" yanıltır; toplam değer bilinmiyor demektir.
  const valueKnown = !anyHeld || anyHeldValued;
  const totalGain = valueKnown ? totalValue.minus(valuedCost) : null;
  let allocatedTotal = dec(0);
  for (const v of valueByType.values()) allocatedTotal = allocatedTotal.plus(v);
  // Eşit değerlerde enum sırası korunur (kararlı sıralama).
  const allocation = ASSET_TYPES.filter((t) => valueByType.has(t))
    .map((t) => ({ type: t, value: valueByType.get(t)! }))
    .sort((x, y) => y.value.cmp(x.value))
    .map((e) => ({
      type: e.type,
      valueTry: amount(e.value),
      sharePct: plain(e.value.mul(HUNDRED).div(allocatedTotal).toDecimalPlaces(2, HALF_EVEN), 2),
    }));

  return {
    totalCostTry: amount(totalCost),
    totalMarketValueTry: valueKnown ? amount(totalValue) : null,
    totalUnrealizedGainTry: amount(totalGain),
    totalUnrealizedGainPctTry: totalGain === null ? null : pct(totalGain, valuedCost),
    missingPrices,
    assets: items,
    allocation,
  };
}
