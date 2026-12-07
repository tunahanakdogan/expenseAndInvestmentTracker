// TCMB günlük kurları; değer olarak ForexSelling ÷ Unit kullanılır (1 birim kaç TL).
import { XMLParser } from 'fast-xml-parser';
import type { Deps } from '../app-env.js';
import { dec, HALF_EVEN, type Decimal } from '../common/money.js';
import { describe, fetchText } from './http.js';

const URL = 'https://www.tcmb.gov.tr/kurlar/today.xml';
export const TCMB_SOURCE = 'TCMB';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  processEntities: false,
  isArray: (name) => name === 'Currency',
});

function positiveNumber(value: unknown): Decimal | null {
  if (typeof value !== 'string' || !/^\s*\d+(\.\d+)?\s*$/.test(value)) {
    return null;
  }
  const d = dec(value.trim());
  return d.gt(0) ? d : null;
}

export function parseTcmb(xml: string): Map<string, Decimal> {
  // DOCTYPE (XXE / entity patlatma) reddedilir.
  if (/<!DOCTYPE/i.test(xml)) {
    throw new Error('DOCTYPE desteklenmiyor');
  }
  const rates = new Map<string, Decimal>();
  const currencies: any[] = parser.parse(xml)?.Tarih_Date?.Currency ?? [];
  for (const c of currencies) {
    const code = c?.['@_Kod'];
    const selling = positiveNumber(c?.ForexSelling);
    const unit = positiveNumber(c?.Unit);
    if (typeof code !== 'string' || !code.trim() || !selling || !unit) {
      continue;
    }
    rates.set(code, selling.div(unit).toDecimalPlaces(8, HALF_EVEN));
  }
  if (rates.size === 0) {
    console.warn('TCMB yanıtında kullanılabilir kur yok');
  }
  return rates;
}

/** Hata halinde boş harita döner (loglanır). */
export async function fetchTcmbRates(deps: Deps): Promise<Map<string, Decimal>> {
  try {
    return parseTcmb(await fetchText(deps, URL));
  } catch (e) {
    console.warn(`TCMB kurları alınamadı: ${describe(e)}`);
    return new Map();
  }
}
