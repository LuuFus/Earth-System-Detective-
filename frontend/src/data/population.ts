// How many people live in a city, every five years since 1975 (GHS Urban Centre Database, European
// Commission JRC), and why the number moves: births, deaths and migration in its country (World
// Bank), built by data-pipeline/build_population.py.

import { distanceKm } from './nearby';
import type { Text } from './variables';

/** lat, lon, name, ISO3, area km², then thousands of people for each year of `years`. */
type Row = [number, number, string, string, number, ...(number | null)[]];
type Ghsl = { source: string; years: number[]; rows: Row[] };
type Step = { births: number; deaths: number; migration?: number };
type Change = { source: string; countries: Record<string, Record<string, Step>> };

export type UrbanCentre = { name: string; iso3: string; km: number; years: number[]; people: (number | null)[] };

const base = `${import.meta.env.BASE_URL}data/geo/`;
let ghsl: Promise<Ghsl> | null = null;
let change: Promise<Change> | null = null;

function load<T>(name: string): Promise<T> {
  return fetch(`${base}${name}`).then((r) => {
    if (!r.ok) throw new Error(`${name} ${r.status}`);
    return r.json() as Promise<T>;
  });
}

export const loadGhsl = () => {
  ghsl ??= load<Ghsl>('ghsl-cities.json');
  ghsl.catch(() => (ghsl = null));
  return ghsl;
};
export const loadCountryChange = () => {
  change ??= load<Change>('country-change.json');
  change.catch(() => (change = null));
  return change;
};

const latest = (r: Row) => (r[r.length - 2] as number | null) ?? 0;

/**
 * The urban centre a point lies in: within the radius of a circle as big as the centre's area (and
 * a few km more), the most populous of those. Null outside every centre (villages, fields, sea).
 */
export function centreAt(data: Ghsl, lat: number, lon: number): UrbanCentre | null {
  let best: { r: Row; km: number } | null = null;
  for (const r of data.rows) {
    if (Math.abs(r[0] - lat) > 1) continue;
    const km = distanceKm(lat, lon, r[0], r[1]);
    if (km > Math.sqrt(r[4] / Math.PI) + 4) continue;
    if (!best || latest(r) > latest(best.r)) best = { r, km };
  }
  if (!best) return null;
  return { name: best.r[2], iso3: best.r[3], km: best.km, years: data.years, people: best.r.slice(5) as (number | null)[] };
}

/** The country of the nearest urban centre (for places outside any). */
export function countryNear(data: Ghsl, lat: number, lon: number): string | null {
  let best: { iso: string; km: number } | null = null;
  for (const r of data.rows) {
    if (!r[3] || Math.abs(r[0] - lat) > 3) continue;
    const km = distanceKm(lat, lon, r[0], r[1]);
    if (km < 300 && (!best || km < best.km)) best = { iso: r[3], km };
  }
  return best?.iso ?? null;
}

/** The people of a year (thousands), or null. */
export const peopleIn = (c: UrbanCentre, year: number) => c.people[c.years.indexOf(year)] ?? null;

/**
 * Why the number moves, from the country's own figures for 2015-2024: more deaths than births or
 * the other way round, people leaving or coming, and the war for Ukraine. `cityPct` is the city's
 * change over the same years, to tell when it loses people faster than its country.
 */
export function whyText(steps: Record<string, Step> | undefined, iso3: string, cityPct: number | null, lang: 'uk' | 'en'): string | null {
  const s = [steps?.['2020'], steps?.['2025']].filter((x): x is Step => !!x);
  if (!s.length) return null;
  const avg = (f: (x: Step) => number | undefined) => {
    const v = s.map(f).filter((x): x is number => x !== undefined);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const births = avg((x) => x.births)!;
  const deaths = avg((x) => x.deaths)!;
  const migration = avg((x) => x.migration);
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 1 });
  const parts: string[] = [];
  const natural = births - deaths;
  if (natural < -0.5)
    parts.push(lang === 'uk' ? `у країні помирає більше людей, ніж народжується (${nf.format(births)} народжень і ${nf.format(deaths)} смертей на 1000 людей за рік)` : `more people die in the country than are born (${nf.format(births)} births and ${nf.format(deaths)} deaths per 1000 people a year)`);
  else if (natural > 0.5)
    parts.push(lang === 'uk' ? `у країні народжується більше людей, ніж помирає (${nf.format(births)} народжень і ${nf.format(deaths)} смертей на 1000 за рік)` : `more people are born in the country than die (${nf.format(births)} births and ${nf.format(deaths)} deaths per 1000 a year)`);
  if (migration !== null && migration < -1)
    parts.push(lang === 'uk' ? `з країни більше виїжджає, ніж приїжджає (${nf.format(migration)} на 1000 за рік)` : `more people leave the country than come (${nf.format(migration)} per 1000 a year)`);
  else if (migration !== null && migration > 1)
    parts.push(lang === 'uk' ? `у країну більше приїжджає, ніж виїжджає (+${nf.format(migration)} на 1000 за рік)` : `more people come to the country than leave (+${nf.format(migration)} per 1000 a year)`);
  if (iso3 === 'UKR')
    parts.push(lang === 'uk' ? 'повномасштабна війна з 2022 року: мільйони людей виїхали за кордон або в безпечніші області' : 'the full-scale war since 2022: millions left for abroad or for safer regions');
  // The country's own change over ten years: so many per 1000 a year for ten years is that many percent.
  const countryPct = natural + (migration ?? 0);
  if (cityPct !== null && cityPct < countryPct - 5)
    parts.push(lang === 'uk' ? 'місто втрачає людей швидше за країну: найімовірніше, люди переїжджають до інших міст' : 'the city loses people faster than its country: most likely people move to other cities');
  else if (cityPct !== null && cityPct > countryPct + 5)
    parts.push(
      cityPct >= 0
        ? lang === 'uk'
          ? 'місто росте швидше за країну: до нього переїжджають з інших місць'
          : 'the city grows faster than its country: people move in from elsewhere'
        : lang === 'uk'
          ? 'місто втрачає людей повільніше, ніж країна: сюди переїжджають з інших місць'
          : 'the city loses people more slowly than its country: people move in from elsewhere',
    );
  if (!parts.length) return null;
  const sources = lang === 'uk' ? 'Світовий банк, 2015–2024' : 'World Bank, 2015-2024';
  return `${lang === 'uk' ? 'Чому' : 'Why'}: ${parts.join('; ')} (${sources}).`;
}

export const POP_SOURCE: Text = { uk: 'GHSL, Єврокомісія (JRC)', en: 'GHSL, European Commission (JRC)' };
