// Distances and directions from a point (the pin on the area map): how far each place is and on
// which side of the pin, and how far the nearest road, power line or river is, measured to the
// line itself and not only to the points its geometry happens to have.

import type { Box, Place } from './area';
import { overpass } from './placeStats';

export type LatLon = { lat: number; lon: number };
export type Compass = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw';

const KM = 111.32;
const rad = (d: number) => (d * Math.PI) / 180;
const COMPASS: Compass[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'];

/** Flat map around `origin`, in km: x to the east, y to the north (good for a few tens of km). */
const flat = (origin: LatLon, p: LatLon) => ({ x: (p.lon - origin.lon) * KM * Math.cos(rad(origin.lat)), y: (p.lat - origin.lat) * KM });

/** The direction from one point to another: degrees from north, clockwise, 0 to 360. */
export const bearingDeg = (from: LatLon, to: LatLon): number => {
  const { x, y } = flat(from, to);
  return (((Math.atan2(x, y) * 180) / Math.PI) + 360) % 360;
};

/** The side of the horizon a bearing points to, one of eight. */
export const compass = (deg: number): Compass => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** The nearest point of any of the lines to `p`, and how far it is in km; null when there are no lines. */
export const nearestOnLines = (lines: LatLon[][], p: LatLon): { km: number; at: LatLon } | null => {
  let best: { km: number; at: LatLon } | null = null;
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      const a = line[i];
      const b = line[i + 1] ?? a;
      const A = flat(p, a);
      const B = flat(p, b);
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const len2 = dx * dx + dy * dy;
      // How far along the segment the closest point lies (0 at a, 1 at b); p is the origin.
      const s = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(A.x * dx + A.y * dy) / len2));
      const km = Math.hypot(A.x + s * dx, A.y + s * dy);
      if (!best || km < best.km) best = { km, at: { lat: a.lat + s * (b.lat - a.lat), lon: a.lon + s * (b.lon - a.lon) } };
    }
  }
  return best;
};

/** The places with their distance and direction from the pin, nearest first. */
export const placesFrom = (places: Place[], pin: LatLon): (Place & { km: number; dir: Compass })[] =>
  places
    .map((pl) => ({ ...pl, km: Math.hypot(flat(pin, pl).x, flat(pin, pl).y), dir: compass(bearingDeg(pin, pl)) }))
    .sort((a, z) => a.km - z.km);

/**
 * How far from `p` the area box padded by `padDeg` degrees reaches in every direction, km: the
 * radius within which what was fetched for that padded box is complete. Zero or less when `p` is
 * outside it (nothing was fetched there).
 */
export const coveredKm = (b: Box, padDeg: number, p: LatLon): number => {
  const kmLat = Math.min(p.lat - (b.s - padDeg), b.n + padDeg - p.lat) * KM;
  const kmLon = Math.min(p.lon - (b.w - padDeg), b.e + padDeg - p.lon) * KM * Math.cos(rad(p.lat));
  return Math.min(kmLat, kmLon);
};

// ---------- the way by road, and the settlement's borders ----------

/**
 * A way from the pin to a place: by road when a routing service found one, else a straight line, with
 * why: a router answered that there is no road route (`noRoute`), or none of them answered (`noAnswer`).
 */
export type Route = { km: number; minutes: number; walkKm: number; line: LatLon[] } & ({ source: 'osrm' | 'valhalla' } | { source: 'straight'; why: 'noRoute' | 'noAnswer' });

const distKm = (a: LatLon, b: LatLon) => {
  const { x, y } = flat(a, b);
  return Math.hypot(x, y);
};
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Reads an OSRM "route" answer; null when it holds no route. `from` is where the line starts. */
export const parseOsrm = (json: unknown, from: LatLon): Route | null => {
  if (!isRecord(json) || !Array.isArray(json.routes) || !isRecord(json.routes[0])) return null;
  const r = json.routes[0];
  const distance = num(r.distance);
  const duration = num(r.duration);
  const coords = isRecord(r.geometry) && Array.isArray(r.geometry.coordinates) ? (r.geometry.coordinates as unknown[]) : [];
  if (distance === null || duration === null || coords.length < 2) return null;
  const line = coords.map((c) => ({ lat: (c as number[])[1], lon: (c as number[])[0] }));
  // The service snaps the pin to the nearest road: its own figure for that walk, else measured here.
  const snap = Array.isArray(json.waypoints) && isRecord(json.waypoints[0]) ? num(json.waypoints[0].distance) : null;
  return { km: distance / 1000, minutes: Math.round(duration / 60), walkKm: snap !== null ? snap / 1000 : distKm(from, line[0]), line: [from, ...line], source: 'osrm' };
};

/** Decodes an encoded polyline (Google's format; Valhalla uses 6 decimals, OSRM's default is 5). */
export const decodePolyline = (s: string, precision: 5 | 6): LatLon[] => {
  const factor = 10 ** precision;
  const out: LatLon[] = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  // One signed number, packed five bits at a time.
  const next = () => {
    let result = 0;
    let shift = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i < s.length);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < s.length) {
    lat += next();
    lon += next();
    out.push({ lat: lat / factor, lon: lon / factor });
  }
  return out;
};

/** Reads a Valhalla "route" answer; null when it holds no route. */
export const parseValhalla = (json: unknown, from: LatLon): Route | null => {
  if (!isRecord(json) || !isRecord(json.trip) || !isRecord(json.trip.summary)) return null;
  const km = num(json.trip.summary.length);
  const time = num(json.trip.summary.time);
  const leg = Array.isArray(json.trip.legs) ? json.trip.legs[0] : null;
  if (km === null || time === null || !isRecord(leg) || typeof leg.shape !== 'string') return null;
  const line = decodePolyline(leg.shape, 6);
  if (line.length < 2) return null;
  return { km, minutes: Math.round(time / 60), walkKm: distKm(from, line[0]), line: [from, ...line], source: 'valhalla' };
};

/** The straight line between two points, for when no road route is found (`why` says whether a router said so). */
export const straightRoute = (from: LatLon, to: LatLon, why: 'noRoute' | 'noAnswer'): Route => ({ km: distKm(from, to), minutes: 0, walkKm: 0, line: [from, to], source: 'straight', why });

/**
 * Whether a router's answer says there is no road route: OSRM's NoRoute or NoSegment (no road near a
 * point), Valhalla's errors 170, 171 and 442 (unconnected places, no road near, no path).
 */
export const saysNoRoute = (json: unknown): boolean =>
  isRecord(json) && ((typeof json.code === 'string' && ['NoRoute', 'NoSegment'].includes(json.code)) || (typeof json.error_code === 'number' && [170, 171, 442].includes(json.error_code)));

const ROUTE_MS = 12_000;

/**
 * Fetches JSON with a time limit, also stopping when `signal` aborts. A router says "no route" with a
 * 4xx answer, so the body of any answer below 500 (except "too many requests") is kept; null when the
 * service did not answer, answered 5xx or 429, or sent no JSON.
 */
const fetchJson = async (url: string, signal?: AbortSignal): Promise<{ json: unknown } | null> => {
  const ctrl = new AbortController();
  const stop = () => ctrl.abort();
  signal?.addEventListener('abort', stop);
  const timer = window.setTimeout(stop, ROUTE_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    return r.status < 500 && r.status !== 429 ? { json: await r.json() } : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
};

/**
 * The way by car from one point to another: OSRM, then Valhalla, else the straight line. The straight
 * line says `noRoute` when a router answered that there is none, `noAnswer` when neither answered.
 */
export async function routeTo(from: LatLon, to: LatLon, signal?: AbortSignal): Promise<Route> {
  const osrm = await fetchJson(`https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=full&geometries=geojson`, signal);
  const viaOsrm = osrm && parseOsrm(osrm.json, from);
  if (viaOsrm) return viaOsrm;
  if (signal?.aborted) return straightRoute(from, to, 'noAnswer');
  const query = JSON.stringify({ locations: [{ lat: from.lat, lon: from.lon }, { lat: to.lat, lon: to.lon }], costing: 'auto' });
  const valhalla = await fetchJson(`https://valhalla1.openstreetmap.de/route?json=${encodeURIComponent(query)}`, signal);
  const viaValhalla = valhalla && parseValhalla(valhalla.json, from);
  if (viaValhalla) return viaValhalla;
  return straightRoute(from, to, [osrm, valhalla].some((a) => a && saysNoRoute(a.json)) ? 'noRoute' : 'noAnswer');
}

const same = (a: LatLon, b: LatLon) => a.lat === b.lat && a.lon === b.lon;

/** Joins boundary ways end to end into closed rings (a way may run either direction); open leftovers are dropped. */
export const ringsFromWays = (ways: LatLon[][]): LatLon[][] => {
  const left = ways.filter((w) => w.length > 1);
  const rings: LatLon[][] = [];
  while (left.length) {
    const ring = [...left.shift()!];
    let grew = true;
    while (grew && !same(ring[0], ring[ring.length - 1])) {
      grew = false;
      const end = ring[ring.length - 1];
      const i = left.findIndex((w) => same(w[0], end) || same(w[w.length - 1], end));
      if (i >= 0) {
        const [w] = left.splice(i, 1);
        ring.push(...(same(w[0], end) ? w : [...w].reverse()).slice(1));
        grew = true;
      }
    }
    if (ring.length > 3 && same(ring[0], ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
};

type OverpassGeom = { lat: number; lon: number }[];
type OverpassEl = {
  type: string;
  tags?: Record<string, string>;
  geometry?: OverpassGeom;
  members?: { type: string; role: string; geometry?: OverpassGeom }[];
};

/** The outer boundary ways of an Overpass element: a closed way is its own, a relation has outer members. */
const outerWays = (el: OverpassEl): LatLon[][] =>
  el.type === 'relation'
    ? (el.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry as LatLon[])
    : el.geometry
      ? [el.geometry]
      : [];

/**
 * The elements of an Overpass answer. Overpass says a query ran out of time or memory with a normal
 * 200 answer that has a "remark" and no (or empty) elements, so such an answer is not "nothing
 * found": it throws, and only a real answer (an elements list, possibly empty) is returned.
 */
export const overpassElements = (json: unknown): OverpassEl[] => {
  if (!isRecord(json) || typeof json.remark === 'string' || !Array.isArray(json.elements)) throw new Error('Overpass gave no answer');
  return json.elements as OverpassEl[];
};

const SETTLEMENT = '"place"~"^(city|town|village|hamlet)$"';
// The server stops a query after 20 s, before the client's own 25 s limit, so the two never race.
const HEAD = '[out:json][timeout:20];';
const ask = async (query: string): Promise<OverpassEl[]> => overpassElements(await overpass<unknown>(query));

/**
 * The biggest area (km²) a settlement of each kind can plausibly cover. Admin levels 8 to 10 are a
 * whole rural municipality in some countries (Brazil, Russia), with forest and fields: such an
 * outline is not the settlement's border.
 */
export const MAX_SETTLEMENT_KM2: Record<Place['kind'], number> = { hamlet: 100, village: 100, town: 400, city: 2500 };

/** The area inside the rings, km² (each ring flat around its first point; the rings hold no holes). */
export const ringsKm2 = (rings: LatLon[][]): number =>
  rings.reduce((sum, ring) => {
    let twice = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = flat(ring[0], ring[i]);
      const b = flat(ring[0], ring[(i + 1) % ring.length]);
      twice += a.x * b.y - b.x * a.y;
    }
    return sum + Math.abs(twice) / 2;
  }, 0);

/**
 * Whether an outline is a settlement's and not a municipality's: no bigger than its kind allows. The
 * kind is the area's own place tag, else that of a known place with the same name; an area that
 * names neither is held to the smallest limit, as it does not show it is a town or a city.
 */
export const plausibleOutline = (tags: Record<string, string> | undefined, rings: LatLon[][], places: Place[]): boolean => {
  const tagged = tags?.place;
  const names = [tags?.name, tags?.['name:uk'], tags?.['name:en']].filter(Boolean);
  const kind = tagged && tagged in MAX_SETTLEMENT_KM2 ? (tagged as Place['kind']) : (places.find((p) => names.includes(p.name))?.kind ?? 'village');
  return ringsKm2(rings) <= MAX_SETTLEMENT_KM2[kind];
};

/**
 * The most local settlement area (admin level 8 to 10, or a place-tagged area) that contains the
 * point and is no bigger than its kind allows (`plausibleOutline`); `prefer` wins on a name match.
 */
const areaContaining = async (at: LatLon, prefer: string | null, places: Place[]): Promise<{ name: string; rings: LatLon[][] } | null> => {
  const els = await ask(
    `${HEAD}is_in(${at.lat.toFixed(5)},${at.lon.toFixed(5)})->.a;(rel(pivot.a)["boundary"="administrative"]["admin_level"~"^(8|9|10)$"];rel(pivot.a)[${SETTLEMENT}];way(pivot.a)[${SETTLEMENT}];);out geom;`,
  );
  const found = els
    .map((el) => ({ el, name: el.tags?.name ?? el.tags?.['name:uk'] ?? '', rings: ringsFromWays(outerWays(el)) }))
    .filter((c) => c.name && c.rings.length && plausibleOutline(c.el.tags, c.rings, places))
    .sort((a, z) => Number(z.name === prefer) - Number(a.name === prefer) || Number(z.el.tags?.admin_level ?? 0) - Number(a.el.tags?.admin_level ?? 0))[0];
  return found ? { name: found.name, rings: found.rings } : null;
};

/**
 * The borders of the settlement the pin is in (an administrative area of level 8 to 10, or an area
 * tagged as a settlement, of a plausible size for its kind: `places` tell the kind by name). When
 * none contains the pin, the borders of `near` (the nearest place that is on the area or close to the
 * pin): its area, else the built-up land around it; then `pinInside` is false. Null when
 * OpenStreetMap answered and has nothing (or only outlines too big to be a settlement's), which is
 * "no border found", not "outside"; throws when Overpass gave no real answer.
 */
export async function settlementOutline(
  pin: LatLon,
  near: Place | null,
  places: Place[] = [],
): Promise<{ name: string; rings: LatLon[][]; kind: 'admin' | 'residential'; pinInside: boolean } | null> {
  const known = near ? [near, ...places] : places;
  const here = await areaContaining(pin, near?.name ?? null, known);
  if (here) return { ...here, kind: 'admin', pinInside: true };
  if (!near) return null;
  const there = await areaContaining(near, near.name, known);
  if (there) return { ...there, kind: 'admin', pinInside: false };
  const built = await ask(`${HEAD}way["landuse"="residential"](around:1500,${near.lat.toFixed(5)},${near.lon.toFixed(5)});out geom;`);
  const rings = ringsFromWays(built.flatMap(outerWays));
  return rings.length ? { name: near.name, rings, kind: 'residential', pinInside: false } : null;
}
