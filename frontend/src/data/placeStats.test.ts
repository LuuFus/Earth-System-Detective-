import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import changeFile from '../../public/data/geo/country-change.json?raw';
import ghslFile from '../../public/data/geo/ghsl-cities.json?raw';
import frontFile from '../../public/data/ukraine/front-history.json?raw';
import { better, cityPeople, measure, METRICS, per100Km2, powerRange, type MetricId } from './placeStats';

const def = (id: MetricId) => METRICS.find((m) => m.id === id)!;

describe('better or worse', () => {
  it('only beyond 10% of the larger value', () => {
    // Fewer industrial areas per 100 km² is better, but 1.0 against 1.05 is no real difference.
    expect(better(def('industry'), 1.0, 1.05)).toBeNull();
    expect(better(def('industry'), 1.0, 1.5)).toBe('a');
    expect(better(def('green'), 40, 25)).toBe('a');
    expect(better(def('green'), 40, 38)).toBeNull();
  });

  it('never for a snapshot of the moment, or for what is neither good nor bad', () => {
    expect(better(def('rad'), 0.11, 0.3)).toBeNull();
    expect(better(def('aqi'), 20, 160)).toBeNull();
    expect(better(def('fires'), 0, 40)).toBeNull();
    expect(better(def('elev'), 100, 300)).toBeNull();
    expect(better(def('heat'), NaN, 30)).toBeNull();
  });
});

describe('counts in circles of different sizes', () => {
  it('per 100 km² of the circle', () => {
    // Kyiv's 10 km circle is 314 km²; London's 37 km one 4 301 km².
    expect(per100Km2(31.4159, 10)).toBeCloseTo(10, 3);
    expect(per100Km2(430, 37)).toBeCloseTo(10, 1);
    expect(per100Km2(5, 0)).toBeNaN();
  });
});

describe('the NASA POWER climatology period', () => {
  it('is read from the response', () => {
    expect(powerRange('25-year Meteorological and Solar Monthly & Annual Climatologies (January 2001 - December 2025)')).toEqual([2001, 2025]);
    expect(powerRange(undefined)).toBeNull();
  });
});

/** The site's own data files (GHSL centres, country change, the occupied territory), served as fetch would. */
function serveDataFiles() {
  const files: Record<string, string> = { 'ghsl-cities.json': ghslFile, 'country-change.json': changeFile, 'front-history.json': frontFile };
  return vi.fn(async (url: string) => {
    const file = files[String(url).split('/').pop() ?? ''];
    return file ? { ok: true, status: 200, json: async () => JSON.parse(file) } : { ok: false, status: 404, json: async () => null };
  });
}

describe('people, area and density from one place', () => {
  beforeEach(() => vi.stubGlobal('fetch', serveDataFiles()));
  afterEach(() => vi.unstubAllGlobals());

  it('Kyiv: the GHSL urban centre, density = people ÷ its own area', async () => {
    // Natural Earth gives 2 709 000 people on 217 km² built up: 12 484 per km², twice the truth.
    const c = (await cityPeople({ lat: 50.45, lon: 30.52, pop: 2_709_000, areaKm2: 217 }))!;
    expect(c.source).toBe('ghsl');
    expect(c.name).toBe('Kyiv');
    expect(c.areaKm2).toBe(410);
    expect(c.pop).toBeCloseTo(2_575_200, 0);
    expect(c.density!).toBeCloseTo(c.pop / c.areaKm2!, 9);
    expect(Math.round(c.density!)).toBe(6281);
    expect(c.occupied).toBe(false);
  });

  it('Cairo is denser than Kyiv, as GHSL says (Natural Earth had it the other way round)', async () => {
    const cairo = (await cityPeople({ lat: 30.05, lon: 31.25, pop: 11_893_000, areaKm2: 4_900 }))!;
    const kyiv = (await cityPeople({ lat: 50.45, lon: 30.52, pop: 2_709_000, areaKm2: 217 }))!;
    expect(Math.round(cairo.density!)).toBe(15018);
    expect(cairo.density!).toBeGreaterThan(2 * kyiv.density!);
  });

  it('a city GHSL does not hold: Natural Earth, labelled, people ÷ its built-up area', async () => {
    const c = (await cityPeople({ lat: 0, lon: -160, pop: 50_000, areaKm2: 20 }))!;
    expect(c.source).toBe('ne');
    expect(c.density).toBe(2500);
    const pop = await measure('pop', { lat: 0, lon: -160, radiusKm: 6, city: { pop: 50_000, areaKm2: 20, code: '' } }, null);
    expect(pop!.note!.en).toContain('Natural Earth estimate, year not given');
  });

  it('a GHSL figure is called a model estimate, and the rows agree with each other', async () => {
    const p = { lat: 49.84, lon: 24.03, radiusKm: 8, city: { pop: 803_000, areaKm2: 148, code: 'UA' } };
    const [pop, area, dens] = await Promise.all([measure('pop', p, null), measure('area', p, null), measure('density', p, null)]);
    expect(pop!.note!.en).toContain('model estimate');
    expect(pop!.note!.uk).toContain('модельна оцінка');
    expect(dens!.value).toBeCloseTo(pop!.value / area!.value, 9);
  });

  it('a city occupied now: its 2015 people are from before the full-scale war', async () => {
    const pop = await measure('pop', { lat: 47.1, lon: 37.55, radiusKm: 10, city: { pop: 481_626, areaKm2: 166, code: 'UA' } }, null);
    expect(pop!.note!.en).toContain('Mariupol');
    expect(pop!.note!.en).toContain('before the full-scale war');
    expect(pop!.note!.uk).toContain('до повномасштабної війни');
    // Kyiv is not occupied: no such words.
    const kyiv = await measure('pop', { lat: 50.45, lon: 30.52, radiusKm: 10, city: { pop: 2_709_000, areaKm2: 217, code: 'UA' } }, null);
    expect(kyiv!.note!.en).not.toContain('before the full-scale war');
  });
});
