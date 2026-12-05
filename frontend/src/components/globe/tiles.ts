// Streams NASA GIBS imagery (EPSG:4326) into two canvas textures: a whole-Earth map at a low
// level, and a close-up patch for the current view. Raster layers come as 512 px WMTS tiles from
// the GIBS CDN, spread over its gibs-a/b/c host names, which keeps them parallel in browsers that
// fall back to HTTP/1.1 and its six connections per host. Layers GIBS only serves as vector tiles
// (borders, fires) come from WMS, as a few 1024 px images per level or patch spread over the three
// hosts: GIBS draws the points on request, so one large image is slow and many small ones queue.
//
// What is on screen changes all at once: a new close-up patch, or a new layer or year, replaces
// the old picture only when it is complete (or after a short wait), so the globe never shows a
// mix of scales or a bare map while tiles stream in.

import * as THREE from 'three';

import { tileSpan, TILE, type Box, type TileSource } from './sources';
import { createWants } from './tileWants';

export { daysSource, gapFilledSource, nativeSource, stackSource, tileSpan, TILE, wmsSource, wmtsSource, type Box, type TileSource } from './sources';

/**
 * How long a new patch or a new layer may take before what has arrived is shown anyway. The close-up
 * goes on screen soon: the tiles still on their way then sharpen it one by one, which on a slow link
 * beats seconds of the blurry global map (the cells not loaded yet keep what was under them).
 */
const PATCH_WAIT = 600;
const GLOBAL_WAIT = 4000;

/** Largest side of one WMS piece, in pixels. */
const AREA_CHUNK = 1024;

// ---------- shared tile cache ----------

type Pic = HTMLImageElement | HTMLCanvasElement;

/** Requests by key (URL, or a composite of two URLs), most recently used last. */
const cache = new Map<string, Promise<Pic | null>>();
/** The same tiles once decoded, so a patch can draw them without waiting. */
const ready = new Map<string, Pic>();
const CACHE_LIMIT = 700;
/** Composites are canvases that hold their pixels, so fewer of them are kept. */
const COMPOSITE_LIMIT = 120;
const composites: string[] = [];

function remember(key: string, make: () => Promise<Pic | null>, composite = false): Promise<Pic | null> {
  const known = cache.get(key);
  if (known) {
    cache.delete(key);
    cache.set(key, known);
    return known;
  }
  // A tile that fails leaves the cache so a later view can try it again.
  const promise: Promise<Pic | null> = make().then((pic) => {
    if (cache.get(key) === promise) {
      if (pic) ready.set(key, pic);
      else cache.delete(key);
    }
    return pic;
  });
  cache.set(key, promise);
  if (composite) {
    composites.push(key);
    if (composites.length > COMPOSITE_LIMIT) {
      const old = composites.shift()!;
      cache.delete(old);
      ready.delete(old);
    }
  }
  if (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value as string;
    cache.delete(oldest);
    ready.delete(oldest);
  }
  return promise;
}

/** Tiles the close-ups still want: a load none of them wants any more is cancelled (see tileWants). */
const wants = createWants();

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const settle = (pic: HTMLImageElement | null) => {
      window.clearTimeout(timer);
      img.onload = img.onerror = null;
      wants.done(url);
      resolve(pic);
    };
    // A request that hangs for 20 s is cancelled, and so is one no view wants any more.
    const stop = () => {
      img.src = '';
      settle(null);
    };
    const timer = window.setTimeout(stop, 20000);
    wants.loading(url, stop);
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => settle(img);
    img.onerror = () => settle(null);
    img.src = url;
  });
}

/** A tile picture; `pin` (the default) means it must finish even if no close-up wants it later. */
const loadTile = (url: string, pin = true) => {
  const p = remember(url, () => loadImage(url));
  if (pin && !ready.has(url)) wants.pin(url);
  return p;
};

/** Swath tile with its black orbit gaps cleared and, if there is one, the other satellite under it. */
async function composeGaps(mainUrl: string, underUrl: string | null): Promise<Pic | null> {
  const [main, under] = await Promise.all([loadTile(mainUrl), underUrl ? loadTile(underUrl) : Promise.resolve(null)]);
  if (!main && !under) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (main) {
    ctx.drawImage(main, 0, 0, TILE, TILE);
    const image = ctx.getImageData(0, 0, TILE, TILE);
    const px = image.data;
    // No data is pure black, and JPEG smears a dark fringe along its edge: dark pixels within two
    // pixels of pure black are cleared too. Under them lies the other satellite's picture of the
    // same day. The black mask is grown by two pixels in two passes (across, then down).
    const w = TILE;
    const black = new Uint8Array(w * w);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) black[j] = px[i] < 13 && px[i + 1] < 13 && px[i + 2] < 13 ? 1 : 0;
    const across = new Uint8Array(w * w);
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        let hit = 0;
        for (let d = -2; d <= 2 && !hit; d++) {
          const xx = x + d;
          if (xx >= 0 && xx < w) hit = black[y * w + xx];
        }
        across[y * w + x] = hit;
      }
    }
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        let near = 0;
        for (let d = -2; d <= 2 && !near; d++) {
          const yy = y + d;
          if (yy >= 0 && yy < w) near = across[yy * w + x];
        }
        const k = (y * w + x) * 4;
        if (near && px[k] < 40 && px[k + 1] < 40 && px[k + 2] < 48) px[k + 3] = 0;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  if (under) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(under, 0, 0, TILE, TILE);
  }
  return canvas;
}

/** A day's tile with its gaps filled from the other days' tiles, nearest day first. */
async function composeDays(mainUrl: string, fillUrls: string[]): Promise<Pic | null> {
  const [main, ...fills] = await Promise.all([loadTile(mainUrl), ...fillUrls.map((u) => loadTile(u))]);
  if (!main && !fills.some(Boolean)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TILE;
  const ctx = canvas.getContext('2d')!;
  if (main) ctx.drawImage(main, 0, 0, TILE, TILE);
  // Each later day goes under everything drawn so far, so it shows only where they are empty.
  ctx.globalCompositeOperation = 'destination-over';
  for (const fill of fills) if (fill) ctx.drawImage(fill, 0, 0, TILE, TILE);
  return canvas;
}

function tileKey(source: TileSource, z: number, r: number, c: number): string {
  const url = source.url(z, r, c);
  if (source.fills) return `days:${url}|${source.fills.map((f) => f(z, r, c)).join('|')}`;
  return source.gaps ? `gaps:${url}|${source.gaps.under?.(z, r, c) ?? ''}` : url;
}

function fetchTile(source: TileSource, z: number, r: number, c: number, pin = true): Promise<Pic | null> {
  const url = source.url(z, r, c);
  if (source.compose) return remember(url, () => source.compose!(z, r, c), true);
  if (source.fills) return remember(tileKey(source, z, r, c), () => composeDays(url, source.fills!.map((f) => f(z, r, c))), true);
  if (!source.gaps) return loadTile(url, pin);
  const under = source.gaps.under?.(z, r, c) ?? null;
  return remember(tileKey(source, z, r, c), () => composeGaps(url, under), true);
}

/** Grows the drawn pixels of a canvas into the empty ones around them, `radius` pixels deep. */
function dilate(canvas: HTMLCanvasElement, width: number, height: number, radius: number): void {
  const copy = document.createElement('canvas');
  copy.width = width;
  copy.height = height;
  copy.getContext('2d')!.drawImage(canvas, 0, 0, width, height, 0, 0, width, height);
  const ctx = canvas.getContext('2d')!;
  const offsets: [number, number][] = [];
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) if (dx || dy) offsets.push([dx, dy]);
  offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  ctx.globalCompositeOperation = 'destination-over';
  for (const [dx, dy] of offsets) ctx.drawImage(copy, dx, dy);
  ctx.globalCompositeOperation = 'source-over';
}

/**
 * Fills small holes in coarse data (the strips between satellite passes) from the pixels around
 * them: the picture is halved `levels` times and each smaller copy goes under the original, so a
 * hole takes the average of its neighbours and the edges fade instead of breaking off. Holes wider
 * than about 2^levels pixels stay open.
 */
function fillGaps(canvas: HTMLCanvasElement, width: number, height: number, levels: number): void {
  const pyramid: HTMLCanvasElement[] = [];
  let from: HTMLCanvasElement = canvas;
  let fw = width;
  let fh = height;
  for (let i = 0; i < levels; i++) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(fw / 2));
    c.height = Math.max(1, Math.round(fh / 2));
    const cx = c.getContext('2d')!;
    cx.imageSmoothingEnabled = true;
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(from, 0, 0, fw, fh, 0, 0, c.width, c.height);
    // Twice: a half-empty neighbourhood still comes out nearly opaque.
    cx.drawImage(c, 0, 0);
    pyramid.push(c);
    from = c;
    fw = c.width;
    fh = c.height;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.globalCompositeOperation = 'destination-over';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  for (const c of pyramid) ctx.drawImage(c, 0, 0, c.width, c.height, 0, 0, width, height);
  ctx.globalCompositeOperation = 'source-over';
}

type Canvas = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture };

/**
 * One pixel of a tile, read through a 1 x 1 canvas in main memory. The readout under the pointer used
 * to read the layer's big canvas, which lives on the graphics card: each read copied all of it back
 * (100-400 ms with fires on, on every move of the mouse) and the browser then kept it in slow memory.
 */
const probe = typeof document === 'undefined' ? null : document.createElement('canvas');
function pixelOf(img: Pic, x: number, y: number): [number, number, number, number] | null {
  if (!probe) return null;
  probe.width = probe.height = 1;
  const ctx = probe.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const k = (img.width || TILE) / TILE;
  ctx.clearRect(0, 0, 1, 1);
  ctx.drawImage(img, Math.floor(x * k), Math.floor(y * k), 1, 1, 0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3]];
}

function makeCanvas(width: number, height: number, anisotropy: number): Canvas {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.wrapS = THREE.RepeatWrapping;
  return { canvas, ctx, texture };
}

type Range = { c0: number; c1: number; r0: number; r1: number; count: number };
/** A part of a canvas, in its pixels: x, y, width, height. */
export type Rect = [number, number, number, number];
/**
 * Copies parts of a canvas into the GPU texture already made from it (the renderer does it). A
 * whole close-up is up to 40 tiles (12 million pixels): sending all of it again for every tile that
 * arrived cost about half a second of a two-second turn of the globe.
 */
export type RectUpload = (texture: THREE.Texture, canvas: HTMLCanvasElement, rects: Rect[]) => void;

/** A drawn area as whole pixels inside the canvas. */
function pixelRect(x: number, y: number, w: number, h: number, canvas: HTMLCanvasElement): Rect {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(canvas.width, Math.ceil(x + w));
  const y1 = Math.min(canvas.height, Math.ceil(y + h));
  return [x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)];
}

/** Whether these parts add up to so much of the canvas that one whole upload is cheaper. */
function covers(rects: Rect[], canvas: HTMLCanvasElement): boolean {
  let area = 0;
  for (const r of rects) area += r[2] * r[3];
  return area > 0.45 * canvas.width * canvas.height;
}

/**
 * Global map plus a close-up patch for one GIBS layer. Uploads to the GPU are batched,
 * so a burst of arriving tiles costs one texture upload instead of one per tile.
 */
export class TiledLayer {
  readonly global: Canvas;
  readonly patch: Canvas;
  /** One pixel per patch tile, white once that tile has arrived. */
  readonly mask: Canvas;
  /** Patch bounds in UV space (u0, v0, u1, v1); zero size when there is no patch. */
  readonly bounds = new THREE.Vector4(0, 0, 0, 0);
  /** 1 when the global map may stand in for patch tiles still loading; 0 for points and lines. */
  readonly fill = { value: 1 };
  /** Linear brightness below which a patch pixel counts as missing; 0 turns the check off. */
  readonly noData = { value: 0 };
  private source: TileSource | null = null;
  /** Off-screen canvas a new layer or year is drawn into before it replaces the global map. */
  private back: HTMLCanvasElement | null = null;
  private globalOnScreen = false;
  private patchKey = '';
  /** The tiles the close-up being built asked for (cancelled when the next one no longer needs them). */
  private patchUrls: string[] = [];
  /** Source of the patch the GPU shows now. */
  private patchShown = '';
  /** Bounds of the patch being loaded; they take effect when it is complete. */
  private nextBounds: [number, number, number, number] | null = null;
  private patchCommitted = true;
  /** Level of the close-up being loaded, and of the one on screen (-1: none). */
  private patchZ = -1;
  private shownZ = -1;
  private patchPending = 0;
  private patchTimer = 0;
  private globalTimer = 0;
  private readonly resized = { patch: false, mask: false };
  /** Bumped to drop tiles still in flight: the global map only on a new source, the patch on every view change. */
  private globalGen = 0;
  private patchGen = 0;
  private dirtyGlobal = false;
  private dirtyPatch = false;
  /** Tiles drawn since the last upload, and whether the GPU copy needs the whole canvas anyway. */
  private globalRects: Rect[] = [];
  private globalWhole = true;
  private patchRects: Rect[] = [];
  /** Which close-up the GPU texture holds in full (its patch key), so single tiles can be added to it. */
  private patchUploaded = '';
  /** Set by the globe: uploads parts of a canvas; without it every upload sends the whole canvas. */
  upload: RectUpload | null = null;
  private flushTimer = 0;
  /** Last view, so a layer can be preloaded for it. */
  private lastBox: Box | null = null;
  private lastPixels = 0;

  private readonly globalLevel: number;
  private readonly onChange: () => void;
  private readonly onLoading: (delta: number) => void;
  private readonly maxPatchTiles: number;

  constructor(globalLevel: number, anisotropy: number, onChange: () => void, onLoading: (delta: number) => void, maxPatchTiles = 42) {
    this.globalLevel = globalLevel;
    this.onChange = onChange;
    this.onLoading = onLoading;
    this.maxPatchTiles = maxPatchTiles;
    const s = tileSpan(globalLevel);
    this.global = makeCanvas(Math.round((360 / s) * TILE), Math.round((180 / s) * TILE), anisotropy);
    this.patch = makeCanvas(TILE, TILE, anisotropy);
    this.patch.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.mask = makeCanvas(1, 1, 1);
    const m = this.mask.texture;
    m.colorSpace = THREE.NoColorSpace;
    m.wrapS = THREE.ClampToEdgeWrapping;
    m.minFilter = m.magFilter = THREE.NearestFilter;
    m.generateMipmaps = false;
  }

  get hasSource(): boolean {
    return this.source !== null;
  }

  setSource(source: TileSource | null): void {
    if (source?.id === this.source?.id) return;
    this.source = source;
    this.fill.value = source && !source.progressive ? 0 : 1;
    this.globalGen++;
    this.patchGen++;
    this.patchKey = '';
    this.nextBounds = null;
    window.clearTimeout(this.globalTimer);
    window.clearTimeout(this.patchTimer);
    this.globalJobs.clear();
    this.dropPatchJobs();
    this.swapWants([]);
    if (!source) {
      // Nothing to show: clear at once.
      this.globalOnScreen = false;
      this.patchShown = '';
      this.bounds.set(0, 0, 0, 0);
      this.global.ctx.clearRect(0, 0, this.global.canvas.width, this.global.canvas.height);
      this.global.texture.needsUpdate = true;
      // That uploads the whole canvas; tiles drawn after it go up as their own squares.
      this.globalWhole = false;
      this.globalRects = [];
      this.onChange();
      return;
    }
    const gen = this.globalGen;
    if (!this.globalOnScreen) {
      // First picture: fill in straight away, a coarse level first so the planet is never bare.
      this.globalOnScreen = true;
      this.global.ctx.clearRect(0, 0, this.global.canvas.width, this.global.canvas.height);
      this.global.texture.needsUpdate = true;
      // That uploads the whole canvas; tiles drawn after it go up as their own squares.
      this.globalWhole = false;
      this.globalRects = [];
      this.patchShown = '';
      this.bounds.set(0, 0, 0, 0);
      this.onChange();
      const target = this.global;
      if (source.native !== undefined) {
        void this.loadNative(gen, target.canvas, target.ctx);
      } else if (source.progressive && this.globalLevel > 1) {
        void this.loadGlobalLevel(this.globalLevel - 1, gen, target.canvas, target.ctx).then(() => {
          if (gen === this.globalGen) void this.loadGlobalLevel(this.globalLevel, gen, target.canvas, target.ctx);
        });
      } else {
        void this.loadGlobalLevel(this.globalLevel, gen, target.canvas, target.ctx);
      }
      return;
    }
    // Another layer or year: keep the current picture until the new one is complete.
    if (!this.back) {
      this.back = document.createElement('canvas');
      this.back.width = this.global.canvas.width;
      this.back.height = this.global.canvas.height;
    }
    const back = this.back;
    const bctx = back.getContext('2d')!;
    bctx.clearRect(0, 0, back.width, back.height);
    const swap = () => {
      if (gen !== this.globalGen) return;
      window.clearTimeout(this.globalTimer);
      const { ctx, canvas } = this.global;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(back, 0, 0);
      this.global.texture.needsUpdate = true;
      // That uploads the whole canvas; tiles drawn after it go up as their own squares.
      this.globalWhole = false;
      this.globalRects = [];
      // A close-up of the old layer must not stay over the new one; but for points (fires) the
      // global picture is drawn at a far coarser scale and its dots would show huge, so the old
      // close-up stays until the new one is complete.
      if (this.patchShown !== source.id && (source.progressive || !this.patchKey)) {
        this.bounds.set(0, 0, 0, 0);
        this.patchShown = '';
      }
      this.onChange();
    };
    this.globalTimer = window.setTimeout(swap, GLOBAL_WAIT);
    const loading = source.native !== undefined ? this.loadNative(gen, back, bctx, true) : this.loadGlobalLevel(this.globalLevel, gen, back, bctx, true);
    void loading.then(swap);
  }

  /** Coarse layer: its own level into a small canvas, grown if asked, then stretched smoothly over the global map. */
  private async loadNative(gen: number, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, offscreen = false): Promise<void> {
    const source = this.source!;
    const z = source.native!;
    const s = tileSpan(z);
    const cols = Math.ceil(360 / s);
    const rows = Math.ceil(180 / s);
    const small = document.createElement('canvas');
    small.width = cols * TILE;
    small.height = rows * TILE;
    const sctx = small.getContext('2d')!;
    const jobs: Promise<void>[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const job = fetchTile(source, z, r, c).then((img) => {
          if (img && gen === this.globalGen) sctx.drawImage(img, c * TILE, r * TILE, TILE, TILE);
        });
        this.track(job, this.globalJobs);
        jobs.push(job);
      }
    }
    await Promise.all(jobs);
    if (gen !== this.globalGen) return;
    // The tiles cover more than the globe: only 360° by 180° of them is the map.
    const width = Math.round((360 / s) * TILE);
    const height = Math.round((180 / s) * TILE);
    if (source.dilate) dilate(small, width, height, source.dilate);
    fillGaps(small, width, height, 2 + z);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, width, height, 0, 0, canvas.width, canvas.height);
    if (!offscreen) {
      this.dirtyGlobal = true;
      this.globalWhole = true;
      this.scheduleFlush();
    }
  }

  private loadGlobalLevel(z: number, gen: number, canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, offscreen = false): Promise<unknown> {
    const source = this.source!;
    const jobs: Promise<void>[] = [];
    const s = tileSpan(z);
    const cols = Math.ceil(360 / s);
    const rows = Math.ceil(180 / s);
    const drawn = (x: number, y: number, w: number, h: number) => {
      if (offscreen) return; // the swap uploads it
      this.dirtyGlobal = true;
      this.globalRects.push(pixelRect(x, y, w, h, canvas));
      this.scheduleFlush();
    };
    if (source.area) {
      // The global canvas covers exactly 360° by 180°.
      return Promise.all(
        this.loadArea(source, { s: -90, w: -180, n: 90, e: 180 }, canvas.width, canvas.height, (img, x, y, w, h) => {
          if (gen !== this.globalGen) return;
          ctx.clearRect(x, y, w, h);
          ctx.drawImage(img, x, y, w, h);
          drawn(x, y, w, h);
        }),
      );
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const job = fetchTile(source, z, r, c).then((img) => {
          if (!img || gen !== this.globalGen) return;
          const x = ((c * s) / 360) * canvas.width;
          const y = ((r * s) / 180) * canvas.height;
          const w = (s / 360) * canvas.width;
          const h = (s / 180) * canvas.height;
          if (source.transparent) ctx.clearRect(x, y, w, h);
          ctx.drawImage(img, x, y, w, h);
          drawn(x, y, w, h);
        });
        this.track(job, this.globalJobs);
        jobs.push(job);
      }
    }
    return Promise.all(jobs);
  }

  /** Level and tile range of the close-up for a view, or null when the global map is enough. */
  private patchFor(source: TileSource, box: Box | null, screenPixels: number): { z: number; range: Range } | null {
    if (!box || box.e <= box.w || source.native !== undefined) return null;
    const degPerPixel = (box.e - box.w) / Math.max(256, screenPixels);
    let z = Math.min(source.maxLevel, Math.ceil(Math.log2(288 / (TILE * degPerPixel))));
    let range = this.range(box, z);
    while (z > this.globalLevel && range.count > this.maxPatchTiles) {
      z--;
      range = this.range(box, z);
    }
    return z > this.globalLevel ? { z, range } : null;
  }

  /** The colour drawn at a point (UV of the globe), from the close-up where it covers the point. */
  sample(u: number, v: number): [number, number, number, number] | null {
    const source = this.source;
    if (source && !source.area && source.native === undefined) {
      // From the tile itself: the close-up's level (or a coarser one already loaded), else the global level.
      const lon = u * 360 - 180;
      const lat = v * 180 - 90;
      const b = this.bounds;
      const inPatch = this.shownZ > this.globalLevel && b.z > b.x && u >= b.x && u <= b.z && v >= b.y && v <= b.w;
      const levels: number[] = [];
      if (inPatch) for (let z = this.shownZ; z > this.globalLevel && z >= this.shownZ - 4; z--) levels.push(z);
      levels.push(this.globalLevel);
      for (const z of levels) {
        const s = tileSpan(z);
        const c = Math.floor((lon + 180) / s);
        const r = Math.floor((90 - lat) / s);
        const img = ready.get(tileKey(source, z, r, c));
        if (!img) continue;
        return pixelOf(img, ((lon + 180) / s - c) * TILE, ((90 - lat) / s - r) * TILE);
      }
      return null;
    }
    const read = (canvas: HTMLCanvasElement, x: number, y: number) => {
      const ctx = canvas.getContext('2d');
      if (!ctx || x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return null;
      const d = ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
      return [d[0], d[1], d[2], d[3]] as [number, number, number, number];
    };
    const b = this.bounds;
    if (b.z > b.x && u >= b.x && u <= b.z && v >= b.y && v <= b.w) {
      const px = ((u - b.x) / (b.z - b.x)) * this.patch.canvas.width;
      const py = (1 - (v - b.y) / (b.w - b.y)) * this.patch.canvas.height;
      const hit = read(this.patch.canvas, px, py);
      if (hit && hit[3] > 0) return hit;
    }
    return read(this.global.canvas, u * this.global.canvas.width, (1 - v) * this.global.canvas.height);
  }

  /** Close-up for the visible box, at the level that matches screen pixels. */
  updateView(box: Box | null, screenPixels: number): void {
    this.lastBox = box;
    this.lastPixels = screenPixels;
    const source = this.source;
    const plan = source ? this.patchFor(source, box, screenPixels) : null;
    if (!source || !plan) {
      this.clearPatch();
      return;
    }
    const { z, range } = plan;
    const key = `${source.id}|${z}|${range.c0},${range.c1},${range.r0},${range.r1}`;
    if (key === this.patchKey) return;
    this.patchKey = key;
    /** The level of the close-up drawn under the new one (the one on screen, or the one still loading). */
    const underZ = this.patchCommitted ? this.shownZ : this.patchZ;
    this.patchZ = z;
    const gen = ++this.patchGen;
    this.dropPatchJobs();

    const s = tileSpan(z);
    const cols = range.c1 - range.c0 + 1;
    const rows = range.r1 - range.r0 + 1;
    const width = cols * TILE;
    const height = rows * TILE;
    const { canvas, ctx } = this.patch;
    const mask = this.mask;
    // The close-up there is now, kept to lie stretched under the new one: while the sharper tiles
    // arrive the view only gets sharper, instead of breaking into holes down to the blurry global
    // map. Pictures only: points and lines would smear.
    const under = source.progressive && !source.area ? this.snapshotPatch(source.id) : null;
    const underCells = new Set<string>();
    // The GPU keeps showing the old patch (texture and bounds untouched) until the new one is
    // complete, so the view never shows a mix of sharp and stretched tiles.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      this.resized.patch = true;
    } else {
      ctx.clearRect(0, 0, width, height);
    }
    if (mask.canvas.width !== cols || mask.canvas.height !== rows) {
      mask.canvas.width = cols;
      mask.canvas.height = rows;
      this.resized.mask = true;
    } else {
      mask.ctx.clearRect(0, 0, cols, rows);
    }
    mask.ctx.fillStyle = '#fff';
    const lonW = -180 + range.c0 * s;
    const lonE = -180 + (range.c1 + 1) * s;
    const latN = 90 - range.r0 * s;
    const latS = 90 - (range.r1 + 1) * s;
    this.nextBounds = [(lonW + 180) / 360, (latS + 90) / 180, (lonE + 180) / 360, (latN + 90) / 180];
    if (under) {
      const [u0, v0, u1, v1] = under.bounds;
      const [oW, oS, oE, oN] = [u0 * 360 - 180, v0 * 180 - 90, u1 * 360 - 180, v1 * 180 - 90];
      const kx = width / (lonE - lonW);
      const ky = height / (latN - latS);
      ctx.drawImage(under.canvas, (oW - lonW) * kx, (latN - oN) * ky, (oE - oW) * kx, (oN - oS) * ky);
      // Cells the old close-up covers whole are already there.
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const w = lonW + c * s;
          const n = latN - r * s;
          if (w >= oW && w + s <= oE && n <= oN && n - s >= oS) {
            mask.ctx.fillRect(c, r, 1, 1);
            underCells.add(`${r + range.r0},${c + range.c0}`);
          }
        }
      }
    }
    this.patchCommitted = false;
    window.clearTimeout(this.patchTimer);
    this.patchTimer = window.setTimeout(() => this.commitPatch(gen, source.id), PATCH_WAIT);
    const settle = () => {
      if (gen !== this.patchGen) return;
      this.patchPending--;
      if (this.patchPending <= 0) this.commitPatch(gen, source.id);
    };

    if (source.area) {
      // Pieces of 2 x 2 tiles on a fixed grid: their URLs repeat, so the cache serves pans.
      const span = 2 * s;
      const pieces: (() => void)[] = [];
      const urls: string[] = [];
      for (let R = Math.floor(range.r0 / 2); R <= Math.floor(range.r1 / 2); R++) {
        for (let C = Math.floor(range.c0 / 2); C <= Math.floor(range.c1 / 2); C++) {
          const w = -180 + C * span;
          const n = 90 - R * span;
          const e = Math.min(180, w + span);
          const south = Math.max(-90, n - span);
          const wPx = Math.round((2 * TILE * (e - w)) / span);
          const hPx = Math.round((2 * TILE * (n - south)) / span);
          if (wPx <= 0 || hPx <= 0) continue;
          const x = (2 * C - range.c0) * TILE;
          const y = (2 * R - range.r0) * TILE;
          const url = source.area({ s: south, w, n, e }, wPx, hPx, R + C);
          urls.push(url);
          pieces.push(() =>
            this.trackPatch(
              loadTile(url, false)
                .then((img) => {
                  if (!img || gen !== this.patchGen) return;
                  ctx.drawImage(img, x, y, wPx, hPx);
                  this.patchRects.push(pixelRect(x, y, wPx, hPx, canvas));
                  const mc = Math.max(0, 2 * C - range.c0);
                  const mr = Math.max(0, 2 * R - range.r0);
                  mask.ctx.fillRect(mc, mr, Math.min(cols, 2 * C + 2 - range.c0) - mc, Math.min(rows, 2 * R + 2 - range.r0) - mr);
                  this.dirtyPatch = true;
                  if (this.patchCommitted) this.scheduleFlush();
                })
                .finally(settle),
            ),
          );
        }
      }
      this.patchPending = pieces.length;
      this.swapWants(urls);
      pieces.forEach((start) => start());
      if (!pieces.length) this.commitPatch(gen, source.id);
      return;
    }

    // Start from what is in memory: the tile itself if it was seen before, otherwise the nearest
    // coarser tile stretched (shown only if the sharp one is late).
    let exact = 0;
    /** Cells that hold their own tile: a coarser one arriving late must not cover it. */
    const sharp = new Set<string>();
    /** How coarse the stand-in under each cell is (levels above z; 99: none). */
    const coarse = new Map<string, number>();
    for (let r = range.r0; r <= range.r1; r++) {
      for (let c = range.c0; c <= range.c1; c++) {
        // The old close-up under this cell is as coarse as the levels between them (finer: as good as sharp).
        const before = underCells.has(`${r},${c}`) && underZ >= 0 ? Math.max(0, z - underZ) : 99;
        coarse.set(`${r},${c}`, before);
        for (let k = 0; k <= 4 && z - k > this.globalLevel; k++) {
          if (k > 0 && k >= before) break;
          const img = ready.get(tileKey(source, z - k, r >> k, c >> k));
          if (!img) continue;
          const part = TILE >> k;
          ctx.drawImage(img, (c & ((1 << k) - 1)) * part, (r & ((1 << k) - 1)) * part, part, part, (c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE);
          mask.ctx.fillRect(c - range.c0, r - range.r0, 1, 1);
          coarse.set(`${r},${c}`, k);
          if (k === 0) {
            exact++;
            sharp.add(`${r},${c}`);
          }
          break;
        }
      }
    }
    this.dirtyPatch = true;
    if (exact === range.count) {
      this.swapWants([]);
      this.commitPatch(gen, source.id);
      return;
    }

    // Centre tiles first.
    const cc = (range.c0 + range.c1) / 2;
    const rc = (range.r0 + range.r1) / 2;
    const tiles: [number, number][] = [];
    for (let r = range.r0; r <= range.r1; r++) for (let c = range.c0; c <= range.c1; c++) tiles.push([r, c]);
    tiles.sort((a, b) => Math.hypot(a[0] - rc, a[1] - cc) - Math.hypot(b[0] - rc, b[1] - cc));
    this.patchPending = tiles.length;

    // Two levels coarser first: one or two tiles that cover the whole view, so a slow link shows a
    // fair picture at once instead of the global map's giant pixels while the sharp tiles trickle in.
    // Pictures only (points and lines would smear), and only where nothing as good is in memory.
    const k = 2;
    const parents: [number, number][] = [];
    if (source.progressive && !source.compose && !source.fills && !source.gaps && z - k > this.globalLevel) {
      for (let R = range.r0 >> k; R <= range.r1 >> k; R++) {
        for (let C = range.c0 >> k; C <= range.c1 >> k; C++) {
          let worse = false;
          for (let r = Math.max(range.r0, R << k); r <= Math.min(range.r1, ((R + 1) << k) - 1); r++)
            for (let c = Math.max(range.c0, C << k); c <= Math.min(range.c1, ((C + 1) << k) - 1); c++) if ((coarse.get(`${r},${c}`) ?? 99) > k) worse = true;
          if (worse && !ready.has(tileKey(source, z - k, R, C))) parents.push([R, C]);
        }
      }
    }
    // Plain picture tiles can be cancelled once a later view no longer needs them; composites cannot.
    this.swapWants(source.compose || source.fills || source.gaps ? [] : [...parents.map(([R, C]) => source.url(z - k, R, C)), ...tiles.map(([r, c]) => source.url(z, r, c))]);
    for (const [R, C] of parents) {
      void fetchTile(source, z - k, R, C, false).then((img) => {
        if (!img || gen !== this.patchGen) return;
        const part = TILE >> k;
        for (let r = Math.max(range.r0, R << k); r <= Math.min(range.r1, ((R + 1) << k) - 1); r++) {
          for (let c = Math.max(range.c0, C << k); c <= Math.min(range.c1, ((C + 1) << k) - 1); c++) {
            const cell = `${r},${c}`;
            if (sharp.has(cell) || (coarse.get(cell) ?? 99) <= k) continue;
            coarse.set(cell, k);
            ctx.drawImage(img, (c & ((1 << k) - 1)) * part, (r & ((1 << k) - 1)) * part, part, part, (c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE);
            this.patchRects.push([(c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE]);
            mask.ctx.fillRect(c - range.c0, r - range.r0, 1, 1);
          }
        }
        this.dirtyPatch = true;
        // The stand-in is worth showing at once: it replaces the global map's giant pixels.
        if (this.patchCommitted) this.scheduleFlush();
        else this.commitPatch(gen, source.id);
      });
    }
    for (const [r, c] of tiles) {
      this.trackPatch(
        fetchTile(source, z, r, c, false)
          .then((img) => {
            if (!img || gen !== this.patchGen) return;
            sharp.add(`${r},${c}`);
            // A stretched parent may sit under this tile; transparent layers must not show it through.
            if (source.transparent) ctx.clearRect((c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE);
            ctx.drawImage(img, (c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE);
            this.patchRects.push([(c - range.c0) * TILE, (r - range.r0) * TILE, TILE, TILE]);
            mask.ctx.fillRect(c - range.c0, r - range.r0, 1, 1);
            this.dirtyPatch = true;
            if (this.patchCommitted) this.scheduleFlush();
          })
          .finally(settle),
      );
    }
  }

  /**
   * A copy of the close-up canvas with the bounds of what it holds (the one on screen, or the one
   * still loading, which itself started from the one before), or null when there is none.
   */
  private snapshotPatch(sourceId: string): { canvas: HTMLCanvasElement; bounds: [number, number, number, number] } | null {
    if (this.patchShown !== sourceId) return null;
    const b = this.patchCommitted ? ([this.bounds.x, this.bounds.y, this.bounds.z, this.bounds.w] as [number, number, number, number]) : this.nextBounds;
    if (!b || b[2] <= b[0] || b[3] <= b[1]) return null;
    const src = this.patch.canvas;
    const copy = document.createElement('canvas');
    copy.width = src.width;
    copy.height = src.height;
    copy.getContext('2d')!.drawImage(src, 0, 0);
    return { canvas: copy, bounds: b };
  }

  /** The new patch goes on screen: complete, or after PATCH_WAIT with what has arrived. */
  private commitPatch(gen: number, sourceId: string): void {
    if (gen !== this.patchGen || this.patchCommitted) return;
    this.patchCommitted = true;
    window.clearTimeout(this.patchTimer);
    this.patchShown = sourceId;
    this.shownZ = this.patchZ;
    this.dirtyPatch = true;
    this.scheduleFlush();
  }

  /**
   * Loads a layer for the last view into the cache without showing it, so the next step of a
   * playback appears at once. Resolves when done or after `wait` ms.
   */
  preload(source: TileSource, wait = 6000): Promise<void> {
    const jobs: Promise<unknown>[] = [];
    const level = source.native ?? this.globalLevel;
    const s = tileSpan(level);
    if (source.area) {
      // Point layers: the global picture in its pieces, and the close-up pieces for the view.
      const lonPerPx = 360 / this.global.canvas.width;
      const latPerPx = 180 / this.global.canvas.height;
      let shard = 0;
      for (let y = 0; y < this.global.canvas.height; y += AREA_CHUNK) {
        for (let x = 0; x < this.global.canvas.width; x += AREA_CHUNK) {
          const w = Math.min(AREA_CHUNK, this.global.canvas.width - x);
          const h = Math.min(AREA_CHUNK, this.global.canvas.height - y);
          jobs.push(loadTile(source.area({ s: 90 - (y + h) * latPerPx, w: -180 + x * lonPerPx, n: 90 - y * latPerPx, e: -180 + (x + w) * lonPerPx }, w, h, shard++)));
        }
      }
      const plan = this.patchFor(source, this.lastBox, this.lastPixels);
      if (plan) {
        const ps = tileSpan(plan.z);
        const span = 2 * ps;
        for (let R = Math.floor(plan.range.r0 / 2); R <= Math.floor(plan.range.r1 / 2); R++) {
          for (let C = Math.floor(plan.range.c0 / 2); C <= Math.floor(plan.range.c1 / 2); C++) {
            const w = -180 + C * span;
            const n = 90 - R * span;
            const e = Math.min(180, w + span);
            const south = Math.max(-90, n - span);
            const wPx = Math.round((2 * TILE * (e - w)) / span);
            const hPx = Math.round((2 * TILE * (n - south)) / span);
            if (wPx > 0 && hPx > 0) jobs.push(loadTile(source.area({ s: south, w, n, e }, wPx, hPx, R + C)));
          }
        }
      }
    } else {
      for (let r = 0; r < Math.ceil(180 / s); r++) for (let c = 0; c < Math.ceil(360 / s); c++) jobs.push(fetchTile(source, level, r, c));
      const plan = this.patchFor(source, this.lastBox, this.lastPixels);
      if (plan) {
        for (let r = plan.range.r0; r <= plan.range.r1; r++) for (let c = plan.range.c0; c <= plan.range.c1; c++) jobs.push(fetchTile(source, plan.z, r, c));
      }
    }
    return Promise.race([Promise.all(jobs).then(() => undefined), new Promise<void>((res) => window.setTimeout(res, wait))]);
  }

  /** Loads a box from an area source as pieces of at most AREA_CHUNK pixels, on rotating hosts. */
  private loadArea(
    source: TileSource,
    box: Box,
    width: number,
    height: number,
    draw: (img: Pic, x: number, y: number, w: number, h: number) => void,
  ): Promise<void>[] {
    const jobs: Promise<void>[] = [];
    const lonPerPx = (box.e - box.w) / width;
    const latPerPx = (box.n - box.s) / height;
    let shard = 0;
    for (let y = 0; y < height; y += AREA_CHUNK) {
      for (let x = 0; x < width; x += AREA_CHUNK) {
        const w = Math.min(AREA_CHUNK, width - x);
        const h = Math.min(AREA_CHUNK, height - y);
        const piece = { s: box.n - (y + h) * latPerPx, w: box.w + x * lonPerPx, n: box.n - y * latPerPx, e: box.w + (x + w) * lonPerPx };
        const job = loadTile(source.area!(piece, w, h, shard++)).then((img) => {
          if (img) draw(img, x, y, w, h);
        });
        this.track(job, this.globalJobs);
        jobs.push(job);
      }
    }
    return jobs;
  }

  /** A canvas whose size changed needs a new GPU texture before its next upload. */
  private syncSizes(): void {
    if (this.resized.patch) this.patch.texture.dispose();
    if (this.resized.mask) this.mask.texture.dispose();
    this.resized.patch = this.resized.mask = false;
  }

  clearPatch(): void {
    if (!this.patchKey) return;
    this.patchKey = '';
    this.nextBounds = null;
    this.patchGen++;
    this.patchCommitted = true;
    window.clearTimeout(this.patchTimer);
    this.dropPatchJobs();
    this.swapWants([]);
    this.patchShown = '';
    this.shownZ = -1;
    this.patchUploaded = '';
    this.patchRects = [];
    this.bounds.set(0, 0, 0, 0);
    this.onChange();
  }

  private range(box: Box, z: number): Range {
    const s = tileSpan(z);
    const maxCol = Math.ceil(360 / s) - 1;
    const maxRow = Math.ceil(180 / s) - 1;
    const c0 = Math.max(0, Math.floor((box.w + 180) / s));
    const c1 = Math.min(maxCol, Math.floor((box.e + 180) / s));
    const r0 = Math.max(0, Math.floor((90 - box.n) / s));
    const r1 = Math.min(maxRow, Math.floor((90 - box.s) / s));
    return { c0, c1, r0, r1, count: (c1 - c0 + 1) * (r1 - r0 + 1) };
  }

  // Loading counter for the status chip: it counts only what is on screen, the patch while there
  // is one and the global map otherwise. Work for a view that was left stops counting at once,
  // even while its requests still run.
  private patchJobs = new Set<object>();
  private globalJobs = new Set<object>();
  private reported = 0;

  private report(): void {
    const count = this.patchJobs.size + (this.patchKey ? 0 : this.globalJobs.size);
    if (count === this.reported) return;
    this.onLoading(count - this.reported);
    this.reported = count;
  }

  private track(p: Promise<void>, jobs: Set<object>): void {
    const token = {};
    jobs.add(token);
    this.report();
    p.finally(() => {
      if (jobs.delete(token)) this.report();
    });
  }

  private trackPatch(p: Promise<void>): void {
    this.track(p, this.patchJobs);
  }

  private dropPatchJobs(): void {
    this.patchJobs.clear();
    this.report();
  }

  /** The new close-up's tiles become wanted, then the old one's are let go (and cancelled if no one else wants them). */
  private swapWants(urls: string[]): void {
    for (const u of urls) wants.want(u);
    for (const u of this.patchUrls) wants.unwant(u);
    this.patchUrls = urls;
  }

  private scheduleFlush(): void {
    if (this.flushTimer) return;
    // Upload at most every 120 ms while tiles stream in; the last batch flushes right after.
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = 0;
      if (this.dirtyGlobal) {
        // The tiles that arrived, or the whole map when it was redrawn (or most of it changed).
        if (this.globalWhole || !this.upload || covers(this.globalRects, this.global.canvas)) this.global.texture.needsUpdate = true;
        else this.upload(this.global.texture, this.global.canvas, this.globalRects);
        this.globalWhole = false;
        this.globalRects = [];
      }
      if (this.dirtyPatch && this.patchCommitted) {
        if (this.nextBounds) {
          this.bounds.set(...this.nextBounds);
          this.nextBounds = null;
        }
        this.syncSizes();
        // A new close-up goes up whole; tiles arriving after it only add their own squares.
        if (this.patchUploaded === this.patchKey && this.upload && this.patchRects.length && !covers(this.patchRects, this.patch.canvas)) {
          this.upload(this.patch.texture, this.patch.canvas, this.patchRects);
        } else {
          this.patch.texture.needsUpdate = true;
          this.patchUploaded = this.patchKey;
        }
        this.patchRects = [];
        this.mask.texture.needsUpdate = true;
        this.dirtyPatch = false;
      }
      this.dirtyGlobal = false;
      this.onChange();
    }, 120);
  }

  dispose(): void {
    this.globalGen++;
    this.patchGen++;
    this.patchKey = '';
    this.globalJobs.clear();
    this.dropPatchJobs();
    this.swapWants([]);
    window.clearTimeout(this.flushTimer);
    window.clearTimeout(this.patchTimer);
    window.clearTimeout(this.globalTimer);
    this.global.texture.dispose();
    this.patch.texture.dispose();
    this.mask.texture.dispose();
  }
}

/**
 * GLSL: sample a tiled layer. Inside the patch bounds a tile that has arrived replaces the
 * global map outright, so transparent layers never show the coarse level through. While a patch
 * is active, points and lines (Fill 0) show only the patch: a gap for a moment, not smeared blobs.
 */
export const tiledGlsl = (prefix: string) => /* glsl */ `
  uniform sampler2D ${prefix}Global;
  uniform sampler2D ${prefix}Patch;
  uniform sampler2D ${prefix}Mask;
  uniform vec4 ${prefix}Bounds;
  uniform float ${prefix}Fill;
  uniform float ${prefix}NoData;
  vec4 ${prefix}Sample(vec2 uv) {
    if (${prefix}Bounds.z > ${prefix}Bounds.x) {
      vec2 d = (uv - ${prefix}Bounds.xy) / (${prefix}Bounds.zw - ${prefix}Bounds.xy);
      bool inside = d.x >= 0.0 && d.y >= 0.0 && d.x <= 1.0 && d.y <= 1.0;
      if (inside && texture2D(${prefix}Mask, d).r > 0.5) {
        vec4 close = texture2D(${prefix}Patch, d);
        // Opaque layers mark missing data in black (Landsat far out at sea): use the global map there.
        if (max(close.r, max(close.g, close.b)) >= ${prefix}NoData) return close;
      }
      if (${prefix}Fill < 0.5) return vec4(0.0);
    }
    return texture2D(${prefix}Global, uv);
  }
`;

export function tiledUniforms(prefix: string, layer: TiledLayer) {
  return {
    [`${prefix}Global`]: { value: layer.global.texture },
    [`${prefix}Patch`]: { value: layer.patch.texture },
    [`${prefix}Mask`]: { value: layer.mask.texture },
    [`${prefix}Bounds`]: { value: layer.bounds },
    [`${prefix}Fill`]: layer.fill,
    [`${prefix}NoData`]: layer.noData,
  };
}
