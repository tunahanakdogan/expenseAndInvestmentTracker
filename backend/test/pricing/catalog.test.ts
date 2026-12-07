import { describe, expect, it } from 'vitest';
import { searchFunds } from '../../src/pricing/tefas.js';
import { depsWith, fakeFetch, fixture, ok, status } from './helpers.js';

const URL = 'https://www.tefas.gov.tr/api/funds/fonGnlBlgSiraliGetir';

function setup(handler: (n: number) => Response) {
  let now = new Date('2026-11-17T09:00:00Z');
  const f = fakeFetch((_u, _i, n) => handler(n));
  const deps = depsWith(f, { now: () => now });
  return { f, deps, advanceDay: () => { now = new Date(now.getTime() + 86_400_000); } };
}

const symbols = (list: { symbol: string }[]) => list.map((i) => i.symbol);

describe('TefasFundCatalog', () => {
  it('fonları kod öneki veya ad kelimeleriyle bulur, fon başına bir kez', async () => {
    const { f, deps } = setup(() => ok(fixture('tefas-funds.json')));
    expect(await searchFunds(deps, 'af')).toEqual([
      { type: 'FUND', symbol: 'AFT', name: 'AK PORTFÖY YENİ TEKNOLOJİLER YABANCI HİSSE SENEDİ FONU', exchange: 'TEFAS' },
    ]);
    expect(symbols(await searchFunds(deps, 'is portfoy banka'))).toEqual(['IPB']);
    expect(symbols(await searchFunds(deps, 'portföy'))).toEqual(['AAL', 'AFT', 'IPB']);

    const { url, init } = f.calls[0]!;
    expect(url).toBe(URL);
    expect(init.method).toBe('POST');
    expect(typeof init.body).toBe('string');
    expect(init.body).toContain('"fonTipi":"YAT"');
    expect(init.body).toContain('"basTarih":"20261110"');
    expect(init.body).toContain('"bitTarih":"20261117"');
  });

  it('liste günde bir kez çekilir', async () => {
    const { f, deps, advanceDay } = setup(() => ok(fixture('tefas-funds.json')));
    await searchFunds(deps, 'ata');
    await searchFunds(deps, 'ak');
    expect(f.calls).toHaveLength(1);
    advanceDay();
    await searchFunds(deps, 'ata');
    expect(f.calls).toHaveLength(2);
  });

  it('başarısızlık önbelleğe yazılmaz, sonraki aramada yeniden denenir', async () => {
    const { deps } = setup((n) => (n === 1 ? status(500) : ok(fixture('tefas-funds.json'))));
    expect(await searchFunds(deps, 'ata')).toEqual([]);
    expect(symbols(await searchFunds(deps, 'ata'))).toEqual(['AAL']);
  });
});
