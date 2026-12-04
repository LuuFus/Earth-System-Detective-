// Distances and directions from a point (the pin on the area map): how far each place is and on
// which side of the pin, and how far the nearest road, power line or river is, measured to the
// line itself and not only to the points its geometry happens to have.

import type { Box, Place } from './area';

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
