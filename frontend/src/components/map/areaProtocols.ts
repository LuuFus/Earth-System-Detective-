// Two kinds of map tiles the area map paints itself, from tiles it reads and recolours:
// - gswzone://{z}/{x}/{y}: JRC Global Surface Water occurrence in the flood zone's two blues;
// - flood://{z}/{x}/{y}?k={key}&rise={m}: the land lower than the river risen by m metres, from the
//   Terrarium height tiles and the river bed kept here under `key` (a new key or rise is a new URL,
//   so the map fetches the tiles again).
// addProtocol is global to MapLibre, so the protocols are registered once for every map.

import maplibregl from 'maplibre-gl';
import { floodPaint, recolorGsw, TERRARIUM, tilePixels, type Bed } from '../../data/floodZone';

const GSW = 'https://storage.googleapis.com/global-surface-water/tiles2021/occurrence';

const beds = new Map<string, Bed[]>();
let lastKey = 0;

/** Keeps a river bed for the flood tiles; the key goes into their URL. */
export function keepFloodBed(bed: Bed[]): string {
  const key = String(++lastKey);
  beds.set(key, bed);
  return key;
}

export function dropFloodBed(key: string): void {
  beds.delete(key);
}

/** z, x, y and the query of a "name://z/x/y?..." tile URL. */
function parseTile(url: string) {
  const m = /^\w+:\/\/(\d+)\/(\d+)\/(\d+)(?:\?(.*))?$/.exec(url);
  if (!m) throw new Error(`Not a tile URL: ${url}`);
  return { z: Number(m[1]), x: Number(m[2]), y: Number(m[3]), query: new URLSearchParams(m[4] ?? '') };
}

// MapLibre takes an ImageBitmap as a raster tile as it is; an empty buffer is a clear tile.
const CLEAR = () => ({ data: new ArrayBuffer(0) });

let registered = false;

export function registerAreaProtocols(): void {
  if (registered) return;
  registered = true;

  maplibregl.addProtocol('gswzone', async (params, ctrl) => {
    const t = parseTile(params.url);
    // The server has no tile (404) where water was never seen: a clear tile. Other failures throw,
    // and the map's "error" event tells the user (AreaMap).
    const img = await tilePixels(`${GSW}/${t.z}/${t.x}/${t.y}.png`, ctrl.signal);
    if (!img) return CLEAR();
    ctrl.signal.throwIfAborted();
    recolorGsw(img.data);
    return { data: await createImageBitmap(img) };
  });

  maplibregl.addProtocol('flood', async (params, ctrl) => {
    const t = parseTile(params.url);
    const bed = beds.get(t.query.get('k') ?? '');
    const rise = Number(t.query.get('rise'));
    if (!bed?.length || !Number.isFinite(rise)) return CLEAR();
    const dem = await tilePixels(`${TERRARIUM}/${t.z}/${t.x}/${t.y}.png`, ctrl.signal);
    if (!dem) return CLEAR();
    ctrl.signal.throwIfAborted();
    const out = new ImageData(dem.width, dem.height);
    floodPaint(dem.data, t, bed, rise, out.data);
    return { data: await createImageBitmap(out) };
  });
}
