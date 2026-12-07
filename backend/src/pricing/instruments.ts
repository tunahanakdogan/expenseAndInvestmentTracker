// Yeni varlık eklerken yazdıkça öneri: hisse (Yahoo), fon (TEFAS), döviz (TCMB kurları), altın.
import type { Deps } from '../app-env.js';
import { exchangeRate } from '../db/schema.js';
import { matches, normalize } from './search-text.js';
import { searchFunds } from './tefas.js';
import { searchYahoo, type Instrument } from './yahoo.js';

export const MAX_RESULTS = 20;
const GOLD: Instrument = { type: 'GOLD', symbol: 'GRAM', name: 'Gram altın', exchange: '' };

/** ICU "ABD doları" verir; arayüzde "ABD Doları". */
function currencyName(code: string): string {
  try {
    const name = new Intl.DisplayNames(['tr'], { type: 'currency' }).of(code) ?? code;
    return name.split(' ').map((w) => (w ? w.charAt(0).toLocaleUpperCase('tr') + w.slice(1) : w)).join(' ');
  } catch {
    return code;
  }
}

async function currencies(deps: Deps, query: string): Promise<Instrument[]> {
  const code = normalize(query);
  const rows = await deps.db.selectDistinct({ currency: exchangeRate.currency }).from(exchangeRate);
  return rows.map((r) => r.currency).sort()
    .map((c): Instrument => ({ type: 'CURRENCY', symbol: c, name: currencyName(c), exchange: 'TCMB' }))
    .filter((i) => normalize(i.symbol).startsWith(code) || matches(i.name, query));
}

export async function searchInstruments(deps: Deps, rawQuery: string): Promise<Instrument[]> {
  const query = rawQuery.trim();
  if (query.length < 2) {
    return [];
  }
  const [stocks, funds, rates] = await Promise.all([
    searchYahoo(deps, query), searchFunds(deps, query), currencies(deps, query),
  ]);
  const all = [...stocks, ...funds, ...rates];
  if (matches('Gram altın gold', query)) {
    all.push(GOLD);
  }
  const code = normalize(query);
  // Kodu birebir eşleşenler önce; geri kalan sıra kaynak sırasıdır (stabil sıralama).
  return all
    .sort((a, b) => Number(normalize(a.symbol) !== code) - Number(normalize(b.symbol) !== code))
    .slice(0, MAX_RESULTS);
}
