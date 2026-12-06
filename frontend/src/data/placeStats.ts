// Numbers that describe a place, for comparing two cities (or any two points) side by side.
// Every number comes from a named open source and is fetched when asked for:
// - people, area and density: one urban centre of the GHS Urban Centre Database (European
//   Commission JRC), so that density is its people over its own area; its 2025 people are a model
//   estimate, with the change since 2015 and why it moved (World Bank births, deaths, migration).
//   Natural Earth (people and built-up area, year not given) only for cities GHSL does not hold;
// - population density of a point outside any city, vegetation (NDVI) and summer surface heat:
//   NASA GIBS maps read back into numbers with each map's official colour scale, over the circle;
// - factories and industrial land: OpenStreetMap through the Overpass API (what volunteers
//   mapped), per 100 km² of the circle so circles of different sizes compare;
// - fires of the last 48 hours, air quality and radiation now: the site's own live data;
// - yearly temperature and rain: NASA POWER climatology at the centre point (the period the
//   response names: 2001-2025 now); height: Open-Meteo.
// Each number says where it was measured: the circle, the centre point, a station, the city.

import { wmtsSource, tileSpan, TILE } from '../components/globe/sources';
import { nearestStation, loadFiresNear } from './city';
import { DISPLAY, loadColorMap, lookup, type ColorMap, type MapEntry } from './colormaps';
import { loadOccHistory } from './frontHistory';
import type { LiveManifest } from './live';
import { nearUkraine, occupiedNow } from './occupation';
import { loadRadiation } from './radiation';
import { centreAt, countryNear, loadCountryChange, loadGhsl, peopleIn, whyText } from './population';
import { distanceKm } from './nearby';
import { variableById, type Text, type VariableId } from './variables';

export type PlaceInput = { lat: number; lon: number; radiusKm: number; city?: { pop: number; areaKm2: number; code: string } };

export type MetricId = 'pop' | 'area' | 'density' | 'green' | 'ndvi' | 'heat' | 'industry' | 'works' | 'fires' | 'aqi' | 'rad' | 'temp' | 'rain' | 'elev';

/** Whether more of it is better for people (green), worse (fires), or neither (height). */
export type Better = 'more' | 'less' | 'none';

/**
 * `snapshot`: one reading of the moment (the last 48 hours, a station now), never marked better or
 * worse: another hour could turn it round.
 */
export type MetricDef = {
  id: MetricId;
  group: 'people' | 'industry' | 'nature' | 'now' | 'climate';
  better: Better;
  digits: number;
  snapshot?: boolean;
  /** A fixed smallest difference worth marking, for values with no true zero (°C), where 10% means nothing. */
  step?: number;
};

export const METRICS: MetricDef[] = [
  { id: 'pop', group: 'people', better: 'none', digits: 0 },
  { id: 'area', group: 'people', better: 'none', digits: 0 },
  { id: 'density', group: 'people', better: 'none', digits: 0 },
  { id: 'industry', group: 'industry', better: 'less', digits: 1 },
  { id: 'works', group: 'industry', better: 'less', digits: 1 },
  { id: 'green', group: 'nature', better: 'more', digits: 0 },
  { id: 'ndvi', group: 'nature', better: 'more', digits: 2 },
  // Land surface temperature read back from map colours: about 1 °C apart.
  { id: 'heat', group: 'nature', better: 'less', digits: 1, step: 1 },
  { id: 'fires', group: 'now', better: 'less', digits: 0, snapshot: true },
  { id: 'aqi', group: 'now', better: 'less', digits: 0, snapshot: true },
  { id: 'rad', group: 'now', better: 'less', digits: 2, snapshot: true },
  { id: 'temp', group: 'climate', better: 'none', digits: 1 },
  { id: 'rain', group: 'climate', better: 'none', digits: 0 },
  { id: 'elev', group: 'climate', better: 'none', digits: 0 },
];

/** Differences under 10% of the larger value are not marked better or worse. */
export const TOLERANCE = 0.1;

/**
 * Which side is better for people, or null: when it does not matter, a value is missing, it is a
 * snapshot, or the two differ by no more than 10% of the larger one or the precision shown.
 */
export function better(m: MetricDef, a: number | undefined, b: number | undefined): 'a' | 'b' | null {
  if (m.better === 'none' || m.snapshot || a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  const tolerance = m.step ?? Math.max(TOLERANCE * Math.max(Math.abs(a), Math.abs(b)), 10 ** -m.digits);
  if (Math.abs(a - b) <= tolerance) return null;
  return (m.better === 'more') === a > b ? 'a' : 'b';
}

/** Area of a circle of `radiusKm`, km². */
export const circleKm2 = (radiusKm: number) => Math.PI * radiusKm * radiusKm;

/** A count in a circle as a count per 100 km², so circles of different sizes compare. */
export const per100Km2 = (count: number, radiusKm: number) => (radiusKm > 0 ? (100 * count) / circleKm2(radiusKm) : NaN);

/** The period a NASA POWER climatology response names in its header, "(January 2001 - December 2025)". */
export function powerRange(header: string | undefined): [number, number] | null {
  const m = header?.match(/(\d{4})\D+?(\d{4})\)?\s*$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * A result: the number, and a few words on where and when it came from (station distance, year).
 * With no number (NaN) the note says why: `failed` when the source did not answer (worth a retry),
 * otherwise there is simply nothing to measure there.
 */
export type Measure = { value: number; note?: Text; km?: number; failed?: boolean; why?: Text } | null;

const none = (uk: string, en: string): Measure => ({ value: NaN, note: { uk, en } });
const failed = (uk: string, en = uk, many = false): Measure => ({
  value: NaN,
  note: { uk: `${uk} зараз не ${many ? 'відповідають' : 'відповідає'}`, en: `${en} ${many ? 'are' : 'is'} not answering right now` },
  failed: true,
});
const CITY_ONLY = none('лише для міст: введіть назву міста в поле вище', 'cities only: type a city name above');

/** "2 год тому" for a station's reading. */
function age(iso: string): Text {
  const h = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 3600_000));
  return h < 1 ? { uk: 'щойно', en: 'just now' } : { uk: `${h} год тому`, en: `${h} h ago` };
}

// ---------- reading GIBS maps back into numbers ----------

const MAX_LEVEL: Record<string, number> = { '2km': 5, '1km': 6, '500m': 7, '250m': 8 };

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Values of a GIBS layer at every pixel inside the circle (in the layer's display unit); `box`
 * instead takes every pixel inside a latitude and longitude box (the circle is then the box's).
 */
export async function sampleLayer(id: VariableId, date: string, lat: number, lon: number, radiusKm: number, box?: { s: number; w: number; n: number; e: number }): Promise<number[]> {
  const img = variableById[id].imagery;
  const map = await loadColorMap(id);
  if (!img || !map) return [];
  const z = Math.min(MAX_LEVEL[img.matrixSet] ?? 5, 6);
  const span = tileSpan(z);
  const px = span / TILE;
  const dLat = box ? (box.n - box.s) / 2 : radiusKm / 111.2;
  const dLon = box ? (box.e - box.w) / 2 : radiusKm / (111.2 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  const inside = (plat: number, plon: number) => (box ? plat >= box.s && plat <= box.n && plon >= box.w && plon <= box.e : distanceKm(lat, lon, plat, plon) <= radiusKm);
  const r0 = Math.floor((90 - (lat + dLat)) / span);
  const r1 = Math.floor((90 - (lat - dLat)) / span);
  const c0 = Math.floor((lon - dLon + 180) / span);
  const c1 = Math.floor((lon + dLon + 180) / span);
  const source = wmtsSource(img.layer, img.matrixSet, img.format, img.static ? 'default' : date);
  const values: number[] = [];
  const widths = map.entries.map((e) => e.hi - e.lo).filter((w) => Number.isFinite(w) && w > 0).sort((a, b) => a - b);
  const typical = widths[Math.floor(widths.length / 2)] ?? 0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const tile = await loadImage(source.url(z, r, c));
      if (!tile) continue;
      ctx.clearRect(0, 0, TILE, TILE);
      ctx.drawImage(tile, 0, 0, TILE, TILE);
      const data = ctx.getImageData(0, 0, TILE, TILE).data;
      const north = 90 - r * span;
      const west = -180 + c * span;
      const y0 = Math.max(0, Math.floor((north - (lat + dLat)) / px));
      const y1 = Math.min(TILE - 1, Math.ceil((north - (lat - dLat)) / px));
      const x0 = Math.max(0, Math.floor((lon - dLon - west) / px));
      const x1 = Math.min(TILE - 1, Math.ceil((lon + dLon - west) / px));
      for (let y = y0; y <= y1; y++) {
        const plat = north - (y + 0.5) * px;
        for (let x = x0; x <= x1; x++) {
          const plon = west + (x + 0.5) * px;
          if (!inside(plat, plon)) continue;
          const k = (y * TILE + x) * 4;
          if (data[k + 3] < 128) continue;
          const hit = lookup(map, data[k], data[k + 1], data[k + 2]);
          const v = hit ? classValue(id, map, typical, hit.entry) : null;
          if (v !== null && Number.isFinite(v)) values.push(v);
        }
      }
    }
  }
  return values;
}

/**
 * A colour's value: the middle of its class, but the edge of an open class at either end of the
 * scale ("1000 and more", "below 200 K"), whose middle would be meaningless.
 */
function classValue(id: VariableId, map: ColorMap, typical: number, e: MapEntry): number | null {
  let v: number;
  if (Number.isFinite(e.lo) && Number.isFinite(e.hi)) {
    const i = map.entries.indexOf(e);
    const wide = typical > 0 && e.hi - e.lo > 5 * typical;
    v = wide && i === map.entries.length - 1 ? e.lo : wide && i === 0 ? e.hi : (e.lo + e.hi) / 2;
  } else v = Number.isFinite(e.lo) ? e.lo : e.hi;
  if (!Number.isFinite(v)) return null;
  const d = DISPLAY[id];
  return v * (d?.k ?? 1) + (d?.add ?? 0);
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

/** July of the last year whose July a monthly layer already has. */
export function lastJuly(last: string): string {
  const y = Number(last.slice(0, 4));
  return `${Number(last.slice(5, 7)) >= 7 ? y : y - 1}-07-01`;
}

// ---------- OpenStreetMap ----------

/** The main Overpass server, then public mirrors when it is busy. */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const osmCache = new Map<string, Promise<{ industry: number; works: number } | null>>();

export async function overpass<T = { elements?: { tags?: { total?: string } }[] }>(query: string, ms = 25_000): Promise<T | null> {
  for (const url of OVERPASS) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: query }), signal: ctrl.signal });
      if (r.ok) return (await r.json()) as T;
    } catch {
      // busy or too slow: the next server
    } finally {
      window.clearTimeout(timer);
    }
  }
  return null;
}

/** Industrial land (landuse=industrial) and factories (man_made=works) mapped in OpenStreetMap. */
export function osmIndustry(lat: number, lon: number, radiusKm: number): Promise<{ industry: number; works: number } | null> {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)},${radiusKm}`;
  let p = osmCache.get(key);
  if (!p) {
    const around = `around:${Math.round(radiusKm * 1000)},${lat.toFixed(4)},${lon.toFixed(4)}`;
    const query = `[out:json][timeout:40];(way["landuse"="industrial"](${around});relation["landuse"="industrial"](${around}););out count;nwr["man_made"="works"](${around});out count;`;
    p = overpass(query)
      .then((d) => {
        const els = d?.elements ?? [];
        if (els.length < 2) return null;
        return { industry: Number(els[0].tags?.total ?? NaN), works: Number(els[1].tags?.total ?? NaN) };
      })
      .catch(() => null);
    osmCache.set(key, p);
    p.then((v) => !v && osmCache.delete(key));
  }
  return p;
}

// ---------- climate and height ----------

type Climate = { temp: number; rain: number; years: [number, number] | null };
const climateCache = new Map<string, Promise<Climate | null>>();

/** Yearly mean air temperature (°C) and rain (mm a year), NASA POWER climatology, and the years it averages. */
export function powerClimate(lat: number, lon: number): Promise<Climate | null> {
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  let p = climateCache.get(key);
  if (!p) {
    p = fetch(`https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=T2M,PRECTOTCORR&community=RE&longitude=${lon.toFixed(3)}&latitude=${lat.toFixed(3)}&format=JSON`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { header?: { range?: string }; properties?: { parameter?: Record<string, Record<string, number>> } } | null) => {
        const par = d?.properties?.parameter;
        const t = par?.T2M?.ANN;
        const pr = par?.PRECTOTCORR?.ANN;
        return Number.isFinite(t) && Number.isFinite(pr) ? { temp: t!, rain: pr! * 365.25, years: powerRange(d?.header?.range) } : null;
      })
      .catch(() => null);
    climateCache.set(key, p);
  }
  return p;
}

export async function elevation(lat: number, lon: number): Promise<number | null> {
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}`);
    const d = (await r.json()) as { elevation?: number[] };
    const v = d.elevation?.[0];
    return Number.isFinite(v) ? v! : null;
  } catch {
    return null;
  }
}

// ---------- people ----------

/**
 * The people, area and density of the city a place lies in, all from one source so that the
 * density is the people over the area of the same place: the GHSL urban centre (European
 * Commission JRC; its 2025 people are a model estimate), or Natural Earth when GHSL has no centre
 * there (people and built-up area, year not given).
 */
export type CityPeople = {
  source: 'ghsl' | 'ne';
  /** People: GHSL's 2025 model estimate, or Natural Earth's estimate. */
  pop: number;
  areaKm2: number | null;
  /** People per km² of that same area. */
  density: number | null;
  /** The GHSL urban centre's name and country (ISO3); the country near the place for Natural Earth. */
  name: string | null;
  iso3: string | null;
  /** GHSL people in 2015 (the change over ten years). */
  then: number | null;
  /** In territory occupied now: a figure from before 2022 is a figure from before the full-scale war. */
  occupied: boolean;
};

const peopleCache = new Map<string, Promise<CityPeople | null>>();

/** People, area and density of the city at a place; `pop` and `areaKm2` are Natural Earth's, for when GHSL has no centre there. */
export function cityPeople(p: { lat: number; lon: number; pop?: number; areaKm2?: number }): Promise<CityPeople | null> {
  const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)},${p.pop ?? 0},${p.areaKm2 ?? 0}`;
  let out = peopleCache.get(key);
  if (!out) {
    out = findPeople(p);
    peopleCache.set(key, out);
  }
  return out;
}

async function findPeople({ lat, lon, pop, areaKm2 }: { lat: number; lon: number; pop?: number; areaKm2?: number }): Promise<CityPeople | null> {
  const [ghsl, occ] = await Promise.all([loadGhsl().catch(() => null), nearUkraine(null, lat, lon) ? loadOccHistory().catch(() => null) : Promise.resolve(null)]);
  const occupied = !!occ && occupiedNow(occ, lat, lon);
  const c = ghsl ? centreAt(ghsl, lat, lon) : null;
  const now = c ? peopleIn(c, 2025) : null;
  if (ghsl && c && now) {
    // The centre's own row, for its area: the same name and country at the distance centreAt found.
    const row = ghsl.rows.find((r) => r[2] === c.name && r[3] === c.iso3 && Math.abs(distanceKm(lat, lon, r[0], r[1]) - c.km) < 1e-6);
    const area = row && row[4] > 0 ? row[4] : null;
    const people = now * 1000;
    return { source: 'ghsl', pop: people, areaKm2: area, density: area ? people / area : null, name: c.name, iso3: c.iso3, then: peopleIn(c, 2015), occupied };
  }
  if (pop && pop > 0) {
    const area = areaKm2 && areaKm2 > 0 ? areaKm2 : null;
    return { source: 'ne', pop, areaKm2: area, density: area ? pop / area : null, name: null, iso3: ghsl ? countryNear(ghsl, lat, lon) : null, then: null, occupied };
  }
  return null;
}

/** Where a city's people come from, in a few words: "«Kyiv», 2025, GHSL model estimate". */
export function peopleSource(c: CityPeople): Text {
  if (c.source === 'ghsl')
    return { uk: `міський центр «${c.name}», 2025, модельна оцінка GHSL (Єврокомісія)`, en: `urban centre "${c.name}", 2025, GHSL model estimate (European Commission)` };
  return {
    uk: `оцінка Natural Earth, рік не вказано${c.occupied ? ', до повномасштабної війни' : ''}; у GHSL цього міста немає`,
    en: `Natural Earth estimate, year not given${c.occupied ? ', before the full-scale war' : ''}; GHSL does not hold this city`,
  };
}

/** The people of the city a place lies in, how that changed since 2015 (GHSL), and why. */
async function population(p: PlaceInput): Promise<Measure> {
  const [c, change] = await Promise.all([cityPeople({ lat: p.lat, lon: p.lon, pop: p.city?.pop, areaKm2: p.city?.areaKm2 }), loadCountryChange().catch(() => null)]);
  if (!c) return CITY_ONLY;
  const pct = c.source === 'ghsl' && c.then ? (100 * (c.pop / 1000 - c.then)) / c.then : null;
  const k = (v: number, lang: 'uk' | 'en') => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 0 }).format(v * 1000);
  const sign = (v: number, lang: 'uk' | 'en') => `${new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0, signDisplay: 'exceptZero' }).format(v)}%`;
  // 2015 is before 2022: in a city occupied now, it is the size before the full-scale war.
  const prewar = (lang: 'uk' | 'en') => (c.occupied ? (lang === 'uk' ? ', до повномасштабної війни' : ', before the full-scale war') : '');
  const trend = (lang: 'uk' | 'en') =>
    c.then && pct !== null ? (lang === 'uk' ? `; 2015: ${k(c.then, lang)}${prewar(lang)} (${sign(pct, lang)} за 10 років)` : `; 2015: ${k(c.then, lang)}${prewar(lang)} (${sign(pct, lang)} in 10 years)`) : '';
  const why = (lang: 'uk' | 'en') => (c.iso3 ? whyText(change?.countries[c.iso3], c.iso3, pct, lang) : null);
  const src = peopleSource(c);
  return {
    value: c.pop,
    note: { uk: `${src.uk}${trend('uk')}`, en: `${src.en}${trend('en')}` },
    ...(why('uk') ? { why: { uk: why('uk')!, en: why('en')! } } : {}),
  };
}

/** The area of the same city, from the same source as its people. */
async function cityArea(p: PlaceInput): Promise<Measure> {
  const c = await cityPeople({ lat: p.lat, lon: p.lon, pop: p.city?.pop, areaKm2: p.city?.areaKm2 });
  if (!c?.areaKm2) return CITY_ONLY;
  return {
    value: c.areaKm2,
    note:
      c.source === 'ghsl'
        ? { uk: `міський центр «${c.name}», GHSL`, en: `urban centre "${c.name}", GHSL` }
        : { uk: 'площа забудови, оцінка Natural Earth, рік не вказано', en: 'built-up area, Natural Earth estimate, year not given' },
  };
}

/** People over the area of the same city; outside any city, the NASA SEDAC map over the circle. */
async function density(p: PlaceInput): Promise<Measure> {
  const c = await cityPeople({ lat: p.lat, lon: p.lon, pop: p.city?.pop, areaKm2: p.city?.areaKm2 });
  if (c?.density) {
    return {
      value: c.density,
      note:
        c.source === 'ghsl'
          ? { uk: `люди 2025 (модельна оцінка) ÷ площа міського центру «${c.name}», GHSL`, en: `2025 people (model estimate) ÷ area of urban centre "${c.name}", GHSL` }
          : { uk: `люди ÷ площа забудови, оцінка Natural Earth, рік не вказано${c.occupied ? ', до повномасштабної війни' : ''}`, en: `people ÷ built-up area, Natural Earth estimate, year not given${c.occupied ? ', before the full-scale war' : ''}` },
    };
  }
  // The NASA map stops at "1000 and more".
  const r = Math.min(p.radiusKm, 25);
  const v = mean(await sampleLayer('population', 'default', p.lat, p.lon, r));
  return Number.isFinite(v)
    ? { value: v, note: { uk: `середнє в колі ${r} км, 2020, NASA SEDAC (понад 1000 не розрізняється)`, en: `mean over the ${r} km circle, 2020, NASA SEDAC (no detail above 1000)` } }
    : none('немає даних NASA SEDAC тут (море?)', 'no NASA SEDAC data here (sea?)');
}

// ---------- one metric ----------

/** One number for a place, or null where the source has none. */
export async function measure(id: MetricId, p: PlaceInput, manifest: LiveManifest | null): Promise<Measure> {
  switch (id) {
    case 'pop':
      return population(p);
    case 'area':
      return cityArea(p);
    case 'density':
      return density(p);
    case 'green':
    case 'ndvi': {
      const img = variableById.ndvi.imagery!;
      const date = lastJuly(img.last);
      const v = await sampleLayer('ndvi', date, p.lat, p.lon, p.radiusKm);
      if (!v.length) return none(`немає знімка NASA MODIS за липень ${date.slice(0, 4)} тут`, `no NASA MODIS image for July ${date.slice(0, 4)} here`);
      const note = { uk: `коло ${p.radiusKm} км, липень ${date.slice(0, 4)}, NASA MODIS`, en: `${p.radiusKm} km circle, July ${date.slice(0, 4)}, NASA MODIS` };
      // Green: the share of the circle where plants are dense (NDVI 0.5 and more).
      return id === 'green' ? { value: (100 * v.filter((x) => x >= 0.5).length) / v.length, note } : { value: mean(v), note };
    }
    case 'heat': {
      const img = variableById.lst.imagery!;
      const date = lastJuly(img.last);
      const v = mean(await sampleLayer('lst', date, p.lat, p.lon, p.radiusKm));
      return Number.isFinite(v)
        ? { value: v, note: { uk: `коло ${p.radiusKm} км, удень, липень ${date.slice(0, 4)}, NASA MODIS`, en: `${p.radiusKm} km circle, daytime, July ${date.slice(0, 4)}, NASA MODIS` } }
        : none(`немає знімка NASA MODIS за липень ${date.slice(0, 4)} тут`, `no NASA MODIS image for July ${date.slice(0, 4)} here`);
    }
    case 'industry':
    case 'works': {
      const o = await osmIndustry(p.lat, p.lon, p.radiusKm);
      const v = o?.[id];
      // No answer from every server: say so, it is not "nothing there".
      if (!o) return failed('OpenStreetMap');
      if (v === undefined || !Number.isFinite(v)) return failed('OpenStreetMap');
      // Per 100 km²: a bigger circle holds more of everything.
      const km2 = Math.round(circleKm2(p.radiusKm));
      return {
        value: per100Km2(v, p.radiusKm),
        note: { uk: `${v} у колі ${p.radiusKm} км (${km2} км²), OpenStreetMap, зараз`, en: `${v} in the ${p.radiusKm} km circle (${km2} km²), OpenStreetMap, now` },
      };
    }
    case 'fires': {
      if (!manifest?.fires) return failed('NASA FIRMS');
      const f = await loadFiresNear(manifest, p.lat, p.lon, 30).catch(() => null);
      return f ? { value: f.count, note: { uk: 'за 48 год у 30 км, NASA FIRMS', en: '48 h within 30 km, NASA FIRMS' } } : failed('NASA FIRMS');
    }
    case 'aqi': {
      const m = await nearestStation(p.lat, p.lon, manifest, 25).catch(() => undefined);
      if (m === undefined) return failed('мережі станцій', 'the station networks', true);
      if (!m) return none('немає станції ближче 25 км', 'no station within 25 km');
      const a = age(m.station.time);
      return { value: m.station.aqi, km: m.km, note: { uk: `станція за ${Math.round(m.km)} км, ${a.uk}`, en: `station ${Math.round(m.km)} km away, ${a.en}` } };
    }
    case 'rad': {
      const list = await loadRadiation().catch(() => null);
      if (!list) return failed('мережі станцій', 'the station networks', true);
      let best: { usv: number; km: number; time: string } | null = null;
      for (const s of list) {
        const km = distanceKm(p.lat, p.lon, s.lat, s.lon);
        if (km <= 30 && (!best || km < best.km)) best = { usv: s.usv, km, time: s.time };
      }
      if (!best) return none('немає станції ближче 30 км', 'no station within 30 km');
      const a = age(best.time);
      return { value: best.usv, km: best.km, note: { uk: `станція за ${Math.round(best.km)} км, ${a.uk}`, en: `station ${Math.round(best.km)} km away, ${a.en}` } };
    }
    case 'temp':
    case 'rain': {
      const c = await powerClimate(p.lat, p.lon);
      if (!c) return failed('NASA POWER');
      // The years the response names; 2001-2025 is what the API answered with in December 2026.
      const [y0, y1] = c.years ?? [2001, 2025];
      return { value: c[id], note: { uk: `у центральній точці, середнє ${y0}–${y1}, NASA POWER`, en: `at the centre point, mean ${y0}–${y1}, NASA POWER` } };
    }
    case 'elev': {
      const v = await elevation(p.lat, p.lon);
      return v === null ? failed('Open-Meteo') : { value: v, note: { uk: 'у центральній точці, Copernicus DEM (Open-Meteo)', en: 'at the centre point, Copernicus DEM (Open-Meteo)' } };
    }
  }
}
