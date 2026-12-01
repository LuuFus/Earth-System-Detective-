// Point layers on the globe: fires (now, and the day-by-day stories) and measuring stations.
//
// Fires are coloured by age in the shader, so a story plays by moving one number (uNow): a
// detection flashes white-hot on its day, cools through orange and red embers over a few days,
// and stays as a dark burn scar, so the burnt area builds up while the front moves on.
//
// Each point is a small square (two triangles) drawn once per point by instancing, not a GL point:
// on Windows the browser draws WebGL through Direct3D, which has no point sprites and builds every
// one of the 200 000 fires of the last two days in a slow extra step. Points on the far side of the
// globe are moved out of the picture instead of being drawn zero pixels wide.

import * as THREE from 'three';

export type PointMode = 'live' | 'story' | 'dots';

/** Points for the globe. `time`: hours (story: since its start; live: minus the age). */
export type GlobePoints = {
  key: string;
  mode: PointMode;
  lat: ArrayLike<number>;
  lon: ArrayLike<number>;
  time?: ArrayLike<number>;
  /** Fire power in MW (fires) or a size in pixels (dots). */
  size?: ArrayLike<number>;
  /** Dots: one colour per point, 0xRRGGBB. */
  color?: ArrayLike<number>;
};

const vertex = /* glsl */ `
  attribute vec2 corner;
  attribute vec3 center;
  attribute float aTime;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uNow;
  uniform float uMode; // 0 dots, 1 live fires, 2 story fires
  uniform float uHorizon;
  uniform float uPixel; // device pixel ratio
  uniform float uZoom; // grows the points when the camera is close
  uniform vec2 uViewport; // drawing buffer, device pixels
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRing;
  varying vec2 vCorner;
  const vec4 AWAY = vec4(2.0, 2.0, 2.0, 1.0);
  void main() {
    vCorner = corner;
    vRing = 0.0;
    vAlpha = 1.0;
    vColor = aColor;
    // Only the near side of the globe: the layer draws without a depth test.
    float facing = dot(normalize(center), normalize(cameraPosition));
    if (facing < uHorizon + 0.01) {
      gl_Position = AWAY;
      return;
    }
    float size;
    if (uMode < 0.5) {
      vRing = 1.0;
      size = aSize;
    } else {
      float power = 2.4 + 1.6 * log2(1.0 + aSize / 8.0);
      vec3 hot = vec3(1.0, 0.96, 0.72);
      vec3 orange = vec3(1.0, 0.6, 0.12);
      vec3 red = vec3(0.9, 0.18, 0.1);
      vec3 scar = vec3(0.36, 0.1, 0.06);
      float age = uNow - aTime;
      if (age < 0.0) {
        gl_Position = AWAY;
        return;
      }
      size = power;
      if (uMode < 1.5) {
        // Fires now: the last 48 hours, the newest brightest.
        float t = clamp(age / 48.0, 0.0, 1.0);
        vColor = t < 0.12 ? mix(hot, orange, t / 0.12) : mix(orange, red, (t - 0.12) / 0.88);
        size *= 1.0 - 0.35 * t;
      } else {
        // Stories: a flash on the day, embers for a few days, then a scar that stays.
        if (age < 12.0) {
          vColor = mix(hot, orange, age / 12.0);
          size *= 1.7 - 0.5 * age / 12.0;
        } else if (age < 48.0) {
          vColor = mix(orange, red, (age - 12.0) / 36.0);
          size *= 1.2 - 0.3 * (age - 12.0) / 36.0;
        } else {
          float k = clamp((age - 48.0) / 96.0, 0.0, 1.0);
          vColor = mix(red, scar, k);
          size *= 0.9 - 0.2 * k;
          vAlpha = 1.0 - 0.35 * k;
        }
      }
    }
    // The square: \`size\` device pixels across, around the point.
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(center, 1.0);
    clip.xy += corner * (size * uPixel * uZoom / uViewport) * clip.w;
    gl_Position = clip;
  }
`;

const fragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vRing;
  varying vec2 vCorner;
  void main() {
    float r = length(vCorner);
    if (r > 1.0) discard;
    vec3 col = vColor;
    float a = vAlpha;
    if (vRing > 0.5) {
      // Station dots: a coloured disc with a dark ring, legible on any imagery.
      float edge = smoothstep(0.62, 0.72, r);
      col = mix(vColor, vec3(0.03, 0.04, 0.06), edge);
      a *= 1.0 - smoothstep(0.9, 1.0, r);
    } else {
      // Fires: a bright core with a soft rim.
      col = mix(vColor * 1.15, vColor * 0.7, smoothstep(0.0, 1.0, r));
      a *= 1.0 - smoothstep(0.55, 1.0, r);
    }
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

function toXYZ(lat: number, lon: number, radius: number, out: Float32Array, i: number) {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  out[i] = Math.cos(la) * Math.cos(lo) * radius;
  out[i + 1] = Math.sin(la) * radius;
  out[i + 2] = -Math.cos(la) * Math.sin(lo) * radius;
}

const KM_PER_DEG = 111.32;
/** Cells of the index for "which fire is here": one degree. */
const CELL = 1;
/**
 * Far from the globe a pixel covers kilometres and the fires of the last two days (some 200 000)
 * pile up on each other: from these camera distances one point per cell of this many degrees is
 * drawn (the strongest fire's place and size, the newest time in it). Close up every point shows.
 */
const LODS: { from: number; deg: number }[] = [
  { from: 1.8, deg: 0.1 },
  { from: 1.3, deg: 0.035 },
];

export class PointsLayer {
  readonly object: THREE.Mesh;
  readonly uniforms = {
    uNow: { value: 0 },
    uMode: { value: 0 },
    uHorizon: { value: 0.3 },
    uPixel: { value: 1 },
    uZoom: { value: 1 },
    uViewport: { value: new THREE.Vector2(1, 1) },
  };
  key = '';
  private points: GlobePoints | null = null;
  /** Every point, and the thinned sets for far views (made when first needed), by cell size. */
  private full: THREE.InstancedBufferGeometry | null = null;
  private lods = new Map<number, THREE.InstancedBufferGeometry>();
  /** Point indices by one-degree cell, made on the first question after the points change. */
  private cells: Map<number, number[]> | null = null;

  constructor(renderOrder: number) {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.object = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
    this.object.renderOrder = renderOrder;
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  set(points: GlobePoints | null): void {
    if (!points) {
      this.object.visible = false;
      this.key = '';
      this.points = null;
      this.cells = null;
      return;
    }
    this.object.visible = true;
    if (points.key === this.key) return;
    this.key = points.key;
    this.points = points;
    this.cells = null;
    const all = Array.from({ length: points.lat.length }, (_, i) => i);
    this.dropGeometries();
    this.full = makeGeometry(points, all);
    this.object.geometry = this.full;
    this.uniforms.uMode.value = points.mode === 'dots' ? 0 : points.mode === 'live' ? 1 : 2;
  }

  private dropGeometries(): void {
    for (const g of this.lods.values()) g.dispose();
    this.lods.clear();
    this.full?.dispose();
    this.full = null;
    this.object.geometry.dispose();
  }

  /** The thinned set for cells of `deg` degrees (live fires only: a story plays every point). */
  private lod(deg: number): THREE.InstancedBufferGeometry | null {
    const p = this.points;
    if (!p || p.mode !== 'live') return null;
    let g = this.lods.get(deg);
    if (!g) {
      const best = new Map<number, number>();
      const newest = new Map<number, number>();
      const cols = Math.ceil(360 / deg);
      for (let i = 0; i < p.lat.length; i++) {
        const k = Math.floor((p.lat[i] + 90) / deg) * cols + Math.floor((p.lon[i] + 180) / deg);
        const b = best.get(k);
        if (b === undefined || (p.size?.[i] ?? 0) > (p.size?.[b] ?? 0)) best.set(k, i);
        const t = p.time?.[i] ?? 0;
        if (t > (newest.get(k) ?? -Infinity)) newest.set(k, t);
      }
      const keys = [...best.keys()];
      g = makeGeometry(p, keys.map((k) => best.get(k)!), keys.map((k) => newest.get(k)!));
      this.lods.set(deg, g);
    }
    return g;
  }

  /** Per frame: horizon for the camera distance, the size of the picture, and a little growth up close. */
  update(distance: number, pixelRatio: number, viewport: THREE.Vector2): void {
    if (this.object.visible && this.full) {
      const level = LODS.find((l) => distance >= l.from);
      const g = (level && this.lod(level.deg)) || this.full;
      if (this.object.geometry !== g) this.object.geometry = g;
    }
    this.uniforms.uHorizon.value = 1 / distance;
    this.uniforms.uPixel.value = pixelRatio;
    this.uniforms.uViewport.value.copy(viewport);
    this.uniforms.uZoom.value = THREE.MathUtils.clamp(1 + (2.2 - distance) * 0.45, 0.8, 1.5);
  }

  /**
   * The point shown nearest a place, within `km` (null: none). Story points count only once their
   * day has come; points not drawn (a hidden layer) never.
   */
  nearest(lat: number, lon: number, km: number): number | null {
    const p = this.points;
    if (!p || !this.object.visible) return null;
    if (!this.cells) {
      const cells = new Map<number, number[]>();
      for (let i = 0; i < p.lat.length; i++) {
        const k = cellKey(Math.floor(p.lat[i] / CELL), Math.floor(p.lon[i] / CELL));
        const list = cells.get(k);
        if (list) list.push(i);
        else cells.set(k, [i]);
      }
      this.cells = cells;
    }
    const cos = Math.max(0.05, Math.cos((lat * Math.PI) / 180));
    const dLat = km / KM_PER_DEG;
    const dLon = km / (KM_PER_DEG * cos);
    const now = this.uniforms.uNow.value;
    let best: number | null = null;
    let bestKm = km;
    for (let r = Math.floor((lat - dLat) / CELL); r <= Math.floor((lat + dLat) / CELL); r++) {
      for (let c = Math.floor((lon - dLon) / CELL); c <= Math.floor((lon + dLon) / CELL); c++) {
        for (const i of this.cells.get(cellKey(r, c)) ?? []) {
          if (p.mode === 'story' && (p.time?.[i] ?? 0) > now) continue;
          const d = Math.hypot((p.lat[i] - lat) * KM_PER_DEG, (p.lon[i] - lon) * KM_PER_DEG * cos);
          if (d <= bestKm) {
            bestKm = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  /** Where point `i` is. */
  pointAt(i: number): { lat: number; lon: number } | null {
    const p = this.points;
    return p && i >= 0 && i < p.lat.length ? { lat: p.lat[i], lon: p.lon[i] } : null;
  }

  dispose(): void {
    this.dropGeometries();
    (this.object.material as THREE.Material).dispose();
  }
}

/** One square per point of `pick` (indices into the points); `times` replaces their times. */
function makeGeometry(points: GlobePoints, pick: number[], times?: number[]): THREE.InstancedBufferGeometry {
  const n = pick.length;
  const pos = new Float32Array(n * 3);
  const time = new Float32Array(n);
  const size = new Float32Array(n);
  const color = new Float32Array(n * 3);
  pick.forEach((i, j) => {
    toXYZ(points.lat[i], points.lon[i], 1.0006, pos, j * 3);
    time[j] = times?.[j] ?? points.time?.[i] ?? 0;
    size[j] = points.size?.[i] ?? 10;
    const c = points.color?.[i] ?? 0xffffff;
    color[j * 3] = ((c >> 16) & 255) / 255;
    color[j * 3 + 1] = ((c >> 8) & 255) / 255;
    color[j * 3 + 2] = (c & 255) / 255;
  });
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('center', new THREE.InstancedBufferAttribute(pos, 3));
  geometry.setAttribute('aTime', new THREE.InstancedBufferAttribute(time, 1));
  geometry.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(color, 3));
  geometry.instanceCount = n;
  return geometry;
}

const cellKey = (r: number, c: number) => (r + 90) * 1000 + (c + 540);
