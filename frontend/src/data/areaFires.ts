// The fires of an area as events with dates, not only a count of days:
// - burnt areas from EFFIS (Copernicus, MODIS-based): outline, first and last day, hectares, land cover;
// - fire events from the NASA FIRMS weekly sample (VIIRS): detections close in space and time make one;
// - the two merged (a FIRMS event inside a burnt area belongs to it), grouped by year;
// - how long a fire really burnt, from daily FIRMS around its dates.
// A source that fails gives null ("no answer"); an empty list means it answered and had no fires.

import { detectionsNear, type FireLayer } from '../components/globe/mvt';
import type { Box } from './area';
import type { LatLon } from './areaPlaces';
import type { CauseId, Confidence, Explanation } from './fireCause';
import { distanceKm } from './nearby';
import { variableById } from './variables';

export type FireDay = { date: string; pts: { lat: number; lon: number; frp: number; night: boolean }[] };

/** Shares 0..1 of what burnt. */
export type FireLand = { forest: number; grass: number; crop: number; other: number };

export type FireSpan = { first: string; last: string; length: number };

/** A span with what it leaves out: the window was cut at 40 days (`capped`) and some days could not be read (`unread`). */
export type BurnSpan = FireSpan & { capped: boolean; unread: number };

export type AreaFire = {
  id: string;
  source: 'effis' | 'firms';
  /** First and last day, YYYY-MM-DD. */
  start: string;
  end: string;
  ha: number | null;
  land: FireLand | null;
  lat: number;
  lon: number;
  /** The burnt area's rings (EFFIS only). */
  outline: LatLon[][] | null;
  /** The FIRMS sample days that saw this fire, and how many detections they held. */
  firmsDays: string[];
  detections: number;
  /** Where FIRMS saw it on those days (FIRMS events only): how long it burnt is checked around these. */
  points?: LatLon[];
  /** How long it burnt by daily FIRMS (set once `burnSpan` has been asked). */
  span?: BurnSpan | null;
};

const DAY = 86_400_000;
const time = (date: string) => Date.parse(`${date}T00:00:00Z`);
const addDays = (date: string, n: number) => new Date(time(date) + n * DAY).toISOString().slice(0, 10);

// ---------- EFFIS ----------

const EFFIS = 'https://maps.effis.emergency.copernicus.eu/effis';
/** EFFIS's burnt areas: the MODIS archive (2000 on) and the near-real-time layer for the current season. */
const EFFIS_LAYERS = ['ms:modis.ba.poly', 'ms:effis.nrt.ba.poly'];

type Ring = LatLon[];

/** The outer rings of a Polygon or MultiPolygon (GeoJSON [lon, lat]); holes are left out. */
function outerRings(geometry: unknown): Ring[] {
  const g = geometry as { type?: string; coordinates?: unknown } | null;
  if (!g || !Array.isArray(g.coordinates)) return [];
  const polygons = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  const rings: Ring[] = [];
  for (const poly of polygons as unknown[]) {
    const outer = Array.isArray(poly) ? poly[0] : null;
    if (!Array.isArray(outer)) continue;
    const ring: Ring = [];
    for (const p of outer as unknown[]) {
      if (Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) ring.push({ lat: p[1], lon: p[0] });
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}

/** Signed area of a ring and its centre of gravity (degrees; fine for the size of a fire). */
function ringCentroid(ring: Ring): { area: number; lat: number; lon: number } {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const cross = p.lon * q.lat - q.lon * p.lat;
    a += cross;
    cx += (p.lon + q.lon) * cross;
    cy += (p.lat + q.lat) * cross;
  }
  if (Math.abs(a) < 1e-12) return { area: 0, lat: ring.reduce((s, p) => s + p.lat, 0) / ring.length, lon: ring.reduce((s, p) => s + p.lon, 0) / ring.length };
  return { area: Math.abs(a / 2), lat: cy / (3 * a), lon: cx / (3 * a) };
}

/** The centre of the biggest ring: for a fire in pieces, the piece that burnt most. */
function centroid(rings: Ring[]): LatLon {
  const parts = rings.map(ringCentroid).sort((a, z) => z.area - a.area);
  return { lat: parts[0].lat, lon: parts[0].lon };
}

/** Whether a point lies inside any of the rings (ray casting). */
function inRings(rings: Ring[], p: LatLon): boolean {
  for (const ring of rings) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if (a.lat > p.lat !== b.lat > p.lat && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

const share = (props: Record<string, unknown>, keys: string[]) => keys.reduce((s, k) => s + (Number(props[k]) || 0), 0) / 100;

/** EFFIS keeps land cover as percentages in strings; absent when it gives none of them. */
function landOf(props: Record<string, unknown>): FireLand | null {
  const keys = ['BROADLEA', 'CONIFER', 'MIXED', 'SCLEROPH', 'TRANSIT', 'OTHERNATLC', 'AGRIAREAS', 'ARTIFSURF', 'OTHERLC'];
  if (!keys.some((k) => Number.isFinite(Number(props[k])) && props[k] !== '' && props[k] != null)) return null;
  return {
    forest: share(props, ['BROADLEA', 'CONIFER', 'MIXED', 'TRANSIT', 'SCLEROPH']),
    grass: share(props, ['OTHERNATLC']),
    crop: share(props, ['AGRIAREAS']),
    other: share(props, ['ARTIFSURF', 'OTHERLC']),
  };
}

/** The burnt areas of an EFFIS GeoJSON answer that touch the box; each id once. */
export function parseEffis(json: unknown, box: Box, layer: 'archive' | 'nrt' = 'archive'): AreaFire[] {
  const features = (json as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out = new Map<string, AreaFire>();
  for (const f of features as { geometry?: unknown; properties?: Record<string, unknown> }[]) {
    const props = f?.properties;
    if (!props) continue;
    const id = `effis-${layer}-${String(props.id ?? '')}`;
    const start = String(props.FIREDATE ?? '').slice(0, 10);
    if (props.id == null || String(props.id) === '' || !/^\d{4}-\d{2}-\d{2}$/.test(start) || out.has(id)) continue;
    const rings = outerRings(f.geometry);
    if (!rings.length) continue;
    const lats = rings.flat().map((p) => p.lat);
    const lons = rings.flat().map((p) => p.lon);
    if (Math.max(...lats) < box.s || Math.min(...lats) > box.n || Math.max(...lons) < box.w || Math.min(...lons) > box.e) continue;
    const end = String(props.FINALDATE ?? '').slice(0, 10);
    const ha = Number(props.AREA_HA);
    out.set(id, {
      id,
      source: 'effis',
      start,
      end: /^\d{4}-\d{2}-\d{2}$/.test(end) && end >= start ? end : start,
      ha: props.AREA_HA != null && props.AREA_HA !== '' && Number.isFinite(ha) ? ha : null,
      land: landOf(props),
      ...centroid(rings),
      outline: rings,
      firmsDays: [],
      detections: 0,
    });
  }
  return [...out.values()];
}

/** What EFFIS gave: the fires, the layers that did not answer and whether a layer hit the request's limit. */
export type EffisResult = { fires: AreaFire[]; missing: ('archive' | 'nrt')[]; truncated: boolean };

const MAX_FEATURES = 500;

/** The near-real-time layer repeats burns of the archive under other ids: same start (a day apart at most) and centre (1 km). */
export function dedupeEffis(archive: AreaFire[], nrt: AreaFire[]): AreaFire[] {
  const fresh = nrt.filter((n) => !archive.some((a) => Math.abs(time(a.start) - time(n.start)) <= DAY && distanceKm(a.lat, a.lon, n.lat, n.lon) <= 1));
  return [...archive, ...fresh];
}

/** The two layers' answers (null: failed) put together; null only when both failed. */
export function effisResult(archive: unknown | null, nrt: unknown | null, box: Box, max = MAX_FEATURES): EffisResult | null {
  if (archive === null && nrt === null) return null;
  const count = (json: unknown) => {
    const f = (json as { features?: unknown } | null)?.features;
    return Array.isArray(f) ? f.length : 0;
  };
  return {
    fires: dedupeEffis(archive === null ? [] : parseEffis(archive, box, 'archive'), nrt === null ? [] : parseEffis(nrt, box, 'nrt')),
    missing: [...(archive === null ? ['archive' as const] : []), ...(nrt === null ? ['nrt' as const] : [])],
    truncated: [archive, nrt].some((j) => j !== null && count(j) >= max),
  };
}

/** Burnt areas in a box from both EFFIS layers; null when neither answered. */
export async function effisFires(box: Box): Promise<EffisResult | null> {
  const bbox = `${box.s},${box.w},${box.n},${box.e},EPSG:4326`;
  const read = async (typename: string): Promise<unknown | null> => {
    // A server that hangs is a failed layer, not a part that loads for ever.
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30_000);
    try {
      const r = await fetch(`${EFFIS}?service=WFS&version=1.1.0&request=GetFeature&typename=${typename}&bbox=${bbox}&outputformat=geojson&maxfeatures=${MAX_FEATURES}`, { signal: ctl.signal });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
  const [archive, nrt] = await Promise.all(EFFIS_LAYERS.map(read));
  return effisResult(archive, nrt, box);
}

// ---------- FIRMS events ----------

/** A FIRMS event spans at most this many days, its first and last day included; a later detection starts a new one. */
export const MAX_EVENT_DAYS = 21;

const nearestKm = (a: LatLon[], b: LatLon[]) => {
  let best = Infinity;
  for (const p of a) for (const q of b) best = Math.min(best, distanceKm(p.lat, p.lon, q.lat, q.lon));
  return best;
};

/** One day's detections in clusters: each within `km` of another of its cluster (the same for any order of the points). */
function dayClusters(pts: LatLon[], km: number): LatLon[][] {
  const parent = pts.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  for (let i = 0; i < pts.length; i++)
    for (let j = i + 1; j < pts.length; j++) if (distanceKm(pts[i].lat, pts[i].lon, pts[j].lat, pts[j].lon) <= km) parent[root(j)] = root(i);
  const out = new Map<number, LatLon[]>();
  pts.forEach((p, i) => out.set(root(i), [...(out.get(root(i)) ?? []), p]));
  return [...out.values()];
}

/**
 * Detections of the sample days grouped into events. A day's detections first make clusters (each
 * within `km` of another); a cluster joins the event that is still open (its latest sample day at
 * most `gapDays` before, its first day at most `maxDays` days back, both days counted) and whose
 * detections of that latest day lie within `km`, the nearest such event if several do; else it starts
 * an event. Only the latest day is compared, so fires on most weeks of a season stay separate events
 * instead of one chain that grows for months, and finished events are not looked at again.
 */
export function firmsEvents(days: FireDay[], gapDays = 8, km = 5, maxDays = MAX_EVENT_DAYS): AreaFire[] {
  type Group = { start: string; last: string; lastPts: LatLon[]; pts: LatLon[]; dates: string[] };
  const done: Group[] = [];
  let open: Group[] = [];
  // Days given twice (the same date) are read as one.
  const byDate = new Map<string, LatLon[]>();
  for (const d of days) byDate.set(d.date, [...(byDate.get(d.date) ?? []), ...d.pts.map((p) => ({ lat: p.lat, lon: p.lon }))]);
  for (const [date, pts] of [...byDate].sort((a, z) => a[0].localeCompare(z[0]))) {
    const t = time(date);
    open = open.filter((g) => {
      const alive = t - time(g.last) <= gapDays * DAY && t - time(g.start) <= (maxDays - 1) * DAY;
      if (!alive) done.push(g);
      return alive;
    });
    const joined = new Map<Group, LatLon[]>();
    const started: Group[] = [];
    for (const cluster of dayClusters(pts, km)) {
      let best: Group | null = null;
      let bestKm = Infinity;
      for (const g of open) {
        const d = nearestKm(cluster, g.lastPts);
        if (d <= km && d < bestKm) [best, bestKm] = [g, d];
      }
      if (best) joined.set(best, [...(joined.get(best) ?? []), ...cluster]);
      else started.push({ start: date, last: date, lastPts: cluster, pts: [...cluster], dates: [date] });
    }
    // Updated after the whole day, so each cluster was compared with the event's previous sample day.
    for (const [g, today] of joined) {
      g.pts.push(...today);
      g.dates.push(date);
      g.last = date;
      g.lastPts = today;
    }
    open.push(...started);
  }
  return [...done, ...open]
    .sort((a, z) => a.start.localeCompare(z.start))
    .map((g) => {
      const lat = g.pts.reduce((s, p) => s + p.lat, 0) / g.pts.length;
      const lon = g.pts.reduce((s, p) => s + p.lon, 0) / g.pts.length;
      return {
        id: `firms-${g.start}-${lat.toFixed(3)}-${lon.toFixed(3)}`,
        source: 'firms' as const,
        start: g.start,
        end: g.last,
        ha: null,
        land: null,
        lat,
        lon,
        outline: null,
        firmsDays: g.dates,
        detections: g.pts.length,
        points: g.pts,
      };
    });
}

/**
 * Whether a detection belongs to the fire, for how long it burnt: inside a burnt area's outline, or
 * within 1 km of one of the places FIRMS saw the event (its middle only when the places are unknown).
 */
export function seesFire(f: AreaFire, x: LatLon): boolean {
  if (f.outline) return inRings(f.outline, x);
  return (f.points?.length ? f.points : [f]).some((p) => distanceKm(p.lat, p.lon, x.lat, x.lon) <= 1);
}

/** A FIRMS event seen only a few times: a spot, not a fire worth a line of its own. */
export const isSmall = (f: AreaFire): boolean => f.source === 'firms' && f.detections <= 3;

/**
 * FIRMS events folded into the burnt area they lie in (the event's place inside the outline, a day
 * from 3 days before its start to 7 days after its end); the rest stay. Newest first.
 */
export function mergeFires(effis: AreaFire[], firms: AreaFire[]): AreaFire[] {
  const burns = effis.map((f) => ({ ...f, firmsDays: [...f.firmsDays] }));
  const alone: AreaFire[] = [];
  for (const e of firms) {
    const burn = burns.find((f) => f.outline && inRings(f.outline, e) && e.firmsDays.some((d) => d >= addDays(f.start, -3) && d <= addDays(f.end, 7)));
    if (!burn) {
      alone.push(e);
      continue;
    }
    burn.firmsDays = [...new Set([...burn.firmsDays, ...e.firmsDays])].sort();
    burn.detections += e.detections;
  }
  return [...burns, ...alone].sort((a, z) => z.start.localeCompare(a.start) || z.end.localeCompare(a.end));
}

/** The fires by year, newest year first: big ones in full, the small ones only as days and months. */
export function byYear(fires: AreaFire[]): { year: number; big: AreaFire[]; small: { days: number; months: number[] } }[] {
  const years = new Map<number, { big: AreaFire[]; days: Set<string> }>();
  for (const f of fires) {
    const year = Number(f.start.slice(0, 4));
    const y = years.get(year) ?? { big: [], days: new Set<string>() };
    years.set(year, y);
    if (isSmall(f)) for (const d of f.firmsDays.length ? f.firmsDays : [f.start]) y.days.add(d);
    else y.big.push(f);
  }
  return [...years]
    .sort((a, z) => z[0] - a[0])
    .map(([year, y]) => ({
      year,
      big: y.big.sort((a, z) => (z.ha ?? -1) - (a.ha ?? -1) || z.start.localeCompare(a.start)),
      small: { days: y.days.size, months: [...new Set([...y.days].map((d) => Number(d.slice(5, 7))))].sort((a, z) => a - z) },
    }));
}

// ---------- how long a fire burnt ----------

/** From the first day with fire to the last, over the days asked (hits tell which saw fire; null: not read, left out). */
export function spanFromHits(dates: string[], hits: (boolean | null)[]): FireSpan | null {
  const seen = dates.filter((_, i) => hits[i]).sort();
  if (!seen.length) return null;
  const first = seen[0];
  const last = seen[seen.length - 1];
  return { first, last, length: Math.round((time(last) - time(first)) / DAY) + 1 };
}

/** VIIRS 500 m layers; the first date any of them has data. */
const VIIRS: FireLayer[] = (variableById.fires.imagery!.satellites ?? []).filter((l) => l.layer.includes('VIIRS') && (l.matrix ?? '500m') === '500m');
const VIIRS_FROM = VIIRS.reduce((m, l) => (l.first < m ? l.first : m), '9999-12-31');
const MAX_SPAN_DAYS = 40;

/**
 * How long a fire burnt, by daily FIRMS (all VIIRS satellites): EFFIS burns from 2 days before their
 * start to 5 after their end, FIRMS events 6 days either side of their sample days, at most 40 days
 * (`capped` when the window was longer: its end is then not looked at). A day counts when a detection
 * belongs to the fire (`seesFire`: inside the outline, or within 1 km of a place FIRMS saw the event);
 * days that could not be read are left out and counted in `unread`. Null when no day saw fire or none
 * could be read.
 */
export async function burnSpan(f: AreaFire): Promise<BurnSpan | null> {
  const from = addDays(f.start, f.source === 'effis' ? -2 : -6);
  const to = addDays(f.end, f.source === 'effis' ? 5 : 6);
  const all: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (d >= VIIRS_FROM) all.push(d);
  const dates = all.slice(0, MAX_SPAN_DAYS);
  if (!dates.length) return null;
  // Far enough from the middle to reach every point of the outline, or every place of the event, and 1 km past it.
  const reach = f.outline ? f.outline.flat() : (f.points ?? []);
  const radius = Math.max(1, ...reach.map((p) => distanceKm(f.lat, f.lon, p.lat, p.lon))) + 1;
  const hits: (boolean | null)[] = [];
  // A few days at a time: the archive's tiles come from three servers.
  for (let i = 0; i < dates.length; i += 8) {
    const part = await Promise.all(dates.slice(i, i + 8).map((d) => detectionsNear(VIIRS, d, f.lat, f.lon, radius)));
    for (const list of part) hits.push(list ? list.some((x) => !x.low && seesFire(f, x)) : null);
  }
  const span = spanFromHits(dates, hits);
  return span && { ...span, capped: all.length > dates.length, unread: hits.filter((h) => h === null).length };
}

// ---------- the cause ----------

/** What burnt, by the land cover under the burnt area: the share of half or more wins. */
export function causeFromLand(land: FireLand | null): 'forest' | 'grass' | 'agri' | 'unknown' {
  if (!land) return 'unknown';
  if (land.forest >= 0.5) return 'forest';
  if (land.grass >= 0.5) return 'grass';
  if (land.crop >= 0.5) return 'agri';
  return 'unknown';
}

/** The causes `fireReport` reads from the land around a point: EFFIS's own land shares overrule them. */
const LAND_CAUSES: CauseId[] = ['forest', 'grass', 'savanna', 'shrub', 'wetland', 'agri', 'urban'];

/**
 * The cause to show: `fireReport`'s answer, except that a land-based one (forest, grass, savanna...)
 * gives way to what EFFIS mapped under the burnt area when that disagrees (medium when the share is
 * 0.7 or more, else low). Signals of their own (war, strike, refinery, flare, volcano) always stand.
 * `fromEffis` says the cause comes from the EFFIS land shares.
 */
export function pickCause(explanation: Explanation | null, land: FireLand | null): { cause: CauseId; confidence: Confidence; fromEffis: boolean } {
  const fromLand = causeFromLand(land);
  const own = explanation && explanation.cause !== 'unknown' ? explanation : null;
  if (own && !LAND_CAUSES.includes(own.cause)) return { cause: own.cause, confidence: own.confidence, fromEffis: false };
  if (fromLand === 'unknown') return own ? { cause: own.cause, confidence: own.confidence, fromEffis: false } : { cause: 'unknown', confidence: 'none', fromEffis: false };
  if (own && own.cause === fromLand) return { cause: own.cause, confidence: own.confidence, fromEffis: false };
  const share = fromLand === 'forest' ? land!.forest : fromLand === 'grass' ? land!.grass : land!.crop;
  return { cause: fromLand, confidence: share >= 0.7 ? 'medium' : 'low', fromEffis: true };
}
