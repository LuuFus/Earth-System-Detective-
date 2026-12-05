// Whether a place in Ukraine is occupied, since when, or when it was liberated: read from the
// week-by-week occupied territory (DeepState) the site already has, so it shows wherever a place is
// named (the analysis, a city's card, under the pointer) without any layer turned on. The first
// frame is the line before 24 February 2022: Crimea and the parts of Donbas occupied since 2014.

import type { OccFrame, OccHistory } from './frontHistory';

export type Occupation =
  /** Occupied now, since 2014 or since a date (the week DeepState first showed it occupied). */
  | { kind: 'occupied'; since: string; pre: boolean }
  /** Occupied once and liberated: the week it was free again. */
  | { kind: 'liberated'; since: string; on: string }
  | { kind: 'free' };

/** Even-odd test of a point against flat [lon, lat, ...] rings. */
export function insideRings(rings: ArrayLike<number>[], lat: number, lon: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const xi = r[i];
      const yi = r[i + 1];
      const xj = r[j];
      const yj = r[j + 1];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Bounding boxes of rings, so most frames are skipped without the full test. */
const boxes = new WeakMap<ArrayLike<number>, [number, number, number, number]>();
function ringBox(r: ArrayLike<number>): [number, number, number, number] {
  let b = boxes.get(r);
  if (!b) {
    let w = Infinity;
    let s = Infinity;
    let e = -Infinity;
    let n = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      w = Math.min(w, r[i]);
      e = Math.max(e, r[i]);
      s = Math.min(s, r[i + 1]);
      n = Math.max(n, r[i + 1]);
    }
    b = [w, s, e, n];
    boxes.set(r, b);
  }
  return b;
}

function inFrame(f: Pick<OccFrame, 'rings'>, lat: number, lon: number): boolean {
  const near = f.rings.filter((r) => {
    const [w, s, e, n] = ringBox(r);
    return lon >= w && lon <= e && lat >= s && lat <= n;
  });
  // Holes need their outer ring: test every ring of the frame once one box holds the point.
  return near.length > 0 && insideRings(f.rings, lat, lon);
}

/** The story of one place through the frames: occupied now, liberated, or never occupied. */
export function occupationAt(frames: Pick<OccFrame, 'rings' | 'date' | 'pre'>[], lat: number, lon: number): Occupation {
  let since: { date: string; pre: boolean } | null = null;
  let freedOn: string | null = null;
  for (const f of frames) {
    const occupied = inFrame(f, lat, lon);
    if (occupied && !since) since = { date: f.date, pre: f.pre };
    if (occupied) freedOn = null;
    else if (since && !freedOn) freedOn = f.date;
  }
  if (!since) return { kind: 'free' };
  if (freedOn) return { kind: 'liberated', since: since.date, on: freedOn };
  return { kind: 'occupied', since: since.date, pre: since.pre };
}

/**
 * The north where Russian forces held ground from 24 February to early April 2022 (parts of the
 * Kyiv, Chernihiv, Sumy and Zhytomyr regions: Bucha, Hostomel, Borodianka, the Chornobyl zone),
 * before the first DeepState week of 3 April 2022. A rough box, used only to say that the history
 * does not cover those weeks there, never to call a place occupied.
 */
export const EARLY_NORTH = { s: 50.2, n: 52.4, w: 29.0, e: 35.7 };
export const inEarlyNorth = (lat: number, lon: number) => lat >= EARLY_NORTH.s && lat <= EARLY_NORTH.n && lon >= EARLY_NORTH.w && lon <= EARLY_NORTH.e;

/** Whether a place is inside the history's box at all (outside it there is nothing to load). */
export const nearUkraine = (h: Pick<OccHistory, 'box'> | null, lat: number, lon: number) =>
  h ? lat >= h.box.s && lat <= h.box.n && lon >= h.box.w && lon <= h.box.e : lat >= 44 && lat <= 52.5 && lon >= 22 && lon <= 40.3;

/** Whether a place is occupied in the last frame (the line now): quick enough for every pointer move. */
export const occupiedNow = (h: Pick<OccHistory, 'frames'>, lat: number, lon: number) => h.frames.length > 0 && inFrame(h.frames[h.frames.length - 1], lat, lon);

/** The share of Ukraine occupied in the last frame, 0-1. */
export const occupiedShare = (h: OccHistory) => (h.frames.length ? h.frames[h.frames.length - 1].area / h.ukraineKm2 : 0);
