// Sağlayıcıları çalıştırır; biri patlayınca diğerleri sürer. İstisna dışarı çıkmaz.
import type { Deps } from '../app-env.js';
import type { AssetType } from '../common/asset-type.js';
import type { Decimal } from '../common/money.js';
import { trackedAssets } from '../investment/tracked-assets.js';
import { finnhubProvider } from './finnhub.js';
import { goldProvider } from './gold.js';
import type { PriceProvider } from './provider.js';
import { tefasPriceProvider } from './tefas.js';
import { fetchTcmbRates, TCMB_SOURCE } from './tcmb.js';
import { savePrice, saveRate } from './writer.js';
import { yahooPriceProvider } from './yahoo.js';

/** Kurun ardından fiyatlar bu sırayla çekilir. */
const PRICE_TYPES: AssetType[] = ['BIST_STOCK', 'US_STOCK', 'GOLD', 'FUND'];

/** failed: kur için "RATES", fiyat için "BIST_STOCK:THYAO". */
export interface RefreshResult {
  updatedPrices: number;
  updatedRates: number;
  failed: string[];
}

export interface RefreshSources {
  providers: PriceProvider[];
  fetchRates: () => Promise<Map<string, Decimal>>;
}

function defaultSources(deps: Deps): RefreshSources {
  return {
    providers: [yahooPriceProvider(deps), finnhubProvider(deps), goldProvider(deps), tefasPriceProvider(deps)],
    fetchRates: () => fetchTcmbRates(deps),
  };
}

const describe = (e: unknown) => (e instanceof Error ? `${e.constructor.name}: ${e.message}` : 'hata');

export async function refreshRates(deps: Deps, sources = defaultSources(deps)): Promise<RefreshResult> {
  try {
    const rates = await sources.fetchRates();
    if (rates.size === 0) {
      return { updatedPrices: 0, updatedRates: 0, failed: ['RATES'] };
    }
    let saved = 0;
    for (const [currency, rate] of rates) {
      try {
        await saveRate(deps, currency, rate, TCMB_SOURCE);
        saved++;
      } catch (e) {
        console.warn(`Kur yazılamadı: ${currency} (${describe(e)})`);
      }
    }
    return { updatedPrices: 0, updatedRates: saved, failed: saved === 0 ? ['RATES'] : [] };
  } catch (e) {
    console.warn(`Kur yenileme başarısız: ${describe(e)}`);
    return { updatedPrices: 0, updatedRates: 0, failed: ['RATES'] };
  }
}

async function fetchSafe(provider: PriceProvider, type: AssetType, symbols: string[]): Promise<Map<string, Decimal>> {
  try {
    return (await provider.fetchPrices(symbols)) ?? new Map();
  } catch (e) {
    console.warn(`${type} fiyat sağlayıcısı başarısız: ${describe(e)}`);
    return new Map();
  }
}

export async function refreshPrices(
  deps: Deps, types: ReadonlySet<AssetType>, sources = defaultSources(deps),
): Promise<RefreshResult> {
  const wanted = new Map<AssetType, Set<string>>();
  let tracked: { type: AssetType; symbol: string }[] = [];
  try {
    tracked = await trackedAssets(deps.db);
  } catch (e) {
    console.warn(`Takip edilen varlıklar okunamadı: ${describe(e)}`);
  }
  for (const asset of tracked) {
    if (!asset?.type || !asset.symbol?.trim()) {
      console.warn('Geçersiz takip kaydı atlandı');
      continue;
    }
    if (asset.type !== 'CURRENCY' && types.has(asset.type)) {
      (wanted.get(asset.type) ?? wanted.set(asset.type, new Set()).get(asset.type)!).add(asset.symbol);
    }
  }

  const failed: string[] = [];
  // Sağlayıcılar paralel çalışır (Vercel süre sınırı); yazma ve raporlama sabit sırada.
  const jobs = PRICE_TYPES.filter((t) => wanted.has(t)).map((type) => {
    const symbols = [...wanted.get(type)!];
    const provider = sources.providers.find((p) => p.supports(type));
    return { type, symbols, provider, fetched: provider ? fetchSafe(provider, type, symbols) : null };
  });

  let updated = 0;
  for (const { type, symbols, provider, fetched } of jobs) {
    if (!provider || !fetched) {
      console.warn(`${type} için fiyat sağlayıcısı yok`);
      symbols.forEach((s) => failed.push(`${type}:${s}`));
      continue;
    }
    const prices = await fetched;
    const currency = type === 'US_STOCK' ? 'USD' : 'TRY';
    for (const symbol of symbols) {
      const price = prices.get(symbol);
      if (!price) {
        failed.push(`${type}:${symbol}`);
        continue;
      }
      try {
        await savePrice(deps, type, symbol, price, currency, provider.source());
        updated++;
      } catch (e) {
        console.warn(`Fiyat yazılamadı: ${type}:${symbol} (${describe(e)})`);
        failed.push(`${type}:${symbol}`);
      }
    }
  }
  return { updatedPrices: updated, updatedRates: 0, failed };
}

/** Önce kurlar (altın USD/TRY'ye ihtiyaç duyar), sonra fiyatlar. */
export async function refreshAll(deps: Deps, sources = defaultSources(deps)): Promise<RefreshResult> {
  const rates = await refreshRates(deps, sources);
  const prices = await refreshPrices(deps, new Set(PRICE_TYPES), sources);
  return {
    updatedPrices: prices.updatedPrices,
    updatedRates: rates.updatedRates,
    failed: [...rates.failed, ...prices.failed],
  };
}
