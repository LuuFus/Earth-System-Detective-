import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { countries } from '../data/countries';
import { loadCountries, type GeoBorders, type GeoDistricts, type GeoLabels } from '../data/geo';
import { RAMP } from '../data/gistemp';
import { useReducedMotion } from '../hooks/useMedia';
import type { Lang } from '../i18n/strings';
import { FlowLayer, type Projection, type WindSampler } from './globe/flow';
import { PointsLayer, type GlobePoints } from './globe/points';
import type { SmokeLayer } from './globe/smoke';
import { SmokeField } from './globe/smokeField';
import { CityLayer } from './globe/cities';
import { StationLayer, type Stations } from './globe/stations';
import { PATHS } from './studio/Icon';
import { glyphSvg, hasGlyph } from './glyphs';

const iconPath = (name: string) => PATHS[name] ?? PATHS.info;
/** The badge's picture: a filled glyph for the marks of war and fire, else the line icon. */
const hintIcon = (name: string) =>
  hasGlyph(name)
    ? glyphSvg(name, 18)
    : `<svg viewBox="0 0 20 20" width="16" height="16" focusable="false"><path d="${iconPath(name)}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
/** Badges of one group closer than this on screen (px) show as one, with their number. */
const GROUP_PX = 30;
import { stackSource, TiledLayer, tiledGlsl, tiledUniforms, wmtsSource, type Box, type RectUpload, type TileSource } from './globe/tiles';

/** Where the camera starts: over Ukraine, pulled back to show the whole disc. */
const START = { lat: 42, lon: 28 };
/** About 95 km above the surface: the Landsat base map has detail down to there. */
const MIN_DISTANCE = 1.015;
const MAX_DISTANCE = 9;
/** The lowest pixel ratio the globe drops to while it moves, and the frame times that move it. */
const MIN_RATIO = 0.75;
const SLOW_MS = 28;
const FAST_MS = 13;
/** Below this distance the close-up tiles start. */
const DETAIL_FROM = 2.6;
/** Big countries are named from this far out, the rest from LABELS_ALL. */
const LABELS_BIG = 4.2;
const LABELS_ALL = 1.9;
/** Hints about anomalies appear once the camera is this close. */
const HINTS_FROM = 2.0;
/** Capitals by Natural Earth rank: the biggest from this far out, the rest closer. */
const CAPITALS_FROM = [3.4, 3.4, 2.9, 2.5, 2.2, 1.9, 1.7];
/** Coastlines fade out this close: the imagery shows the coast better than a 2 km line. */
const COAST_UNTIL = 1.12;
/** Seas by rank: oceans always, small gulfs and straits only up close. */
const SEAS_FROM = [9, 3.4, 2.6, 2.0, 1.6, 1.4];
/** Rivers by rank. */
const RIVERS_FROM = [3.0, 3.0, 2.6, 2.2, 1.9, 1.7, 1.5, 1.4, 1.3, 1.3];
/** Lines on the globe sit this far above the sphere so the flat map facets never cover them. */
const LINE_RADIUS = 1.0006;
/**
 * Names, marks and the A/B pins sit on the ground itself: lifted even 25 km above it (1.004) they
 * slid against the map as the view turned and came close, and a pin no longer stayed on its place.
 */
const MARK_RADIUS = 1;
/**
 * Base map: NASA Blue Marble (500 m) down to its finest level, then the Landsat WELD global mosaic
 * (30 m, 1998-2000 composite) for close views. Blue Marble itself is a 2004 composite.
 */
const LANDSAT = wmtsSource('Landsat_WELD_CorrectedReflectance_TrueColor_Global_Annual', '31.25m', 'image/jpeg', '2000-12-01');
const BASE = stackSource('base', wmtsSource('BlueMarble_NextGeneration', '500m', 'image/jpeg'), LANDSAT);
/** Relief style: Blue Marble with shaded relief and sea-floor depths, as globe makers draw it. */
const RELIEF_BASE = stackSource('relief-base', wmtsSource('BlueMarble_ShadedRelief_Bathymetry', '500m', 'image/jpeg'), LANDSAT);
/** Hill shading from the ASTER elevation model (30 m), laid over the imagery up close. */
const RELIEF_SHADE = wmtsSource('ASTER_GDEM_Greyscale_Shaded_Relief', '31.25m', 'image/jpeg');
/** City lights for the night side: NASA Black Marble (VIIRS). */
const NIGHT_LIGHTS = wmtsSource('VIIRS_Black_Marble', '500m', 'image/png');

/** Where the Sun is overhead now: latitude and longitude of the subsolar point. */
export function subsolar(date = new Date()): { lat: number; lon: number } {
  const rad = Math.PI / 180;
  const day = (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;
  const g = (2 * Math.PI * (day - 1)) / 365;
  // NOAA approximations: declination and the equation of time (minutes).
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const eot = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  let lon = -(minutes + eot - 720) / 4;
  lon = ((lon + 540) % 360) - 180;
  return { lat: decl / rad, lon };
}

/** Climate cells: R = value (0..1) times validity, G = validity, B = significance times validity. */
export type GlobeData = { rgba: Uint8Array; width: number; height: number; key: string };
/** `points`: a layer of point detections (fires), drawn in one colour above the vector layer. */
export type GlobeImagery = { source: TileSource; opacity: number; points?: boolean; landOnly?: boolean };
export type GlobePoint = { lat: number; lon: number };
export type GlobeMarker = { id: string; lat: number; lon: number; label: string };
/**
 * An event on the globe: a round badge with its kind's icon; `always` shows it at any zoom. Badges of
 * the same `group` that come close on screen show as one ring with their number (the one of highest
 * `rank` in front); `big` for the events that matter most (a massive attack).
 */
export type GlobeHint = { id: string; lat: number; lon: number; label: string; color: string; icon: string; always?: boolean; group?: string; rank?: number; big?: boolean };
export type GlobeView = { lat: number; lon: number; distance: number };
/** A region drawn as a coloured outline (a country picked as A or B). Rings: flat lon, lat pairs. */
export type GlobeOutline = { id: string; rings: number[][] };
export type GlobeLabelLayers = { capitals: boolean; seas: boolean; rivers: boolean };
/** A painted canvas draped over a lat/lon box (the Ukraine war layer). */
/** A vector layer painted on a canvas over `box`; `draw` repaints any part of it sharper for close views. */
export type GlobeVector = {
  canvas: HTMLCanvasElement;
  box: Box;
  key: string;
  draw?: (box: Box, width: number) => HTMLCanvasElement;
};
/** Before/after: the layers for the left of the shutter (the normal props draw the right). */
export type GlobeCompare = { imagery: GlobeImagery | null; data: GlobeData | null; leftLabel: string; rightLabel: string; handleLabel: string };

/** How the globe is lit: evenly, by the real Sun with a night side, or all night (city lights). */
export type GlobeLight = 'flat' | 'sun' | 'night';
/** A weather field painted on an equirectangular canvas (lon -180..180, lat 90..-90). */
export type GlobeField = { canvas: HTMLCanvasElement; key: string; opacity: number };
export type GlobeWind = { key: string; sample: WindSampler };
/** An area chosen on the globe with a frame: a box of latitude and longitude. */
export type GlobeBox = { s: number; w: number; n: number; e: number };
/** A fire picked on the globe: a point of the live layer (its index) or of the archive day's layer. */
export type GlobeFire = { lat: number; lon: number; index: number | null; archive: boolean };
/** A city of the Cities layer: a dot and its name, bigger cities from farther out. */
export type GlobeCity = { id: number; uk: string; en: string; lat: number; lon: number; pop: number };
export type { GlobePoints, Stations as GlobeStations };

export type GlobeApi = {
  /** Loads a map layer for the current view without showing it (playback looks one step ahead). */
  preload: (source: TileSource) => Promise<void>;
  flyTo: (lat: number, lon: number, distance?: number) => void;
  jumpTo: (lat: number, lon: number, distance: number) => void;
  getView: () => GlobeView;
  /** Closer (factor < 1) or farther (factor > 1), keeping the place in the middle. */
  zoomBy: (factor: number) => void;
  /** Back to the whole planet. */
  home: () => void;
  /** Starts choosing an area: the next drag draws a frame instead of turning the globe (Escape stops). */
  startSelect: () => void;
  cancelSelect: () => void;
  /** Fire story clock, hours since the story start (cheap: one uniform). */
  setStoryTime: (hours: number) => void;
  /**
   * The colour of the map layer at a place (RGBA), to read its value from the layer's colour map.
   * While two years are compared, a place left of the shutter line is read from the left year.
   */
  sampleImagery: (lat: number, lon: number) => [number, number, number, number] | null;
  /** Which side of the before/after shutter a place is drawn on; null when nothing is compared. */
  sideAt: (lat: number, lon: number) => 'left' | 'right' | null;
  /** The front layer's canvas was repainted in place (an animation): upload it again. */
  touchFront: () => void;
  /** Smoke carried by the wind (a smoke scene), drawn every frame while set. */
  setSmoke: (layer: SmokeLayer | null) => void;
};

type Props = {
  label: string;
  fallback: string;
  lang: Lang;
  data: GlobeData | null;
  imagery: GlobeImagery | null;
  /** Layers shown together with `imagery`, oldest first. */
  extraImagery?: GlobeImagery[];
  showBorders: boolean;
  vector: GlobeVector | null;
  markers: GlobeMarker[];
  compare?: GlobeCompare | null;
  hints?: GlobeHint[];
  /** Capitals, seas and rivers (Natural Earth), shown with the borders. */
  geo?: GeoLabels | null;
  /** Border and coast lines (Natural Earth, Ukraine's point of view), shown with the borders. */
  borderLines?: GeoBorders | null;
  /** What to try when the 3D view cannot draw (shown under the reason). */
  fallbackHelp?: ReactNode;
  /** Lines between regions and raions, shown with the borders when the view comes close. */
  districts?: GeoDistricts | null;
  labelLayers?: GlobeLabelLayers;
  outlines?: GlobeOutline[];
  light?: GlobeLight;
  relief?: boolean;
  /** Fires: now (FIRMS, 48 h) or a story played day by day. */
  fires?: GlobePoints | null;
  /** Story clock, hours since the story start. */
  storyTime?: number;
  /** Measuring stations (air quality): bubbles with the value inside. */
  stations?: Stations | null;
  /** The station under the pointer (-1: none), with its screen position. */
  onStationHover?: (index: number, x: number, y: number) => void;
  onStationPick?: (index: number) => void;
  /** Radiation stations: tags with the dose rate (µSv/h) inside. */
  radStations?: Stations | null;
  onRadHover?: (index: number, x: number, y: number) => void;
  onRadPick?: (index: number) => void;
  /** The Cities layer, and a click on one of its cities. */
  cities?: GlobeCity[] | null;
  onCity?: (id: number) => void;
  /** A click on a fire (a live point or the archive layer's), with where on screen; and whether one is under the pointer. */
  onFire?: (fire: GlobeFire, x: number, y: number) => void;
  onFireHover?: (on: boolean) => void;
  /** Clicks on fires open their card (off while places are being picked for the analysis). */
  firePick?: boolean;
  /** An area framed on the globe (null: the frame was cancelled or missed the Earth). */
  onSelect?: (box: GlobeBox | null) => void;
  /** Words for the frame while it is dragged: its size, and whether it is over the limit (null: off the Earth). */
  describeFrame?: (box: GlobeBox | null) => { text: string; over: boolean };
  /** The chosen area, drawn as a frame on the globe. */
  area?: GlobeBox | null;
  /** Second vector layer: the front line (DeepState). */
  front?: GlobeVector | null;
  field?: GlobeField | null;
  wind?: GlobeWind | null;
  onHint?: (id: string) => void;
  /** The event badge under the pointer (null: none), with its screen position. */
  onHintHover?: (id: string | null, x: number, y: number) => void;
  onHover?: (point: GlobePoint | null) => void;
  onPick?: (point: GlobePoint) => void;
  onView?: (view: GlobeView) => void;
  onLoadingChange?: (loading: boolean) => void;
  apiRef?: MutableRefObject<GlobeApi | null>;
};

function readToken(name: string, fallback: string): THREE.Color {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return new THREE.Color(value || fallback);
}

/** Position on the sphere in the frame of three.js SphereGeometry UVs (lon 0 on +X, 90E on -Z). */
function fromLatLon(lat: number, lon: number, radius: number): THREE.Vector3 {
  const la = THREE.MathUtils.degToRad(lat);
  const lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(la) * Math.cos(lo), Math.sin(la), -Math.cos(la) * Math.sin(lo)).multiplyScalar(radius);
}

/** A place on the sphere written into `out` (no allocation: used for every smoke puff, every frame). */
function setLatLon(out: THREE.Vector3, lat: number, lon: number, radius: number): THREE.Vector3 {
  const la = THREE.MathUtils.degToRad(lat);
  const lo = THREE.MathUtils.degToRad(lon);
  return out.set(Math.cos(la) * Math.cos(lo) * radius, Math.sin(la) * radius, -Math.cos(la) * Math.sin(lo) * radius);
}

function toLatLon(p: THREE.Vector3): GlobePoint {
  const v = p.clone().normalize();
  return { lat: THREE.MathUtils.radToDeg(Math.asin(v.y)), lon: THREE.MathUtils.radToDeg(Math.atan2(-v.z, v.x)) };
}

const UNIT_SPHERE = new THREE.Sphere(new THREE.Vector3(), 1);

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalV;
  void main() {
    vUv = uv;
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Flat light rides with the camera (up and to the left of the viewer), so the visible side is
// always lit. Sun light comes from the real subsolar point: the night side shows NASA Black
// Marble city lights, with a warm twilight band along the terminator.
const earthFragment = /* glsl */ `
  uniform float uReady;
  uniform float uGlint;
  uniform vec3 uAtmosphere;
  uniform float uLight; // 0 flat, 1 sun, 2 night
  uniform vec3 uSunView;
  uniform float uRelief;
  uniform float uLights;
  uniform vec3 uLightTint;
  uniform sampler2D uFallback;
  uniform float uFallbackReady;
  varying vec2 vUv;
  varying vec3 vNormalV;
  ${tiledGlsl('uBase')}
  ${tiledGlsl('uNight')}
  ${tiledGlsl('uShade')}
  void main() {
    vec3 n = normalize(vNormalV);
    vec4 map = uBaseSample(vUv);
    // A small picture of the Earth shipped with the site shows at once; the tiles replace it.
    vec3 under = mix(vec3(0.04, 0.07, 0.14), texture2D(uFallback, vUv).rgb, uFallbackReady);
    vec3 base = mix(under, map.rgb, map.a * uReady);
    float ocean = smoothstep(0.015, 0.09, base.b - base.r) * map.a;
    if (uRelief > 0.5) {
      // ASTER hill shading: flat land is about 0.74 grey, the sea a darker flat grey (left alone).
      vec4 sh = uShadeSample(vUv);
      float land = smoothstep(0.42, 0.55, sh.r) * sh.a * (1.0 - ocean);
      base *= mix(1.0, clamp(sh.r / 0.74, 0.5, 1.4), 0.85 * land);
    }
    vec3 light = uLight < 0.5 ? normalize(vec3(-0.45, 0.55, 0.9)) : uSunView;
    float ndl = dot(n, light);
    vec3 col;
    if (uLight < 0.5) {
      col = base * (0.42 + 0.78 * max(ndl, 0.0));
    } else {
      float day = uLight > 1.5 ? 0.0 : smoothstep(-0.06, 0.16, ndl);
      vec3 lit = base * (0.06 + 1.12 * max(ndl, 0.0));
      vec3 lights = uNightSample(vUv).rgb;
      // Black Marble keeps the land faintly visible; the lights are lifted and warmed.
      vec3 dark = base * 0.035 + pow(lights, vec3(1.35)) * uLightTint * uLights;
      col = mix(dark, lit, day);
      // A faint warm band along the terminator, only on the planet (not the limb haze).
      float dusk = exp(-pow((ndl + 0.02) / 0.06, 2.0)) * (1.0 - step(1.5, uLight));
      col += vec3(0.9, 0.45, 0.2) * dusk * 0.045 * base * 6.0;
    }
    vec3 h = normalize(light + vec3(0.0, 0.0, 1.0));
    float glint = uLight > 1.5 ? 0.0 : 1.0;
    col += vec3(0.85, 0.88, 0.95) * pow(max(dot(n, h), 0.0), 70.0) * 0.22 * ocean * uGlint * glint;
    float rim = pow(1.0 - max(n.z, 0.0), 3.0);
    float rimLit = uLight < 0.5 ? 1.0 : uLight > 1.5 ? 0.12 : 0.15 + 0.85 * smoothstep(-0.25, 0.35, ndl);
    col += uAtmosphere * rim * 0.6 * rimLit;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Before/after shutter: uSplit is the split line in drawing-buffer pixels; uSide 0 draws
// everywhere, +1 only right of the line, -1 only left of it.
const clipGlsl = /* glsl */ `
  uniform float uSplit;
  uniform float uSide;
  void clipSide() {
    if (uSide != 0.0 && (gl_FragCoord.x - uSplit) * uSide < 0.0) discard;
  }
`;

const overlayFragment = (prefix: string) => /* glsl */ `
  uniform float uOpacity;
  uniform vec4 uTint;
  uniform sampler2D uLand;
  uniform float uLandOnly;
  varying vec2 vUv;
  ${tiledGlsl(prefix)}
  ${clipGlsl}
  void main() {
    clipSide();
    vec4 c = ${prefix}Sample(vUv);
    // Land-only data (soil moisture) stops at the coastline.
    // The coverage is filtered and cut at one half: a crisp coast without the mask's pixel steps.
    if (uLandOnly > 0.5) c.a *= smoothstep(0.38, 0.62, texture2D(uLand, vUv).r);
    if (c.a < 0.02) discard;
    // Point layers are recoloured so they stay visible over the red of the war layer.
    vec3 rgb = mix(c.rgb, uTint.rgb, uTint.a);
    gl_FragColor = vec4(rgb, c.a * uOpacity);
    #include <colorspace_fragment>
  }
`;

// Values are stored premultiplied by validity, so linear filtering averages only cells with data
// and the field comes out smooth instead of square.
const dataFragment = /* glsl */ `
  uniform sampler2D uData;
  uniform vec3 uRamp[7];
  uniform vec2 uGrid;
  uniform float uOpacity;
  varying vec2 vUv;
  vec3 ramp(float t) {
    float x = clamp(t, 0.0, 1.0) * 6.0;
    int i = int(min(floor(x), 5.0));
    return mix(uRamp[i], uRamp[i + 1], x - float(i));
  }
  ${clipGlsl}
  void main() {
    clipSide();
    vec4 c = texture2D(uData, vUv);
    float valid = c.g;
    if (valid < 0.3) discard;
    float t = c.r / valid;
    float significant = c.b / valid;
    vec3 col = ramp(t);
    float hatch = step(0.5, fract((vUv.x * uGrid.x + vUv.y * uGrid.y) * 1.5));
    col = mix(col, col * 0.5, (1.0 - step(0.5, significant)) * hatch);
    gl_FragColor = vec4(col, uOpacity * smoothstep(0.3, 0.7, valid));
    #include <colorspace_fragment>
  }
`;

const vectorFragment = /* glsl */ `
  uniform sampler2D uVec;
  uniform vec4 uVecBounds;
  uniform sampler2D uVecPatch;
  uniform vec4 uVecPatchBounds;
  varying vec2 vUv;
  void main() {
    vec4 c;
    vec2 p = (vUv - uVecPatchBounds.xy) / max(uVecPatchBounds.zw - uVecPatchBounds.xy, vec2(1e-9));
    if (uVecPatchBounds.z > uVecPatchBounds.x && p.x >= 0.0 && p.y >= 0.0 && p.x <= 1.0 && p.y <= 1.0) {
      c = texture2D(uVecPatch, p);
    } else {
      vec2 d = (vUv - uVecBounds.xy) / (uVecBounds.zw - uVecBounds.xy);
      if (d.x < 0.0 || d.y < 0.0 || d.x > 1.0 || d.y > 1.0) discard;
      c = texture2D(uVec, d);
    }
    if (c.a < 0.02) discard;
    gl_FragColor = c;
    #include <colorspace_fragment>
  }
`;

const atmosphereVertex = /* glsl */ `
  varying vec3 vNormalV;
  void main() {
    vNormalV = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const atmosphereFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLight;
  uniform vec3 uSunView;
  varying vec3 vNormalV;
  void main() {
    vec3 n = normalize(vNormalV);
    float facing = clamp(-n.z * 2.6, 0.0, 1.0);
    // The halo is the air over the limb: lit where the limb under it faces the Sun.
    vec3 limb = normalize(vec3(n.xy, 0.0) + vec3(0.0, 0.0, 1e-4));
    float lit = uLight < 0.5 ? 1.0 : uLight > 1.5 ? 0.15 : 0.12 + 0.88 * smoothstep(-0.45, 0.1, dot(limb, uSunView));
    gl_FragColor = vec4(uColor * pow(facing, 2.2) * 0.85 * lit, 1.0);
    #include <colorspace_fragment>
  }
`;

// A weather field (GFS), painted on a canvas that covers the whole globe.
const fieldFragment = /* glsl */ `
  uniform sampler2D uField;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec4 c = texture2D(uField, vUv);
    if (c.a < 0.02) discard;
    gl_FragColor = vec4(c.rgb, c.a * uOpacity);
    #include <colorspace_fragment>
  }
`;

type Api = GlobeApi & {
  setData: (data: GlobeData | null) => void;
  setImagery: (imagery: GlobeImagery | null) => void;
  /** Layers shown together with the main imagery, oldest first. */
  setExtras: (list: GlobeImagery[]) => void;
  setCompare: (left: { imagery: GlobeImagery | null; data: GlobeData | null } | null) => void;
  setSplit: (fraction: number) => void;
  setBorders: (on: boolean) => void;
  setVector: (vector: GlobeVector | null) => void;
  setMarkers: (markers: GlobeMarker[]) => void;
  setHints: (hints: GlobeHint[]) => void;
  setGeo: (geo: GeoLabels | null, layers: GlobeLabelLayers) => void;
  setBorderLines: (lines: GeoBorders | null) => void;
  setDistricts: (d: GeoDistricts | null) => void;
  setOutlines: (outlines: GlobeOutline[]) => void;
  setLang: (lang: Lang) => void;
  setReducedMotion: (on: boolean) => void;
  setLight: (light: GlobeLight) => void;
  setRelief: (on: boolean) => void;
  setFires: (points: GlobePoints | null) => void;
  setStoryTime: (hours: number) => void;
  setStations: (stations: Stations | null) => void;
  setRadStations: (stations: Stations | null) => void;
  setFront: (vector: GlobeVector | null) => void;
  setField: (field: GlobeField | null) => void;
  setWind: (wind: GlobeWind | null) => void;
  setCities: (cities: GlobeCity[] | null) => void;
  setFirePick: (on: boolean) => void;
  setArea: (box: GlobeBox | null) => void;
  dispose: () => void;
};

type Callbacks = {
  onHintHover: (id: string | null, x: number, y: number) => void;
  onStationHover: (index: number, x: number, y: number) => void;
  onStationPick: (index: number) => void;
  onRadHover: (index: number, x: number, y: number) => void;
  onRadPick: (index: number) => void;
  onCity: (id: number) => void;
  onFire: (fire: GlobeFire, x: number, y: number) => void;
  onFireHover: (on: boolean) => void;
  onSelect: (box: GlobeBox | null) => void;
  describeFrame: (box: GlobeBox | null) => { text: string; over: boolean } | null;
  onHover: (point: GlobePoint | null) => void;
  onPick: (point: GlobePoint) => void;
  onView: (view: GlobeView) => void;
  onLoading: (loading: boolean) => void;
  onHint: (id: string) => void;
  /** The 3D view cannot draw: why, in the browser's own words. */
  onFailure: (reason: string) => void;
};

/**
 * Whether this browser gives WebGL 2 (three.js needs it), and if not the browser's reason. Firefox
 * turns it off for graphics drivers on its blocklist, and some privacy settings or add-ons block it.
 */
function webgl2Problem(): string | null {
  const probe = document.createElement('canvas');
  let why = '';
  probe.addEventListener('webglcontextcreationerror', (e) => (why = (e as WebGLContextEvent).statusMessage || why), { once: true });
  const gl = probe.getContext('webgl2');
  if (gl) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return null;
  }
  return `WebGL 2: ${why || 'not available'}`;
}

function createGlobe(host: HTMLElement, opts: { reduced: boolean; lang: Lang }, cb: Callbacks): Api | null {
  let renderer: THREE.WebGLRenderer;
  const problem = webgl2Problem();
  if (problem) {
    cb.onFailure(problem);
    return null;
  }
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    cb.onFailure(e instanceof Error ? e.message : String(e));
    return null;
  }
  // A shader the graphics driver will not compile leaves the Earth black with no word: say so.
  let failedOnce = false;
  const fail = (reason: string) => {
    if (failedOnce) return;
    failedOnce = true;
    console.error('Globe:', reason);
    cb.onFailure(reason);
  };
  renderer.debug.onShaderError = (gl, _program, vs, fs) => {
    const log = [gl.getShaderInfoLog(fs), gl.getShaderInfoLog(vs)].filter(Boolean).join(' ').trim();
    fail(`shader: ${log.split('\n')[0].slice(0, 200) || 'compile error'}`);
  };
  renderer.domElement.addEventListener('webglcontextlost', () => fail('WebGL context lost'));
  // Full sharpness at rest. While the view turns on a graphics card that cannot keep up, the globe is
  // drawn with fewer pixels (down to MIN_RATIO) and sharp again as soon as it rests: a weak laptop
  // drew a 150% screen with fires and cities at a few frames a second.
  const fullRatio = Math.min(window.devicePixelRatio, 2);
  let ratio = fullRatio;
  let movingRatio = fullRatio;
  renderer.setPixelRatio(fullRatio);
  renderer.setClearColor(readToken('--color-void', '#03060f'));
  renderer.domElement.className = 'globe__canvas';
  host.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'globe__labels';
  labelRenderer.domElement.setAttribute('aria-hidden', 'true');
  host.appendChild(labelRenderer.domElement);

  let reduced = opts.reduced;
  let disposed = false;
  let needsRender = true;
  const requestRender = () => {
    needsRender = true;
  };
  /** Until the user moves the camera, keep the whole planet framed for the screen shape. */
  let framed = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.005, 300);
  camera.position.copy(fromLatLon(START.lat, START.lon, 3.4));

  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  let pending = 0;
  const onLoading = (delta: number) => {
    const before = pending > 0;
    pending += delta;
    if (before !== pending > 0) cb.onLoading(pending > 0);
  };

  // Tiles that arrive after a layer is on screen go to the GPU as their own squares: copied (on the
  // graphics card) into a small canvas and from it into the texture with three.js
  // copyTextureToTexture, the mipmaps made once per batch.
  const scratch = document.createElement('canvas');
  const scratchTexture = new THREE.Texture(scratch);
  const scratchAt = new THREE.Vector2();
  const uploadRects: RectUpload = (texture, canvas, rects) => {
    const ctx = scratch.getContext('2d')!;
    const auto = texture.mipmapsAutoUpdate;
    rects.forEach(([x, y, w, h], i) => {
      if (w <= 0 || h <= 0) return;
      if (scratch.width !== w || scratch.height !== h) {
        scratch.width = w;
        scratch.height = h;
      } else ctx.clearRect(0, 0, w, h);
      ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
      // The texture is flipped (row 0 at the bottom), so the square's place is counted from below.
      texture.mipmapsAutoUpdate = auto && i === rects.length - 1;
      renderer.copyTextureToTexture(scratchTexture, texture, null, scratchAt.set(x, canvas.height - y - h));
    });
    texture.mipmapsAutoUpdate = auto;
    requestRender();
  };
  const makeTiled = (maxPatchTiles?: number) => {
    const layer = new TiledLayer(2, anisotropy, requestRender, onLoading, maxPatchTiles);
    layer.upload = uploadRects;
    return layer;
  };

  // Layers
  // The global map stays coarse (level 2, about 15 km a pixel): that is sharp enough for the whole
  // globe, and closer views get the close-up patch. A finer global level cost ~5 MB at start.
  const base = makeTiled();
  base.noData.value = 0.0012; // 4/255 in sRGB: open sea in the Landsat mosaic is pure black, water is brighter
  const imagery = makeTiled(30);
  base.setSource(BASE);
  // City lights for the night side and hill shading for the relief style: loaded when used.
  const night = makeTiled();
  const shade = makeTiled();
  let light: GlobeLight = 'flat';
  let relief = false;
  const sunWorld = new THREE.Vector3(1, 0, 0);
  const sunView = new THREE.Vector3(0, 0, 1);
  // When the Sun was last placed (rAF clock); -Infinity places it on the very first frame.
  let sunAt = -Infinity;

  const atmosphereColor = readToken('--color-atmosphere', '#7fb0ff');
  const earthUniforms = {
    uReady: { value: 1 },
    uGlint: { value: 1 },
    uAtmosphere: { value: atmosphereColor },
    uLight: { value: 0 },
    uSunView: { value: sunView },
    uRelief: { value: 0 },
    uLights: { value: 1.55 },
    uLightTint: { value: readToken('--color-night-lights', '#ffd9a8') },
    uFallback: { value: new THREE.Texture() },
    uFallbackReady: { value: 0 },
    ...tiledUniforms('uBase', base),
    ...tiledUniforms('uNight', night),
    ...tiledUniforms('uShade', shade),
  };
  // Every layer is drawn on the same sphere as the earth, without a depth test: lifted even a few
  // kilometres, a layer would slide against the map at close zoom. Back faces are culled, so the
  // far side of the globe never shows through.
  const sphere = new THREE.SphereGeometry(1, 160, 120);
  new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}img/earth-relief-2k.jpg`, (tex) => {
    if (disposed) return tex.dispose();
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    tex.wrapS = THREE.RepeatWrapping;
    earthUniforms.uFallback.value = tex;
    earthUniforms.uFallbackReady.value = 1;
    requestRender();
  });
  const earth = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({ uniforms: earthUniforms, vertexShader: vertex, fragmentShader: earthFragment }),
  );
  scene.add(earth);

  // The archive fires layer (one day of a year) in its own colour, apart from the live 48-hour points.
  const fireColor = readToken('--color-fire-archive', '#ff5a3c');
  const split = { value: 0 };
  let splitFraction = 0.5;
  // Land mask for land-only layers: drawn once from the Natural Earth country outlines.
  const land = { value: new THREE.Texture() };
  let landState: 'none' | 'loading' | 'ready' = 'none';
  const ensureLand = () => {
    if (landState !== 'none') return;
    landState = 'loading';
    void loadCountries()
      .then((all) => {
        if (disposed) return;
        const canvas = document.createElement('canvas');
        canvas.width = 4096;
        canvas.height = 2048;
        const ctx = canvas.getContext('2d')!;
        // Black sea, white land: the red channel keeps the antialiased coverage of each pixel.
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#fff';
        const kx = canvas.width / 360;
        const ky = canvas.height / 180;
        for (const c of all.values()) {
          ctx.beginPath();
          for (const ring of c.rings) {
            for (let i = 0; i < ring.length; i += 2) {
              const x = (ring[i] + 180) * kx;
              const y = (90 - ring[i + 1]) * ky;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.closePath();
          }
          ctx.fill('evenodd');
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.NoColorSpace;
        tex.generateMipmaps = false;
        tex.minFilter = THREE.LinearFilter;
        tex.wrapS = THREE.RepeatWrapping;
        land.value.dispose();
        land.value = tex;
        landState = 'ready';
        landWanted.forEach((want, u) => (u.uLandOnly.value = want ? 1 : 0));
        requestRender();
      })
      .catch(() => (landState = 'none'));
  };
  /** Which imagery layers want the land-only cut, by their uniforms. */
  const landWanted = new Map<{ uLandOnly: { value: number } }, boolean>();

  const imageryUniforms = {
    uOpacity: { value: 0.9 },
    uTint: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLand: land,
    uLandOnly: { value: 0 },
    uSplit: split,
    uSide: { value: 0 },
    ...tiledUniforms('uImg', imagery),
  };
  /** The main map layer is a point layer (the fires of an archive day). */
  let imageryPoints = false;
  const imageryMesh = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({
      uniforms: imageryUniforms,
      vertexShader: vertex,
      fragmentShader: overlayFragment('uImg'),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  imageryMesh.renderOrder = 1;
  imageryMesh.visible = false;
  scene.add(imageryMesh);

  // The left side of the before/after shutter: a second imagery layer.
  const imageryL = makeTiled(30);
  const imageryUniformsL = {
    uOpacity: { value: 0.9 },
    uTint: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLand: land,
    uLandOnly: { value: 0 },
    uSplit: split,
    uSide: { value: -1 },
    ...tiledUniforms('uImg', imageryL),
  };
  const imageryMeshL = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({
      uniforms: imageryUniformsL,
      vertexShader: vertex,
      fragmentShader: overlayFragment('uImg'),
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  imageryMeshL.renderOrder = 1;
  imageryMeshL.visible = false;
  scene.add(imageryMeshL);

  // Layers shown together with the main one: under it, or above every map for point layers
  // (fires), so a smoke map and the fires that made it can be seen at once.
  type ExtraLayer = { layer: TiledLayer; mesh: THREE.Mesh; uniforms: typeof imageryUniforms };
  const extras: ExtraLayer[] = [];
  const makeExtra = (): ExtraLayer => {
    const layer = makeTiled(30);
    const uniforms = {
      uOpacity: { value: 0.9 },
      uTint: { value: new THREE.Vector4(0, 0, 0, 0) },
      uLand: land,
      uLandOnly: { value: 0 },
      uSplit: split,
      uSide: { value: 0 },
      ...tiledUniforms('uImg', layer),
    };
    const mesh = new THREE.Mesh(
      sphere,
      new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: overlayFragment('uImg'), transparent: true, depthTest: false, depthWrite: false }),
    );
    mesh.visible = false;
    scene.add(mesh);
    return { layer, mesh, uniforms };
  };

  const dataUniforms = {
    uData: { value: new THREE.Texture() },
    uRamp: { value: RAMP.map(([r, g, b]) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)) },
    uGrid: { value: new THREE.Vector2(180, 90) },
    uOpacity: { value: 0.85 },
    uSplit: split,
    uSide: { value: 0 },
  };
  const dataMesh = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({ uniforms: dataUniforms, vertexShader: vertex, fragmentShader: dataFragment, transparent: true, depthTest: false, depthWrite: false }),
  );
  dataMesh.renderOrder = 2;
  dataMesh.visible = false;
  scene.add(dataMesh);

  const dataUniformsL = { ...dataUniforms, uData: { value: new THREE.Texture() }, uGrid: { value: new THREE.Vector2(180, 90) }, uSide: { value: -1 } };
  const dataMeshL = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({ uniforms: dataUniformsL, vertexShader: vertex, fragmentShader: dataFragment, transparent: true, depthTest: false, depthWrite: false }),
  );
  dataMeshL.renderOrder = 2;
  dataMeshL.visible = false;
  scene.add(dataMeshL);

  /** Borders, coastlines and map labels are on together (the "Borders and names" switch). */
  let bordersOn = false;

  const uvBounds = (b: Box) => [(b.w + 180) / 360, (b.s + 90) / 180, (b.e + 180) / 360, (b.n + 90) / 180] as const;
  /** A vector layer painted on a canvas over a box, repainted sharper for the view when zoomed in. */
  const makeVectorLayer = (order: number) => {
    const uniforms = {
      uVec: { value: new THREE.Texture() },
      uVecBounds: { value: new THREE.Vector4() },
      uVecPatch: { value: new THREE.Texture() },
      uVecPatchBounds: { value: new THREE.Vector4() },
    };
    let vector: GlobeVector | null = null;
    let patchKey = '';
    const mesh = new THREE.Mesh(
      sphere,
      new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: vectorFragment, transparent: true, depthTest: false, depthWrite: false }),
    );
    mesh.renderOrder = order;
    mesh.visible = false;
    scene.add(mesh);
    const clearPatch = () => {
      patchKey = '';
      uniforms.uVecPatchBounds.value.set(0, 0, 0, 0);
    };
    return {
      mesh,
      /** Repaints the visible part at screen resolution once that beats the whole-layer canvas. */
      updatePatch(box: Box | null, px: number) {
        if (!vector?.draw || !box || !mesh.visible) return clearPatch();
        const vb = vector.box;
        const part = { w: Math.max(box.w, vb.w), s: Math.max(box.s, vb.s), e: Math.min(box.e, vb.e), n: Math.min(box.n, vb.n) };
        const degPerPixel = (box.e - box.w) / px;
        const wholePerPixel = (vb.e - vb.w) / vector.canvas.width;
        if (part.e <= part.w || part.n <= part.s || degPerPixel > wholePerPixel * 0.7) return clearPatch();
        const width = Math.min(4096, Math.ceil((part.e - part.w) / degPerPixel));
        const key = `${vector.key}|${part.w.toFixed(3)},${part.s.toFixed(3)},${part.e.toFixed(3)},${part.n.toFixed(3)}|${width}`;
        if (key === patchKey) return;
        patchKey = key;
        const tex = new THREE.CanvasTexture(vector.draw(part, width));
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = anisotropy;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        const previous = uniforms.uVecPatch.value;
        uniforms.uVecPatch.value = tex;
        previous.dispose();
        uniforms.uVecPatchBounds.value.set(...uvBounds(part));
        requestRender();
      },
      set(next: GlobeVector | null) {
        const sameCanvas = vector?.canvas === next?.canvas;
        vector = next;
        if (!sameCanvas) clearPatch();
        if (!next) {
          mesh.visible = false;
          requestRender();
          return;
        }
        if (!sameCanvas) {
          const tex = new THREE.CanvasTexture(next.canvas);
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = anisotropy;
          const previous = uniforms.uVec.value;
          uniforms.uVec.value = tex;
          previous.dispose();
          uniforms.uVecBounds.value.set(...uvBounds(next.box));
        }
        mesh.visible = true;
        requestRender();
        scheduleView();
      },
      /** The same canvas was repainted: upload it again; the sharp close-up patch is redrawn when asked. */
      touch() {
        if (!vector || !mesh.visible) return;
        uniforms.uVec.value.needsUpdate = true;
        clearPatch();
        requestRender();
        if (vector.draw) scheduleView();
      },
      dispose() {
        uniforms.uVec.value.dispose();
        uniforms.uVecPatch.value.dispose();
      },
    };
  };
  const warLayer = makeVectorLayer(2.5);
  const frontLayer = makeVectorLayer(2.55);

  // Weather field (GFS) under the wind lines.
  const fieldUniforms = { uField: { value: new THREE.Texture() }, uOpacity: { value: 0.8 } };
  const fieldMesh = new THREE.Mesh(
    sphere,
    new THREE.ShaderMaterial({ uniforms: fieldUniforms, vertexShader: vertex, fragmentShader: fieldFragment, transparent: true, depthTest: false, depthWrite: false }),
  );
  fieldMesh.renderOrder = 1.6;
  fieldMesh.visible = false;
  scene.add(fieldMesh);
  let fieldKey = '';


  // Fires (now or a story) and measuring stations.
  const firePoints = new PointsLayer(2.8);
  scene.add(firePoints.object);

  const atmosphereUniforms = { uColor: { value: atmosphereColor }, uLight: { value: 0 }, uSunView: { value: sunView } };
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1.07, 96, 72),
      new THREE.ShaderMaterial({
        uniforms: atmosphereUniforms,
        vertexShader: atmosphereVertex,
        fragmentShader: atmosphereFragment,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    ),
  );

  // Stars
  const count = 2200;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tone = readToken('--color-stars', '#dfe7fb');
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1;
    const phi = Math.random() * Math.PI * 2;
    const s = Math.sqrt(1 - u * u);
    positions.set([150 * s * Math.cos(phi), 150 * u, 150 * s * Math.sin(phi)], i * 3);
    const b = 0.12 + Math.pow(Math.random(), 3) * 0.8;
    colors.set([tone.r * b, tone.g * b, tone.b * b], i * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  scene.add(new THREE.Points(starGeometry, new THREE.PointsMaterial({ size: 1.4, sizeAttenuation: false, vertexColors: true, depthWrite: false })));

  // Map labels: country names, and (with the Natural Earth layer) capitals, seas and rivers.
  // Each has a priority; nearer the camera more of them qualify, and a label that would overlap
  // one of higher priority on screen is left out.
  type MapLabel = {
    obj: CSS2DObject;
    normal: THREE.Vector3;
    layer: 'country' | 'capital' | 'sea' | 'river';
    priority: number;
    /** Shown from this camera distance in. */
    from: number;
    /** Estimated size on screen, and where the anchor sits across it (0 left, 0.5 centre). */
    w: number;
    h: number;
    ax: number;
    text: { uk: string; en: string } | null;
    code?: string;
  };
  let lang = opts.lang;
  let names = new Intl.DisplayNames([lang], { type: 'region' });
  const textWidth = (text: string, px: number) => text.length * px * 0.58 + 6;
  const countryLabels: MapLabel[] = countries.map((c) => {
    const el = document.createElement('div');
    el.className = c.big ? 'globe__label globe__label--big' : 'globe__label';
    el.textContent = names.of(c.code) ?? c.name;
    const obj = new CSS2DObject(el);
    obj.position.copy(fromLatLon(c.lat, c.lon, MARK_RADIUS));
    obj.visible = false;
    scene.add(obj);
    return {
      obj,
      normal: fromLatLon(c.lat, c.lon, 1),
      layer: 'country',
      priority: c.big ? 3 : 6,
      from: c.big ? LABELS_BIG : LABELS_ALL,
      w: textWidth(el.textContent, c.big ? 13 : 11),
      h: c.big ? 16 : 14,
      ax: 0.5,
      text: null,
      code: c.code,
    };
  });
  let geoLabels: MapLabel[] = [];
  let mapLabels: MapLabel[] = [...countryLabels];
  let layers: GlobeLabelLayers = { capitals: true, seas: true, rivers: true };

  // Rivers and outlines are fat lines (LineSegments2): WebGL lines are one pixel at most.
  const riverColor = readToken('--color-river', '#6fb8ff');
  const lineMaterials: LineMaterial[] = [];
  const makeLineMaterial = (color: THREE.Color, width: number, opacity: number) => {
    const m = new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false });
    lineMaterials.push(m);
    return m;
  };
  /** Segment pairs on the sphere from flat lon/lat lines, cut into pieces of at most `maxDeg`. */
  const segmentsFrom = (lines: number[][], closed: boolean, radius: number, maxDeg = 0.5) => {
    const out: number[] = [];
    for (const line of lines) {
      const count = line.length / 2;
      const last = closed ? count : count - 1;
      for (let i = 0; i < last; i++) {
        const j = (i + 1) % count;
        const lon1 = line[i * 2];
        const lat1 = line[i * 2 + 1];
        const lon2 = line[j * 2];
        const lat2 = line[j * 2 + 1];
        if (Math.abs(lon2 - lon1) > 180) continue; // a ring cut at the antimeridian
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(lon2 - lon1), Math.abs(lat2 - lat1)) / maxDeg));
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps;
          const t1 = (k + 1) / steps;
          const a = fromLatLon(lat1 + (lat2 - lat1) * t0, lon1 + (lon2 - lon1) * t0, radius);
          const b = fromLatLon(lat1 + (lat2 - lat1) * t1, lon1 + (lon2 - lon1) * t1, radius);
          out.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      }
    }
    return out;
  };
  let rivers: LineSegments2 | null = null;
  let outlineObjects: LineSegments2[] = [];
  /** The outlines asked for, and the chosen area's frame drawn with them. */
  let baseOutlines: GlobeOutline[] = [];
  let areaOutline: GlobeOutline[] = [];
  let borderObjects: { line: LineSegments2; coast: boolean }[] = [];
  // Regions from a closer view, raions closer still: thin, faint and with no halo, never mistaken
  // for a border (dashes on the sphere break up into loose strokes, so these are solid).
  let districtObjects: { line: LineSegments2; until: number }[] = [];

  // Region markers
  let markerObjects: { obj: CSS2DObject; normal: THREE.Vector3 }[] = [];
  type HintMark = {
    obj: CSS2DObject;
    normal: THREE.Vector3;
    always: boolean;
    group?: string;
    rank: number;
    color: string;
    /** How many badges it stands for now (1, or a group's number; 0 while hidden in a group). */
    count: number;
    /** What its badge shows now, so that the page is touched only when it changes. */
    shown: string;
    countEl: HTMLElement;
  };
  let hintObjects: HintMark[] = [];

  // Controls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = MIN_DISTANCE;
  controls.maxDistance = MAX_DISTANCE;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.35;
  controls.addEventListener('start', () => {
    controls.autoRotate = false;
    framed = false;
    flight = null;
  });
  controls.addEventListener('change', requestRender);

  // Speeds follow the altitude: close up a drag moves the ground about as far as the cursor, and
  // a wheel step changes the height by a share of itself instead of jumping into the surface.
  const tuneSpeed = () => {
    const distance = camera.position.length();
    const altitude = distance - 1;
    controls.rotateSpeed = THREE.MathUtils.clamp(altitude * 0.16, 0.0008, 0.6);
    controls.zoomSpeed = THREE.MathUtils.clamp(Math.log(1 - (0.18 * altitude) / distance) / Math.log(0.95), 0.02, 1);
  };

  // What is visible: cast a grid of rays at the sphere.
  const raycaster = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  function visibleBox(): Box | null {
    const lats: number[] = [];
    const lons: number[] = [];
    for (let i = 0; i <= 8; i++) {
      for (let j = 0; j <= 8; j++) {
        raycaster.setFromCamera(new THREE.Vector2(-1 + i / 4, -1 + j / 4), camera);
        if (raycaster.ray.intersectSphere(UNIT_SPHERE, hit)) {
          const p = toLatLon(hit);
          lats.push(p.lat);
          lons.push(p.lon);
        }
      }
    }
    if (lats.length < 4) return null;
    let w = Math.min(...lons);
    let e = Math.max(...lons);
    if (e - w > 180) return null; // across the antimeridian: the global maps cover it
    const s = Math.max(-90, Math.min(...lats) - 1);
    const n = Math.min(90, Math.max(...lats) + 1);
    w = Math.max(-180, w - 1);
    e = Math.min(180, e + 1);
    return { s, w, n, e };
  }

  let viewTimer = 0;
  let lastRefresh = 0;
  const refreshView = () => {
    if (disposed) return;
    const distance = camera.position.length();
    const box = distance < DETAIL_FROM ? visibleBox() : null;
    lastRefresh = performance.now();
    // Screen pixels, counting display scaling: a 150% screen needs sharper tiles.
    const px = host.clientWidth * Math.max(1.25, fullRatio);
    base.updateView(box, px);
    if (imageryMesh.visible) imagery.updateView(box, px);
    if (imageryMeshL.visible) imageryL.updateView(box, px);
    for (const x of extras) if (x.mesh.visible) x.layer.updateView(box, px);
    warLayer.updatePatch(box, px);
    frontLayer.updatePatch(box, px);
    if (light !== 'flat') night.updateView(box, px);
    if (relief) shade.updateView(box, px);
    const p = toLatLon(camera.position);
    cb.onView({ lat: p.lat, lon: p.lon, distance });
  };
  // Tiles start loading while the camera still moves: 150 ms after it settles, and at least every
  // 600 ms during a long zoom or drag.
  const scheduleView = () => {
    window.clearTimeout(viewTimer);
    if (performance.now() - lastRefresh > 600) {
      viewTimer = window.setTimeout(refreshView, 0);
      return;
    }
    viewTimer = window.setTimeout(refreshView, 150);
  };
  controls.addEventListener('change', scheduleView);

  // Hover and pick
  const pointer = new THREE.Vector2();
  let pointerDirty = false;
  let pointerInside = false;
  let downAt: { x: number; y: number } | null = null;
  const canvas = renderer.domElement;
  const toNdc = (e: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  };
  const pointAt = (): GlobePoint | null => {
    raycaster.setFromCamera(pointer, camera);
    return raycaster.ray.intersectSphere(UNIT_SPHERE, hit) ? toLatLon(hit) : null;
  };
  const stationAt = (e: PointerEvent) => {
    if (!stationLayer.active) return -1;
    const rect = canvas.getBoundingClientRect();
    return stationLayer.hit(e.clientX - rect.left, e.clientY - rect.top);
  };
  const radAt = (e: PointerEvent) => {
    if (!radLayer.active) return -1;
    const rect = canvas.getBoundingClientRect();
    return radLayer.hit(e.clientX - rect.left, e.clientY - rect.top);
  };
  const cityAt = (e: PointerEvent) => {
    if (!cityLayer.active) return -1;
    const rect = canvas.getBoundingClientRect();
    flowDir.copy(camera.position).normalize();
    return cityLayer.hit(e.clientX - rect.left, e.clientY - rect.top, flowView);
  };
  /** Kilometres a screen pixel covers in the middle of the view. */
  const kmPerPixel = () => {
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    return ((2 * Math.tan(vHalf) * (camera.position.length() - 1)) / Math.max(1, host.clientHeight)) * 6371;
  };
  /** A fire drawn at a place: a point of the live (or story) layer near it, or the archive layer's colour there. */
  let firePick = true;
  const fireNear = (lat: number, lon: number): GlobeFire | null => {
    if (!firePick) return null;
    const km = Math.max(0.4, kmPerPixel() * 7);
    const i = firePoints.nearest(lat, lon, km);
    if (i !== null) {
      const at = firePoints.pointAt(i)!;
      return { lat: at.lat, lon: at.lon, index: i, archive: false };
    }
    if (imageryMesh.visible && imageryPoints) {
      const c = imagery.sample((lon + 180) / 360, (lat + 90) / 180);
      if (c && c[3] > 40) return { lat, lon, index: null, archive: true };
    }
    return null;
  };
  // Choosing an area: a frame dragged on the screen; the box is what the frame's edges cover.
  let selecting = false;
  let frameFrom: { x: number; y: number } | null = null;
  const frame = document.createElement('div');
  frame.className = 'globe__frame';
  frame.hidden = true;
  // The frame's size while it is dragged, under its bottom-left corner (above it near the bottom edge).
  const frameSize = document.createElement('span');
  frameSize.className = 'globe__frame-size';
  frameSize.setAttribute('role', 'status');
  frame.appendChild(frameSize);
  host.appendChild(frame);
  let sizeFrame = 0;
  let sizeRect: { x0: number; y0: number; x1: number; y1: number } | null = null;
  const showSize = () => {
    sizeFrame = 0;
    if (!sizeRect || !selecting) return;
    const { x0, y0, x1, y1 } = sizeRect;
    const words = cb.describeFrame(boxUnder(x0, y0, x1, y1));
    frameSize.hidden = !words;
    frame.classList.toggle('globe__frame--over', !!words?.over);
    if (!words) return;
    frameSize.textContent = words.text;
    frame.classList.toggle('globe__frame--low', canvas.getBoundingClientRect().height - y1 < 40);
  };
  const endSelect = () => {
    selecting = false;
    frameFrom = null;
    sizeRect = null;
    if (sizeFrame) cancelAnimationFrame(sizeFrame);
    sizeFrame = 0;
    frameSize.textContent = '';
    frame.classList.remove('globe__frame--over', 'globe__frame--low');
    frame.hidden = true;
    controls.enabled = !flight;
    host.classList.remove('globe--selecting');
  };
  const onSelectKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && selecting) {
      endSelect();
      cb.onSelect(null);
    }
  };
  window.addEventListener('keydown', onSelectKey);
  /** The latitude and longitude box under a screen rectangle (CSS pixels of the canvas). */
  const boxUnder = (x0: number, y0: number, x1: number, y1: number): GlobeBox | null => {
    const rect = canvas.getBoundingClientRect();
    const lats: number[] = [];
    const lons: number[] = [];
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        // The edges and the inside: a frame bigger than the disc still finds the ground in it.
        const sx = x0 + ((x1 - x0) * i) / steps;
        const sy = y0 + ((y1 - y0) * j) / steps;
        pointer.set((sx / rect.width) * 2 - 1, -(sy / rect.height) * 2 + 1);
        const p = pointAt();
        if (p) {
          lats.push(p.lat);
          lons.push(p.lon);
        }
      }
    }
    if (lats.length < 4) return null;
    const w = Math.min(...lons);
    const e = Math.max(...lons);
    if (e - w > 180) return null; // across the date line
    return { s: Math.min(...lats), n: Math.max(...lats), w, e };
  };
  const onSelectDown = (e: PointerEvent) => {
    if (!selecting) return;
    const rect = canvas.getBoundingClientRect();
    frameFrom = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    canvas.setPointerCapture(e.pointerId);
    frame.hidden = false;
    Object.assign(frame.style, { left: `${frameFrom.x}px`, top: `${frameFrom.y}px`, width: '0px', height: '0px' });
    e.stopImmediatePropagation();
  };
  const onSelectMove = (e: PointerEvent) => {
    if (!selecting || !frameFrom) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    Object.assign(frame.style, { left: `${Math.min(x, frameFrom.x)}px`, top: `${Math.min(y, frameFrom.y)}px`, width: `${Math.abs(x - frameFrom.x)}px`, height: `${Math.abs(y - frameFrom.y)}px` });
    // Measured once a frame at most: boxUnder casts a grid of rays.
    sizeRect = { x0: Math.min(x, frameFrom.x), y0: Math.min(y, frameFrom.y), x1: Math.max(x, frameFrom.x), y1: Math.max(y, frameFrom.y) };
    if (!sizeFrame && Math.abs(x - frameFrom.x) >= 6 && Math.abs(y - frameFrom.y) >= 6) sizeFrame = requestAnimationFrame(showSize);
    e.stopImmediatePropagation();
  };
  const onSelectUp = (e: PointerEvent) => {
    if (!selecting || !frameFrom) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const from = frameFrom;
    e.stopImmediatePropagation();
    endSelect();
    // A click, not a drag: nothing chosen.
    if (Math.abs(x - from.x) < 6 || Math.abs(y - from.y) < 6) return cb.onSelect(null);
    cb.onSelect(boxUnder(Math.min(x, from.x), Math.min(y, from.y), Math.max(x, from.x), Math.max(y, from.y)));
  };
  // In the capture phase, before OrbitControls and the click handlers see the pointer.
  canvas.addEventListener('pointerdown', onSelectDown, true);
  canvas.addEventListener('pointermove', onSelectMove, true);
  canvas.addEventListener('pointerup', onSelectUp, true);
  let fireHovered = false;
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    toNdc(e);
    pointerInside = true;
    pointerDirty = true;
    const rect = canvas.getBoundingClientRect();
    const i = stationAt(e);
    const r = i >= 0 ? -1 : radAt(e);
    const c = i >= 0 || r >= 0 ? -1 : cityAt(e);
    if (i !== stationLayer.hovered || r !== radLayer.hovered) {
      stationLayer.hovered = i;
      radLayer.hovered = r;
      stationsDirty = true;
    }
    if (c !== cityLayer.hovered) {
      // A city name lights up on the graphics card: nothing to place again.
      cityLayer.hovered = c;
      requestRender();
    }
    const p = i >= 0 || r >= 0 || c >= 0 ? null : pointAt();
    const fire = p ? fireNear(p.lat, p.lon) : null;
    if (!!fire !== fireHovered) {
      fireHovered = !!fire;
      cb.onFireHover(fireHovered);
    }
    canvas.style.cursor = i >= 0 || r >= 0 || c >= 0 || fire ? 'pointer' : '';
    cb.onStationHover(i, i >= 0 ? e.clientX - rect.left : 0, i >= 0 ? e.clientY - rect.top : 0);
    cb.onRadHover(r, r >= 0 ? e.clientX - rect.left : 0, r >= 0 ? e.clientY - rect.top : 0);
  };
  const onLeave = () => {
    pointerInside = false;
    cb.onHover(null);
    if (fireHovered) {
      fireHovered = false;
      cb.onFireHover(false);
    }
    if (stationLayer.hovered >= 0 || radLayer.hovered >= 0) {
      stationLayer.hovered = -1;
      radLayer.hovered = -1;
      stationsDirty = true;
      cb.onStationHover(-1, 0, 0);
      cb.onRadHover(-1, 0, 0);
    }
  };
  const onDown = (e: PointerEvent) => {
    downAt = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
      const station = stationAt(e);
      if (station >= 0) {
        downAt = null;
        cb.onStationPick(station);
        return;
      }
      const radStation = radAt(e);
      if (radStation >= 0) {
        downAt = null;
        cb.onRadPick(radStation);
        return;
      }
      const city = cityAt(e);
      if (city >= 0) {
        downAt = null;
        cb.onCity(city);
        return;
      }
      toNdc(e);
      const p = pointAt();
      // A fire under the pointer: its card (why it burns) instead of a place for the analysis.
      const fire = p ? fireNear(p.lat, p.lon) : null;
      if (fire) {
        downAt = null;
        const rect = canvas.getBoundingClientRect();
        cb.onFire(fire, e.clientX - rect.left, e.clientY - rect.top);
        return;
      }
      if (p) {
        cb.onPick(p);
        cb.onHover(p);
      }
    }
    downAt = null;
  };
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  let lastHover = 0;
  const hover = (now: number) => {
    if (!pointerDirty || !pointerInside || now - lastHover < 60) return;
    lastHover = now;
    pointerDirty = false;
    cb.onHover(pointAt());
  };

  // Labels and markers: only on the near side, and map labels only where they do not collide.
  const camDir = new THREE.Vector3();
  const projected = new THREE.Vector3();
  const updateLabels = () => {
    const distance = camera.position.length();
    camDir.copy(camera.position).normalize();
    const horizon = 1 / distance;
    // In front of the horizon by a share of what is left of the near side: a fixed margin hid
    // every name once the camera came closer than about 1.14 Earth radii.
    const nearSide = (normal: THREE.Vector3, margin: number) => normal.dot(camDir) > horizon + (1 - horizon) * margin;
    const w = host.clientWidth;
    const h = host.clientHeight;
    const taken: [number, number, number, number][] = [];
    const screen = (normal: THREE.Vector3) => {
      projected.copy(normal).project(camera);
      return [((projected.x + 1) / 2) * w, ((1 - projected.y) / 2) * h] as const;
    };
    const free = (x0: number, y0: number, x1: number, y1: number) => taken.every(([a, b, c, d]) => x1 < a || x0 > c || y1 < b || y0 > d);
    // Markers and hints always show; map labels keep clear of them.
    for (const m of markerObjects) {
      m.obj.visible = nearSide(m.normal, 0.03);
      if (m.obj.visible) {
        const [x, y] = screen(m.normal);
        taken.push([x - 12, y - 12, x + 150, y + 12]);
      }
    }
    // Events: those of one group close together on screen become one ring with their number, the
    // most important (a massive attack, then the newest) in front. A far view of Ukraine shows a
    // few numbers instead of a hundred badges on top of each other.
    const live: { hint: HintMark; x: number; y: number; members: HintMark[] }[] = [];
    for (const hint of hintObjects) {
      const on = (hint.always || distance <= HINTS_FROM) && nearSide(hint.normal, 0.07);
      hint.obj.visible = on;
      hint.count = 0;
      if (!on) continue;
      const [x, y] = screen(hint.normal);
      live.push({ hint, x, y, members: [hint] });
    }
    live.sort((a, b) => b.hint.rank - a.hint.rank);
    const leaders: typeof live = [];
    for (const p of live) {
      const lead = p.hint.group ? leaders.find((l) => l.hint.group === p.hint.group && Math.abs(l.x - p.x) < GROUP_PX && Math.abs(l.y - p.y) < GROUP_PX) : undefined;
      if (lead) {
        p.hint.obj.visible = false;
        lead.members.push(p.hint);
      } else leaders.push(p);
    }
    for (const l of leaders) {
      const n = l.members.length;
      l.hint.count = n;
      // The ring: as many degrees of each colour as events of that kind in the group.
      let ring = '';
      if (n > 1) {
        const by = new Map<string, number>();
        for (const m of l.members) by.set(m.color, (by.get(m.color) ?? 0) + 1);
        let at = 0;
        ring = [...by]
          .map(([c, k]) => {
            const from = (at / n) * 360;
            at += k;
            return `${c} ${from.toFixed(0)}deg ${((at / n) * 360).toFixed(0)}deg`;
          })
          .join(',');
      }
      const shown = n > 1 ? `${n}|${ring}` : '';
      if (shown !== l.hint.shown) {
        l.hint.shown = shown;
        const el = l.hint.obj.element;
        el.classList.toggle('globe__hint--group', n > 1);
        l.hint.countEl.textContent = n > 1 ? String(n) : '';
        el.style.setProperty('--ring', n > 1 ? `conic-gradient(${ring})` : '');
      }
      const r = n > 1 ? 19 : 17;
      taken.push([l.x - r, l.y - r, l.x + r, l.y + r]);
    }
    const shown = bordersOn;
    for (const l of mapLabels) {
      const on =
        shown &&
        distance <= l.from &&
        // The Cities layer names the capitals itself.
        (l.layer === 'country' || (layers[l.layer === 'capital' ? 'capitals' : l.layer === 'sea' ? 'seas' : 'rivers'] && !(l.layer === 'capital' && cityLayer.active))) &&
        nearSide(l.normal, l.layer === 'sea' ? 0.11 : 0.16);
      if (!on) {
        l.obj.visible = false;
        continue;
      }
      const [x, y] = screen(l.normal);
      const x0 = x - l.w * l.ax - 2;
      // A name that collides tries just below, then just above its place; a capital's dot cannot
      // move, so a capital without room for its name still shows its dot.
      const dotted = l.layer === 'capital';
      const shifts = dotted ? [0] : [0, l.h + 4, -(l.h + 4)];
      let placed: number | null = null;
      for (const dy of shifts) {
        const box: [number, number, number, number] = [x0, y + dy - l.h / 2 - 1, x0 + l.w + 4, y + dy + l.h / 2 + 1];
        if (free(...box)) {
          taken.push(box);
          placed = dy;
          break;
        }
      }
      let dotOnly = false;
      if (placed === null && dotted && free(x - 4, y - 4, x + 4, y + 4)) {
        taken.push([x - 4, y - 4, x + 4, y + 4]);
        placed = 0;
        dotOnly = true;
      }
      l.obj.visible = placed !== null;
      if (placed !== null) {
        l.obj.element.style.marginTop = placed ? `${placed}px` : '';
        if (dotted) l.obj.element.classList.toggle('globe__place--dot-only', dotOnly);
      }
    }
    if (rivers) rivers.visible = shown && layers.rivers;
    for (const b of borderObjects) b.line.visible = shown && (!b.coast || distance > COAST_UNTIL);
    for (const d of districtObjects) d.line.visible = shown && distance <= d.until;
  };

  // Fly-to
  type Flight = { from: THREE.Vector3; to: THREE.Vector3; d0: number; d1: number; t0: number; ms: number };
  let flight: Flight | null = null;
  const runFlight = (now: number) => {
    if (!flight) return;
    const t = Math.min(1, (now - flight.t0) / flight.ms);
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const dir = flight.from.clone().lerp(flight.to, e).normalize();
    const arc = Math.sin(Math.PI * e) * Math.min(0.8, flight.from.angleTo(flight.to) * 0.35);
    camera.position.copy(dir.multiplyScalar(flight.d0 + (flight.d1 - flight.d0) * e + arc));
    camera.lookAt(0, 0, 0);
    if (t >= 1) {
      flight = null;
      controls.enabled = true;
      refreshView();
    }
  };

  // Wind lines: a 2D canvas between the globe and the labels.
  const flow = new FlowLayer('globe__flow');
  flow.canvas.hidden = true;
  host.insertBefore(flow.canvas, labelRenderer.domElement);
  const flowDir = new THREE.Vector3();
  const flowP = new THREE.Vector3();
  const flowHit = new THREE.Vector3();
  const flowNdc = new THREE.Vector2();
  let flowPpd = 1;
  const flowView: Projection = {
    project(lat, lon) {
      const p = fromLatLon(lat, lon, 1);
      if (p.dot(flowDir) < 1 / camera.position.length() + 0.015) return null;
      flowP.copy(p).project(camera);
      return [((flowP.x + 1) / 2) * host.clientWidth, ((1 - flowP.y) / 2) * host.clientHeight];
    },
    randomPlace() {
      for (let k = 0; k < 10; k++) {
        flowNdc.set(Math.random() * 2 - 1, Math.random() * 2 - 1);
        raycaster.setFromCamera(flowNdc, camera);
        if (raycaster.ray.intersectSphere(UNIT_SPHERE, flowHit)) {
          const p = toLatLon(flowHit);
          return [p.lat, p.lon];
        }
      }
      return null;
    },
    pixelsPerDegree: () => flowPpd,
  };
  // Air-quality bubbles and radiation tags: canvases above the wind lines.
  const stationLayer = new StationLayer('globe__stations');
  stationLayer.canvas.hidden = true;
  host.insertBefore(stationLayer.canvas, labelRenderer.domElement);
  const radLayer = new StationLayer('globe__rad', 'tag');
  // Radiation tags keep clear of the air bubbles, which are drawn first.
  radLayer.avoid = stationLayer;
  radLayer.canvas.hidden = true;
  host.insertBefore(radLayer.canvas, labelRenderer.domElement);
  // City names: drawn by the graphics card above the map and its lines, under the station bubbles.
  const cityLayer = new CityLayer(6);
  cityLayer.lang = opts.lang;
  scene.add(cityLayer.object);
  let stationsDirty = false;
  /** When the camera last moved, and whether the markers were placed afresh since it stopped. */
  let movedAt = 0;
  let markersSettled = true;

  const bufferSize = new THREE.Vector2();
  const lastCamera = new THREE.Matrix4();
  /** True once per frame in which the camera moved. */
  const cameraMoved = () => {
    camera.updateMatrixWorld();
    if (lastCamera.equals(camera.matrixWorld)) return false;
    lastCamera.copy(camera.matrixWorld);
    return true;
  };
  // Smoke of a smoke scene: its state and canvas come from the page; the puffs and flames are
  // drawn here on the graphics card, just above the ground (made on first use).
  let smoke: SmokeLayer | null = null;
  let smokeField: SmokeField | null = null;
  /** Screen pixels per degree of latitude at the middle of the view (flowDir must be set). */
  const pixelsPerDegreeHere = () => {
    const centre = toLatLon(camera.position);
    const a = flowView.project(centre.lat, centre.lon);
    const b = flowView.project(Math.min(89, centre.lat + 0.5), centre.lon);
    return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) * 2 : flowPpd;
  };
  const smokeFrame = (now: number) => {
    flowDir.copy(camera.position).normalize();
    flowPpd = pixelsPerDegreeHere();
    smoke!.draw(flowView, now);
    smokeField?.update(smoke!.sim, smoke!.time, now, THREE.MathUtils.degToRad(1) / Math.max(1e-3, flowPpd));
    needsRender = true;
  };
  const flowFrame = () => {
    flowDir.copy(camera.position).normalize();
    flowPpd = pixelsPerDegreeHere();
    const d = camera.position.length();
    const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
    const discPx = (Math.tan(Math.asin(1 / d)) / Math.tan(vHalf)) * (host.clientHeight / 2);
    const coverage = Math.min(1, (Math.PI * discPx * discPx) / (host.clientWidth * host.clientHeight));
    flow.frame(flowView, coverage);
  };

  // Resize
  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    labelRenderer.setSize(w, h);
    flow.resize(w, h, fullRatio);
    stationLayer.resize(w, h, fullRatio);
    radLayer.resize(w, h, fullRatio);
    cityLayer.resize(w, h, fullRatio);
    smoke?.resize(w, h, fullRatio);
    stationsDirty = true;
    for (const m of lineMaterials) m.resolution.set(w, h);
    split.value = splitFraction * renderer.domElement.width;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (framed) {
      const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
      camera.position.setLength(THREE.MathUtils.clamp(1.12 / Math.sin(Math.min(vHalf, hHalf)), 2.6, MAX_DISTANCE));
    }
    requestRender();
    scheduleView();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  /** The drawing buffer at another pixel ratio (the page layout does not change). */
  const applyRatio = (next: number) => {
    if (Math.abs(next - ratio) < 0.01) return;
    ratio = next;
    renderer.setPixelRatio(next);
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
    split.value = splitFraction * renderer.domElement.width;
    needsRender = true;
  };
  // Frame pacing while the view moves: frames slower than SLOW_MS lower the ratio a step, a long run
  // of fast ones raises it again; the ratio found is kept for the next turn of the globe.
  let lastFrameAt = 0;
  let wasMoving = false;
  let slowFrames = 0;
  let fastFrames = 0;
  const pace = (now: number, moved: boolean) => {
    const dt = now - lastFrameAt;
    lastFrameAt = now;
    if (moved) {
      if (!wasMoving) {
        wasMoving = true;
        slowFrames = fastFrames = 0;
        applyRatio(movingRatio);
        return;
      }
      if (dt > 250) return; // the tab was hidden, or a one-off stall (a texture upload)
      slowFrames = dt > SLOW_MS ? slowFrames + 1 : Math.max(0, slowFrames - 1);
      fastFrames = dt < FAST_MS ? fastFrames + 1 : 0;
      if (slowFrames >= 5 && movingRatio > MIN_RATIO) {
        movingRatio = Math.max(MIN_RATIO, movingRatio - 0.25);
        applyRatio(movingRatio);
        slowFrames = 0;
      } else if (fastFrames >= 90 && movingRatio < fullRatio) {
        movingRatio = Math.min(fullRatio, movingRatio + 0.25);
        applyRatio(movingRatio);
        fastFrames = 0;
      }
    } else if (wasMoving && now - movedAt > 200) {
      wasMoving = false;
      applyRatio(fullRatio);
    }
  };

  // Names and marks (CSS2D): placed by hand instead of CSS2DRenderer.render, which wrote the place,
  // the visibility and a stacking order of every one of several hundred names on every frame. Only
  // what changed is written; marks added later stack above (badges over names).
  const labelHost = labelRenderer.domElement;
  const labelAt = new THREE.Vector3();
  const viewProjection = new THREE.Matrix4();
  const shownTransform = new WeakMap<CSS2DObject, string>();
  const renderLabels = () => {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const halfW = host.clientWidth / 2;
    const halfH = host.clientHeight / 2;
    for (const child of scene.children) {
      if (!(child instanceof CSS2DObject)) continue;
      const obj = child;
      const el = obj.element;
      let on = obj.visible;
      if (on) {
        labelAt.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(viewProjection);
        on = labelAt.z >= -1 && labelAt.z <= 1;
      }
      const display = on ? '' : 'none';
      if (el.style.display !== display) el.style.display = display;
      if (!on) continue;
      if (el.parentNode !== labelHost) labelHost.appendChild(el);
      const t = `translate(${-100 * obj.center.x}%,${-100 * obj.center.y}%) translate(${(labelAt.x * halfW + halfW).toFixed(1)}px,${(-labelAt.y * halfH + halfH).toFixed(1)}px)`;
      if (shownTransform.get(obj) !== t) {
        el.style.transform = t;
        shownTransform.set(obj, t);
      }
    }
  };

  // Render only when something changed: camera, tiles, layers, labels.
  renderer.setAnimationLoop((now) => {
    if (flight) {
      runFlight(now);
      needsRender = true;
    } else {
      tuneSpeed();
      if (controls.update()) needsRender = true;
    }
    hover(now);
    if (light !== 'flat' && now - sunAt > 30000) {
      // The Sun moves a quarter of a degree a minute: place it again every 30 s.
      sunAt = now;
      const sp = subsolar();
      sunWorld.copy(fromLatLon(sp.lat, sp.lon, 1));
      needsRender = true;
    }
    const moved = cameraMoved();
    pace(now, moved);
    if (moved) flow.clear();
    if (flow.active) flowFrame();
    if (smoke?.active) smokeFrame(now);
    if (moved) {
      movedAt = now;
      markersSettled = false;
    }
    // While the camera moves the markers keep their places on the ground; 250 ms after it stops
    // they are placed afresh (which ones show, which step aside) for the new view.
    const settle = !markersSettled && !moved && now - movedAt > 250;
    if ((stationLayer.active || radLayer.active || cityLayer.active) && (moved || stationsDirty || settle)) {
      const keep = moved && !stationsDirty;
      stationsDirty = false;
      if (settle) markersSettled = true;
      flowDir.copy(camera.position).normalize();
      // City names are placed when the view rests; while it moves they ride on the globe by themselves.
      if (cityLayer.active && !keep) {
        flowPpd = pixelsPerDegreeHere();
        cityLayer.place(flowView);
        // For the browser tests (the names are drawn by the graphics card, not in the page).
        host.dataset.cityMarks = String(cityLayer.count);
        needsRender = true;
      }
      if (stationLayer.active) stationLayer.draw(flowView, keep);
      if (radLayer.active) radLayer.draw(flowView, keep);
    }
    if (!needsRender) return;
    needsRender = false;
    // The sun glint on the ocean only reads well from far away; close up it would be a bright smear.
    earthUniforms.uGlint.value = THREE.MathUtils.smoothstep(camera.position.length(), 1.6, 2.6);
    camera.updateMatrixWorld();
    sunView.copy(sunWorld).transformDirection(camera.matrixWorldInverse);
    const distance = camera.position.length();
    renderer.getDrawingBufferSize(bufferSize);
    firePoints.update(distance, renderer.getPixelRatio(), bufferSize);
    cityLayer.update(bufferSize, renderer.getPixelRatio(), distance);
    updateLabels();
    try {
      renderer.render(scene, camera);
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
    renderLabels();
  });

  const placeCamera = (lat: number, lon: number, distance: number) => {
    camera.position.copy(fromLatLon(lat, lon, THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE)));
    camera.lookAt(0, 0, 0);
    controls.update();
    requestRender();
    refreshView();
  };

  function applyData(mesh: THREE.Mesh, uniforms: typeof dataUniforms, data: GlobeData | null) {
    if (!data) {
      mesh.visible = false;
      requestRender();
      return;
    }
    const tex = new THREE.DataTexture(data.rgba, data.width, data.height, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    const previous = uniforms.uData.value;
    uniforms.uData.value = tex;
    uniforms.uGrid.value.set(data.width, data.height);
    previous.dispose();
    mesh.visible = true;
    requestRender();
  }

  function applyImagery(mesh: THREE.Mesh, uniforms: typeof imageryUniforms, layer: TiledLayer, next: GlobeImagery | null, mapOrder = 1, pointOrder = 2.7) {
    mesh.visible = !!next;
    if (mesh === imageryMesh) imageryPoints = !!next?.points;
    const landOnly = !!next?.landOnly;
    landWanted.set(uniforms, landOnly);
    if (landOnly) ensureLand();
    uniforms.uLandOnly.value = landOnly && landState === 'ready' ? 1 : 0;
    layer.setSource(next?.source ?? null);
    if (next) uniforms.uOpacity.value = next.opacity;
    const tint = uniforms.uTint.value;
    if (next?.points) tint.set(fireColor.r, fireColor.g, fireColor.b, 1);
    else tint.set(0, 0, 0, 0);
    // Points go above the war layer (2.5); continuous fields stay under it.
    mesh.renderOrder = next?.points ? pointOrder : mapOrder;
    requestRender();
    scheduleView();
  }

  const api: Api = {
    preload(source) {
      return imagery.preload(source);
    },
    flyTo(lat, lon, distance = 1.7) {
      controls.autoRotate = false;
      framed = false;
      const d1 = THREE.MathUtils.clamp(distance, MIN_DISTANCE, MAX_DISTANCE);
      if (reduced) {
        placeCamera(lat, lon, d1);
        return;
      }
      controls.enabled = false;
      flight = { from: camera.position.clone().normalize(), to: fromLatLon(lat, lon, 1), d0: camera.position.length(), d1, t0: performance.now(), ms: 1600 };
    },
    jumpTo(lat, lon, distance) {
      controls.autoRotate = false;
      framed = false;
      flight = null;
      controls.enabled = true;
      placeCamera(lat, lon, distance);
    },
    getView() {
      const p = toLatLon(camera.position);
      return { lat: p.lat, lon: p.lon, distance: camera.position.length() };
    },
    setReducedMotion(on) {
      reduced = on;
      if (on) controls.autoRotate = false;
    },
    setData(data) {
      applyData(dataMesh, dataUniforms, data);
    },
    setImagery(next) {
      applyImagery(imageryMesh, imageryUniforms, imagery, next);
    },
    setExtras(list) {
      while (extras.length < list.length) extras.push(makeExtra());
      // Oldest lowest: each layer sits just under the one turned on after it.
      extras.forEach((x, i) => {
        const below = list.length - i;
        applyImagery(x.mesh, x.uniforms, x.layer, list[i] ?? null, 1 - below * 0.01, 2.7 - below * 0.01);
      });
    },
    setCompare(left) {
      const on = !!left;
      imageryUniforms.uSide.value = on ? 1 : 0;
      dataUniforms.uSide.value = on ? 1 : 0;
      applyImagery(imageryMeshL, imageryUniformsL, imageryL, left?.imagery ?? null);
      applyData(dataMeshL, dataUniformsL, left?.data ?? null);
    },
    setSplit(fraction) {
      splitFraction = fraction;
      split.value = fraction * renderer.domElement.width;
      requestRender();
    },
    setBorders(on) {
      bordersOn = on;
      requestRender();
      scheduleView();
    },
    setVector(next) {
      warLayer.set(next);
    },
    setFront(next) {
      frontLayer.set(next);
    },
    setSmoke(layer) {
      if (smoke && smoke !== layer) smoke.canvas.remove();
      smoke = layer;
      if (layer && !smokeField) {
        smokeField = new SmokeField({ billboard: true, place: (lat, lon, out) => setLatLon(out, lat, lon, 1.003), kmToWorld: () => 1 / 6371 });
        scene.add(smokeField.object);
      }
      if (!layer) smokeField?.update(null, 0, 0, 1);
      if (layer) {
        host.insertBefore(layer.canvas, labelRenderer.domElement);
        layer.resize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), fullRatio);
      }
      requestRender();
    },
    touchFront() {
      frontLayer.touch();
    },
    setLight(next) {
      light = next;
      earthUniforms.uLight.value = next === 'flat' ? 0 : next === 'sun' ? 1 : 2;
      atmosphereUniforms.uLight.value = earthUniforms.uLight.value;
      night.setSource(next === 'flat' ? null : NIGHT_LIGHTS);
      sunAt = -Infinity;
      requestRender();
      scheduleView();
    },
    setRelief(on) {
      relief = on;
      earthUniforms.uRelief.value = on ? 1 : 0;
      base.setSource(on ? RELIEF_BASE : BASE);
      shade.setSource(on ? RELIEF_SHADE : null);
      requestRender();
      scheduleView();
    },
    setFires(points) {
      firePoints.set(points);
      if (points?.mode === 'live') firePoints.uniforms.uNow.value = 0;
      requestRender();
    },
    setStoryTime(hours) {
      firePoints.uniforms.uNow.value = hours;
      requestRender();
    },
    setStations(next) {
      stationLayer.set(next);
      stationLayer.canvas.hidden = !next;
      stationsDirty = true;
    },
    setRadStations(next) {
      radLayer.set(next);
      radLayer.canvas.hidden = !next;
      stationsDirty = true;
    },
    setField(field) {
      if (!field) {
        fieldMesh.visible = false;
        fieldKey = '';
        requestRender();
        return;
      }
      fieldUniforms.uOpacity.value = field.opacity;
      if (field.key !== fieldKey) {
        fieldKey = field.key;
        const tex = new THREE.CanvasTexture(field.canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = anisotropy;
        tex.wrapS = THREE.RepeatWrapping;
        const previous = fieldUniforms.uField.value;
        fieldUniforms.uField.value = tex;
        previous.dispose();
      }
      fieldMesh.visible = true;
      requestRender();
    },
    setWind(wind) {
      flow.setWind(wind?.sample ?? null);
      flow.canvas.hidden = !wind;
    },
    sampleImagery(lat, lon) {
      const u = (lon + 180) / 360;
      const v = (lat + 90) / 180;
      if (api.sideAt(lat, lon) === 'left') return imageryMeshL.visible ? imageryL.sample(u, v) : null;
      if (!imageryMesh.visible) return null;
      return imagery.sample(u, v);
    },
    sideAt(lat, lon) {
      if (imageryUniforms.uSide.value === 0) return null;
      const p = fromLatLon(lat, lon, 1).project(camera);
      return (p.x + 1) / 2 < splitFraction ? 'left' : 'right';
    },
    zoomBy(factor) {
      const p = toLatLon(camera.position);
      const d = camera.position.length();
      api.flyTo(p.lat, p.lon, 1 + (d - 1) * factor);
    },
    startSelect() {
      selecting = true;
      controls.enabled = false;
      host.classList.add('globe--selecting');
    },
    cancelSelect() {
      if (selecting) endSelect();
    },
    setArea(box) {
      // The chosen area as an outline (with the other outlines: countries A and B, Ukraine).
      areaOutline = box ? [{ id: 'AREA', rings: [[box.w, box.s, box.e, box.s, box.e, box.n, box.w, box.n]] }] : [];
      api.setOutlines(baseOutlines);
    },
    home() {
      const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
      const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
      const d = THREE.MathUtils.clamp(1.12 / Math.sin(Math.min(vHalf, hHalf)), 2.6, MAX_DISTANCE);
      api.flyTo(START.lat, START.lon, d);
    },
    setMarkers(markers) {
      for (const m of markerObjects) scene.remove(m.obj);
      markerObjects = markers.map((m) => {
        const el = document.createElement('div');
        el.className = `globe__marker globe__marker--${m.id.toLowerCase()}`;
        const pin = document.createElement('span');
        pin.className = 'globe__marker-pin';
        pin.textContent = m.id;
        const text = document.createElement('span');
        text.className = 'globe__marker-text';
        text.textContent = m.label;
        el.append(pin, text);
        const obj = new CSS2DObject(el);
        // The pin's middle on the place, its name to the right (centring the whole mark put the
        // pin half a name's width to the left of where the user clicked).
        obj.center.set(0, 0.5);
        obj.position.copy(fromLatLon(m.lat, m.lon, MARK_RADIUS));
        scene.add(obj);
        return { obj, normal: fromLatLon(m.lat, m.lon, 1) };
      });
      requestRender();
    },
    setHints(hints) {
      for (const h of hintObjects) scene.remove(h.obj);
      hintObjects = hints.map((h) => {
        const el = document.createElement('button');
        el.type = 'button';
        // A layer's few news marks pulse to be found; grouped marks (a hundred strikes) stay still: a
        // hundred pulsing shadows would repaint the page on every frame.
        el.className = `globe__hint${h.always && !h.group ? ' globe__hint--layer' : ''}${h.big ? ' globe__hint--big' : ''}`;
        el.setAttribute('aria-label', h.label);
        el.style.setProperty('--hint', h.color);
        // A round badge with the event's icon, its middle on the place; in a group, the group's number.
        const badge = document.createElement('span');
        badge.className = 'globe__hint-badge';
        badge.setAttribute('aria-hidden', 'true');
        badge.innerHTML = hintIcon(h.icon);
        const countEl = document.createElement('span');
        countEl.className = 'globe__hint-count';
        countEl.setAttribute('aria-hidden', 'true');
        el.append(badge, countEl);
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          // A group: come closer, where it falls apart into its events.
          if (mark.count > 1) {
            const d = camera.position.length();
            api.flyTo(h.lat, h.lon, Math.max(MIN_DISTANCE + 0.02, 1 + (d - 1) * 0.42));
            return;
          }
          cb.onHint(h.id);
        });
        el.addEventListener('pointerenter', (e) => {
          if (e.pointerType !== 'mouse') return;
          const r = el.getBoundingClientRect();
          cb.onHintHover(h.id, r.left + r.width / 2, r.top);
        });
        el.addEventListener('pointerleave', () => cb.onHintHover(null, 0, 0));
        const obj = new CSS2DObject(el);
        obj.position.copy(fromLatLon(h.lat, h.lon, MARK_RADIUS));
        scene.add(obj);
        const mark: HintMark = { obj, normal: fromLatLon(h.lat, h.lon, 1), always: !!h.always, group: h.group, rank: h.rank ?? 0, color: h.color, count: 1, shown: '', countEl };
        return mark;
      });
      requestRender();
    },
    setLang(next) {
      lang = next;
      names = new Intl.DisplayNames([lang], { type: 'region' });
      for (const l of countryLabels) {
        const c = countries.find((x) => x.code === l.code)!;
        l.obj.element.textContent = names.of(c.code) ?? c.name;
        l.w = textWidth(l.obj.element.textContent ?? '', c.big ? 13 : 11);
      }
      for (const l of geoLabels) {
        const label = l.obj.element.querySelector('.globe__place-name') ?? l.obj.element;
        label.textContent = l.text![lang];
        l.w = textWidth(l.text![lang], l.h > 15 ? 13 : 11) + (l.layer === 'capital' ? 10 : 0);
      }
      cityLayer.lang = next;
      stationsDirty = true;
      requestRender();
    },
    setFirePick(on) {
      firePick = on;
    },
    setCities(list) {
      cityLayer.set(list);
      stationsDirty = true;
      requestRender();
    },
    setGeo(geo, nextLayers) {
      layers = nextLayers;
      if (geo && !geoLabels.length) {
        const make = (layer: MapLabel['layer'], place: { uk: string; en: string; lat: number; lon: number; rank: number }, priority: number, from: number, extra = ''): MapLabel => {
          const el = document.createElement('div');
          el.className = `globe__place globe__place--${layer}${extra}`;
          const name = document.createElement('span');
          name.className = 'globe__place-name';
          name.textContent = place[lang];
          if (layer === 'capital') {
            const dot = document.createElement('span');
            dot.className = 'globe__place-dot';
            el.append(dot);
          }
          el.append(name);
          const obj = new CSS2DObject(el);
          // Capitals hang their name to the right of a dot on the city.
          if (layer === 'capital') obj.center.set(0, 0.5);
          obj.position.copy(fromLatLon(place.lat, place.lon, MARK_RADIUS));
          obj.visible = false;
          scene.add(obj);
          const big = layer === 'sea' && place.rank <= 1;
          return {
            obj,
            normal: fromLatLon(place.lat, place.lon, 1),
            layer,
            priority,
            from,
            w: textWidth(place[lang], big ? 13 : 11) + (layer === 'capital' ? 10 : 0),
            h: big ? 17 : 14,
            ax: layer === 'capital' ? 0 : 0.5,
            text: { uk: place.uk, en: place.en },
          };
        };
        geoLabels = [
          ...geo.seas.map((x) => make('sea', x, x.rank === 0 ? 1 : x.rank <= 2 ? 4 : 8, SEAS_FROM[Math.min(5, x.rank)], x.rank === 0 ? ' globe__place--ocean' : x.rank <= 1 ? ' globe__place--bigsea' : '')),
          ...geo.capitals.map((c) => make('capital', c, c.rank <= 1 ? 4.5 : c.rank <= 3 ? 7 : 9, CAPITALS_FROM[Math.min(6, c.rank)])),
          ...geo.rivers.labels.map((r) => make('river', r, r.rank <= 3 ? 8.5 : 10, RIVERS_FROM[Math.min(9, r.rank)])),
        ];
        mapLabels = [...countryLabels, ...geoLabels].sort((a, b) => a.priority - b.priority);
        const geometry = new LineSegmentsGeometry();
        geometry.setPositions(segmentsFrom(geo.rivers.lines, false, LINE_RADIUS));
        rivers = new LineSegments2(geometry, makeLineMaterial(riverColor, 1.3, 0.8));
        rivers.renderOrder = 4;
        rivers.visible = false;
        rivers.frustumCulled = false;
        scene.add(rivers);
        resize();
      }
      requestRender();
    },
    setBorderLines(lines) {
      for (const b of borderObjects) {
        scene.remove(b.line);
        b.line.geometry.dispose();
        const m = b.line.material as LineMaterial;
        m.dispose();
        lineMaterials.splice(lineMaterials.indexOf(m), 1);
      }
      borderObjects = [];
      if (lines) {
        const star = readToken('--color-border', '#eef2fb');
        const halo = readToken('--color-void', '#03060f');
        const add = (data: number[][], color: THREE.Color, width: number, opacity: number, order: number, coast: boolean, radius: number) => {
          const geometry = new LineSegmentsGeometry();
          geometry.setPositions(segmentsFrom(data, false, radius));
          const line = new LineSegments2(geometry, makeLineMaterial(color, width, opacity));
          line.renderOrder = order;
          line.frustumCulled = false;
          line.visible = false;
          scene.add(line);
          borderObjects.push({ line, coast });
        };
        // A wide dark halo under a bright line: borders stay readable over clouds, snow and data layers.
        add(lines.coast, star, 0.9, 0.45, 3.5, true, LINE_RADIUS);
        add(lines.land, halo, 6, 0.72, 4.05, false, LINE_RADIUS + 0.0001);
        add(lines.disputed, star, 1.3, 0.6, 4.1, false, LINE_RADIUS + 0.0002);
        add(lines.land, star, 1.9, 1, 4.15, false, LINE_RADIUS + 0.0002);
        resize();
      }
      requestRender();
    },
    setDistricts(d) {
      for (const o of districtObjects) {
        scene.remove(o.line);
        o.line.geometry.dispose();
        const m = o.line.material as LineMaterial;
        m.dispose();
        lineMaterials.splice(lineMaterials.indexOf(m), 1);
      }
      districtObjects = [];
      if (d) {
        const color = new THREE.Color(readToken('--color-district', '#c9d6ea'));
        const add = (lines: number[][], until: number, width: number, opacity: number, order: number) => {
          const geometry = new LineSegmentsGeometry();
          geometry.setPositions(segmentsFrom(lines, false, LINE_RADIUS + 0.00005, 0.25));
          const line = new LineSegments2(geometry, makeLineMaterial(color, width, opacity));
          line.renderOrder = order;
          line.frustumCulled = false;
          line.visible = false;
          scene.add(line);
          districtObjects.push({ line, until });
        };
        add(d.admin1, 1.9, 1.1, 0.5, 3.8);
        add(d.raions, 1.32, 0.7, 0.24, 3.7);
        resize();
      }
      requestRender();
      scheduleView();
    },
    setOutlines(given) {
      baseOutlines = given;
      const outlines = [...given, ...areaOutline];
      for (const o of outlineObjects) {
        scene.remove(o);
        o.geometry.dispose();
        const m = o.material as LineMaterial;
        m.dispose();
        lineMaterials.splice(lineMaterials.indexOf(m), 1);
      }
      outlineObjects = outlines.flatMap((o) => {
        const positions = segmentsFrom(o.rings, true, LINE_RADIUS + 0.0002);
        const ukraine = o.id === 'UA';
        const color = ukraine ? readToken('--color-ukraine', '#ffd23f') : readToken(`--color-series-${o.id.toLowerCase()}`, '#f3bd6e');
        const out: LineSegments2[] = [];
        if (ukraine) {
          const haloGeometry = new LineSegmentsGeometry();
          haloGeometry.setPositions(positions);
          const halo = new LineSegments2(haloGeometry, makeLineMaterial(readToken('--color-void', '#03060f'), 6, 0.7));
          halo.renderOrder = 4.9;
          halo.frustumCulled = false;
          scene.add(halo);
          out.push(halo);
        }
        const geometry = new LineSegmentsGeometry();
        geometry.setPositions(positions);
        const line = new LineSegments2(geometry, makeLineMaterial(color, ukraine ? 2.6 : 2.4, 0.95));
        line.renderOrder = 5;
        line.frustumCulled = false;
        scene.add(line);
        out.push(line);
        return out;
      });
      resize();
      requestRender();
    },
    dispose() {
      disposed = true;
      window.clearTimeout(viewTimer);
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerdown', onSelectDown, true);
      canvas.removeEventListener('pointermove', onSelectMove, true);
      canvas.removeEventListener('pointerup', onSelectUp, true);
      window.removeEventListener('keydown', onSelectKey);
      frame.remove();
      for (const m of lineMaterials) m.dispose();
      land.value.dispose();
      base.dispose();
      imagery.dispose();
      imageryL.dispose();
      for (const x of extras) x.layer.dispose();
      dataUniforms.uData.value.dispose();
      dataUniformsL.uData.value.dispose();
      warLayer.dispose();
      frontLayer.dispose();
      night.dispose();
      shade.dispose();
      firePoints.dispose();
      smokeField?.dispose();
      stationLayer.canvas.remove();
      radLayer.canvas.remove();
      cityLayer.dispose();
      fieldUniforms.uField.value.dispose();
      earthUniforms.uFallback.value.dispose();
      flow.canvas.remove();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
      labelRenderer.domElement.remove();
    },
  };
  return api;
}

const NO_IMAGERY: GlobeImagery[] = [];

/** Full-screen interactive Earth: drag to rotate, wheel or pinch to zoom, click to pick a place. */
export function Globe(props: Props) {
  const { label, fallback, lang, data, imagery, showBorders, vector, markers, compare, apiRef } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const reduced = useReducedMotion();
  // Why the 3D view cannot draw (null while it can).
  const [failed, setFailed] = useState<string | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const created = createGlobe(
      host,
      { reduced: reducedRef.current, lang: latest.current.lang },
      {
        onHover: (p) => latest.current.onHover?.(p),
        onPick: (p) => latest.current.onPick?.(p),
        onView: (v) => latest.current.onView?.(v),
        onLoading: (l) => latest.current.onLoadingChange?.(l),
        onHint: (id) => latest.current.onHint?.(id),
        onStationHover: (i, x, y) => latest.current.onStationHover?.(i, x, y),
        onHintHover: (id, x, y) => latest.current.onHintHover?.(id, x, y),
        onStationPick: (i) => latest.current.onStationPick?.(i),
        onRadHover: (i, x, y) => latest.current.onRadHover?.(i, x, y),
        onRadPick: (i) => latest.current.onRadPick?.(i),
        onCity: (id) => latest.current.onCity?.(id),
        onFire: (f, x, y) => latest.current.onFire?.(f, x, y),
        onFireHover: (on) => latest.current.onFireHover?.(on),
        onSelect: (b) => latest.current.onSelect?.(b),
        describeFrame: (b) => latest.current.describeFrame?.(b) ?? null,
        onFailure: (reason) => setFailed(reason),
      },
    );
    api.current = created;
    if (apiRef) apiRef.current = created;
    return () => {
      created?.dispose();
      api.current = null;
      if (apiRef) apiRef.current = null;
    };
  }, [apiRef]);

  useEffect(() => api.current?.setReducedMotion(reduced), [reduced]);
  useEffect(() => api.current?.setLang(lang), [lang]);
  useEffect(() => api.current?.setBorders(showBorders), [showBorders]);
  useEffect(() => api.current?.setData(data), [data]);
  useEffect(() => api.current?.setImagery(imagery), [imagery]);
  const extraImagery = props.extraImagery ?? NO_IMAGERY;
  useEffect(() => api.current?.setExtras(extraImagery), [extraImagery]);
  useEffect(() => api.current?.setMarkers(markers), [markers]);
  useEffect(() => api.current?.setHints(props.hints ?? []), [props.hints]);
  const cities = props.cities ?? null;
  useEffect(() => api.current?.setCities(cities), [cities]);
  const firePick = props.firePick ?? true;
  useEffect(() => api.current?.setFirePick(firePick), [firePick]);
  const area = props.area ?? null;
  useEffect(() => api.current?.setArea(area), [area]);
  const geo = props.geo ?? null;
  const labelLayers = props.labelLayers;
  useEffect(() => api.current?.setGeo(geo, labelLayers ?? { capitals: true, seas: true, rivers: true }), [geo, labelLayers]);
  useEffect(() => api.current?.setOutlines(props.outlines ?? []), [props.outlines]);
  const borderLines = props.borderLines ?? null;
  const districts = props.districts ?? null;
  useEffect(() => api.current?.setBorderLines(borderLines), [borderLines]);
  useEffect(() => api.current?.setDistricts(districts ?? null), [districts]);
  useEffect(() => api.current?.setVector(vector), [vector]);
  const front = props.front ?? null;
  useEffect(() => api.current?.setFront(front), [front]);
  const light = props.light ?? 'flat';
  useEffect(() => api.current?.setLight(light), [light]);
  const relief = props.relief ?? false;
  useEffect(() => api.current?.setRelief(relief), [relief]);
  const fires = props.fires ?? null;
  useEffect(() => api.current?.setFires(fires), [fires]);
  const storyTime = props.storyTime ?? 0;
  useEffect(() => {
    if (fires?.mode === 'story') api.current?.setStoryTime(storyTime);
  }, [storyTime, fires]);
  const stations = props.stations ?? null;
  useEffect(() => api.current?.setStations(stations), [stations]);
  const radStations = props.radStations ?? null;
  useEffect(() => api.current?.setRadStations(radStations), [radStations]);
  const field = props.field ?? null;
  useEffect(() => api.current?.setField(field), [field]);
  const wind = props.wind ?? null;
  useEffect(() => api.current?.setWind(wind), [wind]);
  const compareImagery = compare?.imagery ?? null;
  const compareData = compare?.data ?? null;
  const comparing = !!compare;
  useEffect(
    () => api.current?.setCompare(comparing ? { imagery: compareImagery, data: compareData } : null),
    [comparing, compareImagery, compareData],
  );
  const [split, setSplit] = useState(0.5);
  useEffect(() => api.current?.setSplit(split), [split]);

  return (
    <>
      <div ref={hostRef} className="globe" role="img" aria-label={label}>
        {failed && (
          <div className="globe__fallback" role="alert">
            <div>
              <p>{fallback}</p>
              <p className="globe__fallback-why">
                <code>{failed}</code>
              </p>
              {props.fallbackHelp && <p className="globe__fallback-help">{props.fallbackHelp}</p>}
            </div>
          </div>
        )}
      </div>
      {compare && <SplitHandle split={split} onSplit={setSplit} compare={compare} />}
    </>
  );
}

/** The shutter's line and knob: drag it, or use the arrow keys. */
function SplitHandle({ split, onSplit, compare }: { split: number; onSplit: (f: number) => void; compare: GlobeCompare }) {
  const ref = useRef<HTMLDivElement>(null);
  const clamp = (f: number) => Math.min(0.95, Math.max(0.05, f));
  const move = (clientX: number) => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) onSplit(clamp((clientX - rect.left) / rect.width));
  };
  return (
    <div ref={ref} className="globe-split" style={{ ['--split' as string]: split }}>
      <span className="globe-split__line" aria-hidden="true" />
      <span className="globe-split__label globe-split__label--left">{compare.leftLabel}</span>
      <span className="globe-split__label globe-split__label--right">{compare.rightLabel}</span>
      <div
        className="globe-split__knob"
        role="slider"
        tabIndex={0}
        aria-label={compare.handleLabel}
        aria-valuemin={5}
        aria-valuemax={95}
        aria-valuenow={Math.round(split * 100)}
        aria-valuetext={`${compare.leftLabel} | ${compare.rightLabel}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') onSplit(clamp(split - 0.02));
          else if (e.key === 'ArrowRight') onSplit(clamp(split + 0.02));
          else return;
          e.preventDefault();
        }}
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 5 2 10l5 5M13 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
