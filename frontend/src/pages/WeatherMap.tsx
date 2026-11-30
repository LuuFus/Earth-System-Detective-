// The 2D map, in two modes that can be combined:
// - Ukraine: the country lit, its neighbours dimmed (the dimming fades as you zoom out to the
//   world); air quality with the AQI in each bubble, fires, the DeepState front line, the
//   official list of occupied communities and the background radiation at fixed stations.
// - Weather: a colour field from the NOAA GFS forecast (wind, gusts, temperature, rain and snow,
//   cloud) with moving wind lines as Windy draws them, or the RainViewer radar; a timeline over
//   the forecast hours; a point forecast from Open-Meteo where you click.
// The weather can be switched on over the Ukraine map. Everything refreshes by itself.

import maplibregl, { type CanvasSource, type GeoJSONSource, type GeoJSONSourceSpecification, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CountrySearch, type Found } from '../components/CountrySearch';
import type { SmokeMapLayer } from '../components/map/smokeMapLayer';
import { SmokeSim, type SmokeSource } from '../components/globe/smoke';
import { RefineryPlayer, SmokePlayer } from '../components/studio/SmokePlayer';
import { useLoaded } from '../hooks/useLoaded';
import { useSmoke, type SmokeTarget } from '../hooks/useSmoke';
import { WAR_STORIES } from '../data/smokeScenes';
import { CityCard } from '../components/studio/CityCard';
import { FireCard, type FireInfo } from '../components/studio/FireCard';
import { cityPlace, cityRegion, loadCities, nearestCity, type CityPlace, type WorldCity } from '../data/cities';
import { boxAround, forecastWind, townsInPlume } from '../data/smoke';
import { usePlacesText } from '../i18n/places';
import { useSmokeText } from '../i18n/smoke';
import { useNavigate } from 'react-router-dom';
import { FlowLayer, type Projection } from '../components/globe/flow';
import { StationLayer, type Stations } from '../components/globe/stations';
import { addBadgeImage, addClusterImage, addFlameImages, linesGeo, attacksGeo, bordersGeo, citiesGeo, firesGeo, frontGeo, maskGeo, outlineGeo, refineriesGeo, strikesGeo, warGeo } from '../components/map/geo';
import { RefineryCard } from '../components/studio/RefineryCard';
import { RussiaEconomyButton } from '../components/studio/RussiaEconomy';
import { useStudio } from '../i18n/useStudio';
import { loadAllRefineries, REFINERY_COLOR, REFINERY_UA_COLOR } from '../data/refineries';
import { loadWarEvents, WAR_KINDS, warTitle, type WarKind } from '../data/warEvents';
import { WarEventCard } from '../components/studio/WarEventCard';
import { WarLegendKinds } from '../components/studio/LivePanels';
import { whenText } from '../data/hints';
import { AirCard } from '../components/studio/AirCard';
import { RadCard } from '../components/studio/RadCard';
import { OccupationPlayer } from '../components/studio/OccupationPlayer';
import { loadOccHistory, OccPainter, type OccHistory } from '../data/frontHistory';
import { Icon, type IconName } from '../components/studio/Icon';
import { FieldLegend, RadiationLegend, Switch } from '../components/studio/LivePanels';
import { TopBar } from '../components/TopBar';
import { JellySlider } from '../components/ui/JellySlider';
import { Resizer } from '../components/ui/Resizer';
import { isOld, mergeAir, type AirStation } from '../data/air';
import { useWaqi, WAQI_TOKEN } from '../data/waqi';
import { countries } from '../data/countries';
import { countryName, loadBorders, loadCountries, loadDistricts } from '../data/geo';
import { worldView, type FieldView, type GridFrame } from '../data/field';
import { paintFieldAsync } from '../data/fieldPainter';
import { ago, airqBounds, fieldValue, isAirKind, loadAir, loadAirq, loadFires, loadFrame, nearestFrame, useLiveManifest, type AirPoint, type FieldKind, type LiveFires, type LiveManifest, type WeatherFrame } from '../data/live';
import { isOldRad, loadRadiation, nearestRad, RAD_COLORS, radBand, radLabel, type RadStation } from '../data/radiation';
import { PointIndex } from '../data/nearby';
import { AQI_COLORS, aqiBand, dailyVersions, loadAqi, loadFront, loadFrontHistory, loadStories, type AqiStation, type FireStory } from '../data/ukraine';
import { loadWar, warStatusAt } from '../data/war';
import { useI18n } from '../i18n/I18n';
import { useLiveText } from '../i18n/live';

// One shared worker pool for the page's life: without it, React's double mount in development
// closes the workers between the two maps and the second one never loads its style.
maplibregl.prewarm();

type Layer = FieldKind | 'radar';
type Style = 'relief' | 'satellite' | 'osm';
type Mode = 'ukraine' | 'weather';
const LAYERS: { id: Layer; icon: IconName }[] = [
  { id: 'wind', icon: 'wind' },
  { id: 'gust', icon: 'gust' },
  { id: 'temp', icon: 'temp' },
  { id: 'precip', icon: 'drop' },
  { id: 'cloud', icon: 'cloud' },
  { id: 'radar', icon: 'radar' },
];
/** The CAMS air quality forecast: a model over Ukraine and its neighbours. */
const AIR_LAYERS: { id: Layer; icon: IconName }[] = [
  { id: 'aqi', icon: 'air' },
  { id: 'pm25', icon: 'fog' },
  { id: 'dust', icon: 'sun' },
];
type Coords = [[number, number], [number, number], [number, number], [number, number]];

/** The air forecast's box as a Web Mercator picture about 700 pixels wide. */
function airView(manifest: LiveManifest): { view: FieldView; coords: Coords } {
  const b = airqBounds(manifest);
  const merc = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const width = 704;
  const height = Math.round((width * (merc(b.north) - merc(b.south))) / (((b.east - b.west) * Math.PI) / 180));
  return {
    view: { width, height, ...b, projection: 'mercator' },
    coords: [
      [b.west, b.north],
      [b.east, b.north],
      [b.east, b.south],
      [b.west, b.south],
    ],
  };
}
const MERC = 85.051129;
const WORLD: [[number, number], [number, number], [number, number], [number, number]] = [
  [-180, MERC],
  [180, MERC],
  [180, -MERC],
  [-180, -MERC],
];
const UKRAINE_BOUNDS: [[number, number], [number, number]] = [
  [22.1, 44.3],
  [40.3, 52.4],
];
const GIBS3857 = (layer: string) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg`;
/** The mark of a strike that set something on fire, with its smoke. */
const STRIKE_FIRE_COLOR = '#d9572b';
const LAYER_IDS = (id: string) => [`${id}-fill`, `${id}-line`, `${id}-dot`, `${id}-icon`, `${id}-label`, `${id}-cluster`];

/** The fire or city nearest a click, within a few pixels (small markers are hard to hit exactly). */
function pickAt(map: MlMap, p: { x: number; y: number }) {
  const layers = ['attacks-cluster', 'attacks-icon', 'refineries-icon', 'strikes-dot', 'fires-icon', 'fires-dot', 'cities-dot'].filter((id) => map.getLayer(id) && map.getLayoutProperty(id, 'visibility') !== 'none');
  if (!layers.length) return null;
  const r = 10;
  const found = map.queryRenderedFeatures([[p.x - r, p.y - r], [p.x + r, p.y + r]], { layers });
  let best: (typeof found)[number] | null = null;
  let bestD = Infinity;
  for (const f of found) {
    if (f.geometry.type !== 'Point') continue;
    const [lon, lat] = f.geometry.coordinates;
    const q = map.project([lon, lat]);
    // Flames stand on their point: their middle is a little above it.
    const dy = f.layer.id === 'fires-icon' ? q.y - 10 : q.y;
    const d = Math.hypot(q.x - p.x, dy - p.y) - (f.layer.id.startsWith('fires') ? 2 : 0);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}


type Radar = { host: string; frames: { time: number; path: string }[] };
async function loadRadar(): Promise<Radar> {
  const r = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' });
  if (!r.ok) throw new Error(`rainviewer ${r.status}`);
  const d = (await r.json()) as { host: string; radar: { past: { time: number; path: string }[]; nowcast?: { time: number; path: string }[] } };
  return { host: d.host, frames: [...d.radar.past, ...(d.radar.nowcast ?? [])] };
}

type Point = { lat: number; lon: number };
type Hourly = { time: string[]; temperature_2m: number[]; precipitation: number[]; wind_speed_10m: number[]; wind_direction_10m: number[] };

function useStored<T extends string>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (localStorage.getItem(key) as T | null) ?? initial);
  return [
    v,
    (next: T) => {
      localStorage.setItem(key, next);
      setV(next);
    },
  ];
}

const countryNames = (lang: 'uk' | 'en'): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: countries.map((c) => ({ type: 'Feature', properties: { name: countryName(c.code, lang), big: c.big ? 1 : 0 }, geometry: { type: 'Point', coordinates: [c.lon, c.lat] } })),
});

export default function MapPage() {
  const { lang } = useI18n();
  const t = useLiveText();
  const w = t.weatherMap;
  const m = t.map2d;
  const [sheet, setSheet] = useState(false);
  const [params, setParams] = useSearchParams();
  const mode: Mode = params.get('mode') === 'ukraine' ? 'ukraine' : 'weather';
  const uaMode = mode === 'ukraine';
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [base, setBase] = useState(false);
  const [style, setStyle] = useStored<Style>('map-style', 'relief');
  const [storedLayer, setLayer] = useStored<Layer>('wm-layer', 'wind');
  const [particles, setParticles] = useStored<'on' | 'off'>('wm-particles', 'on');
  const [weatherOver, setWeatherOver] = useStored<'on' | 'off'>('map-ua-weather', 'off');
  const weather = !uaMode || weatherOver === 'on';
  const studio = useStudio();
  // On opening only the occupied territories (DeepState) are on; every other layer is the user's choice.
  const [ua, setUa] = useState({ aqi: false, fires: false, front: true, war: false, radiation: false, strikes: false, refineries: false, attacks: false });
  // The occupation timeline: DeepState week by week since 2022, played in place of the front.
  const [occOpen, setOccOpen] = useState(false);
  const [occ, setOcc] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; history: OccHistory | null }>({ status: 'idle', history: null });
  const { manifest } = useLiveManifest();
  // An air layer needs the air forecast; a site built without it shows the wind instead.
  const layer: Layer = isAirKind(storedLayer) && manifest && !manifest.airq ? 'wind' : storedLayer;
  const isAir = isAirKind(layer);
  const frames = useMemo(() => manifest?.weather?.frames ?? [], [manifest]);
  const [index, setIndex] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [frame, setFrame] = useState<WeatherFrame | null>(null);
  const [radar, setRadar] = useState<Radar | null>(null);
  const [radarIndex, setRadarIndex] = useState<number | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; lat: number; lon: number } | null>(null);
  const flow = useMemo(() => {
    const f = new FlowLayer('weather-map__flow');
    f.wrap = false;
    return f;
  }, []);
  const stationsLayer = useMemo(() => new StationLayer('weather-map__stations'), []);
  const radLayer = useMemo(() => {
    // Radiation tags keep clear of the air bubbles, so the air layer redraws them after itself.
    const layer = new StationLayer('weather-map__rad', 'tag');
    layer.avoid = stationsLayer;
    return layer;
  }, [stationsLayer]);
  // Smoke: its state and the canvas part (wind, towns) from the shared hook; the puffs are drawn
  // on the map's WebGL context (Three.js) by a custom layer, above the map layers. Three.js is a
  // big download the map needs only once a smoke scene opens: it is fetched then.
  const smokeGl = useRef<Promise<SmokeMapLayer> | null>(null);
  const smokeTarget = useMemo<{ current: SmokeTarget }>(
    () => ({
      current: {
        show: (layer, centre) => {
          if (!layer && !smokeGl.current) return;
          smokeGl.current ??= import('../components/map/smokeMapLayer').then(({ SmokeMapLayer }) => new SmokeMapLayer());
          void smokeGl.current.then((gl) => {
            const m = mapRef.current;
            if (layer && m && !m.getLayer(gl.id)) m.addLayer(gl);
            gl.show(layer, centre?.lat, centre?.lon);
          });
        },
        look: ({ box }) => {
          const wide = window.innerWidth > 900;
          mapRef.current?.fitBounds([[box.w, box.s], [box.e, box.n]], { padding: { top: 80, bottom: 60, left: wide ? 460 : 20, right: wide ? 320 : 20 }, duration: 1200 });
        },
      },
    }),
    [],
  );
  const closeSheet = useCallback(() => setSheet(false), []);
  const smoke = useSmoke(smokeTarget, closeSheet, 'weather-map__smoke');
  const smokeLayer = smoke.layer;
  /** A smoke scene of the past is open: the live layers (air, radiation, fires of now) hide. */
  const scene = smoke.state !== null;

  // ---------- the map ----------
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const map = new maplibregl.Map({
      container: el,
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          relief: { type: 'raster', tiles: [GIBS3857('BlueMarble_ShadedRelief_Bathymetry')], tileSize: 256, maxzoom: 8, attribution: 'NASA GIBS' },
          satellite: { type: 'raster', tiles: [GIBS3857('BlueMarble_NextGeneration')], tileSize: 256, maxzoom: 8, attribution: 'NASA GIBS' },
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
          },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#0c0f15' } },
          { id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-fade-duration': 150 } },
          { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' }, paint: { 'raster-fade-duration': 150 } },
          { id: 'osm', type: 'raster', source: 'osm', paint: { 'raster-fade-duration': 150 } },
        ],
      },
      center: [31, 48.6],
      zoom: 4.2,
      minZoom: 1.4,
      maxZoom: 15,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    // The map is ready for its own layers once its style is: borders and data no longer wait for
    // every imagery tile in view (the 'load' event), which on a slow line took seconds.
    // (An inline style can finish before this line runs, so its state is read too; 'load' stays as a fallback.)
    const onStyle = () => setReady(true);
    map.once('style.load', onStyle);
    map.once('load', onStyle);
    if (map.style?._loaded) onStyle();
    mapRef.current = map;
    el.appendChild(flow.canvas);
    el.appendChild(smokeLayer.canvas);
    el.appendChild(radLayer.canvas);
    el.appendChild(stationsLayer.canvas);
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio);
      flow.resize(el.clientWidth, el.clientHeight, dpr);
      stationsLayer.resize(el.clientWidth, el.clientHeight, dpr);
      radLayer.resize(el.clientWidth, el.clientHeight, dpr);
      smokeLayer.resize(el.clientWidth, el.clientHeight, dpr);
    };
    resize();
    map.on('resize', resize);
    map.on('move', () => flow.clear());
    map.on('mouseout', () => setHover(null));
    return () => {
      flow.canvas.remove();
      stationsLayer.canvas.remove();
      radLayer.canvas.remove();
      smokeLayer.canvas.remove();
      map.remove();
      mapRef.current = null;
    };
  }, [flow, stationsLayer, radLayer, smokeLayer]);

  // One projection for the wind lines and the station bubbles.
  const view = useMemo<Projection | null>(() => {
    const map = mapRef.current;
    const el = host.current;
    if (!map || !el || !ready) return null;
    return {
      project(lat, lon) {
        const p = map.project([lon, lat]);
        if (p.x < -30 || p.y < -30 || p.x > el.clientWidth + 30 || p.y > el.clientHeight + 30) return null;
        return [p.x, p.y];
      },
      randomPlace() {
        const ll = map.unproject([Math.random() * el.clientWidth, Math.random() * el.clientHeight]);
        return Math.abs(ll.lat) > 84 ? null : [ll.lat, ll.lng];
      },
      pixelsPerDegree() {
        const c = map.getCenter();
        const a = map.project(c);
        const b = map.project([c.lng, Math.min(84, c.lat + 0.5)]);
        return Math.abs(a.y - b.y) * 2;
      },
    };
  }, [ready]);

  useEffect(() => {
    if (!view) return;
    let raf = 0;
    const tick = () => {
      flow.frame(view, 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [flow, view]);

  // ---------- base style ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setLayoutProperty('relief', 'visibility', style === 'relief' ? 'visible' : 'none');
    map.setLayoutProperty('satellite', 'visibility', style === 'satellite' ? 'visible' : 'none');
    // OpenStreetMap: the whole map in the OSM style; over relief or satellite it fades in close up
    // for streets and names.
    map.setPaintProperty('osm', 'raster-opacity', style === 'osm' ? 1 : ['interpolate', ['linear'], ['zoom'], 6.5, 0, 8.5, 0.92]);
    // Invisible there, but still fetched: forty tiles of OpenStreetMap for nothing on every view.
    map.setLayerZoomRange('osm', style === 'osm' ? 0 : 6.4, 24);
    // Under the weather the map steps back to dark grey so the colours carry the picture.
    const dim = weather && layer !== 'radar';
    map.setPaintProperty('osm', 'raster-saturation', dim || style === 'osm' ? -0.85 : 0);
    map.setPaintProperty('osm', 'raster-brightness-max', dim ? 0.42 : style === 'osm' ? 0.55 : 1);
    map.setPaintProperty('osm', 'raster-contrast', dim || style === 'osm' ? 0.15 : 0);
    for (const id of ['relief', 'satellite']) {
      map.setPaintProperty(id, 'raster-saturation', dim ? -0.6 : 0);
      map.setPaintProperty(id, 'raster-brightness-max', dim ? 0.55 : 1);
    }
  }, [style, weather, layer, ready]);

  // ---------- borders, country names, Ukraine's outline and mask ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    let cancelled = false;
    void Promise.all([loadBorders(), loadCountries()]).then(([borders, all]) => {
      if (cancelled || map.getSource('borders')) return;
      map.addSource('borders', { type: 'geojson', data: bordersGeo(borders) });
      const ukraine = all.get('UA');
      if (ukraine) {
        map.addSource('ua-mask', { type: 'geojson', data: maskGeo(ukraine) });
        map.addSource('ua-outline', { type: 'geojson', data: outlineGeo(ukraine) });
        // Dims the world around Ukraine; zoomed out to the world the dimming fades away.
        map.addLayer({
          id: 'ua-mask',
          type: 'fill',
          source: 'ua-mask',
          layout: { visibility: 'none' },
          paint: { 'fill-color': '#04060b', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 2.6, 0, 4.2, 0.58] },
        });
      }
      map.addLayer({ id: 'borders-halo', type: 'line', source: 'borders', filter: ['==', ['get', 'kind'], 'land'], paint: { 'line-color': '#04060b', 'line-width': 4, 'line-opacity': 0.55 } });
      map.addLayer({
        id: 'borders',
        type: 'line',
        source: 'borders',
        filter: ['==', ['get', 'kind'], 'land'],
        paint: { 'line-color': '#f4f6f9', 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.8, 6, 1.6], 'line-opacity': 0.9 },
      });
      map.addLayer({
        id: 'borders-disputed',
        type: 'line',
        source: 'borders',
        filter: ['==', ['get', 'kind'], 'disputed'],
        paint: { 'line-color': '#f4f6f9', 'line-width': 1.1, 'line-opacity': 0.7, 'line-dasharray': [2, 2] },
      });
      if (ukraine) {
        map.addLayer({ id: 'ua-halo', type: 'line', source: 'ua-outline', paint: { 'line-color': '#04060b', 'line-width': 6, 'line-opacity': 0.6 } });
        map.addLayer({ id: 'ua-line', type: 'line', source: 'ua-outline', paint: { 'line-color': '#ffd23f', 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 1.6, 7, 3] } });
      }
      map.addSource('country-names', { type: 'geojson', data: countryNames(lang) });
      map.addLayer({
        id: 'country-names',
        type: 'symbol',
        source: 'country-names',
        maxzoom: 7,
        filter: ['any', ['==', ['get', 'big'], 1], ['>=', ['zoom'], 3.6]],
        layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Bold'], 'text-size': ['case', ['==', ['get', 'big'], 1], 13, 11], 'text-letter-spacing': 0.02 },
        paint: { 'text-color': '#f4f6f9', 'text-halo-color': 'rgba(4,6,11,0.85)', 'text-halo-width': 1.6 },
      });
      setBase(true);
    });
    return () => {
      cancelled = true;
    };
    // The names follow the language in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  useEffect(() => {
    if (!base) return;
    (mapRef.current?.getSource('country-names') as GeoJSONSource | undefined)?.setData(countryNames(lang));
  }, [lang, base]);

  // Ukraine mode: dim the neighbours, and fly there the first time.
  const flewTo = useRef(false);
  const moved = useRef(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const mark = (e: { originalEvent?: Event }) => {
      if (e.originalEvent) moved.current = true;
    };
    map.on('dragstart', mark);
    map.on('zoomstart', mark);
    return () => {
      map.off('dragstart', mark);
      map.off('zoomstart', mark);
    };
  }, [ready]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !base) return;
    if (map.getLayer('ua-mask')) map.setLayoutProperty('ua-mask', 'visibility', uaMode ? 'visible' : 'none');
    if (uaMode && !flewTo.current) {
      flewTo.current = true;
      // Nor a place the person has already dragged or zoomed to.
      if (moved.current) return;
      // Room for the panel on the right; on a phone the panel sits on top, the timeline below.
      const narrow = map.getContainer().clientWidth < 720;
      const padding = narrow ? { top: 190, bottom: 130, left: 16, right: 16 } : { top: 90, bottom: 40, left: 40, right: 320 };
      map.fitBounds(UKRAINE_BOUNDS, { padding, duration: 900 });
    }
  }, [uaMode, base]);

  // ---------- Ukraine layers ----------
  // A layer's data, or null to hide it. Called before the style is ready, the newest call for each
  // layer waits for it (an older one, run later, would undo it: the layer would stay hidden). Only the
  // style must be ready, not its tiles: waiting for "idle" held every layer back until all the
  // imagery had arrived.
  const pendingFor = useRef<MlMap | null>(null);
  const pendingGeo = useRef(new Map<string, { data: GeoJSON.FeatureCollection | null; add: (map: MlMap) => void; source?: Partial<GeoJSONSourceSpecification> }>());
  const setGeo = useCallback(function setGeoLayer(id: string, data: GeoJSON.FeatureCollection | null, add: (map: MlMap) => void, source?: Partial<GeoJSONSourceSpecification>) {
    const map = mapRef.current;
    if (!map) return;
    if (!map.style || !map.style._loaded) {
      pendingGeo.current.set(id, { data, add, source });
      // One wait per map: a map made anew (the page remounted) gets its own.
      if (pendingFor.current !== map) {
        pendingFor.current = map;
        map.once('styledata', () => {
          pendingFor.current = null;
          const all = [...pendingGeo.current];
          pendingGeo.current.clear();
          for (const [k, v] of all) setGeoLayer(k, v.data, v.add, v.source);
        });
      }
      return;
    }
    pendingGeo.current.delete(id);
    if (!data) {
      for (const l of LAYER_IDS(id)) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'none');
      return;
    }
    const src = map.getSource(id) as GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      map.addSource(id, { type: 'geojson', data, ...source });
      add(map);
    }
    for (const l of LAYER_IDS(id)) if (map.getLayer(l)) map.setLayoutProperty(l, 'visibility', 'visible');
  }, []);

  // Regions of the world and Ukraine's raions: fetched once the map comes close, drawn under the
  // borders as thin dashes (regions from zoom 4, raions from zoom 6.3) so they never look like one.
  const [districtsWanted, setDistrictsWanted] = useState(false);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !base || districtsWanted) return;
    const check = () => map.getZoom() >= 4 && setDistrictsWanted(true);
    check();
    map.on('zoomend', check);
    return () => {
      map.off('zoomend', check);
    };
  }, [base, districtsWanted]);
  const districts = useLoaded(loadDistricts, districtsWanted);
  useEffect(() => {
    if (!base || !districts) return;
    const under = (map: MlMap) => (map.getLayer('borders-halo') ? 'borders-halo' : undefined);
    setGeo('admin1', linesGeo(districts.admin1), (map) =>
      map.addLayer(
        { id: 'admin1-line', type: 'line', source: 'admin1', minzoom: 4, paint: { 'line-color': '#c9d6ea', 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 9, 1.4], 'line-dasharray': [3, 2] } },
        under(map),
      ),
    );
    setGeo('raions', linesGeo(districts.raions), (map) =>
      map.addLayer(
        { id: 'raions-line', type: 'line', source: 'raions', minzoom: 6.3, paint: { 'line-color': '#c9d6ea', 'line-opacity': 0.42, 'line-width': ['interpolate', ['linear'], ['zoom'], 6.3, 0.6, 10, 1.1], 'line-dasharray': [1, 2] } },
        under(map),
      ),
    );
  }, [base, districts, setGeo]);

  // Front line (DeepState), newest version.
  useEffect(() => {
    if (!base) return;
    if (!uaMode || !ua.front || occOpen) return setGeo('front', null, () => undefined);
    let cancelled = false;
    void loadFrontHistory()
      .then((list) => dailyVersions(list).at(-1))
      .then((v) => (v ? loadFront(v.id) : null))
      .then((areas) => {
        if (cancelled || !areas) return;
        setGeo('front', frontGeo(areas), (map) => {
          map.addLayer(
            {
              id: 'front-fill',
              type: 'fill',
              source: 'front',
              paint: { 'fill-color': ['match', ['get', 'kind'], 'occupied', '#d9483b', 'liberated', '#3d8bfd', '#9b8f86'], 'fill-opacity': ['match', ['get', 'kind'], 'occupied', 0.4, 0.16] },
            },
            'borders-halo',
          );
          map.addLayer(
            { id: 'front-line', type: 'line', source: 'front', paint: { 'line-color': ['match', ['get', 'kind'], 'occupied', '#d9483b', 'liberated', '#3d8bfd', '#9b8f86'], 'line-width': 1.2, 'line-opacity': 0.8 } },
            'borders-halo',
          );
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [base, uaMode, ua.front, occOpen, setGeo]);

  // ---------- occupation timeline ----------
  useEffect(() => {
    if (!occOpen || occ.history) return;
    let cancelled = false;
    loadOccHistory()
      .then((history) => !cancelled && setOcc({ status: 'ready', history }))
      .catch(() => !cancelled && setOcc({ status: 'error', history: null }));
    return () => {
      cancelled = true;
    };
  }, [occOpen, occ.history]);
  // Web Mercator: the map stretches a canvas source linearly between its corners in Mercator.
  const occPainter = useMemo(() => (occ.history ? new OccPainter(occ.history, occ.history.box, 1400, 'mercator') : null), [occ.history]);
  const occShown = occOpen && uaMode && !!occPainter;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !base) return;
    if (!occShown || !occPainter) {
      if (map.getLayer('occ')) map.setLayoutProperty('occ', 'visibility', 'none');
      return;
    }
    const { w, s, e, n } = occPainter.box;
    if (!map.getSource('occ')) {
      map.addSource('occ', { type: 'canvas', canvas: occPainter.canvas, coordinates: [[w, n], [e, n], [e, s], [w, s]], animate: false });
      map.addLayer({ id: 'occ', type: 'raster', source: 'occ', paint: { 'raster-opacity': 1, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, 'borders-halo');
    }
    map.setLayoutProperty('occ', 'visibility', 'visible');
  }, [occShown, occPainter, base]);
  const onOccPos = useCallback(
    (pos: number) => {
      const map = mapRef.current;
      if (!map || !occPainter) return;
      occPainter.paint(pos);
      // A paused canvas source uploads its pixels only while "playing": play for one frame.
      const src = map.getSource('occ') as CanvasSource | undefined;
      if (src) {
        src.play();
        map.once('render', () => src.pause());
        map.triggerRepaint();
      }
      const k = Math.floor(pos);
      window.setTimeout(() => {
        occPainter.warm(k + 1);
        occPainter.warm(k + 2);
      }, 0);
    },
    [occPainter],
  );

  // Official list of occupied communities.
  useEffect(() => {
    if (!base) return;
    if (!uaMode || !ua.war) return setGeo('war', null, () => undefined);
    let cancelled = false;
    void loadWar()
      .then((d) => {
        if (cancelled) return;
        setGeo('war', warGeo(d), (map) => {
          map.addLayer(
            { id: 'war-fill', type: 'fill', source: 'war', paint: { 'fill-color': ['match', ['get', 'kind'], 'occupied', '#e0533f', 'partly', '#f39a3e', '#f3c63e'], 'fill-opacity': 0.42 } },
            'borders-halo',
          );
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [base, uaMode, ua.war, setGeo]);

  // Strikes with fires the satellites saw (the war's fire stories), each with its smoke scene.
  const warStories = useLoaded(() => loadStories().then((d) => d.stories.filter((s) => WAR_STORIES.includes(s.id)).sort((a, b) => b.start.localeCompare(a.start))), uaMode);
  useEffect(() => {
    if (!base) return;
    if (!uaMode || !ua.strikes || !warStories) return setGeo('strikes', null, () => undefined);
    setGeo('strikes', strikesGeo(warStories, lang), (map) => {
      // A flame under its smoke: a strike that set something burning (its smoke can be played).
      addBadgeImage(map, 'strike-fire', 'smoke', STRIKE_FIRE_COLOR);
      map.addLayer({
        id: 'strikes-dot',
        type: 'symbol',
        source: 'strikes',
        layout: {
          'icon-image': 'strike-fire',
          'icon-size': ['interpolate', ['linear'], ['zoom'], 4, 0.85, 9, 1.1],
          'icon-allow-overlap': true,
          'text-field': ['get', 'label'],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11.5,
          'text-anchor': 'left',
          'text-offset': [1.5, 0],
          'text-optional': true,
        },
        paint: { 'text-color': '#ffd2c8', 'text-halo-color': '#0b0e14', 'text-halo-width': 1.6 },
      });
    });
  }, [base, uaMode, ua.strikes, warStories, lang, setGeo]);

  // Russian refineries struck by Ukraine: a badge on each, a card with every strike and its sources.
  const refineries = useLoaded(loadAllRefineries, uaMode && ua.refineries);
  const plants = useMemo(() => (refineries ? [...refineries.ru.refineries, ...(refineries.ua?.refineries ?? [])] : []), [refineries]);
  const [refCard, setRefCard] = useState<string | null>(null);
  useEffect(() => {
    if (!base) return;
    if (!uaMode || !ua.refineries || !refineries) return setGeo('refineries', null, () => undefined);
    setGeo('refineries', refineriesGeo(plants, lang), (map) => {
      addBadgeImage(map, 'refinery', 'refinery', REFINERY_COLOR, '#ff5a3c');
      addBadgeImage(map, 'refinery-ua', 'refinery', REFINERY_UA_COLOR, '#ff5a3c');
      map.addLayer({
        id: 'refineries-icon',
        type: 'symbol',
        source: 'refineries',
        layout: {
          'icon-image': ['case', ['==', ['get', 'country'], 'UA'], 'refinery-ua', 'refinery'],
          'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.8, 8, 1.15],
          'icon-allow-overlap': true,
          'text-field': ['step', ['zoom'], '', 5.5, ['get', 'name']],
          'text-font': ['Noto Sans Bold'],
          'text-size': 11.5,
          'text-anchor': 'left',
          'text-offset': [1.4, 0],
          'text-optional': true,
          'symbol-sort-key': ['-', 0, ['get', 'n']],
        },
        paint: { 'text-color': '#e4e9f2', 'text-halo-color': '#0b0e14', 'text-halo-width': 1.6 },
      });
    });
  }, [base, uaMode, ua.refineries, refineries, plants, lang, setGeo]);

  // Russian strikes on Ukraine and the crimes of the occupation: a badge of its kind on each.
  // Also for the occupation timeline, which lists the events of each week.
  const warEvents = useLoaded(loadWarEvents, uaMode && (ua.attacks || occOpen));
  const [warCard, setWarCard] = useState<string | null>(null);
  useEffect(() => {
    if (!base) return;
    if (!uaMode || !ua.attacks || !warEvents) return setGeo('attacks', null, () => undefined);
    const list = warEvents.events;
    const kinds = Object.keys(WAR_KINDS) as WarKind[];
    const colors = kinds.map((k) => WAR_KINDS[k].color);
    setGeo(
      'attacks',
      attacksGeo(list, (i) => warTitle(list[i], lang, (d) => studio.war.wave(whenText({ from: d }, lang)))),
      (map) => {
        for (const k of kinds) addBadgeImage(map, `war-${k}`, WAR_KINDS[k].icon, WAR_KINDS[k].color);
        // A group's ring: drawn when the map first asks for it, one image a mix of kinds.
        map.on('styleimagemissing', (e: { id: string }) => {
          const m = /^war-group-(\d+)-(\d+)-(\d+)$/.exec(e.id);
          if (m) addClusterImage(map, e.id, [Number(m[1]), Number(m[2]), Number(m[3])], colors);
        });
        // Far out, events close together become one ring with their number; closer, each its badge.
        map.addLayer({
          id: 'attacks-cluster',
          type: 'symbol',
          source: 'attacks',
          filter: ['has', 'point_count'],
          layout: {
            'icon-image': ['concat', 'war-group-', ['to-string', ['get', 'mass']], '-', ['to-string', ['get', 'strike']], '-', ['to-string', ['get', 'crime']]],
            'icon-size': ['interpolate', ['linear'], ['get', 'point_count'], 2, 0.78, 10, 0.95, 40, 1.15],
            'icon-allow-overlap': true,
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': ['Noto Sans Bold'],
            'text-size': ['interpolate', ['linear'], ['get', 'point_count'], 2, 12, 40, 14],
            'text-allow-overlap': true,
          },
          paint: { 'text-color': '#ffffff' },
        });
        map.addLayer({
          id: 'attacks-icon',
          type: 'symbol',
          source: 'attacks',
          filter: ['!', ['has', 'point_count']],
          layout: {
            'icon-image': ['concat', 'war-', ['get', 'kind']],
            // A massive attack's badge is the biggest.
            'icon-size': ['interpolate', ['linear'], ['zoom'], 4, ['case', ['==', ['get', 'kind'], 'mass'], 0.95, 0.82], 9, ['case', ['==', ['get', 'kind'], 'mass'], 1.2, 1.05]],
            'icon-allow-overlap': true,
            'symbol-sort-key': ['get', 'order'],
            'text-field': ['step', ['zoom'], '', 7, ['get', 'title']],
            'text-font': ['Noto Sans Bold'],
            'text-size': 11,
            'text-anchor': 'left',
            'text-offset': [1.4, 0],
            'text-optional': true,
            'text-max-width': 14,
          },
          paint: { 'text-color': '#ffe1e6', 'text-halo-color': '#0b0e14', 'text-halo-width': 1.6 },
        });
      },
      {
        cluster: true,
        clusterRadius: 38,
        clusterMaxZoom: 7,
        clusterProperties: Object.fromEntries(kinds.map((k) => [k, ['+', ['case', ['==', ['get', 'kind'], k], 1, 0]]])),
      },
    );
  }, [base, uaMode, ua.attacks, warEvents, lang, setGeo, studio.war]);

  // The air station card open (its station and where it shows).
  const [airCard, setAirCard] = useState<{ i: number; x: number; y: number; pinned: boolean } | null>(null);
  // Fires of the last 48 hours (also used by the station cards): 1–2 MB, so loaded only when the
  // fires layer is on or a station card asks for them.
  const [fires, setFires] = useState<LiveFires | null>(null);
  const firesWanted = uaMode && (ua.fires || airCard !== null);
  useEffect(() => {
    if (!manifest?.fires || !firesWanted || fires) return;
    let cancelled = false;
    void loadFires(manifest)
      .then((f) => !cancelled && setFires(f))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [manifest, firesWanted, fires]);
  useEffect(() => {
    if (!base) return;
    // A smoke scene is about its own days: the fires of now step aside.
    if (!uaMode || !ua.fires || !fires || scene) return setGeo('fires', null, () => undefined);
    setGeo('fires', firesGeo(fires, manifest?.built ?? new Date().toISOString()), (map) => {
      addFlameImages(map);
      // Far out: glowing dots sized by the fire's power; close up: flames, newest brightest.
      map.addLayer({
        id: 'fires-dot',
        type: 'circle',
        source: 'fires',
        maxzoom: 5.5,
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['interpolate', ['linear'], ['get', 'frp'], 0, 1.5, 100, 3], 7.5, ['interpolate', ['linear'], ['get', 'frp'], 0, 3.6, 100, 7]],
          'circle-color': ['interpolate', ['linear'], ['get', 'age'], 0, '#fff3b0', 6, '#ff9f1a', 24, '#ff5a1a', 48, '#b3261e'],
          'circle-opacity': ['interpolate', ['linear'], ['get', 'age'], 0, 1, 48, 0.7],
          'circle-stroke-color': 'rgba(4,6,11,0.65)',
          'circle-stroke-width': 0.7,
          'circle-blur': 0.15,
        },
      });
      map.addLayer({
        id: 'fires-icon',
        type: 'symbol',
        source: 'fires',
        minzoom: 5.5,
        layout: {
          'icon-image': ['step', ['get', 'age'], 'flame-0', 6, 'flame-1', 24, 'flame-2'],
          // Small flames over a region, full ones close up; the strongest fires the biggest.
          'icon-size': ['interpolate', ['linear'], ['zoom'], 5.5, ['interpolate', ['linear'], ['get', 'frp'], 0, 0.45, 30, 0.6, 300, 0.85], 8, ['interpolate', ['linear'], ['get', 'frp'], 0, 0.75, 30, 0.95, 300, 1.3]],
          'icon-anchor': 'bottom',
          'icon-allow-overlap': true,
          'symbol-sort-key': ['get', 'frp'],
        },
      });
    });
  }, [base, uaMode, ua.fires, fires, setGeo, manifest?.built, scene]);

  // ---------- cities ----------
  const placesText = usePlacesText();
  const smokeText = useSmokeText();
  const navigate = useNavigate();
  const cityList = useLoaded(loadCities);
  const [citiesOn, setCitiesOn] = useState(false);
  const [cityCard, setCityCard] = useState<CityPlace | null>(null);
  useEffect(() => {
    if (!base) return;
    if (!citiesOn || !cityList) return setGeo('cities', null, () => undefined);
    setGeo('cities', citiesGeo(cityList, lang), (map) => {
      // Big cities from far out, smaller ones as you come closer.
      const shown = ['interpolate', ['linear'], ['zoom'], 2, ['case', ['>=', ['get', 'pop'], 2e6], 1, 0], 3.5, ['case', ['>=', ['get', 'pop'], 7e5], 1, 0], 5, ['case', ['>=', ['get', 'pop'], 2.5e5], 1, 0], 6.5, 1] as unknown as number;
      map.addLayer({
        id: 'cities-dot',
        type: 'circle',
        source: 'cities',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, ['case', ['>=', ['get', 'pop'], 1e6], 4, 2.5], 8, ['case', ['>=', ['get', 'pop'], 1e6], 7, ['>=', ['get', 'pop'], 3e5], 5.5, 4]],
          'circle-color': '#ffd9a8',
          'circle-stroke-color': '#0b0e14',
          'circle-stroke-width': 1.5,
          'circle-opacity': shown,
          'circle-stroke-opacity': shown,
        },
      });
      map.addLayer({
        id: 'cities-label',
        type: 'symbol',
        source: 'cities',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Bold'],
          'text-size': ['case', ['>=', ['get', 'pop'], 1e6], 13, 11.5],
          'text-anchor': 'top',
          'text-offset': [0, 0.7],
          'symbol-sort-key': ['-', 0, ['get', 'pop']],
        },
        paint: { 'text-color': '#fff1dc', 'text-halo-color': '#0b0e14', 'text-halo-width': 1.6, 'text-opacity': shown },
      });
    });
  }, [base, citiesOn, cityList, lang, setGeo]);
  const onFound = (p: Found) => {
    const map = mapRef.current;
    if (!map) return;
    // The first flight to Ukraine must not undo a search made before the borders arrived.
    flewTo.current = true;
    if (p.kind === 'country') {
      map.flyTo({ center: [p.lon, p.lat], zoom: p.big ? 3.6 : 5.4, duration: 1200 });
      return;
    }
    map.flyTo({ center: [p.lon, p.lat], zoom: 9.5, duration: 1400 });
    setCityCard(p.city ? cityPlace(p.city) : { name: p.name, lat: p.lat, lon: p.lon, code: p.code });
  };

  // ---------- one fire: its card, and where its smoke will go ----------
  const [fireCard, setFireCard] = useState<{ i: number; x: number; y: number } | null>(null);
  const fireAt = useCallback(
    (i: number): FireInfo | null => {
      if (!fires || i < 0 || i >= fires.count) return null;
      const since = manifest ? Math.max(0, (Date.now() - Date.parse(manifest.built)) / 3600_000) : 0;
      const ageH = fires.ageMin[i] / 60 + since;
      return { lat: fires.lat[i], lon: fires.lon[i], ageH, seen: Date.now() - ageH * 3600_000, frp: fires.frp[i], night: (fires.flags[i] & 1) === 1, high: (fires.flags[i] & 2) === 2 };
    },
    [fires, manifest],
  );
  const [fireWar, setFireWar] = useState<{ i: number; status: 'occupied' | 'partly' | 'combat' | null } | null>(null);
  useEffect(() => {
    const f = fireCard ? fireAt(fireCard.i) : null;
    if (!f || !fireCard || f.lat < 44 || f.lat > 52.5 || f.lon < 22 || f.lon > 40.3) return;
    let cancelled = false;
    void loadWar()
      .then((d) => !cancelled && setFireWar({ i: fireCard.i, status: warStatusAt(d, f.lat, f.lon) }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [fireCard, fireAt]);
  const [smokeFire, setSmokeFire] = useState<{ i: number; status: 'loading' | 'ready' | 'error'; towns: { name: string; h: number }[] } | null>(null);
  const stopSmoke = useCallback(() => {
    smoke.close();
    setSmokeFire(null);
  }, [smoke]);
  const startSmoke = useCallback(
    (i: number) => {
      const f = fireAt(i);
      if (!f || !manifest?.weather || !fires) return;
      smoke.close();
      setSmokeFire({ i, status: 'loading', towns: [] });
      // The fire and its neighbours within 8 km burn together.
      const sources: SmokeSource[] = [];
      for (let k = 0; k < fires.count && sources.length < 40; k++) {
        if (Math.abs(fires.lat[k] - f.lat) > 0.08 || Math.abs(fires.lon[k] - f.lon) > 0.12) continue;
        sources.push({ lat: fires.lat[k], lon: fires.lon[k], t0: 0, t1: 16, power: Math.max(2, fires.frp[k]) });
      }
      const map = mapRef.current;
      if (map && map.getZoom() < 7.5) map.easeTo({ center: [f.lon, f.lat], zoom: 7.5, duration: 900 });
      setFireCard(null);
      // A small fire's smoke thins out within hours; a big one's travels for a day.
      const total = sources.reduce((a, x) => a + x.power, 0);
      const life = Math.max(3, Math.min(24, 2 + 3 * Math.log2(1 + total / 5)));
      void forecastWind(manifest, 24)
        .then((wind) => {
          const sim = new SmokeSim(sources, wind, { life, diffusion: 1500 });
          const near = (cityList ?? []).filter((c) => Math.abs(c.lat - f.lat) < 4 && Math.abs(c.lon - f.lon) < 6);
          const towns = townsInPlume(sim, near, 24)
            .slice(0, 6)
            .map((x) => ({ name: x.town[lang], h: Math.max(1, Math.round(x.hours)) }));
          smokeLayer.set(sim, wind, boxAround(f.lat, f.lon, 45));
          smokeLayer.setTowns([]);
          smokeTarget.current.show(smokeLayer, f);
          setSmokeFire((s) => (s && s.i === i ? { ...s, status: 'ready', towns } : s));
        })
        .catch(() => setSmokeFire((s) => (s && s.i === i ? { ...s, status: 'error' } : s)));
    },
    [fireAt, manifest, fires, cityList, lang, smokeLayer, smokeTarget, smoke],
  );
  // The smoke drifts over the next day again and again, about 8 seconds a day.
  const [smokeHour, setSmokeHour] = useState(0);
  const liveSmoke = smokeFire?.status === 'ready';
  const sceneSmoke = smoke.state?.status === 'ready';
  useEffect(() => {
    if ((!liveSmoke && !sceneSmoke) || !view) return;
    let raf = 0;
    const t0 = performance.now();
    let last = -1;
    const tick = (now: number) => {
      // The live smoke runs its own day again and again; a scene's clock is its player's.
      if (liveSmoke) smokeLayer.setTime((((now - t0) / 1000) * 3) % 24);
      smokeLayer.draw(view, now);
      const h = Math.floor(smokeLayer.time);
      if (h !== last) {
        last = h;
        setSmokeHour(h);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [liveSmoke, sceneSmoke, view, smokeLayer]);
  // Hide a live fire's smoke and its card when the fires layer goes. A strike's smoke scene has
  // nothing to do with that layer (which is off at first), so it stays.
  useEffect(() => {
    if (!uaMode || !ua.fires) {
      setFireCard(null);
      if (smokeFire) stopSmoke();
    }
    // Only when the layer or the mode changes, not on every new close function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uaMode, ua.fires]);
  // A strike's smoke scene: the live smoke and the fire card make room for it.
  const openStrike = useCallback(
    (story: FireStory) => {
      setSmokeFire(null);
      setFireCard(null);
      setCityCard(null);
      smoke.openStory(story, cityList ?? [], lang);
    },
    [smoke, cityList, lang],
  );
  // What the map's click handler needs, kept current without binding the handler again.
  /** Closes every card but the kind about to open. */
  const onlyCard = (keep: 'city' | 'fire' | 'ref' | 'war') => {
    if (keep !== 'city') setCityCard(null);
    if (keep !== 'fire') setFireCard(null);
    if (keep !== 'ref') setRefCard(null);
    if (keep !== 'war') setWarCard(null);
    setAirCard(null);
    setRadCard(null);
  };
  const pickRef = useRef<{ cityList: WorldCity[] | null; warStories: FireStory[] | null; onCity: (c: WorldCity) => void; onFire: (i: number, x: number, y: number) => void; onStrike: (s: FireStory) => void; onRefinery: (id: string) => void; onWar: (id: string) => void }>({
    cityList,
    warStories,
    // One card at a time: the one clicked replaces any other that is open.
    onCity: (c) => {
      onlyCard('city');
      setCityCard(cityPlace(c));
    },
    onFire: (i, x, y) => {
      onlyCard('fire');
      setFireCard({ i, x, y });
    },
    onStrike: () => undefined,
    onRefinery: (id) => {
      onlyCard('ref');
      setRefCard(id);
    },
    onWar: (id) => {
      onlyCard('war');
      setWarCard(id);
    },
  });
  useEffect(() => {
    pickRef.current.cityList = cityList;
    pickRef.current.warStories = warStories;
    pickRef.current.onStrike = openStrike;
  }, [cityList, warStories, openStrike]);

  // Background radiation at fixed stations (SaveEcoBot): a tag with the dose rate at each one.
  const [radiation, setRadiation] = useState<RadStation[]>([]);
  useEffect(() => {
    if (!uaMode || !ua.radiation) return;
    let cancelled = false;
    const load = () =>
      loadRadiation()
        .then((list) => !cancelled && setRadiation(list))
        .catch(() => undefined);
    void load();
    const id = window.setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [uaMode, ua.radiation]);
  const radIndex = useMemo(() => (radiation.length ? new PointIndex(radiation.map((x) => x.lat), radiation.map((x) => x.lon)) : null), [radiation]);
  const radData = useMemo<Stations | null>(
    () =>
      uaMode && ua.radiation && radiation.length && !scene
        ? {
            key: `rad|${radiation.length}`,
            lat: radiation.map((x) => x.lat),
            lon: radiation.map((x) => x.lon),
            value: radiation.map((x) => x.usv),
            label: radiation.map((x) => radLabel(x.usv, lang)),
            color: radiation.map((x) => RAD_COLORS[radBand(x.usv)]),
            old: radiation.map((x) => (isOldRad(x) ? 1 : 0)),
          }
        : null,
    [uaMode, ua.radiation, radiation, lang, scene],
  );
  useEffect(() => {
    radLayer.set(radData);
    radLayer.canvas.hidden = !radData;
    const map = mapRef.current;
    if (!map || !view || !radData) return;
    radLayer.draw(view);
    const raf = requestAnimationFrame(() => radLayer.draw(view));
    // While the map moves the tags keep their places; they are placed afresh once it stops.
    const redraw = () => radLayer.draw(view, true);
    const settle = () => radLayer.draw(view);
    map.on('move', redraw);
    map.on('moveend', settle);
    return () => {
      cancelAnimationFrame(raf);
      map.off('move', redraw);
      map.off('moveend', settle);
    };
  }, [radData, radLayer, view]);
  const [radCard, setRadCard] = useState<{ i: number; x: number; y: number; pinned: boolean } | null>(null);

  // Air quality: SaveEcoBot (Ukraine) and Sensor.Community (everywhere), the AQI in each bubble.
  const [seb, setSeb] = useState<AqiStation[]>([]);
  const [world, setWorld] = useState<{ built: string; p: AirPoint[] } | null>(null);
  useEffect(() => {
    if (!uaMode || !ua.aqi) return;
    let cancelled = false;
    void loadAqi()
      .then((s) => !cancelled && setSeb(s))
      .catch(() => undefined);
    if (manifest?.air && !WAQI_TOKEN)
      void loadAir(manifest)
        .then((d) => !cancelled && setWorld(d))
        .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [uaMode, ua.aqi, manifest]);
  const waqi = useWaqi(uaMode && ua.aqi);
  const air = useMemo<AirStation[]>(() => mergeAir(seb, world, waqi.stations), [waqi.stations, seb, world]);
  const stationData = useMemo<Stations | null>(
    () =>
      uaMode && ua.aqi && air.length && !scene
        ? { key: `air|${air.length}`, lat: air.map((x) => x.lat), lon: air.map((x) => x.lon), value: air.map((x) => x.aqi), color: air.map((x) => AQI_COLORS[aqiBand(x.aqi)]), old: air.map((x) => (isOld(x) ? 1 : 0)) }
        : null,
    [uaMode, ua.aqi, air, scene],
  );
  useEffect(() => {
    stationsLayer.set(stationData);
    stationsLayer.canvas.hidden = !stationData;
    const map = mapRef.current;
    // The radiation tags step aside for the bubbles: they are placed again after every bubble draw.
    const tags = (keep = false) => view && radLayer.active && radLayer.draw(view, keep);
    if (!map || !view || !stationData) {
      tags();
      return;
    }
    // While the map moves the bubbles keep their places; they are placed afresh once it stops.
    const redraw = (keep = false) => {
      stationsLayer.draw(view, keep);
      tags(keep);
    };
    const moving = () => redraw(true);
    const settle = () => redraw();
    redraw();
    // Once more on the next frame, when the map has settled after a change of size or data.
    const raf = requestAnimationFrame(settle);
    map.on('move', moving);
    map.on('moveend', settle);
    return () => {
      cancelAnimationFrame(raf);
      map.off('move', moving);
      map.off('moveend', settle);
    };
  }, [stationData, stationsLayer, radLayer, view]);

  // ---------- pointer ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !view) return;
    // An air bubble wins over a radiation tag under it.
    const move = (e: maplibregl.MapMouseEvent) => {
      const i = stationsLayer.active ? stationsLayer.hit(e.point.x, e.point.y) : -1;
      const r = i < 0 && radLayer.active ? radLayer.hit(e.point.x, e.point.y) : -1;
      if (i !== stationsLayer.hovered) {
        stationsLayer.hovered = i;
        stationsLayer.draw(view);
      }
      if (r !== radLayer.hovered) {
        radLayer.hovered = r;
        radLayer.draw(view);
      }
      const over = i < 0 && r < 0 && !!pickAt(map, e.point);
      map.getCanvas().style.cursor = i >= 0 || r >= 0 || over ? 'pointer' : '';
      setAirCard((c) => (c?.pinned ? c : i >= 0 ? { i, x: e.point.x, y: e.point.y, pinned: false } : null));
      setRadCard((c) => (c?.pinned ? c : r >= 0 ? { i: r, x: e.point.x, y: e.point.y, pinned: false } : null));
      setHover({ x: e.point.x, y: e.point.y, lat: e.lngLat.lat, lon: e.lngLat.wrap().lng });
    };
    const click = (e: maplibregl.MapMouseEvent) => {
      const i = stationsLayer.active ? stationsLayer.hit(e.point.x, e.point.y) : -1;
      if (i >= 0) {
        setRadCard(null);
        setAirCard({ i, x: e.point.x, y: e.point.y, pinned: true });
        return;
      }
      const r = radLayer.active ? radLayer.hit(e.point.x, e.point.y) : -1;
      if (r >= 0) {
        setAirCard(null);
        setRadCard({ i: r, x: e.point.x, y: e.point.y, pinned: true });
        return;
      }
      const hit = pickAt(map, e.point);
      if (hit?.layer.id === 'refineries-icon') return pickRef.current.onRefinery(String(hit.properties?.id));
      if (hit?.layer.id === 'attacks-icon') return pickRef.current.onWar(String(hit.properties?.id));
      if (hit?.layer.id === 'attacks-cluster' && hit.geometry.type === 'Point') {
        const at = hit.geometry.coordinates as [number, number];
        void (map.getSource('attacks') as GeoJSONSource)
          .getClusterExpansionZoom(Number(hit.properties?.cluster_id))
          .then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 9), duration: 600 }))
          .catch(() => undefined);
        return;
      }
      if (hit?.layer.id === 'strikes-dot') {
        const story = pickRef.current.warStories?.find((s) => s.id === hit.properties?.id);
        if (story) pickRef.current.onStrike(story);
        return;
      }
      if (hit?.layer.id.startsWith('fires')) return pickRef.current.onFire(Number(hit.properties?.i), e.point.x, e.point.y);
      const list = pickRef.current.cityList;
      if (hit?.layer.id === 'cities-dot' && list) return pickRef.current.onCity(list[Number(hit.properties?.id)]);
      setPoint({ lat: e.lngLat.lat, lon: e.lngLat.wrap().lng });
    };
    map.on('mousemove', move);
    map.on('click', click);
    return () => {
      map.off('mousemove', move);
      map.off('click', click);
    };
  }, [view, stationsLayer, radLayer]);

  // ---------- forecast frames ----------
  const run = manifest?.weather?.run;
  useEffect(() => {
    if (manifest?.weather) setIndex(nearestFrame(manifest));
  }, [run, manifest]);
  // The frame is needed for the weather, and for the wind and rain on the station cards.
  const wantFrame = weather || (uaMode && ua.aqi);
  useEffect(() => {
    if (!manifest?.weather || index === null || !wantFrame) return;
    let cancelled = false;
    loadFrame(manifest, index)
      .then((f) => !cancelled && setFrame(f))
      .catch(() => undefined);
    if (index + 1 < frames.length) void loadFrame(manifest, index + 1).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [manifest, index, frames.length, wantFrame]);
  // The air quality forecast: its own 3-hour steps. The weather frame follows its time, so the
  // wind lines and the station cards stay those of the same moment.
  const [airq, setAirq] = useState<GridFrame[] | null>(null);
  const [airIndex, setAirIndex] = useState<number | null>(null);
  const airBuilt = manifest?.airq?.built;
  useEffect(() => {
    if (!manifest?.airq || !isAir || !weather) return;
    let cancelled = false;
    void loadAirq(manifest)
      .then((list) => {
        if (cancelled) return;
        setAirq(list);
        const at = Date.now();
        let best = 0;
        list.forEach((f, i) => Math.abs(f.time.getTime() - at) < Math.abs(list[best].time.getTime() - at) && (best = i));
        setAirIndex((i) => (i !== null && i < list.length ? i : best));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // The frames change only with a new forecast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [airBuilt, isAir, weather]);
  const airFrame = isAir && airq && airIndex !== null ? (airq[airIndex] ?? null) : null;
  useEffect(() => {
    if (airFrame && manifest?.weather) setIndex(nearestFrame(manifest, airFrame.time.getTime()));
  }, [airFrame, manifest]);
  useEffect(() => {
    if (!playing || !isAir || !airq?.length) return;
    const id = window.setInterval(() => setAirIndex((i) => (i === null || i + 1 >= airq.length ? 0 : i + 1)), STEP_MS);
    return () => window.clearInterval(id);
  }, [playing, isAir, airq]);

  // Playback: a clock runs through the forecast smoothly, one 3-hour step every STEP_MS. The wind
  // lines blend between the two frames around the clock, so they never jump; the colour field
  // cross-fades at each step from a picture painted while the previous step was showing.
  const STEP_MS = 2000;
  const FIELD_PX = 640;
  const blend = useRef<{ a: WeatherFrame | null; b: WeatherFrame | null; f: number }>({ a: null, b: null, f: 0 });
  useEffect(() => {
    blend.current = { a: frame, b: null, f: 0 };
  }, [frame]);
  useEffect(() => {
    if (!playing || !manifest?.weather || index === null || layer === 'radar' || isAir || !frames.length) return;
    let raf = 0;
    let cancelled = false;
    let clock = index;
    let last = performance.now();
    let shown = index;
    let next: WeatherFrame | null = null;
    const want = (i: number) => (i + 1 >= frames.length ? 0 : i + 1);
    void loadFrame(manifest, want(index)).then((f) => (next = f));
    const tick = (now: number) => {
      if (cancelled) return;
      // Wait for the next frame before moving past the current one.
      const dt = Math.min(100, now - last);
      last = now;
      if (next) clock += dt / STEP_MS;
      const i = Math.floor(clock);
      if (i !== shown) {
        const reached: WeatherFrame | null = next;
        shown = i >= frames.length ? 0 : i;
        if (i >= frames.length) clock = 0;
        next = null;
        // The frame just reached becomes the base at once, so the wind does not step back.
        if (reached) blend.current = { a: reached, b: null, f: 0 };
        setIndex(shown);
        void loadFrame(manifest, want(shown)).then((f) => (next = f));
      }
      blend.current = { a: blend.current.a, b: next, f: clock - Math.floor(clock) };
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      blend.current = { ...blend.current, b: null, f: 0 };
    };
    // The clock starts from the frame shown when playback begins; index changes come from the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, manifest, frames.length, layer, isAir]);

  // Painted fields, kept for replays. They are painted in a worker (fieldPainter.ts), so the map
  // keeps moving while a frame is drawn. The weather is a 1° grid, so 640 pixels across the world
  // already hold every detail; the map smooths it on the GPU.
  const painted = useRef(new Map<string, Promise<ImageBitmap | HTMLCanvasElement>>());
  const paint = useCallback((f: GridFrame, kind: FieldKind, view: FieldView): Promise<ImageBitmap | HTMLCanvasElement> => {
    const key = `${kind}|${f.time.toISOString()}|${view.width}x${view.height}|${view.west},${view.north}`;
    const cache = painted.current;
    let p = cache.get(key);
    if (p) {
      // Most recently used last, so the oldest goes first.
      cache.delete(key);
      cache.set(key, p);
      return p;
    }
    p = paintFieldAsync(f, kind, view);
    cache.set(key, p);
    if (cache.size > 28) {
      const oldest = cache.keys().next().value as string;
      void cache.get(oldest)?.then((pic) => 'close' in pic && pic.close());
      cache.delete(oldest);
    }
    return p;
  }, []);

  // The colour field, under Ukraine's mask so the dimming still reads: two layers cross-fade.
  // They are canvas sources, which keep one texture each and only refresh its pixels; an image
  // source builds a new texture for every picture and stalls the map for about a second. The
  // weather covers the world, the air forecast its own box: the sources move to the box shown.
  const front = useRef(0);
  const fieldCanvases = useRef<HTMLCanvasElement[] | null>(null);
  const placed = useRef('');
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const ids = ['field-0', 'field-1'];
    const shown = isAir ? airFrame : frame;
    if (!weather || layer === 'radar' || !shown || (isAir && !manifest?.airq)) {
      for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
      return;
    }
    const { view, coords } = isAir ? airView(manifest!) : { view: worldView('mercator', FIELD_PX), coords: WORLD };
    let cancelled = false;
    void paint(shown, layer, view).then((pic) => {
      if (cancelled || !mapRef.current) return;
      const canvases = (fieldCanvases.current ??= ids.map(() => document.createElement('canvas')));
      const where = coords.flat().join(',');
      const moved = placed.current !== where;
      for (const [i, id] of ids.entries()) {
        const c = canvases[i];
        if (c.width !== view.width || c.height !== view.height) {
          c.width = view.width;
          c.height = view.height;
        }
        const src = map.getSource(id) as CanvasSource | undefined;
        if (!src) {
          map.addSource(id, { type: 'canvas', canvas: c, coordinates: coords, animate: false });
          map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-resampling': 'linear' } }, map.getLayer('ua-mask') ? 'ua-mask' : undefined);
        } else if (moved) {
          // A picture of the other box must not flash in the new place: clear and hide both first.
          c.getContext('2d')!.clearRect(0, 0, c.width, c.height);
          map.setPaintProperty(id, 'raster-opacity-transition', { duration: 0, delay: 0 });
          map.setPaintProperty(id, 'raster-opacity', 0);
          src.setCoordinates(coords);
        }
      }
      placed.current = where;
      const next = 1 - front.current;
      const ctx = canvases[next].getContext('2d')!;
      ctx.clearRect(0, 0, view.width, view.height);
      ctx.drawImage(pic, 0, 0);
      // A paused canvas source uploads its pixels only while "playing": play for one frame.
      for (const id of moved ? ids : [ids[next]]) {
        const src = map.getSource(id) as CanvasSource | undefined;
        if (src) {
          src.play();
          map.once('render', () => src.pause());
        }
      }
      const fade = playing ? Math.round(STEP_MS * 0.6) : 250;
      for (const id of ids) {
        map.setLayoutProperty(id, 'visibility', 'visible');
        map.setPaintProperty(id, 'raster-opacity-transition', { duration: fade, delay: 0 });
      }
      map.setPaintProperty(ids[next], 'raster-opacity', isAir ? 0.78 : 0.82);
      map.setPaintProperty(ids[front.current], 'raster-opacity', 0);
      front.current = next;
    });
    // Paint the next step while this one shows, so the next cross-fade is ready in time.
    if (playing && isAir && airq && airIndex !== null) void paint(airq[(airIndex + 1) % airq.length], layer, view);
    else if (playing && !isAir && manifest?.weather && index !== null) {
      const ni = index + 1 >= frames.length ? 0 : index + 1;
      void loadFrame(manifest, ni).then((f) => {
        if (!cancelled) void paint(f, layer, view);
      });
    }
    return () => {
      cancelled = true;
    };
    // index and frames are read only to paint ahead.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, airFrame, isAir, layer, ready, weather, base, paint]);

  // The wind lines read the blend on every particle step, so they are never reset by a new frame.
  const windAt = useCallback((lat: number, lon: number): [number, number] | null => {
    const { a, b, f } = blend.current;
    if (!a) return null;
    const [u1, v1] = a.wind(lat, lon);
    if (!b || f <= 0) return [u1, v1];
    const [u2, v2] = b.wind(lat, lon);
    return [u1 + (u2 - u1) * f, v1 + (v2 - v1) * f];
  }, []);
  const hasFrame = !!frame;
  useEffect(() => {
    flow.setWind(weather && particles === 'on' && hasFrame && layer !== 'radar' ? windAt : null);
  }, [flow, hasFrame, particles, layer, weather, windAt]);

  // Radar.
  useEffect(() => {
    if (!weather || layer !== 'radar') return;
    let cancelled = false;
    const load = () =>
      loadRadar()
        .then((r) => !cancelled && setRadar((old) => (old && old.frames.at(-1)?.time === r.frames.at(-1)?.time ? old : r)))
        .catch(() => undefined);
    void load();
    const id = window.setInterval(load, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [layer, weather]);
  useEffect(() => {
    if (radar) setRadarIndex(radar.frames.length - 1);
  }, [radar]);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (!weather || layer !== 'radar' || !radar || radarIndex === null) {
      if (map.getLayer('radar')) map.setLayoutProperty('radar', 'visibility', 'none');
      return;
    }
    const f = radar.frames[radarIndex];
    if (map.getLayer('radar')) map.removeLayer('radar');
    if (map.getSource('radar')) map.removeSource('radar');
    map.addSource('radar', { type: 'raster', tiles: [`${radar.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7, attribution: 'Radar © <a href="https://www.rainviewer.com/" target="_blank" rel="noreferrer">RainViewer</a>' });
    map.addLayer({ id: 'radar', type: 'raster', source: 'radar', paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 } }, map.getLayer('ua-mask') ? 'ua-mask' : undefined);
  }, [radar, radarIndex, layer, ready, weather]);
  useEffect(() => {
    if (!playing || layer !== 'radar' || !radar || radarIndex === null) return;
    const id = window.setTimeout(() => setRadarIndex((radarIndex + 1) % radar.frames.length), 700);
    return () => window.clearTimeout(id);
  }, [playing, layer, radar, radarIndex]);

  // ---------- point forecast ----------
  const [hourly, setHourly] = useState<{ data: Hourly | null; error: boolean } | null>(null);
  useEffect(() => {
    if (!point) return;
    const ctrl = new AbortController();
    setHourly({ data: null, error: false });
    const q = new URLSearchParams({
      latitude: point.lat.toFixed(3),
      longitude: point.lon.toFixed(3),
      hourly: 'temperature_2m,precipitation,wind_speed_10m,wind_direction_10m',
      forecast_hours: '48',
      wind_speed_unit: 'ms',
      timezone: 'auto',
    });
    fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { hourly: Hourly }) => setHourly({ data: d.hourly, error: false }))
      .catch(() => !ctrl.signal.aborted && setHourly({ data: null, error: true }));
    return () => ctrl.abort();
  }, [point]);
  const marker = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    marker.current?.remove();
    marker.current = null;
    if (point) {
      const el = document.createElement('div');
      el.className = 'wm-marker';
      marker.current = new maplibregl.Marker({ element: el }).setLngLat([point.lon, point.lat]).addTo(map);
    }
  }, [point]);

  // ---------- words ----------
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const fmtFrame = useCallback(
    (i: number) => {
      const f = frames[Math.round(i)];
      return f ? new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(f.time)) : '';
    },
    [frames, locale],
  );
  const dayStarts = useMemo(() => {
    const out: number[] = [];
    let last = -1;
    frames.forEach((f, i) => {
      const d = new Date(f.time).getDate();
      if (d !== last) {
        out.push(i);
        last = d;
      }
    });
    return out;
  }, [frames]);
  const fmtAir = (i: number) => {
    const f = airq?.[Math.round(i)];
    return f ? new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(f.time) : '';
  };
  const airDays = useMemo(() => {
    const out: number[] = [];
    let last = -1;
    (airq ?? []).forEach((f, i) => {
      const d = f.time.getDate();
      if (d !== last) {
        out.push(i);
        last = d;
      }
    });
    return out;
  }, [airq]);
  const fmtRadar = (i: number) => {
    const f = radar?.frames[Math.round(i)];
    return f ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date(f.time * 1000)) : '';
  };
  const unitOf: Record<FieldKind, string> = { wind: w.units.wind, gust: w.units.wind, temp: w.units.temp, precip: w.units.precip, cloud: w.units.cloud, aqi: 'AQI', pm25: w.units.ugm3, dust: w.units.ugm3 };
  const readout = (() => {
    if (!hover || airCard || radCard) return null;
    const parts: string[] = [];
    const shown = isAir ? airFrame : frame;
    const value = weather && shown && layer !== 'radar' ? fieldValue(shown, layer, hover.lat, hover.lon) : Number.NaN;
    if (Number.isFinite(value)) parts.push(`${new Intl.NumberFormat(locale, { maximumFractionDigits: layer === 'precip' ? 1 : 0 }).format(value)} ${unitOf[layer as FieldKind]}${isAir ? ` · ${w.model2}` : ''}`);
    const near = uaMode && ua.radiation ? nearestRad(radIndex, radiation, hover.lat, hover.lon) : null;
    if (near) parts.push(t.ukraine.radiationAt(radLabel(near.s.usv, lang), t.ukraine.radiationLevel[radBand(near.s.usv)], new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(near.km)));
    return parts.length ? parts.join(' · ') : null;
  })();
  const now = manifest ? nearestFrame(manifest) : null;
  const setMode = (next: Mode) => setParams({ mode: next }, { replace: true });
  // Every switch is on its own: turning one on never turns another off.
  const toggle = (k: keyof typeof ua) => setUa((s) => ({ ...s, [k]: !s[k] }));

  return (
    <main className={`weather-map weather-map--${mode}`}>
      <h1 className="visually-hidden">{uaMode ? m.titleUkraine : w.title}</h1>
      <div ref={host} className="weather-map__map" />

      <TopBar back view="2d" center={<CountrySearch onFound={onFound} />} />

      <aside className={`wm-layers${sheet ? ' wm-layers--open' : ''}`} aria-label={uaMode ? m.titleUkraine : w.title}>
        <Resizer name="wm-panel" edge="left" min={250} maxShare={0.45} label={studio.flyout.resize} host=".weather-map" />
        <div className="wm-modes" role="group">
          <button type="button" aria-pressed={uaMode} onClick={() => setMode('ukraine')}>
            <Icon name="ukraine" size={16} />
            {t.view.ukraine}
          </button>
          <button type="button" aria-pressed={!uaMode} onClick={() => setMode('weather')}>
            <Icon name="wind" size={16} />
            {t.view.weather}
          </button>
        </div>
        {/* On a phone the panel folds down to the two modes and this button. */}
        <button type="button" className="wm-layers__more" aria-expanded={sheet} onClick={() => setSheet((s) => !s)}>
          <Icon name="layers" size={16} />
          {sheet ? m.panelClose : m.panelOpen}
        </button>

        {uaMode && (
          <div className="wm-ua">
            <Switch checked={ua.aqi} onChange={() => toggle('aqi')} label={WAQI_TOKEN ? t.ukraine.aqiWaqi : t.ukraine.aqi} />
            <Switch checked={ua.fires} onChange={() => toggle('fires')} label={t.ukraine.fires} />
            {ua.fires && (
              <div className="live-legend wm-keys">
                <span className="live-legend__ramp live-legend__ramp--fires" aria-hidden="true" />
                <span className="live-legend__ticks">
                  {t.fires.legend.map((x) => (
                    <span key={x}>{x}</span>
                  ))}
                </span>
                <p className="note">{smokeText.fireHint}</p>
              </div>
            )}
            <Switch checked={ua.front} onChange={() => toggle('front')} label={t.ukraine.front} />
            <button
              type="button"
              className="occ-open"
              aria-pressed={occOpen}
              onClick={() => {
                setOccOpen(true);
                setPlaying(false);
                const narrow = mapRef.current ? mapRef.current.getContainer().clientWidth < 720 : false;
                mapRef.current?.fitBounds([[29.5, 44.2], [40.3, 52.5]], { padding: narrow ? { top: 120, bottom: 300, left: 16, right: 16 } : { top: 80, bottom: 330, left: 40, right: 300 }, duration: 900 });
              }}
            >
              <strong>
                <Icon name="play" size={16} />
                {t.occupation.open}
              </strong>
              <span>{t.occupation.openNote}</span>
            </button>
            {ua.front && (
              <ul className="front-keys wm-keys">
                {(['occupied', 'liberated', 'unknown'] as const).map((k) => (
                  <li key={k}>
                    <span className={`front-key front-key--${k}`} />
                    {t.ukraine.frontKeys[k]}
                  </li>
                ))}
              </ul>
            )}
            <Switch checked={ua.war} onChange={() => toggle('war')} label={t.ukraine.war} />
            <Switch checked={ua.strikes} onChange={() => toggle('strikes')} label={smokeText.strikes.layer} />
            {ua.strikes && warStories && (
              <div className="strike-list">
                <p className="note">{smokeText.strikes.note}</p>
                {warStories.map((s) => (
                  <button key={s.id} type="button" className="hotspot" aria-pressed={smoke.state?.kind === 'story' && smoke.state.story.id === s.id} onClick={() => openStrike(s)}>
                    <span className="hotspot__name">{s.title[lang]}</span>
                    <span className="hotspot__meta">{smokeText.strikes.open}</span>
                  </button>
                ))}
              </div>
            )}
            <Switch checked={ua.attacks} onChange={() => toggle('attacks')} label={studio.war.layer} />
            {ua.attacks && <WarLegendKinds count={warEvents ? warEvents.events.length : null} />}
            <Switch checked={ua.refineries} onChange={() => toggle('refineries')} label={studio.refinery.layer} />
            {ua.refineries && <p className="note">{studio.refinery.layerNote}</p>}
            {ua.refineries && <RussiaEconomyButton />}
            <Switch checked={ua.radiation} onChange={() => toggle('radiation')} label={t.ukraine.radiation} />
            <div className="wm-sep" />
            {manifest?.airq && (
              <Switch
                checked={weatherOver === 'on' && isAir}
                onChange={(on) => {
                  setWeatherOver(on ? 'on' : 'off');
                  setLayer(on ? 'aqi' : 'wind');
                }}
                label={m.airForecast}
              />
            )}
            <Switch checked={weatherOver === 'on' && !isAir} onChange={(on) => {
              setWeatherOver(on ? 'on' : 'off');
              if (on && isAir) setLayer('wind');
            }} label={m.weatherOver} />
          </div>
        )}

        <Switch checked={citiesOn} onChange={setCitiesOn} label={placesText.layer} />
        {weather && (
          <div className="wm-weather">
            {LAYERS.map((l) => (
              <button key={l.id} type="button" className="wm-layers__btn" aria-pressed={layer === l.id} onClick={() => setLayer(l.id)}>
                <Icon name={l.icon} size={20} />
                <span>{w.layers[l.id]}</span>
              </button>
            ))}
            {manifest?.airq && (
              <>
                <p className="wm-group">{w.airGroup}</p>
                {AIR_LAYERS.map((l) => (
                  <button key={l.id} type="button" className="wm-layers__btn" aria-pressed={layer === l.id} onClick={() => setLayer(l.id)}>
                    <Icon name={l.icon} size={20} />
                    <span>{w.layers[l.id]}</span>
                  </button>
                ))}
              </>
            )}
            <label className="wm-layers__toggle">
              <input type="checkbox" checked={particles === 'on'} onChange={(e) => setParticles(e.target.checked ? 'on' : 'off')} />
              <span className="switch__track" aria-hidden="true" />
              <span>{w.particles}</span>
            </label>
          </div>
        )}
        <p className="wm-updated">
          {weather ? (isAir ? w.airSource : w.model) : WAQI_TOKEN ? m.sourcesUkraine.replace('SaveEcoBot', 'WAQI · SaveEcoBot') : m.sourcesUkraine}
          {manifest && ` · ${t.updated(ago(manifest.built, lang))}`}
        </p>
      </aside>

      {readout && hover && (
        <p className="wm-readout" style={{ transform: `translate(${hover.x + 14}px, ${hover.y + 14}px)` }}>
          {readout}
        </p>
      )}

      {fireCard && fireAt(fireCard.i) && (
        <FireCard
          fire={fireAt(fireCard.i)!}
          x={fireCard.x}
          y={fireCard.y}
          town={(() => {
            const f = fireAt(fireCard.i)!;
            const near = cityList ? nearestCity(cityList, f.lat, f.lon, 80) : null;
            return near ? { name: near.city[lang], km: near.km } : null;
          })()}
          war={fireWar?.i === fireCard.i ? fireWar.status : null}
          smokeOn={smokeFire?.i === fireCard.i}
          onSmoke={() => (smokeFire?.i === fireCard.i ? stopSmoke() : startSmoke(fireCard.i))}
          onClose={() => setFireCard(null)}
        />
      )}
      {smokeFire && (
        <section className="smoke-live" aria-label={smokeText.live.title}>
          <header>
            <h2>{smokeText.live.title}</h2>
            <button type="button" className="icon-btn icon-btn--bare" aria-label={smokeText.close} onClick={stopSmoke}>
              <Icon name="close" size={18} />
            </button>
          </header>
          {smokeFire.status === 'loading' && <p className="note">{smokeText.loading}</p>}
          {smokeFire.status === 'error' && <p className="note">{smokeText.error}</p>}
          {smokeFire.status === 'ready' && (
            <>
              <p className="smoke-live__clock">{smokeText.live.hours(smokeHour)}</p>
              {smokeFire.towns.length ? (
                <>
                  <p className="smoke-live__sub">{smokeText.live.towns}</p>
                  <ul>
                    {smokeFire.towns.map((x) => (
                      <li key={x.name}>
                        <b>{x.name}</b> — {smokeText.live.hours(x.h)}
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="note">{smokeText.live.noTowns}</p>
              )}
              <details>
                <summary>{smokeText.sections.todo}</summary>
                <ul>
                  {smokeText.todo.wild.slice(0, 3).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </details>
            </>
          )}
          <p className="legend__src">{smokeText.live.note}</p>
        </section>
      )}
      {cityCard && (
        <CityCard
          place={cityCard}
          manifest={manifest}
          onCompare={(slot) => {
            const r = cityRegion(cityCard);
            navigate(`/explore?${slot === 'A' ? 'a' : 'bb'}=p:${r.lat.toFixed(3)},${r.lon.toFixed(3)},${r.radiusKm}`);
          }}
          onWeather={() => {
            setPoint({ lat: cityCard.lat, lon: cityCard.lon });
            setCityCard(null);
          }}
          onClose={() => setCityCard(null)}
        />
      )}
      {smoke.state?.kind === 'story' && (
        <SmokePlayer
          key={`${smoke.state.scene.storyId}|${smoke.state.status}`}
          scene={smoke.state.scene}
          story={smoke.state.story}
          status={smoke.state.status}
          towns={smoke.state.towns}
          onTime={(h) => smokeLayer.setTime(h)}
          onClose={smoke.close}
        />
      )}
      {smoke.state?.kind === 'refinery' && (
        <RefineryPlayer
          key={`${smoke.state.plant.id}|${smoke.state.strike}|${smoke.state.status}`}
          plant={smoke.state.plant.name}
          strike={smoke.state.strike}
          days={smoke.state.days}
          start={smoke.state.start}
          hours={smoke.state.hours}
          status={smoke.state.status}
          towns={smoke.state.towns}
          onTime={(h) => smoke.layer.setTime(h)}
          onClose={smoke.close}
        />
      )}
      {warCard && warEvents && (ua.attacks || occOpen) && uaMode && (() => {
        const e = warEvents.events.find((x) => x.id === warCard);
        return e ? <WarEventCard key={e.id} event={e} onClose={() => setWarCard(null)} /> : null;
      })()}
      {refCard && refineries && ua.refineries && uaMode && (() => {
        const r = plants.find((x) => x.id === refCard);
        return r ? (
          <RefineryCard
            key={r.id}
            refinery={r}
            data={r.country === 'UA' && refineries.ua ? refineries.ua : refineries.ru}
            onClose={() => setRefCard(null)}
            onSmoke={(s) => {
              setRefCard(null);
              if (smokeFire) stopSmoke();
              smoke.openRefinery({ id: r.id, name: r.name[lang], lat: r.lat, lon: r.lon }, s.date, s.fire ?? [], cityList ?? [], lang);
            }}
          />
        ) : null;
      })()}
      {radCard && !airCard && radiation[radCard.i] && <RadCard station={radiation[radCard.i]} x={radCard.x} y={radCard.y} pinned={radCard.pinned} onClose={() => setRadCard(null)} />}
      {airCard && air[airCard.i] && <AirCard station={air[airCard.i]} x={airCard.x} y={airCard.y} pinned={airCard.pinned} frame={frame} fires={fires} onClose={() => setAirCard(null)} />}

      <div className="wm-legend">
        {weather && (layer === 'radar' ? <RadarLegend note={w.radarNote} /> : <FieldLegend kind={layer} />)}
        {weather && isAir && <p className="wm-legend__note">{w.airNote}</p>}
        {uaMode && ua.radiation && <RadiationLegend />}
        {uaMode && ua.aqi && !weather && (
          <ul className="aqi-keys aqi-keys--row">
            {t.ukraine.aqiBands.map((b, i) => (
              <li key={b}>
                <span className="aqi-dot" style={{ background: `#${AQI_COLORS[i].toString(16).padStart(6, '0')}` }} />
                {b}
              </li>
            ))}
          </ul>
        )}
      </div>

      <MapStyleButton style={style} onStyle={setStyle} />

      {uaMode && occOpen && occ.history && (
        <OccupationPlayer
          className="occ-player--map"
          history={occ.history}
          onPos={onOccPos}
          onClose={() => setOccOpen(false)}
          events={warEvents?.events}
          onEvent={(e) => {
            setRefCard(null);
            setWarCard(e.id);
            if (!e.wide) mapRef.current?.flyTo({ center: [e.lon, e.lat], zoom: Math.max(mapRef.current.getZoom(), 7), duration: 1200 });
          }}
        />
      )}
      {uaMode && occOpen && !occ.history && (
        <p className="wm-status" role="status">
          {occ.status === 'error' ? t.occupation.error : t.occupation.loading}
        </p>
      )}

      {weather && !(uaMode && occOpen) && (
        <section className="wm-timeline" aria-label={w.title}>
          <button type="button" className="play-btn" aria-label={playing ? w.pause : w.play} onClick={() => setPlaying(!playing)}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          {layer === 'radar' ? (
            radar && radarIndex !== null ? (
              <JellySlider className="wm-timeline__slider" min={0} max={radar.frames.length - 1} value={radarIndex} onChange={setRadarIndex} label={w.layers.radar} format={fmtRadar} majors={radar.frames.map((_, i) => i).filter((i) => i % 3 === 0)} />
            ) : (
              <span className="note">{t.loading}</span>
            )
          ) : isAir ? (
            airq && airIndex !== null ? (
              <JellySlider
                className="wm-timeline__slider"
                min={0}
                max={airq.length - 1}
                value={airIndex}
                onChange={(i) => {
                  setPlaying(false);
                  setAirIndex(i);
                }}
                label={w.layers[layer]}
                format={fmtAir}
                formatTick={(i) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' }).format(airq[Math.round(i)].time)}
                majors={airDays}
                minorStep={1}
              />
            ) : (
              <span className="note">{t.loading}</span>
            )
          ) : frames.length && index !== null ? (
            <JellySlider
              className="wm-timeline__slider"
              min={0}
              max={frames.length - 1}
              value={index}
              onChange={(i) => {
                setPlaying(false);
                setIndex(i);
              }}
              label={w.title}
              format={fmtFrame}
              formatTick={(i) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric' }).format(new Date(frames[Math.round(i)].time))}
              majors={dayStarts}
              minorStep={1}
            />
          ) : (
            <span className="note">{manifest ? t.loading : t.noLive}</span>
          )}
          <div className="wm-timeline__when">
            <strong>{layer === 'radar' ? (radarIndex !== null ? fmtRadar(radarIndex) : '') : isAir ? (airIndex !== null ? fmtAir(airIndex) : '') : index !== null ? fmtFrame(index) : ''}</strong>
            {layer !== 'radar' && !isAir && now !== null && index !== now && (
              <button type="button" className="chip-btn" onClick={() => setIndex(now)}>
                {w.now}
              </button>
            )}
          </div>
        </section>
      )}

      {point && <PointForecast point={point} data={hourly?.data ?? null} error={!!hourly?.error} onClose={() => setPoint(null)} />}
      {!point && !airCard && !radCard && <p className="wm-hint">{uaMode && ua.aqi ? m.hintUkraine : w.clickHint}</p>}
    </main>
  );
}

function MapStyleButton({ style, onStyle }: { style: Style; onStyle: (s: Style) => void }) {
  const t = useLiveText().map2d;
  const [open, setOpen] = useState(false);
  const thumb = (s: Style) =>
    s === 'osm'
      ? 'https://tile.openstreetmap.org/4/9/5.png'
      : `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${s === 'relief' ? 'BlueMarble_ShadedRelief_Bathymetry' : 'BlueMarble_NextGeneration'}/default/default/GoogleMapsCompatible_Level8/3/2/4.jpeg`;
  return (
    <div className="map-style wm-style">
      {open && (
        <section className="map-style__pop" aria-label={t.style}>
          <h2 className="map-style__title">{t.style}</h2>
          <div className="map-style__cards map-style__cards--three">
            {(['relief', 'satellite', 'osm'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className="style-card"
                aria-pressed={style === s}
                onClick={() => {
                  onStyle(s);
                  setOpen(false);
                }}
              >
                <img src={thumb(s)} alt="" loading="lazy" />
                <span>{t.styles[s]}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      <button type="button" className="map-style__btn" aria-expanded={open} aria-label={t.style} onClick={() => setOpen(!open)}>
        <img src={thumb(style)} alt="" />
        <span>{t.style}</span>
      </button>
    </div>
  );
}

function RadarLegend({ note }: { note: string }) {
  return (
    <div className="live-legend">
      <span className="live-legend__ramp live-legend__ramp--radar" aria-hidden="true" />
      <span className="live-legend__ticks">
        <span>0.1</span>
        <span>1</span>
        <span>5</span>
        <span>20+</span>
        <span className="live-legend__unit">mm/h</span>
      </span>
      <p className="note">{note}</p>
    </div>
  );
}

/** A small meteogram for the clicked place: temperature, precipitation and wind for 48 hours. */
function PointForecast({ point, data, error, onClose }: { point: Point; data: Hourly | null; error: boolean; onClose: () => void }) {
  const { lang } = useI18n();
  const t = useLiveText();
  const w = t.weatherMap;
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const W = 320;
  const H = 120;
  const body = (() => {
    if (error) return <p className="note">{t.error}</p>;
    if (!data) return <p className="note">{w.loadingForecast}</p>;
    const n = data.time.length;
    const temps = data.temperature_2m;
    const lo = Math.min(...temps);
    const hi = Math.max(...temps);
    const k = hi - lo || 1;
    const x = (i: number) => 6 + (i / Math.max(1, n - 1)) * (W - 12);
    const y = (v: number) => 14 + (1 - (v - lo) / k) * 54;
    const line = temps.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
    const pmax = Math.max(1, ...data.precipitation);
    const days: number[] = [];
    data.time.forEach((tm, i) => tm.endsWith('T00:00') && i > 0 && days.push(i));
    const f0 = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
    const f1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
    const total = data.precipitation.reduce((a, b) => a + b, 0);
    const windMax = Math.max(...data.wind_speed_10m);
    return (
      <>
        <div className="pf__now">
          <strong>{f0.format(temps[0])}°</strong>
          <span>
            {f0.format(lo)}° … {f0.format(hi)}° · {f1.format(total)} {w.units.precip.split('/')[0]} · ≤ {f0.format(windMax)} {w.units.wind}
          </span>
        </div>
        <svg className="pf__chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={w.hourly}>
          {days.map((i) => (
            <line key={i} x1={x(i)} x2={x(i)} y1={4} y2={H - 4} className="pf__day" />
          ))}
          {data.precipitation.map((p, i) => (p > 0.05 ? <rect key={i} x={x(i) - 2.5} width={5} y={H - 6 - (p / pmax) * 34} height={(p / pmax) * 34} rx={1.5} className="pf__rain" /> : null))}
          <path d={line} className="pf__temp" />
          {data.wind_speed_10m.map((s, i) =>
            i % 6 === 0 ? (
              <g key={i} transform={`translate(${x(i)} ${H - 52}) rotate(${data.wind_direction_10m[i] + 180})`}>
                <path d="M0 -5 L3 3 L0 1.5 L-3 3 Z" className="pf__arrow" style={{ opacity: 0.45 + Math.min(0.55, s / 15) }} />
              </g>
            ) : null,
          )}
          {data.time.map((tm, i) =>
            i % 12 === 0 ? (
              <text key={i} x={x(i)} y={H - 1} className="pf__tick">
                {new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit' }).format(new Date(tm))}
              </text>
            ) : null,
          )}
        </svg>
      </>
    );
  })();
  return (
    <section className="pf" aria-label={w.forecastAt}>
      <header className="pf__head">
        <div>
          <h2>{w.forecastAt}</h2>
          <p>
            {point.lat.toFixed(2)}°, {point.lon.toFixed(2)}° · {w.hourly}
          </p>
        </div>
        <button type="button" className="icon-btn icon-btn--bare" aria-label={t.close} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      {body}
      <p className="pf__src">Open-Meteo</p>
    </section>
  );
}
