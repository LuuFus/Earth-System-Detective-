// The topsoil (0-30 cm) of a place or an area, from the tiles built by backend/geo/build_soil.py
// (ISRIC SoilGrids 2.0, 5 km): humus (organic carbon), acidity, texture, nitrogen and the capacity
// to hold nutrients. And the soil type (WRB reference group, "Chernozems"), which only ISRIC's own
// service can give: it is slow and sometimes does not answer, so it is asked with a time limit.

import type { Box } from '../components/globe/sources';

export type SoilProp = 'soc' | 'phh2o' | 'clay' | 'sand' | 'nitrogen' | 'cec';

/** Means over the area in plain units: g/kg of organic carbon, pH, % clay/sand/silt, g/kg nitrogen, cmol(+)/kg. */
export type Soil = { soc: number; ph: number; clay: number; sand: number; silt: number; nitrogen: number; cec: number; cells: number };

type Index = { deg: number; cells: number; props: SoilProp[]; nodata: number; tiles: string[] };

const BASE = `${import.meta.env.BASE_URL}data/soil/`;
let index: Promise<Index> | null = null;
const tiles = new Map<string, Promise<Uint8Array | null>>();

function loadIndex(): Promise<Index> {
  if (!index) {
    index = fetch(`${BASE}index.json`).then((r) => {
      if (!r.ok) throw new Error(`soil index ${r.status}`);
      return r.json() as Promise<Index>;
    });
    index.catch(() => (index = null));
  }
  return index;
}

function loadTile(name: string): Promise<Uint8Array | null> {
  let p = tiles.get(name);
  if (!p) {
    p = fetch(`${BASE}${name}.bin`)
      .then((r) => {
        if (!r.ok || !r.body) throw new Error(`soil ${name} ${r.status}`);
        return new Response(r.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
      })
      .then((b) => new Uint8Array(b));
    p.catch(() => tiles.delete(name));
    tiles.set(name, p);
  }
  return p;
}

/** The stored bytes to plain units: soc g/kg, pH x 10, clay and sand %, nitrogen g/kg x 10, cec cmol(+)/kg. */
const SCALE: Record<SoilProp, number> = { soc: 1, phh2o: 0.1, clay: 1, sand: 1, nitrogen: 0.1, cec: 1 };

/** The mean topsoil over a box (cells of about 5 km whose centre lies in it, or the nearest one). Null when there is no soil (water, ice). */
export async function soilIn(box: Box): Promise<Soil | null> {
  const idx = await loadIndex();
  const n = idx.cells;
  const step = idx.deg / n;
  // A box smaller than a cell takes the cell under its middle.
  const midLat = (box.s + box.n) / 2;
  const midLon = (box.w + box.e) / 2;
  const s = box.n - box.s < step ? midLat : box.s;
  const nn = box.n - box.s < step ? midLat : box.n;
  const w = box.e - box.w < step ? midLon : box.w;
  const e = box.e - box.w < step ? midLon : box.e;
  const sums: Record<SoilProp, number> = { soc: 0, phh2o: 0, clay: 0, sand: 0, nitrogen: 0, cec: 0 };
  const counts: Record<SoilProp, number> = { soc: 0, phh2o: 0, clay: 0, sand: 0, nitrogen: 0, cec: 0 };
  let cells = 0;
  for (let lat0 = Math.floor(s / idx.deg) * idx.deg; lat0 <= nn; lat0 += idx.deg) {
    for (let lon0 = Math.floor(w / idx.deg) * idx.deg; lon0 <= e; lon0 += idx.deg) {
      const name = `${lat0}_${lon0}`;
      if (!idx.tiles.includes(name)) continue;
      const data = await loadTile(name);
      if (!data) continue;
      // Rows north to south: the cells whose centre is in the box, or else the one the box lies in.
      const top = lat0 + idx.deg;
      const span = (lo: number, hi: number, inside: number): [number, number] => {
        const a = Math.max(0, Math.ceil(lo - 0.5 - 1e-9));
        const b = Math.min(n - 1, Math.floor(hi - 0.5 + 1e-9));
        if (a <= b) return [a, b];
        const k = Math.min(n - 1, Math.max(0, Math.floor(inside)));
        return [k, k];
      };
      const [r0, r1] = span((top - nn) / step, (top - s) / step, (top - midLat) / step);
      const [c0, c1] = span((w - lon0) / step, (e - lon0) / step, (midLon - lon0) / step);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const at = r * n + c;
          let any = false;
          idx.props.forEach((p, k) => {
            const v = data[k * n * n + at];
            if (v === idx.nodata) return;
            sums[p] += v;
            counts[p]++;
            any = true;
          });
          if (any) cells++;
        }
      }
    }
  }
  if (!cells) return null;
  const mean = (p: SoilProp) => (counts[p] ? (sums[p] / counts[p]) * SCALE[p] : NaN);
  const clay = mean('clay');
  const sand = mean('sand');
  return { soc: mean('soc'), ph: mean('phh2o'), clay, sand, silt: Math.max(0, 100 - clay - sand), nitrogen: mean('nitrogen'), cec: mean('cec'), cells };
}

/** The soil type (WRB reference group) and the next two, in per cent (0-100), as ISRIC gives them. */
export type SoilType = { name: string | null; probability: number; others: [string, number][] };

/**
 * The most likely soil type and the next two, from ISRIC's service. `name` is null when ISRIC answered
 * with no class (water, built-up land: no soil there); the whole result is null when the service did
 * not answer in time (or answered an error): the two are different messages.
 */
export async function soilType(lat: number, lon: number, ms = 45_000): Promise<SoilType | null> {
  const ctl = new AbortController();
  const timer = window.setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`https://rest.isric.org/soilgrids/v2.0/classification/query?lon=${lon.toFixed(4)}&lat=${lat.toFixed(4)}&number_classes=3`, { signal: ctl.signal });
    if (!r.ok) return null;
    const d = (await r.json()) as { wrb_class_name?: string | null; wrb_class_probability?: [string, number][] };
    if (!d.wrb_class_name) return { name: null, probability: 0, others: [] };
    const list = d.wrb_class_probability ?? [];
    return { name: d.wrb_class_name, probability: list[0]?.[1] ?? 0, others: list.slice(1) };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
