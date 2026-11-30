// Where GIBS imagery comes from: the tile grid (EPSG:4326, 512 px tiles) and the sources the globe
// streams (WMTS tiles, WMS images, and the ways to combine them). Kept apart from the loader
// (tiles.ts) so code that only needs a tile's address, such as the city cards on the 2D map, does
// not pull Three.js in with it.

export const TILE = 512;
/** Degrees covered by one tile at level z: level 0 is 288°, every level halves it. */
export const tileSpan = (z: number) => 288 / 2 ** z;

const host = (i: number) => `https://gibs-${'abc'[i % 3]}.earthdata.nasa.gov`;
const MAX_LEVEL: Record<string, number> = { '2km': 5, '1km': 6, '500m': 7, '250m': 8, '125m': 9, '62.5m': 10, '31.25m': 11, '15.625m': 12 };


export type Box = { s: number; w: number; n: number; e: number };


export type TileSource = {
  /** Unique per layer and date; a new id restarts loading. */
  id: string;
  url: (z: number, row: number, col: number) => string;
  maxLevel: number;
  transparent: boolean;
  /** Load a coarser level first. Off for points and lines, which a coarse level smears. */
  progressive: boolean;
  /** One image for any box (WMS), used instead of a grid of tiles; `shard` picks the host. */
  area?: (box: Box, width: number, height: number, shard: number) => string;
  /**
   * Daily swath imagery: black pixels are gaps between orbits. They are made transparent and,
   * when `under` is given, filled from another satellite's image of the same day.
   */
  gaps?: { under: ((z: number, row: number, col: number) => string) | null };
  /**
   * Coarse data (a 0.5° model grid, a 1° satellite grid): only this level is loaded, about one
   * data cell a pixel, and stretched smoothly over the globe with no close-ups, so the cells do
   * not show as big squares when zoomed in.
   */
  native?: number;
  /** With `native`: grow the data this many pixels into empty neighbours (a land mask then cuts the coast). */
  dilate?: number;
  /** Daily swath layers: the same layer on nearby days, nearest first, fills the gaps between orbits. */
  fills?: ((z: number, row: number, col: number) => string)[];
  /** Tiles drawn from another tile grid (Web Mercator): `url` is then only the cache key. */
  compose?: (z: number, row: number, col: number) => Promise<HTMLCanvasElement | null>;
};

export function wmtsSource(layer: string, matrixSet: string, format: 'image/png' | 'image/jpeg', time = 'default'): TileSource {
  const ext = format === 'image/png' ? 'png' : 'jpeg';
  return {
    id: `wmts:${layer}:${time}`,
    url: (z, r, c) => `${host(r + c)}/wmts/epsg4326/best/${layer}/default/${time}/${matrixSet}/${z}/${r}/${c}.${ext}`,
    maxLevel: MAX_LEVEL[matrixSet] ?? 5,
    transparent: format === 'image/png',
    progressive: true,
  };
}

/**
 * A swath layer whose orbit gaps are filled from `under` (or left open when it is null). Both
 * must use the same tile grid (MODIS and VIIRS true colour are both 250 m).
 */
export function gapFilledSource(main: TileSource, under: TileSource | null): TileSource {
  return {
    ...main,
    id: `${main.id}+${under?.id ?? 'none'}`,
    maxLevel: under ? Math.min(main.maxLevel, under.maxLevel) : main.maxLevel,
    transparent: true,
    gaps: { under: under ? (z, r, c) => under.url(z, r, c) : null },
  };
}

/** A daily layer whose orbit gaps are filled from `others`, the same layer on nearby days, nearest first. */
export function daysSource(main: TileSource, others: TileSource[]): TileSource {
  if (!others.length) return main;
  return {
    ...main,
    id: `${main.id}+${others.map((o) => o.id).join('+')}`,
    fills: others.map((o) => (z: number, r: number, c: number) => o.url(z, r, c)),
  };
}

/** A coarse layer drawn smoothly from one level (see `TileSource.native`). */
export function nativeSource(main: TileSource, level: number, dilate = 0): TileSource {
  return { ...main, id: `${main.id}@${level}${dilate ? `+${dilate}` : ''}`, native: level, dilate, maxLevel: level };
}

/** `low` up to its finest level, then `high` for the levels beyond it (base map: Blue Marble, then Landsat). */
export function stackSource(id: string, low: TileSource, high: TileSource): TileSource {
  return {
    id,
    url: (z, r, c) => (z <= low.maxLevel ? low.url(z, r, c) : high.url(z, r, c)),
    maxLevel: Math.max(low.maxLevel, high.maxLevel),
    transparent: low.transparent || high.transparent,
    progressive: true,
  };
}

/**
 * WMS GetMap for vector-only layers (borders, fires): one image per box. `closeLayers`, when
 * given, replaces `layers` for views finer than about 250 m a pixel.
 */
export function wmsSource(layers: string, maxLevel: number, time?: string, closeLayers?: string): TileSource {
  const area = (b: Box, width: number, height: number, shard: number) => {
    const close = closeLayers && (b.e - b.w) / width < 0.003;
    const params = new URLSearchParams({
      SERVICE: 'WMS',
      REQUEST: 'GetMap',
      VERSION: '1.3.0',
      LAYERS: close ? closeLayers : layers,
      STYLES: '',
      CRS: 'EPSG:4326',
      // WMS 1.3.0 with EPSG:4326 takes latitude first.
      BBOX: [b.s, b.w, b.n, b.e].map((v) => v.toFixed(6)).join(','),
      WIDTH: String(width),
      HEIGHT: String(height),
      FORMAT: 'image/png',
      TRANSPARENT: 'TRUE',
    });
    if (time) params.set('TIME', time);
    return `${host(shard)}/wms/epsg4326/best/wms.cgi?${params}`;
  };
  return {
    id: `wms:${layers}:${time ?? ''}`,
    url: (z, r, c) => {
      const s = tileSpan(z);
      const w = -180 + c * s;
      const n = 90 - r * s;
      return area({ s: n - s, w, n, e: w + s }, TILE, TILE, r + c);
    },
    area,
    maxLevel,
    transparent: true,
    progressive: false,
  };
}
