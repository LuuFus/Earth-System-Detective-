// What the four seasons are like at a place, from the daily weather of the last five years
// (Open-Meteo archive, ERA5 reanalysis), and the comparisons built on it:
// - day and night temperature, rain, rainy and snowy days and the longest dry spell of each season;
// - rain and temperature of each month, the wettest and driest month, the usual last and first frost;
// - the difference between two places (the plot and a city, or the plot and a spot away from big water);
// - NASA POWER monthly means as a coarser fallback when the daily data is not there.
// A value that cannot be computed is NaN (never 0); frost dates are null when there is no frost.

import type { Climate, Osm } from './area';
import { bearingDeg, nearestOnLines, type LatLon } from './areaPlaces';
import { countryExact } from './geo';

export const SEASON_FROM = '2021-01-01';
export const SEASON_TO = '2025-12-31';

/**
 * One value a day, NaN where the archive had none; `elevation` is the height (m) the archive worked the
 * weather out for (Copernicus DEM at the point), NaN when it gave none.
 */
export type Daily = { time: string[]; tmax: number[]; tmin: number[]; precip: number[]; snow: number[]; elevation: number };

export type SeasonId = 'winter' | 'spring' | 'summer' | 'autumn';
const SEASONS: SeasonId[] = ['winter', 'spring', 'summer', 'autumn'];

export type SeasonStats = {
  /** Mean of the daily highest and lowest temperature, °C. */
  day: number;
  night: number;
  /** Rain a season (mm), days of 1 mm or more, days with 1 cm of snow or more: each a mean over the years. */
  rain: number;
  rainyDays: number;
  snowDays: number;
  /** The longest run of days under 1 mm in the season (median over the years). */
  dryRun: number;
};

export type ClimateYear = {
  seasons: Record<SeasonId, SeasonStats>;
  /** January to December, each a mean over the years. */
  months: { rain: number; rainyDays: number; day: number; night: number }[];
  /** Month indexes (0 = January) of the most and the least rain; NaN when no month has a rain value. */
  wettest: number;
  driest: number;
  /** Median date (MM-DD) of the last frost of spring and the first of autumn; null when it does not freeze. */
  lastFrost: string | null;
  firstFrost: string | null;
  years: number;
  /** The height (m) the seasons are for, as the archive gave it; NaN when unknown. */
  elevation: number;
};

const RAINY = 1; // mm: a day with this much rain or more is rainy
const SNOWY = 1; // cm
const NAN_STATS: SeasonStats = { day: NaN, night: NaN, rain: NaN, rainyDays: NaN, snowDays: NaN, dryRun: NaN };

const finite = (v: number[]) => v.filter(Number.isFinite);
const mean = (v: number[]) => {
  const f = finite(v);
  return f.length ? f.reduce((s, x) => s + x, 0) / f.length : NaN;
};
const median = (v: number[]) => {
  const f = finite(v).sort((a, b) => a - b);
  if (!f.length) return NaN;
  const h = f.length >> 1;
  return f.length % 2 ? f[h] : (f[h - 1] + f[h]) / 2;
};
/** A sum is only trusted when no day of it is missing. */
const sumAll = (v: number[]) => (v.some((x) => !Number.isFinite(x)) ? NaN : v.reduce((s, x) => s + x, 0));

const dailyUrl = (p: LatLon) =>
  `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}` +
  `&start_date=${SEASON_FROM}&end_date=${SEASON_TO}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum&timezone=auto`;

const numbers = (v: unknown, n: number): number[] | null =>
  Array.isArray(v) && v.length === n ? v.map((x) => (typeof x === 'number' && Number.isFinite(x) ? x : NaN)) : null;

const height = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

/** The archive's answer as arrays; null when it is not the shape we expect. A null value becomes NaN. */
export const parseDaily = (json: unknown): Daily | null => {
  const d = (json as { daily?: Record<string, unknown> } | null)?.daily;
  if (!d || !Array.isArray(d.time) || !d.time.length) return null;
  const n = d.time.length;
  const tmax = numbers(d.temperature_2m_max, n);
  const tmin = numbers(d.temperature_2m_min, n);
  const precip = numbers(d.precipitation_sum, n);
  const snow = numbers(d.snowfall_sum, n);
  if (!tmax || !tmin || !precip || !snow) return null;
  return { time: d.time.map(String), tmax, tmin, precip, snow, elevation: height((json as { elevation?: unknown }).elevation) };
};

export async function dailyAt(p: LatLon): Promise<Daily | null> {
  try {
    const r = await fetch(dailyUrl(p));
    return r.ok ? parseDaily(await r.json()) : null;
  } catch {
    return null;
  }
}

/** Months of each season (0 = January); the southern hemisphere has them half a year later. */
const seasonMonths = (southern: boolean): Record<SeasonId, number[]> => {
  const north: Record<SeasonId, number[]> = { winter: [11, 0, 1], spring: [2, 3, 4], summer: [5, 6, 7], autumn: [8, 9, 10] };
  if (!southern) return north;
  return { winter: north.summer, spring: north.autumn, summer: north.winter, autumn: north.spring };
};

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

type Day = { time: string; year: number; month: number; day: number; tmax: number; tmin: number; precip: number; snow: number };

/**
 * Each season of each year with its days. A season that wraps the new year (December to February) belongs
 * to the year its January falls in, and only a season with all its days is kept.
 */
const seasonYears = (days: Day[], months: number[]): Day[][] => {
  const groups = new Map<number, Day[]>();
  for (const d of days) {
    if (!months.includes(d.month)) continue;
    const key = d.month === 11 && months.includes(0) ? d.year + 1 : d.year;
    const g = groups.get(key) ?? [];
    g.push(d);
    groups.set(key, g);
  }
  const need = (key: number) => months.reduce((s, m) => s + daysIn(m === 11 && months.includes(0) ? key - 1 : key, m), 0);
  return [...groups].filter(([key, g]) => g.length === need(key)).map(([, g]) => g);
};

/** The longest run of days with under 1 mm; a day with no value ends the run. */
const longestDry = (days: Day[]) => {
  let best = 0;
  let run = 0;
  for (const d of days) {
    run = d.precip < RAINY ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
};

const seasonStats = (years: Day[][]): SeasonStats => {
  if (!years.length) return NAN_STATS;
  return {
    day: mean(years.map((y) => mean(y.map((d) => d.tmax)))),
    night: mean(years.map((y) => mean(y.map((d) => d.tmin)))),
    rain: mean(years.map((y) => sumAll(y.map((d) => d.precip)))),
    rainyDays: mean(years.map((y) => (y.some((d) => Number.isNaN(d.precip)) ? NaN : y.filter((d) => d.precip >= RAINY).length))),
    snowDays: mean(years.map((y) => (y.some((d) => Number.isNaN(d.snow)) ? NaN : y.filter((d) => d.snow >= SNOWY).length))),
    dryRun: median(years.map(longestDry)),
  };
};

const dayOfYear = (mmdd: string) => Date.UTC(2001, +mmdd.slice(0, 2) - 1, +mmdd.slice(3, 5)) / 86400000;
const fromDayOfYear = (n: number) => new Date(Math.round(n) * 86400000).toISOString().slice(5, 10);

/** The median MM-DD of one frost per year (the pick of each year's frost days); null when no year had one. */
const frostDate = (days: Day[], half: (d: Day) => boolean, pick: 'first' | 'last'): string | null => {
  const perYear = new Map<number, string[]>();
  for (const d of days) {
    if (!(d.tmin < 0) || !half(d)) continue;
    const list = perYear.get(d.year) ?? [];
    list.push(d.time);
    perYear.set(d.year, list);
  }
  const picks = [...perYear.values()].map((l) => dayOfYear(pick === 'first' ? l[0] : l[l.length - 1]));
  return picks.length ? fromDayOfYear(median(picks)) : null;
};

const argExtreme = (v: number[], sign: 1 | -1) => {
  let best = -1;
  v.forEach((x, i) => {
    if (Number.isFinite(x) && (best < 0 || sign * x > sign * v[best])) best = i;
  });
  return best < 0 ? NaN : best;
};

export const climateYear = (d: Daily, southern: boolean): ClimateYear => {
  const days: Day[] = d.time.map((t, i) => ({
    year: +t.slice(0, 4),
    month: +t.slice(5, 7) - 1,
    time: t.slice(5, 10),
    day: +t.slice(8, 10),
    tmax: d.tmax[i],
    tmin: d.tmin[i],
    precip: d.precip[i],
    snow: d.snow[i],
  }));

  const sm = seasonMonths(southern);
  const seasons = Object.fromEntries(SEASONS.map((s) => [s, seasonStats(seasonYears(days, sm[s]))])) as Record<SeasonId, SeasonStats>;

  const years = [...new Set(days.map((x) => x.year))];
  const months = Array.from({ length: 12 }, (_, m) => {
    const full = years
      .map((y) => days.filter((x) => x.year === y && x.month === m))
      .filter((g) => g.length === daysIn(g[0]?.year ?? 2001, m));
    return {
      rain: mean(full.map((g) => sumAll(g.map((x) => x.precip)))),
      rainyDays: mean(full.map((g) => (g.some((x) => Number.isNaN(x.precip)) ? NaN : g.filter((x) => x.precip >= RAINY).length))),
      day: mean(full.map((g) => mean(g.map((x) => x.tmax)))),
      night: mean(full.map((g) => mean(g.map((x) => x.tmin)))),
    };
  });

  // The last frost of spring is in the first half of the year in the north and in the second in the south.
  const firstHalf = (x: Day) => x.month < 6;
  const secondHalf = (x: Day) => x.month >= 6;
  const rain = months.map((m) => m.rain);
  return {
    seasons,
    months,
    wettest: argExtreme(rain, 1),
    driest: argExtreme(rain, -1),
    lastFrost: frostDate(days, southern ? secondHalf : firstHalf, 'last'),
    firstFrost: frostDate(days, southern ? firstHalf : secondHalf, 'first'),
    years: years.length,
    elevation: d.elevation,
  };
};

/** The coarser fallback from NASA POWER monthly means: day and night are NaN when NASA gave no highs and lows, and the counts are unknown. */
export const fromPower = (c: Climate, southern = false): ClimateYear => {
  const sm = seasonMonths(southern);
  const seasons = Object.fromEntries(
    SEASONS.map((s) => {
      const day = mean(sm[s].map((m) => c.dayMonths?.[m] ?? NaN));
      const night = mean(sm[s].map((m) => c.nightMonths?.[m] ?? NaN));
      return [s, { day, night, rain: sm[s].reduce((a, m) => a + c.rainMonths[m], 0), rainyDays: NaN, snowDays: NaN, dryRun: NaN }];
    }),
  ) as Record<SeasonId, SeasonStats>;
  return {
    seasons,
    months: c.rainMonths.map((rain, m) => ({ rain, rainyDays: NaN, day: c.dayMonths?.[m] ?? NaN, night: c.nightMonths?.[m] ?? NaN })),
    wettest: argExtreme(c.rainMonths, 1),
    driest: argExtreme(c.rainMonths, -1),
    lastFrost: null,
    firstFrost: null,
    years: 0,
    elevation: NaN,
  };
};

/** How much warmer, and how much rainier, the first place is than the second, season by season (a minus b). */
export const seasonDiff = (a: ClimateYear, b: ClimateYear): Record<SeasonId, { day: number; night: number; rain: number }> =>
  Object.fromEntries(
    SEASONS.map((s) => [s, { day: a.seasons[s].day - b.seasons[s].day, night: a.seasons[s].night - b.seasons[s].night, rain: a.seasons[s].rain - b.seasons[s].rain }]),
  ) as Record<SeasonId, { day: number; night: number; rain: number }>;

const NEAR_WATER_KM = 10;

/** The sea (a coast within 10 km) or a lake of 20 km² and more whose shore is within 10 km (its centre within 10 km plus its radius). */
export const bigWaterNear = (osm: Osm, c: LatLon): { name: string; at: LatLon; kind: 'sea' | 'lake' } | null => {
  const coast = nearestOnLines(osm.coast, c);
  if (coast && coast.km <= NEAR_WATER_KM) return { name: '', at: coast.at, kind: 'sea' };
  const lakes = osm.lakes
    .filter((l) => l.km2 >= 20)
    .map((l) => {
      const at = { lat: l.lat, lon: l.lon };
      const radius = Math.sqrt(l.km2 / Math.PI);
      const km = Math.hypot((l.lon - c.lon) * 111.32 * Math.cos((c.lat * Math.PI) / 180), (l.lat - c.lat) * 111.32);
      return { name: l.name, at, left: km - radius };
    })
    .filter((l) => l.left <= NEAR_WATER_KM)
    .sort((a, z) => a.left - z.left);
  return lakes.length ? { name: lakes[0].name, at: lakes[0].at, kind: 'lake' } : null;
};

/** Points `km` from `c`, straight away from the water, then 30 degrees and 60 degrees to either side of that. */
export const awayFromWater = (c: LatLon, water: LatLon, km = 50): LatLon[] => {
  const away = bearingDeg(water, c);
  return [0, 30, -30, 60, -60].map((turn) => {
    const rad = ((away + turn) * Math.PI) / 180;
    return { lat: c.lat + (km * Math.cos(rad)) / 111.32, lon: c.lon + (km * Math.sin(rad)) / (111.32 * Math.cos((c.lat * Math.PI) / 180)) };
  });
};

/** The point `km` from `c` along a bearing (degrees clockwise from north). */
const along = (c: LatLon, bearing: number, km: number): LatLon => {
  const rad = (bearing * Math.PI) / 180;
  return { lat: c.lat + (km * Math.cos(rad)) / 111.32, lon: c.lon + (km * Math.sin(rad)) / (111.32 * Math.cos((c.lat * Math.PI) / 180)) };
};

/**
 * The sea found without the map's coastline (which comes from a request that can fail): look in
 * eight directions at 5 and 10 km, and if at least two of those points are water, the sea is
 * about 10 km that way (the circular mean of the directions that found water). Null otherwise.
 */
export async function seaByProbe(c: LatLon, isLand: (p: LatLon) => Promise<boolean>): Promise<{ name: ''; at: LatLon; kind: 'sea' } | null> {
  const wet: number[] = [];
  for (let bearing = 0; bearing < 360; bearing += 45)
    for (const km of [5, 10]) if (!(await isLand(along(c, bearing, km)))) wet.push(bearing);
  if (wet.length < 2) return null;
  const x = wet.reduce((sum, b) => sum + Math.sin((b * Math.PI) / 180), 0);
  const y = wet.reduce((sum, b) => sum + Math.cos((b * Math.PI) / 180), 0);
  // Opposite directions cancel out: then there is no one direction to name.
  if (Math.hypot(x, y) < 1e-6) return null;
  return { name: '', at: along(c, (Math.atan2(x, y) * 180) / Math.PI, 10), kind: 'sea' };
}

/**
 * The archive's height (m) of each point, from one short request (one day of one value: only its
 * `elevation` is read, the height the seasons of that point are worked out for); NaN where it gave
 * none, null when it did not answer.
 */
export async function archiveHeights(points: LatLon[]): Promise<number[] | null> {
  const lat = points.map((p) => p.lat.toFixed(3)).join(',');
  const lon = points.map((p) => p.lon.toFixed(3)).join(',');
  try {
    const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${SEASON_TO}&end_date=${SEASON_TO}&daily=temperature_2m_max&timezone=auto`);
    if (!r.ok) return null;
    const json: unknown = await r.json();
    // One place comes back as one answer, several as a list in the order asked.
    const list = Array.isArray(json) ? json : [json];
    return list.length === points.length ? list.map((x) => height((x as { elevation?: unknown } | null)?.elevation)) : null;
  } catch {
    return null;
  }
}

/** Of the candidates (best first), the one whose height is nearest `here`; the first when the heights are not known (a tie keeps the earlier). */
export const nearestInHeight = (candidates: LatLon[], heights: number[] | null, here: number): LatLon | null => {
  if (!candidates.length) return null;
  if (!heights || !Number.isFinite(here)) return candidates[0];
  let best = -1;
  heights.forEach((h, i) => {
    if (i < candidates.length && Number.isFinite(h) && (best < 0 || Math.abs(h - here) < Math.abs(heights[best] - here))) best = i;
  });
  return candidates[Math.max(best, 0)];
};

/**
 * The place away from the water to compare the area with: of the points `awayFromWater` gives that are
 * on land (exactly inside a country, so a gulf does not count), the one whose height is nearest the
 * area's (so a point up a mountain does not pass its cold off as the water's doing); the first on land
 * when the heights could not be read. Null when none is on land.
 */
export async function farPoint(c: LatLon, water: LatLon): Promise<LatLon | null> {
  const land: LatLon[] = [];
  for (const p of awayFromWater(c, water)) if (await countryExact(p.lat, p.lon)) land.push(p);
  if (land.length < 2) return land[0] ?? null;
  const h = await archiveHeights([c, ...land]);
  return nearestInHeight(land, h && h.slice(1), h ? h[0] : NaN);
}

/** A height difference this big (m) or more is said with the water comparison: part of the difference comes from it. */
export const HEIGHT_NOTE_M = 50;

/** How much higher the far place is than the area (m, minus: lower), rounded to 10 m, when it is 50 m or more; null when less or unknown. */
export const heightGap = (area: ClimateYear, far: ClimateYear): number | null => {
  const d = far.elevation - area.elevation;
  return Number.isFinite(d) && Math.abs(d) >= HEIGHT_NOTE_M ? Math.round(d / 10) * 10 : null;
};

/**
 * Kyiv's seasons, to compare any plot with a city everyone knows.
 * Made once on 2026-12-04 by `climateYear(await dailyAt({ lat: 50.45, lon: 30.52 }), false)` over 2021-2025
 * and rounded to 0.1; it does not change with the plot, so it is not fetched.
 */
export const KYIV_CLIMATE: ClimateYear = {
  seasons: {
    winter: { day: 2.1, night: -3, rain: 129.1, rainyDays: 34, snowDays: 13, dryRun: 11.5 },
    spring: { day: 13.9, night: 4.8, rain: 175.8, rainyDays: 30.8, snowDays: 2.4, dryRun: 15 },
    summer: { day: 26.5, night: 16.5, rain: 193.7, rainyDays: 30.2, snowDays: 0, dryRun: 11 },
    autumn: { day: 13.6, night: 6.4, rain: 157.4, rainyDays: 26.6, snowDays: 3.4, dryRun: 16 },
  },
  months: [
    { rain: 42.7, rainyDays: 12.6, day: 1.5, night: -3.5 },
    { rain: 37.8, rainyDays: 8.8, day: 1.9, night: -4.4 },
    { rain: 39.7, rainyDays: 8.6, day: 8.3, night: 0 },
    { rain: 71.9, rainyDays: 12.4, day: 13.9, night: 5 },
    { rain: 64.2, rainyDays: 9.8, day: 19.5, night: 9.4 },
    { rain: 66.9, rainyDays: 11.4, day: 25.2, night: 15.4 },
    { rain: 78.1, rainyDays: 10.8, day: 27.4, night: 17.6 },
    { rain: 48.8, rainyDays: 8, day: 26.8, night: 16.4 },
    { rain: 32.8, rainyDays: 7.4, day: 20.7, night: 11.6 },
    { rain: 57.2, rainyDays: 7.6, day: 13.5, night: 6 },
    { rain: 67.5, rainyDays: 11.6, day: 6.6, night: 1.5 },
    { rain: 54.5, rainyDays: 13.2, day: 1.7, night: -2.2 },
  ],
  wettest: 6,
  driest: 8,
  lastFrost: '04-05',
  firstFrost: '11-05',
  years: 5,
  elevation: 169,
};

const CACHE = 'esd-climate:';
const cacheKey = (p: LatLon) => `${CACHE}${p.lat.toFixed(2)},${p.lon.toFixed(2)}:${SEASON_TO}`;

/** NaN does not survive JSON (it becomes null), so put it back in the numbers that were NaN. */
const revive = (c: ClimateYear): ClimateYear => {
  const num = (v: number | null) => (v === null ? NaN : v);
  const stats = (s: SeasonStats) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, num(v)])) as SeasonStats;
  return {
    ...c,
    seasons: Object.fromEntries(SEASONS.map((s) => [s, stats(c.seasons[s])])) as Record<SeasonId, SeasonStats>,
    months: c.months.map((m) => ({ rain: num(m.rain), rainyDays: num(m.rainyDays), day: num(m.day), night: num(m.night) })),
    // Kept before the height was: then it is unknown.
    elevation: num(c.elevation ?? null),
  };
};

/** The seasons of a place, kept in the browser for the next visit; null when the archive could not be read. */
export async function climateCached(p: LatLon): Promise<ClimateYear | null> {
  const key = cacheKey(p);
  try {
    const raw = localStorage.getItem(key);
    if (raw) return revive(JSON.parse(raw) as ClimateYear);
  } catch {
    // Storage is not available (private mode) or the saved text is damaged: fetch again.
  }
  const d = await dailyAt(p);
  if (!d) return null;
  const c = climateYear(d, p.lat < 0);
  try {
    localStorage.setItem(key, JSON.stringify(c));
  } catch {
    // Nothing to do: it just is not kept.
  }
  return c;
}
