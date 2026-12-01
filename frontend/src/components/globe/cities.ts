// The Cities layer on the globe: a dot, the name and the population of each city. The closer the
// view, the smaller the cities that get a name; bigger cities win the place when names would
// overlap, and a city without room keeps just its dot. The names are placed when the view rests and
// stay on their cities while it moves.
//
// Each placed name is drawn once into a picture (an atlas) and shown by the graphics card as a small
// square fixed to its city, so turning the globe costs no drawing at all. (They were painted on a
// page-sized canvas on every frame: hundreds of outlined texts, the slowest part of a turn of the
// globe with the cities on.)

import * as THREE from 'three';
import type { Projection } from './flow';

export type CityPoint = { id: number; uk: string; en: string; lat: number; lon: number; pop: number };

/** A placed name: its city, and its box around the city's dot in CSS pixels (x0, y0 from the dot). */
type Label = { city: CityPoint; name: string; pop: string; big: boolean; dotOnly: boolean; x0: number; y0: number; w: number; h: number };

/** The smallest city that gets a mark at a scale (screen pixels per degree of latitude). */
export function minPopulation(pixelsPerDegree: number): number {
  const steps: [number, number][] = [
    [6, 5e6],
    [12, 2e6],
    [24, 1e6],
    [48, 5e5],
    [96, 2.5e5],
    [200, 1e5],
  ];
  for (const [ppd, pop] of steps) if (pixelsPerDegree < ppd) return pop;
  return 0;
}

const nameFont = (big: boolean) => `${big ? 650 : 550} ${big ? 12 : 11}px Inter Variable, Inter, Arial, sans-serif`;
const POP_FONT = '400 10px Inter Variable, Inter, Arial, sans-serif';
/** Atlas width in device pixels; it grows in height as needed. */
const ATLAS_W = 2048;

const vertex = /* glsl */ `
  attribute vec2 corner;
  attribute vec3 center;
  attribute vec4 box; // x0, y0, w, h in CSS pixels from the dot, y down
  attribute vec4 uvBox; // u0, v0, u1, v1 in the atlas
  attribute float cityId;
  uniform vec2 uViewport; // drawing buffer, device pixels
  uniform float uPixel;
  uniform float uHorizon;
  uniform float uHover;
  varying vec2 vUv;
  varying float vHover;
  void main() {
    // Cities beyond the horizon are moved out of the picture.
    if (dot(normalize(center), normalize(cameraPosition)) < uHorizon + 0.015) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(center, 1.0);
    // The dot on a whole device pixel, so the names stay as sharp as they were drawn.
    vec2 px = floor((clip.xy / clip.w * 0.5 + 0.5) * uViewport + 0.5);
    vec2 css = box.xy + corner * box.zw;
    px += vec2(css.x, -css.y) * uPixel;
    gl_Position = vec4(px / uViewport * 2.0 - 1.0, 0.0, 1.0);
    vUv = mix(uvBox.xy, uvBox.zw, corner);
    vHover = abs(cityId - uHover) < 0.5 ? 1.0 : 0.0;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying float vHover;
  void main() {
    vec4 c = texture2D(uAtlas, vUv);
    if (c.a < 0.01) discard;
    // The city under the pointer: its dot and name light up.
    c.rgb = mix(c.rgb, vec3(1.0), vHover * 0.55 * step(0.5, max(c.r, max(c.g, c.b))));
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`;

export class CityLayer {
  readonly object: THREE.Mesh;
  private readonly uniforms = {
    uViewport: { value: new THREE.Vector2(1, 1) },
    uPixel: { value: 1 },
    uHorizon: { value: 0.3 },
    uHover: { value: -1 },
    uAtlas: { value: new THREE.Texture() },
  };
  private cities: CityPoint[] | null = null;
  private labels: Label[] = [];
  private readonly atlas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private widths = new Map<string, number>();
  private width = 0;
  private height = 0;
  /** Pixel ratio the names are drawn at (the screen's). */
  private dpr = 1;
  lang: 'uk' | 'en' = 'uk';

  constructor(renderOrder: number) {
    this.ctx = this.atlas.getContext('2d')!;
    const texture = new THREE.CanvasTexture(this.atlas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    this.uniforms.uAtlas.value = texture;
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      // The squares are laid out with y down (screen pixels), which turns them over for WebGL.
      side: THREE.DoubleSide,
    });
    this.object = new THREE.Mesh(new THREE.InstancedBufferGeometry(), material);
    this.object.renderOrder = renderOrder;
    this.object.frustumCulled = false;
    this.object.visible = false;
  }

  get active(): boolean {
    return this.cities !== null;
  }

  /** How many cities have a mark now (a name or a dot). */
  get count(): number {
    return this.object.visible ? this.labels.length : 0;
  }

  get hovered(): number {
    return this.uniforms.uHover.value;
  }

  set hovered(id: number) {
    this.uniforms.uHover.value = id;
  }

  /** The cities, biggest first; null hides the layer. */
  set(cities: CityPoint[] | null): void {
    this.cities = cities ? [...cities].sort((a, b) => b.pop - a.pop) : null;
    this.labels = [];
    this.object.visible = false;
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = width;
    this.height = height;
    if (dpr !== this.dpr) this.widths.clear();
    this.dpr = dpr;
  }

  /** Per frame: the size of the picture and where the horizon is. */
  update(viewport: THREE.Vector2, pixelRatio: number, distance: number): void {
    this.uniforms.uViewport.value.copy(viewport);
    this.uniforms.uPixel.value = pixelRatio;
    this.uniforms.uHorizon.value = 1 / distance;
  }

  private textWidth(text: string, font: string): number {
    const key = `${font}|${text}`;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.ctx.font = font;
      w = this.ctx.measureText(text).width;
      this.widths.set(key, w);
    }
    return w;
  }

  /** Places the names for the view (at rest): which cities get one, which only a dot. */
  place(view: Projection): void {
    const cities = this.cities;
    this.labels = [];
    if (!cities || !this.width) {
      this.object.visible = false;
      return;
    }
    const minPop = minPopulation(view.pixelsPerDegree());
    // Boxes already taken, in cells of 64 px, for a quick overlap test.
    const cell = 64;
    type Box = { x0: number; y0: number; x1: number; y1: number };
    const grid = new Map<number, Box[]>();
    const keyOf = (cx: number, cy: number) => cy * 4096 + cx;
    const free = (b: Box) => {
      for (let cy = Math.floor(b.y0 / cell); cy <= Math.floor(b.y1 / cell); cy++) {
        for (let cx = Math.floor(b.x0 / cell); cx <= Math.floor(b.x1 / cell); cx++) {
          for (const o of grid.get(keyOf(cx, cy)) ?? []) if (!(b.x1 < o.x0 || b.x0 > o.x1 || b.y1 < o.y0 || b.y0 > o.y1)) return false;
        }
      }
      return true;
    };
    const take = (b: Box) => {
      for (let cy = Math.floor(b.y0 / cell); cy <= Math.floor(b.y1 / cell); cy++) {
        for (let cx = Math.floor(b.x0 / cell); cx <= Math.floor(b.x1 / cell); cx++) {
          const k = keyOf(cx, cy);
          const list = grid.get(k);
          if (list) list.push(b);
          else grid.set(k, [b]);
        }
      }
    };
    for (const c of cities) {
      if (c.pop < minPop) break;
      const s = view.project(c.lat, c.lon);
      if (!s || s[0] < -40 || s[1] < -40 || s[0] > this.width + 40 || s[1] > this.height + 40) continue;
      const [x, y] = s;
      const big = c.pop >= 1e6;
      const name = c[this.lang];
      const pop = popText(c.pop, this.lang);
      const w = this.textWidth(name, nameFont(big)) + (pop ? 5 + this.textWidth(pop, POP_FONT) : 0);
      const box = { x0: x - 5, y0: y - 8, x1: x + 8 + w, y1: y + 8 };
      if (free(box)) {
        take(box);
        this.labels.push({ city: c, name, pop, big, dotOnly: false, x0: -5, y0: -8, w: 15 + w, h: 16 });
      } else {
        const dot = { x0: x - 4, y0: y - 4, x1: x + 4, y1: y + 4 };
        if (!free(dot)) continue;
        take(dot);
        this.labels.push({ city: c, name, pop, big, dotOnly: true, x0: -4, y0: -4, w: 8, h: 8 });
      }
    }
    this.build();
  }

  /** Draws the placed names into the atlas and makes one square per name. */
  private build(): void {
    const labels = this.labels;
    const k = this.dpr;
    // Shelves of the atlas: rows of names, each as tall as a name.
    const places: [number, number][] = [];
    let x = 0;
    let y = 0;
    let rowH = 0;
    for (const l of labels) {
      const w = Math.ceil(l.w * k) + 2;
      const h = Math.ceil(l.h * k) + 2;
      if (x + w > ATLAS_W) {
        x = 0;
        y += rowH;
        rowH = 0;
      }
      places.push([x, y]);
      x += w;
      rowH = Math.max(rowH, h);
    }
    const height = Math.min(4096, 2 ** Math.ceil(Math.log2(Math.max(64, y + rowH))));
    const atlas = this.atlas;
    const texture = this.uniforms.uAtlas.value;
    if (atlas.width !== ATLAS_W || atlas.height !== height) {
      atlas.width = ATLAS_W;
      atlas.height = height;
      texture.dispose();
    } else this.ctx.clearRect(0, 0, atlas.width, atlas.height);
    const ctx = this.ctx;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const n = labels.length;
    const center = new Float32Array(n * 3);
    const box = new Float32Array(n * 4);
    const uv = new Float32Array(n * 4);
    const ids = new Float32Array(n);
    labels.forEach((l, i) => {
      const [ax, ay] = places[i];
      const pw = Math.ceil(l.w * k) + 2;
      const ph = Math.ceil(l.h * k) + 2;
      if (ay + ph > height) return; // past the atlas: no square (a thousand names would not fit)
      // The dot sits a whole number of pixels from the corner of its square, in the atlas and on
      // screen alike (the shader puts the dot on a whole pixel), so the names are not smoothed.
      const ox = Math.round(1 - l.x0 * k);
      const oy = Math.round(1 - l.y0 * k);
      ctx.setTransform(k, 0, 0, k, ax + ox, ay + oy);
      ctx.beginPath();
      ctx.arc(0, 0, l.big ? 3.6 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd9a8';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(4,6,11,0.9)';
      ctx.stroke();
      if (!l.dotOnly) {
        ctx.font = nameFont(l.big);
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4,6,11,0.85)';
        ctx.strokeText(l.name, 7, 0);
        ctx.fillStyle = '#f4f1ea';
        ctx.fillText(l.name, 7, 0);
        if (l.pop) {
          const nx = 7 + this.textWidth(l.name, nameFont(l.big)) + 5;
          ctx.font = POP_FONT;
          ctx.strokeText(l.pop, nx, 0.5);
          ctx.fillStyle = 'rgba(214,220,232,0.72)';
          ctx.fillText(l.pop, nx, 0.5);
        }
      }
      const la = (l.city.lat * Math.PI) / 180;
      const lo = (l.city.lon * Math.PI) / 180;
      center.set([Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)], i * 3);
      box.set([-ox / k, -oy / k, pw / k, ph / k], i * 4);
      // The texture is flipped: v counts from the bottom of the atlas.
      uv.set([ax / ATLAS_W, 1 - ay / height, (ax + pw) / ATLAS_W, 1 - (ay + ph) / height], i * 4);
      ids[i] = l.city.id;
    });
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    texture.needsUpdate = true;
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('corner', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.setAttribute('center', new THREE.InstancedBufferAttribute(center, 3));
    geometry.setAttribute('box', new THREE.InstancedBufferAttribute(box, 4));
    geometry.setAttribute('uvBox', new THREE.InstancedBufferAttribute(uv, 4));
    geometry.setAttribute('cityId', new THREE.InstancedBufferAttribute(ids, 1));
    geometry.instanceCount = n;
    this.object.geometry.dispose();
    this.object.geometry = geometry;
    this.object.visible = n > 0;
  }

  /** The city under a point (CSS pixels), or -1: its box where the city is now on screen. */
  hit(x: number, y: number, view: Projection): number {
    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      const s = view.project(l.city.lat, l.city.lon);
      if (!s) continue;
      const dx = x - s[0];
      const dy = y - s[1];
      if (dx >= l.x0 && dx <= l.x0 + l.w && dy >= l.y0 && dy <= l.y0 + l.h) return l.city.id;
    }
    return -1;
  }

  dispose(): void {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
    this.uniforms.uAtlas.value.dispose();
  }
}

/** A population in short words: 1,4 млн / 1.4 m, 320 тис. / 320 k. */
export function popText(pop: number, lang: 'uk' | 'en'): string {
  if (pop >= 1e6) return `${new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 1 }).format(pop / 1e6)} ${lang === 'uk' ? 'млн' : 'm'}`;
  if (pop >= 1e3) return `${Math.round(pop / 1e3)} ${lang === 'uk' ? 'тис.' : 'k'}`;
  return '';
}
