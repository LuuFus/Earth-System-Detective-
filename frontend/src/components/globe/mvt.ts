// Fire detections from NASA GIBS as vector tiles (Mapbox Vector Tile, EPSG:4326 grid), drawn
// into the globe's own tiles. GIBS serves its fire layers as vector tiles; reading them here
// means one map can hold every satellite's detections of a day, and it does not depend on the
// GIBS WMS drawing them.

import { TILE, type TileSource } from './tiles';

/** A fire layer, the days it has data, and its GIBS tile matrix set (VIIRS 500m, MODIS 1km). */
export type FireLayer = { layer: string; first: string; last?: string; name?: string; matrix?: '500m' | '1km' };

/** Points of a vector tile, in tile units (0..extent, y down), from every layer in it. */
export function decodePoints(buf: Uint8Array): { extent: number; x: number[]; y: number[] } {
  let pos = 0;
  const varint = (end: number): number => {
    let v = 0;
    let shift = 0;
    while (pos < end) {
      const b = buf[pos++];
      v += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) break;
      shift += 7;
    }
    return v;
  };
  const skip = (wire: number, end: number) => {
    if (wire === 0) varint(end);
    else if (wire === 1) pos += 8;
    else if (wire === 2) {
      const len = varint(end);
      pos += len;
    }
    else if (wire === 5) pos += 4;
    else pos = end;
  };
  const x: number[] = [];
  const y: number[] = [];
  let extent = 4096;
  const layerEnd = buf.length;
  while (pos < layerEnd) {
    const key = varint(layerEnd);
    if (key >> 3 !== 3 || (key & 7) !== 2) {
      skip(key & 7, layerEnd);
      continue;
    }
    // The length first: `pos + varint()` would read pos before the length moved it.
    const layerLen = varint(layerEnd);
    const end = pos + layerLen;
    while (pos < end) {
      const k = varint(end);
      const field = k >> 3;
      if (field === 5 && (k & 7) === 0) {
        extent = varint(end);
      } else if (field === 2 && (k & 7) === 2) {
        const featureLen = varint(end);
        const fEnd = pos + featureLen;
        let type = 0;
        let geomStart = -1;
        let geomEnd = -1;
        while (pos < fEnd) {
          const fk = varint(fEnd);
          if (fk >> 3 === 3 && (fk & 7) === 0) type = varint(fEnd);
          else if (fk >> 3 === 4 && (fk & 7) === 2) {
            const len = varint(fEnd);
            geomStart = pos;
            geomEnd = pos + len;
            pos = geomEnd;
          } else skip(fk & 7, fEnd);
        }
        if (type === 1 && geomStart >= 0) {
          const save = pos;
          pos = geomStart;
          let cx = 0;
          let cy = 0;
          while (pos < geomEnd) {
            const cmd = varint(geomEnd);
            const id = cmd & 7;
            const count = cmd >> 3;
            if (id !== 1 && id !== 2) continue;
            for (let i = 0; i < count && pos < geomEnd; i++) {
              const dx = varint(geomEnd);
              const dy = varint(geomEnd);
              cx += (dx >>> 1) ^ -(dx & 1);
              cy += (dy >>> 1) ^ -(dy & 1);
              x.push(cx);
              y.push(cy);
            }
          }
          pos = save;
        }
        pos = fEnd;
      } else skip(k & 7, end);
    }
    pos = end;
  }
  return { extent, x, y };
}

/** Finest level of each GIBS tile matrix set: every set shares the grid, only the depth differs. */
const MVT_MAX = { '500m': 7, '1km': 6 } as const;
const host = (i: number) => `https://gibs-${'abc'[i % 3]}.earthdata.nasa.gov`;
const cache = new Map<string, Promise<ReturnType<typeof decodePoints> | null>>();

function loadPoints(url: string) {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .then((b) => (b ? decodePoints(new Uint8Array(b)) : null))
      .catch(() => null);
    cache.set(url, p);
    if (cache.size > 400) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/** The satellites whose fire layers have data on a day. */
export function layersOn(layers: FireLayer[], date: string): FireLayer[] {
  return layers.filter((l) => date >= l.first && (!l.last || date <= l.last));
}

/** The vector tile of a layer for a globe tile: its own level (at most the set's finest) and where the globe tile lies in it. */
function mvtTile(l: FireLayer, date: string, z: number, r: number, c: number, i: number) {
  const matrix = l.matrix ?? '500m';
  const mz = Math.min(z, MVT_MAX[matrix]);
  const k = 2 ** (z - mz);
  const mr = Math.floor(r / k);
  const mc = Math.floor(c / k);
  return { url: `${host(mr + mc + i)}/wmts/epsg4326/best/${l.layer}/default/${date}/${matrix}/${mz}/${mr}/${mc}.mvt`, k, subX: c - mc * k, subY: r - mr * k };
}

/**
 * Fire detections of one day from several satellites, drawn as dots. Finer globe levels reuse
 * the finest vector tile and draw only their part of it, so the dots stay the same size on screen.
 */
export function firesSource(layers: FireLayer[], date: string): TileSource {
  const on = layersOn(layers, date);
  const id = `fires:${on.map((l) => l.layer).join('+')}:${date}`;
  return {
    id,
    url: (z, r, c) => `${id}/${z}/${r}/${c}`,
    maxLevel: 10,
    transparent: true,
    progressive: false,
    async compose(z, r, c) {
      const parts = on.map((l, i) => mvtTile(l, date, z, r, c, i));
      const tiles = await Promise.all(parts.map((p) => loadPoints(p.url)));
      if (!tiles.some((t) => t && t.x.length)) return null;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = TILE;
      // Drawn in memory: the tile goes into the layer's canvas, which lives there too.
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Dots grow a little as the view gets closer, but far less than the ground does.
      const radius = Math.min(4.2, 1.5 + 0.35 * Math.max(0, z - 2));
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 2.2);
      glow.addColorStop(0, 'rgba(255,240,170,1)');
      glow.addColorStop(0.35, 'rgba(255,120,30,0.95)');
      glow.addColorStop(1, 'rgba(220,40,20,0)');
      ctx.fillStyle = glow;
      // The map is in degrees, and a degree of longitude shrinks towards the poles: the dots are
      // drawn narrower by the cosine of the tile's latitude so they come out round on the globe.
      const span = 288 / 2 ** z;
      const midLat = 90 - (r + 0.5) * span;
      const squeeze = Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
      tiles.forEach((t, j) => {
        if (!t) return;
        // Part of the vector tile this tile covers.
        const { k, subX, subY } = parts[j];
        const scale = (TILE * k) / t.extent;
        for (let i = 0; i < t.x.length; i++) {
          const px = t.x[i] * scale - subX * TILE;
          const py = t.y[i] * scale - subY * TILE;
          if (px < -8 || py < -8 || px > TILE + 8 || py > TILE + 8) continue;
          ctx.setTransform(squeeze, 0, 0, 1, px, py);
          ctx.fillRect(-radius * 2.2, -radius * 2.2, radius * 4.4, radius * 4.4);
        }
      });
      return canvas;
    },
  };
}

/** One detection of a fire layer with what the satellite measured. */
export type Detection = {
  lat: number;
  lon: number;
  /** When it was seen (UTC), ms. */
  at: number;
  /** Fire radiative power, MW. */
  frp: number;
  night: boolean;
  /** High confidence (VIIRS "high", MODIS 80 or more). */
  high: boolean;
  /** Low confidence (VIIRS "low", MODIS under 30). */
  low: boolean;
  satellite: string;
};

/** The detections of a vector tile with their properties (only for a click: the map draws the bare points). */
export function decodeDetections(buf: Uint8Array): Detection[] {
  let pos = 0;
  const text = new TextDecoder();
  const varint = (end: number): number => {
    let v = 0;
    let shift = 0;
    while (pos < end) {
      const b = buf[pos++];
      v += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) break;
      shift += 7;
    }
    return v;
  };
  const skip = (wire: number, end: number) => {
    if (wire === 0) varint(end);
    else if (wire === 1) pos += 8;
    else if (wire === 2) {
      const len = varint(end);
      pos += len;
    }
    else if (wire === 5) pos += 4;
    else pos = end;
  };
  const out: Detection[] = [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  while (pos < buf.length) {
    const key = varint(buf.length);
    if (key >> 3 !== 3 || (key & 7) !== 2) {
      skip(key & 7, buf.length);
      continue;
    }
    // The length first: `pos + varint()` would read pos before the length moved it.
    const layerLen = varint(buf.length);
    const end = pos + layerLen;
    const keys: string[] = [];
    const values: (string | number)[] = [];
    const features: number[][] = [];
    while (pos < end) {
      const k = varint(end);
      const field = k >> 3;
      const wire = k & 7;
      if (field === 3 && wire === 2) {
        const len = varint(end);
        keys.push(text.decode(buf.subarray(pos, pos + len)));
        pos += len;
      } else if (field === 4 && wire === 2) {
        const vLen = varint(end);
        const vEnd = pos + vLen;
        let v: string | number = '';
        while (pos < vEnd) {
          const vk = varint(vEnd);
          const vw = vk & 7;
          if (vk >> 3 === 1 && vw === 2) {
            const len = varint(vEnd);
            v = text.decode(buf.subarray(pos, pos + len));
            pos += len;
          } else if (vw === 5) {
            v = view.getFloat32(pos, true);
            pos += 4;
          } else if (vw === 1) {
            v = view.getFloat64(pos, true);
            pos += 8;
          } else if (vw === 0) v = varint(vEnd);
          else pos = vEnd;
        }
        values.push(v);
      } else if (field === 2 && wire === 2) {
        const fLen = varint(end);
        const fEnd = pos + fLen;
        let tags: number[] = [];
        while (pos < fEnd) {
          const fk = varint(fEnd);
          if (fk >> 3 === 2 && (fk & 7) === 2) {
            const tLen = varint(fEnd);
            const tEnd = pos + tLen;
            tags = [];
            while (pos < tEnd) tags.push(varint(tEnd));
          } else skip(fk & 7, fEnd);
        }
        features.push(tags);
        pos = fEnd;
      } else skip(wire, end);
    }
    for (const tags of features) {
      const p: Record<string, string | number> = {};
      for (let i = 0; i + 1 < tags.length; i += 2) p[keys[tags[i]]] = values[tags[i + 1]];
      const lat = Number(p.LATITUDE);
      const lon = Number(p.LONGITUDE);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const time = String(p.ACQ_TIME ?? '0000').replace(':', '').padStart(4, '0');
      const at = Date.parse(`${p.ACQ_DATE}T${time.slice(0, 2)}:${time.slice(2, 4)}:00Z`);
      const conf = p.CONFIDENCE;
      const high = typeof conf === 'number' ? conf >= 80 : conf === 'high' || conf === 'h';
      const low = typeof conf === 'number' ? conf < 30 : conf === 'low' || conf === 'l';
      out.push({ lat, lon, at, frp: Number(p.FRP) || 0, night: p.DAYNIGHT === 'N', high, low, satellite: String(p.SATELLITE ?? '') });
    }
    pos = end;
  }
  return out;
}

const KM_PER_DEG = 111.32;

/**
 * Every detection of a day within `km` of a place, from each satellite's finest tiles (those the
 * box around the place touches), nearest first. Null when no tile could be read.
 */
export async function detectionsNear(layers: FireLayer[], date: string, lat: number, lon: number, km: number): Promise<Detection[] | null> {
  const dLat = km / KM_PER_DEG;
  const dLon = km / (KM_PER_DEG * Math.max(0.05, Math.cos((lat * Math.PI) / 180)));
  const jobs: Promise<Detection[] | null>[] = [];
  layersOn(layers, date).forEach((l, i) => {
    const matrix = l.matrix ?? '500m';
    const z = MVT_MAX[matrix];
    const span = 288 / 2 ** z;
    const c0 = Math.floor((lon - dLon + 180) / span);
    const c1 = Math.floor((lon + dLon + 180) / span);
    const r0 = Math.max(0, Math.floor((90 - (lat + dLat)) / span));
    const r1 = Math.floor((90 - (lat - dLat)) / span);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const url = `${host(r + c + i)}/wmts/epsg4326/best/${l.layer}/default/${date}/${matrix}/${z}/${r}/${c}.mvt`;
        jobs.push(
          fetch(url)
            .then((res) => (res.ok ? res.arrayBuffer() : res.status === 404 ? new ArrayBuffer(0) : null))
            .then((b) => (b ? decodeDetections(new Uint8Array(b)) : null))
            .catch(() => null),
        );
      }
    }
  });
  const all = await Promise.all(jobs);
  if (all.length && all.every((x) => x === null)) return null;
  const seen = new Set<string>();
  const out: (Detection & { km: number })[] = [];
  for (const list of all) {
    for (const d of list ?? []) {
      const dx = (d.lon - lon) * Math.cos((lat * Math.PI) / 180) * KM_PER_DEG;
      const dy = (d.lat - lat) * KM_PER_DEG;
      const dist = Math.hypot(dx, dy);
      // A tile repeats the points near its edge (its buffer): count each once.
      const key = `${d.lat.toFixed(4)},${d.lon.toFixed(4)},${d.at},${d.satellite}`;
      if (dist > km || seen.has(key)) continue;
      seen.add(key);
      out.push({ ...d, km: dist });
    }
  }
  return out.sort((a, b) => a.km - b.km);
}
