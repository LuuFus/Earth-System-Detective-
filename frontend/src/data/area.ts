// What open data says about an area chosen on the globe (a box of latitude and longitude), part by
// part; each part is read on its own and a part that fails leaves only itself out:
// - the land: MODIS land cover (500 m), shares of each class;
// - the ground: heights on a grid (Copernicus DEM 90 m through Open-Meteo) and how steep it is;
// - the soil: ISRIC SoilGrids (our 5 km tiles), and its type from ISRIC's service when it answers;
// - the climate: NASA POWER climatology 2001-2025 (rain, temperature, frost, sun, wind);
// - water: where water was seen from 1984 to 2021 (JRC Global Surface Water, 30 m), rivers, dams and
//   reservoirs (OpenStreetMap) and how high the area is above them;
// - fires: how often VIIRS saw fire in the area, one day a week over two years (NASA FIRMS archive),
//   and the burnt areas of the Copernicus EFFIS service;
// - people: villages and towns, roads and power lines nearby (OpenStreetMap), population density
//   (NASA SEDAC), protected areas (OpenStreetMap);
// - vegetation: July greenness (NDVI, NASA MODIS);
// - in Ukraine: whether it was occupied (DeepState), how far the front and Russia are.

import { detectionsNear, type FireLayer } from '../components/globe/mvt';
import { distanceToRings, landClass, type LandClass } from './fireCause';
import { loadOccHistory } from './frontHistory';
import { countryAt, loadCountries } from './geo';
import { loadColorMap, lookup } from './colormaps';
import { distanceKm } from './nearby';
import { effisFires, type EffisResult, type FireDay } from './areaFires';
import { RIVER_PAD_DEG } from './floodZone';
import { nearestOnLines, type LatLon } from './areaPlaces';
import { lastJuly, overpass, sampleLayer } from './placeStats';
import { soilIn, type Soil } from './soil';
import { variableById } from './variables';
import { inEarlyNorth, insideRings, occupationAt, type Occupation } from './occupation';
import { loadCities, nearestCity } from './cities';
import type { Text } from './variables';

export type Box = { s: number; w: number; n: number; e: number };

const KM = 111.32;
export const centre = (b: Box) => ({ lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 });

/** Width and height in km, and the area in km². */
export function boxSize(b: Box): { width: number; height: number; area: number } {
  const c = Math.cos((((b.s + b.n) / 2) * Math.PI) / 180);
  const width = (b.e - b.w) * KM * c;
  const height = (b.n - b.s) * KM;
  return { width, height, area: width * height };
}

/** "s,w,n,e" in a link, back to a box; null when it is not one (or not a sensible size). */
export function parseBox(text: string | null): Box | null {
  const v = (text ?? '').split(',').map(Number);
  if (v.length !== 4 || !v.every(Number.isFinite)) return null;
  const [s, w, n, e] = v;
  if (s >= n || w >= e || s < -90 || n > 90 || w < -180 || e > 180) return null;
  return { s, w, n, e };
}

export const boxText = (b: Box) => [b.s, b.w, b.n, b.e].map((x) => x.toFixed(4)).join(',');

/** The largest side an area may have (km): beyond it the numbers would average whole regions. */
export const MAX_SIDE_KM = 150;

/** A frame being dragged: its width and height in km, and whether a side is over the limit. */
export function liveSize(b: Box): { width: number; height: number; over: boolean } {
  const { width, height } = boxSize(b);
  return { width, height, over: Math.max(width, height) > MAX_SIDE_KM };
}

// ---------- the land ----------

export type LandShares = { shares: [LandClass, number][]; water: number };

/** Shares of each land class over the box (MODIS land cover, its newest year); water separately. */
export async function landIn(b: Box): Promise<LandShares | null> {
  const img = variableById.landcover.imagery!;
  const map = await loadColorMap('landcover');
  if (!map) return null;
  const c = centre(b);
  let pixels = await rawPixels(img.layer, img.last.slice(0, 10), b);
  if (!pixels.length) pixels = await rawPixels(img.layer, img.last.slice(0, 10), { s: c.lat - 0.003, n: c.lat + 0.003, w: c.lon - 0.003, e: c.lon + 0.003 });
  const counts = new Map<LandClass, number>();
  let total = 0;
  let water = 0;
  for (const [r, g, bl] of pixels) {
    const hit = lookup(map, r, g, bl);
    const cls = hit?.entry.label ? landClass(hit.entry.label) : null;
    if (!cls) continue;
    total++;
    if (cls === 'water') water++;
    else counts.set(cls, (counts.get(cls) ?? 0) + 1);
  }
  if (!total) return null;
  return { shares: [...counts].map(([k, v]) => [k, v / total] as [LandClass, number]).sort((a, z) => z[1] - a[1]), water: water / total };
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/** The RGB of every pixel of a GIBS 500 m layer (level 7) inside a box, at most about 40 000. */
async function rawPixels(layer: string, date: string, b: Box): Promise<[number, number, number][]> {
  const z = 7;
  const span = 288 / 2 ** z;
  const px = span / 512;
  // Big boxes: every k-th pixel.
  const k = Math.max(1, Math.ceil(Math.sqrt(((b.n - b.s) / px) * ((b.e - b.w) / px) / 40_000)));
  const out: [number, number, number][] = [];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  for (let r = Math.floor((90 - b.n) / span); r <= Math.floor((90 - b.s) / span); r++) {
    for (let c = Math.floor((b.w + 180) / span); c <= Math.floor((b.e + 180) / span); c++) {
      const img = await loadImage(`https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/${layer}/default/${date}/500m/${z}/${r}/${c}.png`);
      if (!img) continue;
      ctx.clearRect(0, 0, 512, 512);
      ctx.drawImage(img, 0, 0, 512, 512);
      const data = ctx.getImageData(0, 0, 512, 512).data;
      const north = 90 - r * span;
      const west = -180 + c * span;
      for (let y = Math.max(0, Math.floor((north - b.n) / px)); y <= Math.min(511, Math.floor((north - b.s) / px)); y += k) {
        for (let x = Math.max(0, Math.floor((b.w - west) / px)); x <= Math.min(511, Math.floor((b.e - west) / px)); x += k) {
          const i = (y * 512 + x) * 4;
          if (data[i + 3] < 128) continue;
          out.push([data[i], data[i + 1], data[i + 2]]);
        }
      }
    }
  }
  return out;
}

// ---------- heights ----------

export type Relief = {
  min: number;
  max: number;
  mean: number;
  /** Steepest and typical slope between grid points, %. */
  slopeMax: number;
  slopeMedian: number;
  points: number;
  /** The distance between neighbouring grid points, km (the slopes are averaged over it). */
  spacingKm: number;
  /** The grid: each point and its height (for "how much of the area lies low over the river"). */
  grid: { lat: number; lon: number; h: number }[];
};

/** Heights at the points (Open-Meteo, Copernicus DEM), up to 100 a request. */
async function heights(points: { lat: number; lon: number }[]): Promise<number[] | null> {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 100) {
    const part = points.slice(i, i + 100);
    const url = `https://api.open-meteo.com/v1/elevation?latitude=${part.map((p) => p.lat.toFixed(5)).join(',')}&longitude=${part.map((p) => p.lon.toFixed(5)).join(',')}`;
    let got: number[] | null = null;
    // The free service allows bursts and then asks to wait a moment: one more try.
    for (let attempt = 0; attempt < 2 && !got; attempt++) {
      try {
        if (attempt) await new Promise((res) => window.setTimeout(res, 2500));
        const r = await fetch(url);
        if (!r.ok) continue;
        const d = (await r.json()) as { elevation?: number[] };
        if (d.elevation && d.elevation.length === part.length) got = d.elevation;
      } catch {
        // try again
      }
    }
    if (!got) return null;
    out.push(...got);
  }
  return out;
}

const GRID = 9;

/** The ground on a 9 x 9 grid over the box: lowest, highest, mean height and slopes. */
export async function reliefIn(b: Box): Promise<Relief | null> {
  const pts: { lat: number; lon: number }[] = [];
  for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) pts.push({ lat: b.s + ((i + 0.5) / GRID) * (b.n - b.s), lon: b.w + ((j + 0.5) / GRID) * (b.e - b.w) });
  const h = await heights(pts);
  if (!h) return null;
  const { width, height } = boxSize(b);
  const dx = (width * 1000) / GRID;
  const dy = (height * 1000) / GRID;
  const slopes: number[] = [];
  for (let i = 0; i < GRID; i++) {
    for (let j = 0; j < GRID; j++) {
      const v = h[i * GRID + j];
      if (j + 1 < GRID) slopes.push((100 * Math.abs(h[i * GRID + j + 1] - v)) / dx);
      if (i + 1 < GRID) slopes.push((100 * Math.abs(h[(i + 1) * GRID + j] - v)) / dy);
    }
  }
  slopes.sort((a, z) => a - z);
  return {
    min: Math.min(...h),
    max: Math.max(...h),
    mean: h.reduce((a, x) => a + x, 0) / h.length,
    slopeMax: slopes[slopes.length - 1] ?? 0,
    slopeMedian: slopes[slopes.length >> 1] ?? 0,
    points: h.length,
    spacingKm: Math.max(dx, dy) / 1000,
    grid: pts.map((p, i) => ({ ...p, h: h[i] })),
  };
}

// ---------- climate ----------

export type Climate = {
  rain: number; // mm a year
  rainMonths: number[]; // mm each month
  temp: number; // °C, yearly mean
  tempMonths: number[]; // °C, monthly means
  /**
   * Monthly means of the daily highest and lowest temperature, °C. NASA POWER's climatology has no
   * parameter for them (T2M_MAX_AVG and T2M_MIN_AVG are the yearly extremes, not the usual day and
   * night), so these are NaN and the seasons fallback shows only the mean temperature and rain.
   */
  dayMonths: number[];
  nightMonths: number[];
  /** The hottest day and the coldest night of a usual year (the mean of each year's extreme), °C. */
  hottest: number;
  coldest: number;
  /** The records of 2001-2025, °C. */
  recordHot: number;
  recordCold: number;
  frostDays: number; // a year
  sun: number; // kWh/m² a day
  wind: number; // m/s at 2 m
  humidity: number; // %
  /** Months with a mean of 5 °C or more: when plants grow. */
  growingMonths: number;
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** How much colder the air gets per metre up (the standard lapse rate). */
const LAPSE = 0.0065;

/**
 * The climate moved to another height: NASA POWER describes a cell about 50 km wide at that cell's
 * mean height, so in the mountains (and in deep valleys) the temperatures are shifted by the
 * standard lapse rate, and the growing months counted again.
 */
export function atHeight(c: Climate & { cellHeight: number }, height: number): Climate & { cellHeight: number; shifted: number } {
  const dt = -(height - c.cellHeight) * LAPSE;
  if (!Number.isFinite(dt) || Math.abs(dt) < 0.3) return { ...c, shifted: 0 };
  const tempMonths = c.tempMonths.map((t) => t + dt);
  return {
    ...c,
    temp: c.temp + dt,
    tempMonths,
    dayMonths: c.dayMonths.map((t) => t + dt),
    nightMonths: c.nightMonths.map((t) => t + dt),
    hottest: c.hottest + dt,
    coldest: c.coldest + dt,
    growingMonths: tempMonths.filter((t) => t >= 5).length,
    // A rough rule of ours, not from a source: each degree colder adds about nine frosty days a year,
    // up to every day. The page says so next to the correction.
    frostDays: Math.min(365, Math.max(0, c.frostDays - dt * 9)),
    shifted: dt,
  };
}

export async function climateAt(lat: number, lon: number): Promise<(Climate & { cellHeight: number }) | null> {
  try {
    const r = await fetch(
      `https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=PRECTOTCORR,T2M,T2M_MAX,T2M_MIN,T2M_MAX_AVG,T2M_MIN_AVG,FROST_DAYS,ALLSKY_SFC_SW_DWN,WS2M,RH2M&community=AG&longitude=${lon.toFixed(3)}&latitude=${lat.toFixed(3)}&format=JSON`,
    );
    if (!r.ok) return null;
    const d = (await r.json()) as { geometry?: { coordinates?: number[] }; properties?: { parameter?: Record<string, Record<string, number>> } };
    const p = d.properties?.parameter;
    if (!p?.T2M || !p.PRECTOTCORR) return null;
    const ok = (v: number | undefined) => (Number.isFinite(v) && v! > -900 ? v! : NaN);
    const rainMonths = MONTHS.map((m, i) => ok(p.PRECTOTCORR[m]) * DAYS[i]);
    const tempMonths = MONTHS.map((m) => ok(p.T2M[m]));
    // T2M_MAX_AVG / T2M_MIN_AVG are the mean of each year's warmest day / coldest night of the month
    // (Kyiv: July 32.6 and January -21.8 °C, against ERA5 means of 26.5 and -3.0): fine for "the hottest
    // day of a usual year", wrong for a usual day or night.
    const maxMonths = MONTHS.map((m) => ok(p.T2M_MAX_AVG?.[m]));
    const minMonths = MONTHS.map((m) => ok(p.T2M_MIN_AVG?.[m]));
    return {
      rain: rainMonths.reduce((a, x) => a + x, 0),
      rainMonths,
      temp: ok(p.T2M.ANN),
      tempMonths,
      dayMonths: MONTHS.map(() => NaN),
      nightMonths: MONTHS.map(() => NaN),
      hottest: Math.max(...maxMonths.filter(Number.isFinite)),
      coldest: Math.min(...minMonths.filter(Number.isFinite)),
      recordHot: ok(p.T2M_MAX?.ANN),
      recordCold: ok(p.T2M_MIN?.ANN),
      frostDays: ok(p.FROST_DAYS?.ANN),
      // MJ/m² a day to kWh/m² a day.
      sun: ok(p.ALLSKY_SFC_SW_DWN?.ANN) / 3.6,
      wind: ok(p.WS2M?.ANN),
      humidity: ok(p.RH2M?.ANN),
      growingMonths: tempMonths.filter((t) => t >= 5).length,
      // The height of NASA POWER's cell (its third coordinate).
      cellHeight: Number(d.geometry?.coordinates?.[2] ?? NaN),
    };
  } catch {
    return null;
  }
}

// ---------- surface water (JRC Global Surface Water) ----------

export type WaterHistory = { /** Shares of the box: water nearly always (75% of the time or more), sometimes (5-75%), seldom (under 5%). */ permanent: number; sometimes: number; seldom: number; sampled: number };

/** Where water was seen 1984-2021 (JRC GSW "occurrence": the blue channel is the % of time). */
export async function waterIn(b: Box): Promise<WaterHistory | null> {
  const { width, height } = boxSize(b);
  // A zoom level with about 30 m to 300 m pixels, so the box is a few hundred pixels across.
  const side = Math.max(width, height);
  const z = Math.max(8, Math.min(13, Math.round(Math.log2((40075 * Math.cos((centre(b).lat * Math.PI) / 180)) / (side / 300) / 256))));
  const n = 2 ** z;
  const tx = (lon: number) => ((lon + 180) / 360) * n;
  const ty = (lat: number) => {
    const r = (lat * Math.PI) / 180;
    return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  };
  const x0 = tx(b.w);
  const x1 = tx(b.e);
  const y0 = ty(b.n);
  const y1 = ty(b.s);
  if ((Math.floor(x1) - Math.floor(x0) + 1) * (Math.floor(y1) - Math.floor(y0) + 1) > 16) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  let permanent = 0;
  let sometimes = 0;
  let seldom = 0;
  let sampled = 0;
  let fetched = 0;
  for (let ty0 = Math.floor(y0); ty0 <= Math.floor(y1); ty0++) {
    for (let tx0 = Math.floor(x0); tx0 <= Math.floor(x1); tx0++) {
      const img = await loadImage(`https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/${z}/${tx0}/${ty0}.png`);
      // A missing tile is land with no water at all.
      fetched++;
      const data = img ? (ctx.clearRect(0, 0, 256, 256), ctx.drawImage(img, 0, 0), ctx.getImageData(0, 0, 256, 256).data) : null;
      for (let y = Math.max(0, Math.floor((y0 - ty0) * 256)); y < Math.min(256, Math.ceil((y1 - ty0) * 256)); y++) {
        for (let x = Math.max(0, Math.floor((x0 - tx0) * 256)); x < Math.min(256, Math.ceil((x1 - tx0) * 256)); x++) {
          sampled++;
          if (!data) continue;
          const i = (y * 256 + x) * 4;
          if (data[i + 3] === 0) continue;
          const pct = (data[i + 2] / 255) * 100;
          if (pct >= 75) permanent++;
          else if (pct >= 5) sometimes++;
          else seldom++;
        }
      }
    }
  }
  if (!sampled || !fetched) return null;
  return { permanent: permanent / sampled, sometimes: sometimes / sampled, seldom: seldom / sampled, sampled };
}

// ---------- OpenStreetMap: places, rivers, dams, roads, protected land ----------

export type Place = { name: string; kind: 'city' | 'town' | 'village' | 'hamlet'; km: number; lat: number; lon: number; inside: boolean };
export type Dam = { name: string; km: number; lat: number; lon: number; height: number | null };
/** A river: its name, how far from the area (0: it crosses it), and points of its bed in and near the area. */
export type River = { name: string; km: number; lat: number; lon: number; points: { lat: number; lon: number }[] };
export type Osm = {
  /** The 12 places nearest the middle of the box (the title and the house verdict use these). */
  places: Place[];
  /** Every named place found around the box, nearest the middle first (for ranking from a moved pin). */
  placesAll: Place[];
  /** Nearest river or canal, within 10 km of the box. */
  river: River | null;
  /** Whether rivers, roads and power lines were read (their request can fail on its own). */
  linesKnown: boolean;
  /** Whether dams, reservoirs and protected areas were read. */
  aroundKnown: boolean;
  /** Dams at least 300 m long and reservoirs of at least 1 km², within 40 km. */
  dams: Dam[];
  reservoirs: { name: string; km: number; lat: number; lon: number; height: number | null; km2: number }[];
  /** Nearest main road (motorway to tertiary) and power line, km from the middle of the box. */
  roadKm: number | null;
  powerKm: number | null;
  /** Whether a main road or a power line passes through the box itself. */
  roadCrosses: boolean;
  powerCrosses: boolean;
  /** Their points, for the map and for distances from a moved pin (cut to a few km around the box). */
  roads: LatLon[][];
  power: LatLon[][];
  /** The sea coast around the box, same cut. */
  coast: LatLon[][];
  /** Lakes and reservoirs of 20 km² and more (by their bounds, so a long thin one can pass) within the wide box. */
  lakes: { name: string; km2: number; lat: number; lon: number }[];
  /** Protected areas over the box, with the share of the box their bounds cover (an overestimate). */
  protectedAreas: { name: string; share: number }[];
};

type OsmEl = {
  type: string;
  tags?: Record<string, string>;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  geometry?: { lat: number; lon: number }[];
};

const boxText4 = (b: Box) => `${b.s.toFixed(4)},${b.w.toFixed(4)},${b.n.toFixed(4)},${b.e.toFixed(4)}`;
const bb = (b: Box, pad: number) => `${(b.s - pad).toFixed(4)},${(b.w - pad).toFixed(4)},${(b.n + pad).toFixed(4)},${(b.e + pad).toFixed(4)}`;

/** The box padded by `km` on every side: degrees of longitude are shorter by cos(latitude), so each axis is converted on its own. */
export function padKm(b: Box, km: number): Box {
  const dLat = km / KM;
  // At the pole-ward edge, where a degree of longitude is the shortest.
  const dLon = km / (KM * Math.max(0.05, Math.cos((Math.min(89, Math.max(Math.abs(b.s), Math.abs(b.n))) * Math.PI) / 180)));
  return { s: b.s - dLat, w: b.w - dLon, n: b.n + dLat, e: b.e + dLon };
}

/** How far around the area the settlements, dams and lakes are searched, km (one number for the code and the text). */
export const AROUND_KM = 35;

export async function osmAround(b: Box): Promise<Osm | null> {
  const c = centre(b);
  const wide = boxText4(padKm(b, AROUND_KM));
  // Two light requests that fail apart: what is around (places, dams, reservoirs, protected land),
  // and the lines (rivers, main roads, power lines), their geometry cut to a few km around the box
  // (whole roads near a city made the answer a megabyte and the servers gave up).
  const around = `[out:json][timeout:25];
(node["place"~"^(city|town|village|hamlet)$"](${wide});
 way["waterway"="dam"](${wide}); way["man_made"="dam"](${wide});
 nwr["water"~"^(lake|reservoir)$"](${wide});
 nwr["boundary"="protected_area"](${bb(b, 0)}); nwr["leisure"="nature_reserve"](${bb(b, 0)}););
out center bb tags qt;`;
  const lineBox = bb(b, 0.06);
  const lines = `[out:json][timeout:25];
(way["waterway"~"^(river|canal)$"](${bb(b, RIVER_PAD_DEG)});
 way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](${lineBox});
 way["power"="line"](${lineBox});
 way["natural"="coastline"](${lineBox}););
out geom(${bb(b, RIVER_PAD_DEG)}) tags qt;`;
  const [d1, d2] = await Promise.all([overpass<{ elements?: OsmEl[] }>(around, 20_000), overpass<{ elements?: OsmEl[] }>(lines, 20_000)]);
  if (!d1?.elements && !d2?.elements) return null;
  const d = { elements: [...(d1?.elements ?? []), ...(d2?.elements ?? [])] };
  const linesKnown = !!d2?.elements;
  const at = (e: OsmEl) => e.center ?? (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
  const nameOf = (t?: Record<string, string>) => t?.['name:uk'] ?? t?.name ?? t?.['name:en'] ?? '';
  const inBox = (lat: number, lon: number) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e;
  /** Distance from the box (0 inside it) to a point, km. */
  const fromBox = (lat: number, lon: number) => (inBox(lat, lon) ? 0 : distanceKm(Math.min(b.n, Math.max(b.s, lat)), Math.min(b.e, Math.max(b.w, lon)), lat, lon));
  const places: Place[] = [];
  const dams: Dam[] = [];
  const reservoirs: Osm['reservoirs'] = [];
  const protectedAreas = new Map<string, number>();
  const rivers = new Map<string, River>();
  /** Size of a feature's bounds: km² and the longer side in km. */
  const extent = (e: OsmEl) => {
    if (!e.bounds) return { km2: 0, side: 0 };
    const w = (e.bounds.maxlon - e.bounds.minlon) * KM * Math.cos((c.lat * Math.PI) / 180);
    const h = (e.bounds.maxlat - e.bounds.minlat) * KM;
    return { km2: w * h, side: Math.max(w, h) };
  };
  const roads: LatLon[][] = [];
  const power: LatLon[][] = [];
  const coast: LatLon[][] = [];
  const lakes: Osm['lakes'] = [];
  let roadCrosses = false;
  let powerCrosses = false;
  for (const e of d.elements) {
    const t = e.tags ?? {};
    if (e.geometry) {
      // Lines: the nearest of their points.
      let best = Infinity;
      let bestAt: { lat: number; lon: number } | null = null;
      for (const g of e.geometry) {
        const km = fromBox(g.lat, g.lon);
        if (km < best) {
          best = km;
          bestAt = g;
        }
      }
      if (!bestAt) continue;
      if (t.waterway) {
        // One river is often many ways: keep its points together under its name.
        const key = nameOf(t) || `#${t.waterway}${bestAt.lat.toFixed(2)}`;
        const r = rivers.get(key) ?? { name: nameOf(t), km: best, ...bestAt, points: [] };
        if (best < r.km) Object.assign(r, { km: best, ...bestAt });
        for (const g of e.geometry) if (fromBox(g.lat, g.lon) <= 3) r.points.push(g);
        rivers.set(key, r);
      } else if (t.highway) {
        roads.push(e.geometry);
        if (best === 0) roadCrosses = true;
      } else if (t.power) {
        power.push(e.geometry);
        if (best === 0) powerCrosses = true;
      } else if (t.natural === 'coastline') coast.push(e.geometry);
      continue;
    }
    const p = at(e);
    if (!p) continue;
    if (t.place) places.push({ name: nameOf(t), kind: t.place as Place['kind'], km: distanceKm(c.lat, c.lon, p.lat, p.lon), lat: p.lat, lon: p.lon, inside: inBox(p.lat, p.lon) });
    else if (t.waterway === 'dam' || t.man_made === 'dam') {
      // Farm ponds have dams too: only those of a real reservoir (300 m long and more).
      if (extent(e).side >= 0.3) dams.push({ name: nameOf(t), km: fromBox(p.lat, p.lon), lat: p.lat, lon: p.lon, height: null });
    } else if (t.water === 'reservoir' || t.water === 'lake') {
      const { km2 } = extent(e);
      if (km2 >= 20) lakes.push({ name: nameOf(t), km2, lat: p.lat, lon: p.lon });
      if (t.water === 'reservoir' && km2 >= 1) reservoirs.push({ name: nameOf(t), km: fromBox(p.lat, p.lon), lat: p.lat, lon: p.lon, height: null, km2 });
    } else if (t.boundary === 'protected_area' || t.leisure === 'nature_reserve') {
      // The share of the box under the area's bounds (a rectangle: it can only overstate).
      const bd = e.bounds;
      const share = bd ? (Math.max(0, Math.min(b.n, bd.maxlat) - Math.max(b.s, bd.minlat)) * Math.max(0, Math.min(b.e, bd.maxlon) - Math.max(b.w, bd.minlon))) / ((b.n - b.s) * (b.e - b.w)) : 1;
      const name = nameOf(t) || '—';
      protectedAreas.set(name, Math.max(protectedAreas.get(name) ?? 0, share));
    }
  }
  places.sort((a, z) => a.km - z.km);
  dams.sort((a, z) => a.km - z.km);
  reservoirs.sort((a, z) => a.km - z.km);
  // The river nearest the box; up to 12 points of its bed spread along it, for its level here.
  const river = [...rivers.values()].sort((a, z) => a.km - z.km)[0] ?? null;
  if (river) {
    if (!river.points.length) river.points = [{ lat: river.lat, lon: river.lon }];
    const step = Math.max(1, Math.ceil(river.points.length / 12));
    river.points = river.points.filter((_, i) => i % step === 0).slice(0, 12);
  }
  return {
    places: places.filter((p) => p.name).slice(0, 12),
    placesAll: places.filter((p) => p.name),
    river,
    linesKnown,
    aroundKnown: !!d1?.elements,
    dams: dams.slice(0, 5),
    reservoirs: reservoirs.slice(0, 5),
    roadKm: nearestOnLines(roads, c)?.km ?? null,
    powerKm: nearestOnLines(power, c)?.km ?? null,
    roadCrosses,
    powerCrosses,
    roads,
    power,
    coast,
    lakes: lakes.sort((a, z) => z.km2 - a.km2).slice(0, 5),
    protectedAreas: [...protectedAreas].filter(([n, sh]) => n !== '—' && sh > 0).map(([name, share]) => ({ name, share })).sort((a, z) => z.share - a.share).slice(0, 5),
  };
}

export type WaterHeights = {
  /** The river's level: its lowest bed point near the area. */
  river: number | null;
  /** Each bed point with its height (the river falls along its way). */
  bed: { lat: number; lon: number; h: number }[];
  dams: (number | null)[];
  reservoirs: (number | null)[];
};

/**
 * Settlements from Photon (komoot's search over OpenStreetMap), for when every Overpass server is
 * busy: the nearest cities, towns, villages and hamlets to the middle of the box.
 */
export async function photonPlaces(b: Box): Promise<Place[] | null> {
  const c = centre(b);
  const tags = ['city', 'town', 'village', 'hamlet'].map((t) => `osm_tag=place:${t}`).join('&');
  try {
    const ctl = new AbortController();
    const timer = window.setTimeout(() => ctl.abort(), 15_000);
    const r = await fetch(`https://photon.komoot.io/reverse?lat=${c.lat.toFixed(5)}&lon=${c.lon.toFixed(5)}&limit=12&radius=${AROUND_KM}&lang=default&${tags}`, { signal: ctl.signal });
    window.clearTimeout(timer);
    if (!r.ok) return null;
    const d = (await r.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { name?: string; osm_value?: string } }[] };
    const inBox = (lat: number, lon: number) => lat >= b.s && lat <= b.n && lon >= b.w && lon <= b.e;
    return (d.features ?? [])
      .filter((f) => f.properties.name && ['city', 'town', 'village', 'hamlet'].includes(f.properties.osm_value ?? ''))
      .map((f) => {
        const [lon, lat] = f.geometry.coordinates;
        return { name: f.properties.name!, kind: f.properties.osm_value as Place['kind'], km: distanceKm(c.lat, c.lon, lat, lon), lat, lon, inside: inBox(lat, lon) };
      })
      .sort((a, z) => a.km - z.km);
  } catch {
    return null;
  }
}

/** Heights of the river bed and of the dams and reservoirs, to compare with the area. */
export async function waterHeights(osm: Osm): Promise<WaterHeights> {
  const bedPts = osm.river?.points ?? [];
  const pts = [...bedPts, ...osm.dams, ...osm.reservoirs];
  if (!pts.length) return { river: null, bed: [], dams: [], reservoirs: [] };
  const h = await heights(pts);
  if (!h) return { river: null, bed: [], dams: osm.dams.map(() => null), reservoirs: osm.reservoirs.map(() => null) };
  const bed = bedPts.map((p, i) => ({ ...p, h: h[i] }));
  let i = bedPts.length;
  const dams = osm.dams.map(() => h[i++]);
  const reservoirs = osm.reservoirs.map(() => h[i++]);
  return { river: bed.length ? Math.min(...bed.map((x) => x.h)) : null, bed, dams, reservoirs };
}

/**
 * How much of the area lies low over its river: each grid point against the nearest point of the bed
 * (within 6 km; the river falls along its way), the shares within 3 m and 3-8 m above the water.
 */
export function lowOverRiver(relief: Relief, bed: WaterHeights['bed']): { low: number; mid: number; minAbove: number } | null {
  if (!bed.length) return null;
  let low = 0;
  let mid = 0;
  let minAbove = Infinity;
  for (const g of relief.grid) {
    let best = Infinity;
    let level = NaN;
    for (const p of bed) {
      const d = distanceKm(g.lat, g.lon, p.lat, p.lon);
      if (d < best) {
        best = d;
        level = p.h;
      }
    }
    if (best > 6) continue;
    const above = g.h - level;
    minAbove = Math.min(minAbove, above);
    if (above < 3) low++;
    else if (above < 8) mid++;
  }
  const n = relief.grid.length;
  return { low: low / n, mid: mid / n, minAbove: Number.isFinite(minAbove) ? minAbove : NaN };
}

// ---------- fires ----------

export type FireHistory = { /** Days sampled (one a week) and on how many VIIRS saw fire in the box. */ sampled: number; fireDays: number; detections: number; years: number; from: string; to: string; /** The sampled days with fire in the box, with their points. */ days: FireDay[] };

/** VIIRS (NOAA-20) detections in the box one day a week over the last two years. */
export async function firesIn(b: Box, now = Date.now()): Promise<FireHistory | null> {
  const layers: FireLayer[] = (variableById.fires.imagery!.satellites ?? []).filter((l) => l.layer.includes('NOAA20'));
  const days: string[] = [];
  for (let d = 2; d <= 730; d += 7) days.push(new Date(now - d * 86_400_000).toISOString().slice(0, 10));
  const c = centre(b);
  const { width, height } = boxSize(b);
  const radius = Math.hypot(width, height) / 2;
  let sampled = 0;
  let fireDays = 0;
  let detections = 0;
  const fireDaysList: FireDay[] = [];
  // A few days at a time: the archive's tiles come from three servers.
  for (let i = 0; i < days.length; i += 8) {
    const part = await Promise.all(days.slice(i, i + 8).map((d) => detectionsNear(layers, d, c.lat, c.lon, radius)));
    for (const [k, list] of part.entries()) {
      if (!list) continue;
      sampled++;
      const inside = list.filter((x) => !x.low && x.lat >= b.s && x.lat <= b.n && x.lon >= b.w && x.lon <= b.e);
      if (inside.length) {
        fireDays++;
        fireDaysList.push({ date: days[i + k], pts: inside.map((x) => ({ lat: x.lat, lon: x.lon, frp: x.frp, night: x.night })) });
      }
      detections += inside.length;
    }
  }
  if (sampled < 20) return null;
  return { sampled, fireDays, detections, years: 2, from: days[days.length - 1], to: days[0], days: fireDaysList.sort((a, z) => a.date.localeCompare(z.date)) };
}

// ---------- vegetation and people ----------

const mean = (v: number[]) => (v.length ? v.reduce((a, x) => a + x, 0) / v.length : NaN);

export async function greenIn(b: Box): Promise<{ ndvi: number; date: string } | null> {
  const img = variableById.ndvi.imagery!;
  const c = centre(b);
  // July in the north, January in the south: the height of summer.
  const date = c.lat >= 0 ? lastJuly(img.last) : `${Number(img.last.slice(0, 4))}-01-01`;
  let v = await sampleLayer('ndvi', date, c.lat, c.lon, 0, b);
  if (!v.length) v = await sampleLayer('ndvi', date, c.lat, c.lon, 2);
  return v.length ? { ndvi: mean(v), date } : null;
}

export async function densityIn(b: Box): Promise<number | null> {
  const c = centre(b);
  let v = await sampleLayer('population', 'default', c.lat, c.lon, 0, b);
  if (!v.length) v = await sampleLayer('population', 'default', c.lat, c.lon, 2);
  return v.length ? mean(v) : null;
}

// ---------- the war (Ukraine) ----------

export type WarFacts = {
  /** Some part of the area was occupied in a week of the DeepState history (from 3 April 2022). */
  occupiedEver: boolean;
  /** Some part of the area is occupied in the last week. */
  occupiedNow: boolean;
  /** The share of the area (of a 5 × 5 grid of points) occupied in the last week, and in any week. */
  nowShare: number;
  everShare: number;
  since: string | null;
  /**
   * The area is in the north occupied in February and March 2022, before the history starts, and
   * the history shows no occupation: those weeks are simply not in the data.
   */
  earlyGap: boolean;
  /** Distances from the middle of the area, km. */
  frontKm: number;
  borderKm: number | null;
};

/** A grid of n × n points over the area, corners included. */
function gridOver(b: Box, n: number): LatLon[] {
  const out: LatLon[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.push({ lat: b.s + ((b.n - b.s) * i) / (n - 1), lon: b.w + ((b.e - b.w) * j) / (n - 1) });
  return out;
}

export async function warAt(b: Box, country: string | null): Promise<WarFacts | null> {
  const c = centre(b);
  if (country !== 'UA') return null;
  const [occ, shapes] = await Promise.all([loadOccHistory().catch(() => null), loadCountries().catch(() => null)]);
  if (!occ?.frames.length) return null;
  const frames = occ.frames.filter((f) => !f.pre);
  if (!frames.length) return null;
  // Each point's story through the weeks since April 2022 (the 2014 line is a frame of its own, left out).
  const pts = gridOver(b, 5);
  const stories = pts.map((p) => occupationAt(frames, p.lat, p.lon));
  const ever = stories.filter((o): o is Exclude<Occupation, { kind: 'free' }> => o.kind !== 'free');
  const since = ever.length ? ever.map((o) => o.since).sort()[0] : null;
  const last = frames[frames.length - 1];
  const nowShare = pts.filter((p) => insideRings(last.rings, p.lat, p.lon)).length / pts.length;
  const ru = shapes?.get('RU');
  return {
    occupiedEver: ever.length > 0,
    occupiedNow: nowShare > 0,
    nowShare,
    everShare: ever.length / pts.length,
    since,
    earlyGap: ever.length === 0 && [c, ...pts].some((p) => inEarlyNorth(p.lat, p.lon)),
    frontKm: Math.round(distanceToRings(last.rings, c.lat, c.lon)),
    borderKm: ru ? Math.round(distanceToRings(ru.rings, c.lat, c.lon)) : null,
  };
}

// ---------- the nearest town ----------

async function townNear(b: Box): Promise<{ name: Text; km: number } | null> {
  const c = centre(b);
  const near = nearestCity(await loadCities(), c.lat, c.lon, 300);
  return near ? { name: { uk: near.city.uk, en: near.city.en }, km: near.km } : null;
}

// ---------- everything ----------

export type AreaFacts = {
  box: Box;
  country: { code: string; uk: string; en: string } | null;
  land?: LandShares | null;
  relief?: Relief | null;
  soil?: Soil | null;
  /** At the area's height (see atHeight): `shifted` is the correction in °C, 0 when none was needed. */
  climate?: (Climate & { cellHeight?: number; shifted?: number }) | null;
  water?: WaterHistory | null;
  osm?: Osm | null;
  heights?: WaterHeights | null;
  fires?: FireHistory | null;
  /** Burnt areas of the box from EFFIS, with their dates (null: EFFIS did not answer at all). */
  effis?: EffisResult | null;
  green?: { ndvi: number; date: string } | null;
  density?: number | null;
  war?: WarFacts | null;
  /** The nearest town of the site's list (Natural Earth), for the title when OpenStreetMap is slow. */
  town?: { name: Text; km: number } | null;
};

export type AreaPart = Exclude<keyof AreaFacts, 'box' | 'country'>;

/** Reads every part; `onPart` gets each as soon as it arrives (undefined: still loading, null: no data). */
export async function readArea(b: Box, onPart: (part: AreaPart | 'country', value: unknown) => void): Promise<void> {
  const c = centre(b);
  const country = await countryAt(c.lat, c.lon).catch(() => null);
  onPart('country', country ? { code: country.code, uk: country.uk, en: country.en } : null);
  const run = <T,>(part: AreaPart, p: Promise<T>) => p.then((v) => onPart(part, v)).catch(() => onPart(part, null));
  // OpenStreetMap through Overpass; its settlements from Photon when Overpass has none to give.
  const osm = osmAround(b)
    .catch(() => null)
    .then(async (o): Promise<Osm | null> => {
      if (o?.places.length) return o;
      const places = await photonPlaces(b);
      if (!places) return o;
      return o ? { ...o, places, placesAll: places } : { places, placesAll: places, river: null, linesKnown: false, aroundKnown: false, dams: [], reservoirs: [], roadKm: null, powerKm: null, roadCrosses: false, powerCrosses: false, roads: [], power: [], coast: [], lakes: [], protectedAreas: [] };
    });
  const relief = reliefIn(b).catch(() => null);
  await Promise.all([
    run('land', landIn(b)),
    run('relief', relief),
    run('soil', soilIn(b)),
    run(
      'climate',
      Promise.all([climateAt(c.lat, c.lon), relief]).then(([cl, r]) => (cl ? (r && Number.isFinite(cl.cellHeight) ? atHeight(cl, r.mean) : { ...cl, shifted: 0 }) : null)),
    ),
    run('water', waterIn(b)),
    run('osm', osm),
    run('heights', osm.then((o) => (o ? waterHeights(o) : null))),
    run('fires', firesIn(b)),
    run('effis', effisFires(b)),
    run('green', greenIn(b)),
    run('density', densityIn(b)),
    run('war', warAt(b, country?.code ?? null)),
    run('town', townNear(b)),
  ]);
}
