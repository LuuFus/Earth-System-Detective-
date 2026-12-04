// Where water has been and where it would go, as map tiles: the "flood zone" recolours JRC Global
// Surface Water (where water was seen 1984-2021) into two plain classes, and the "+N m" slider
// paints the land lower than the nearby river risen by N metres. Both the painted pixels and the
// river's own level are read from the same Terrarium height tiles (Mapzen, on AWS), so the two
// heights compare like with like; the report's other heights (Copernicus through Open-Meteo) are a
// different model and are never mixed in.
//
// The painting is plain arithmetic on pixel arrays, kept free of the map so it can be tested; only
// tilePixels and bedHeights need a browser (fetch and a canvas), when they are called.

import type { LatLon } from './areaPlaces';

/** A point of the river bed with the height of the water there, m. */
export type Bed = { lat: number; lon: number; h: number };
export type Tile = { z: number; x: number; y: number };

/** The height tiles: Terrarium PNGs, 256 px, to zoom 15 (the map asks up to 14). */
export const TERRARIUM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';
/** Each pixel is compared with the nearest bed point no farther than this, km. */
const BED_REACH_KM = 10;
/** The zoom the bed's heights are read at (about 25-40 m pixels). */
const BED_ZOOM = 12;
const KM = 111.32;

/** How far around the box OpenStreetMap is asked for rivers, degrees each way (see osmAround). */
export const RIVER_PAD_DEG = 0.1;

/**
 * How far around the area rivers were really looked for, km: the box padded by `padDeg` degrees is
 * 11 km wider to the north and south, but less to the east and west, where a degree of longitude
 * shrinks with the latitude. The narrower of the two: no river was missed closer than that.
 */
export function checkedRiverKm(lat: number, padDeg = RIVER_PAD_DEG): number {
  return Math.min(padDeg * KM, padDeg * KM * Math.cos((lat * Math.PI) / 180));
}

/** JRC GSW "occurrence": alpha 0 is no data (never water); blue is the % of the time water was seen. */
export function gswClass(alpha: number, blue: number): 'always' | 'sometimes' | 'none' {
  if (alpha === 0) return 'none';
  const occurrence = (blue / 255) * 100;
  if (occurrence >= 75) return 'always';
  return occurrence > 0 ? 'sometimes' : 'none';
}

// The legend's colours (ui.css repeats them for its swatches): water nearly always in deep blue,
// water at times (floods, spills, seasonal lakes) in light blue, and the "+N m" water between them.
const ALWAYS = [31, 78, 156, Math.round(0.8 * 255)];
const SOMETIMES = [94, 200, 242, Math.round(0.7 * 255)];
const FLOOD = [40, 110, 255, Math.round(0.55 * 255)];

const put = (out: Uint8ClampedArray, i: number, rgba: number[] | null) => {
  out[i] = rgba ? rgba[0] : 0;
  out[i + 1] = rgba ? rgba[1] : 0;
  out[i + 2] = rgba ? rgba[2] : 0;
  out[i + 3] = rgba ? rgba[3] : 0;
};

/** A GSW occurrence tile's pixels (RGBA), recoloured in place into the two classes. */
export function recolorGsw(px: Uint8ClampedArray): void {
  for (let i = 0; i < px.length; i += 4) {
    const cls = gswClass(px[i + 3], px[i + 2]);
    put(px, i, cls === 'always' ? ALWAYS : cls === 'sometimes' ? SOMETIMES : null);
  }
}

/** A Terrarium pixel's height, m. */
export const terrariumHeight = (r: number, g: number, b: number): number => r * 256 + g + b / 256 - 32768;

const lonAt = (z: number, x: number) => (x / 2 ** z) * 360 - 180;
const latAt = (z: number, y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

/** The middle of pixel (px, py) of a web-mercator tile. */
export function tileLatLon(z: number, x: number, y: number, px: number, py: number, size = 256): LatLon {
  return { lat: latAt(z, y + (py + 0.5) / size), lon: lonAt(z, x + (px + 0.5) / size) };
}

/** The tile of zoom `z` a point falls in, and its pixel there. */
export function tilePixelAt(lat: number, lon: number, z: number, size = 256): Tile & { px: number; py: number } {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  const fx = ((lon + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  return { z, x, y, px: Math.min(size - 1, Math.floor((fx - x) * size)), py: Math.min(size - 1, Math.floor((fy - y) * size)) };
}

/** Height at a pixel of a Terrarium tile, m. */
const heightAt = (dem: Uint8ClampedArray, i: number) => terrariumHeight(dem[i * 4], dem[i * 4 + 1], dem[i * 4 + 2]);

/**
 * The lowest height at a pixel and its eight neighbours (those inside the tile), m. A river's line in
 * OpenStreetMap is drawn by hand and can sit a pixel off the water, on the bank: the water is the
 * lowest thing around.
 */
export function lowestAround(dem: Uint8ClampedArray, size: number, px: number, py: number): number {
  let low = Infinity;
  for (let y = Math.max(0, py - 1); y <= Math.min(size - 1, py + 1); y++) {
    for (let x = Math.max(0, px - 1); x <= Math.min(size - 1, px + 1); x++) low = Math.min(low, heightAt(dem, y * size + x));
  }
  return low;
}

/**
 * The "+N m" water on one tile: each pixel of the height tile `dem` against the nearest point of the
 * bed (within 10 km; the river falls along its way), painted blue into `out` where the ground is lower
 * than that point's water risen by `rise` metres, clear elsewhere. A bathtub, not a flood model: it
 * does not know about dikes or how long the water would stand.
 */
export function floodPaint(dem: Uint8ClampedArray, tile: Tile, bed: Bed[], rise: number, out: Uint8ClampedArray): void {
  const size = Math.round(Math.sqrt(dem.length / 4));
  // Every pixel of a row shares its latitude and every pixel of a column its longitude.
  const lons = Array.from({ length: size }, (_, px) => lonAt(tile.z, tile.x + (px + 0.5) / size));
  for (let py = 0; py < size; py++) {
    const lat = latAt(tile.z, tile.y + (py + 0.5) / size);
    const kx = KM * Math.cos((lat * Math.PI) / 180);
    for (let px = 0; px < size; px++) {
      // The nearest bed point, on a flat map around the pixel (good for tens of km).
      let best = BED_REACH_KM * BED_REACH_KM;
      let level = NaN;
      for (const p of bed) {
        const dx = (p.lon - lons[px]) * kx;
        const dy = (p.lat - lat) * KM;
        const d2 = dx * dx + dy * dy;
        if (d2 <= best) {
          best = d2;
          level = p.h;
        }
      }
      const i = py * size + px;
      put(out, i * 4, heightAt(dem, i) < level + rise ? FLOOD : null);
    }
  }
}

let canvas: HTMLCanvasElement | null = null;

/**
 * A tile image's pixels (RGBA); null when the server has no such tile (404: GSW has none where water
 * was never seen). Any other bad answer throws, so the map can say its picture is not complete.
 * Browser only (a canvas), past the answer's status.
 */
export async function tilePixels(url: string, signal?: AbortSignal): Promise<ImageData | null> {
  const r = await fetch(url, { signal });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  const img = await createImageBitmap(await r.blob());
  canvas ??= document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  img.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

/**
 * Which painted layer of the area map a map error belongs to: "zone" (the water tiles) or "flood"
 * (the height tiles), from the error's source id. Null for other sources, and for a tile the map
 * cancelled itself (moved away or asked for new tiles), which is no failure.
 */
export function paintFailure(e: { sourceId?: string; error?: { name?: string } }): 'zone' | 'flood' | null {
  if (e.error?.name === 'AbortError') return null;
  return e.sourceId === 'zone' || e.sourceId === 'flood' ? e.sourceId : null;
}

/**
 * The river's level at each point of its bed, from the same Terrarium tiles the "+N m" water is
 * painted from (zoom 12). Points whose tile could not be read are left out; null when none could.
 */
export async function bedHeights(points: LatLon[]): Promise<Bed[] | null> {
  const tiles = new Map<string, Promise<ImageData | null>>();
  const read = (t: Tile) => {
    const key = `${t.x}/${t.y}`;
    if (!tiles.has(key)) tiles.set(key, tilePixels(`${TERRARIUM}/${t.z}/${t.x}/${t.y}.png`).catch(() => null));
    return tiles.get(key)!;
  };
  const bed = await Promise.all(
    points.map(async (p): Promise<Bed | null> => {
      const at = tilePixelAt(p.lat, p.lon, BED_ZOOM);
      const img = await read(at);
      return img ? { lat: p.lat, lon: p.lon, h: lowestAround(img.data, img.width, at.px, at.py) } : null;
    }),
  );
  const found = bed.filter((b): b is Bed => b !== null);
  return found.length ? found : null;
}
