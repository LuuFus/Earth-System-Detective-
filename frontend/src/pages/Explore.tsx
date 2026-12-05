import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { countryRegion, regionBox, regionCentre, type Region } from '../analysis/series';
import { CountrySearch, type Found } from '../components/CountrySearch';
import { CityCard } from '../components/studio/CityCard';
import { ForecastPlayer, RefineryPlayer, SmokePlayer } from '../components/studio/SmokePlayer';
import { findHotspots, townsAround, type Hotspot } from '../data/hotspots';
import { smokeSceneFor } from '../data/smokeScenes';
import { useLoaded } from '../hooks/useLoaded';
import { useSmoke, type SmokeTarget } from '../hooks/useSmoke';
import { cityPlace, cityRegion, loadCities, nearestCity, type CityPlace, type WorldCity } from '../data/cities';
import { pointName } from '../data/placeName';
import { loadAllRefineries, refineryColor, REFINERY_MARK } from '../data/refineries';
import { RefineryCard } from '../components/studio/RefineryCard';
import { WarEventCard } from '../components/studio/WarEventCard';
import { loadWarEvents, WAR_KINDS, WAR_MARK, warTitle, type WarEvent } from '../data/warEvents';
import { spreadPoints } from '../data/spread';
import {
  Globe,
  type GlobeApi,
  type GlobeCompare,
  type GlobeField,
  type GlobeHint,
  type GlobeMarker,
  type GlobeOutline,
  type GlobeBox,
  type GlobeFire,
  type GlobePoint,
  type GlobePoints,
  type GlobeStations,
  type GlobeVector,
  type GlobeView,
  type GlobeWind,
} from '../components/Globe';
import { firesSource } from '../components/globe/mvt';
import { daysSource, gapFilledSource, nativeSource, wmsSource, wmtsSource } from '../components/globe/tiles';
import { AnalysisDrawer } from '../components/studio/AnalysisDrawer';
import { HintCard, HintPreview } from '../components/studio/HintCard';
import { AirCard } from '../components/studio/AirCard';
import { RadCard } from '../components/studio/RadCard';
import { isOldRad, loadRadiation, nearestRad, RAD_COLORS, radBand, radLabel, type RadStation } from '../data/radiation';
import { Link } from 'react-router-dom';
import { CursorInfo } from '../components/studio/CursorInfo';
import { Icon } from '../components/studio/Icon';
import { FireCard, type FireInfo } from '../components/studio/FireCard';
import type { FireWhere } from '../data/fireFacts';
import { boxSize, boxText, liveSize, MAX_SIDE_KM } from '../data/area';
import { useAreaText } from '../i18n/area';
import { OccupationPlayer } from '../components/studio/OccupationPlayer';
import { loadOccHistory, OccPainter, type OccHistory } from '../data/frontHistory';
import { FiresPanel, MapControls, MapStyle, StoryPlayer, UkrainePanel, WeatherGlobeControls } from '../components/studio/LivePanels';
import { EventsPanel, Flyout, GlossaryPanel, LayersPanel, SharePanel } from '../components/studio/Panels';
import { OnNow, type OnItem } from '../components/studio/OnNow';
import { Rail } from '../components/studio/Rail';
import { Timeline } from '../components/studio/Timeline';
import { WeatherPanel } from '../components/studio/WeatherPanel';
import { TopBar } from '../components/TopBar';
import { cases, type Case } from '../data/cases';
import { eventsFor } from '../data/events';
import { countryAt, countryName, loadBorders, loadDistricts, loadCountries, loadLabels, type GeoBorders, type GeoCountry, type GeoLabels } from '../data/geo';
import { HINT_KINDS, hintById, hints, whenText, type Hint } from '../data/hints';
import { cellIndex } from '../data/gistemp';
import { daysAgo, imageryDate, imageryYears, nearbyDates, variableById, type Variable, type VariableId } from '../data/variables';
import { isOld, mergeAir, type AirStation } from '../data/air';
import { useWaqi, WAQI_TOKEN } from '../data/waqi';
import { entryText, levelWord, loadColorMap, lookup, type ColorMap } from '../data/colormaps';
import { worldView } from '../data/field';
import { paintFieldAsync } from '../data/fieldPainter';
import { loadAir, loadFires, loadFrame, nearestFrame, useLiveManifest, type AirPoint, type LiveFires, type WeatherFrame } from '../data/live';
import { PointIndex } from '../data/nearby';
import {
  AQI_COLORS,
  aqiBand,
  dailyVersions,
  drawFront,
  FRONT_BOX,
  loadAqi,
  loadFront,
  loadFrontHistory,
  loadStories,
  loadStory,
  type AqiStation,
  type FireStory,
  type FrontArea,
  type FrontVersion,
} from '../data/ukraine';
import { drawWar, loadWar, WAR_BOX, type WarData } from '../data/war';
import { useAnalysis } from '../hooks/useAnalysis';
import { useClimateLayer } from '../hooks/useClimateLayer';
import { useI18n } from '../i18n/I18n';
import { numberFormat, regionName } from '../i18n/format';
import { useLiveText } from '../i18n/live';
import { useStudio } from '../i18n/useStudio';
import { fromQuery, initialState, reducer, SEASON_MIDDLE, toQuery, type ExploreState, type Light, type Panel, type Slot } from '../state/explore';

const GISTEMP_YEARS: [number, number] = [1880, 2025];
/** Blackout comparison: clear nights over all of Ukraine before the invasion (2021) and during the power cuts (2022). */
const BLACKOUT_DATES: Record<number, string> = { 2021: '2021-10-03', 2022: '2022-11-25' };
const UKRAINE_VIEW = { lat: 48.6, lon: 31.4, distance: 1.55 };
const WMS_LEVEL: Record<string, number> = { '2km': 5, '1km': 6, '500m': 7, '250m': 8 };
/** Narrower than this, a panel on the left and the analysis on the right leave too little globe. */
const BOTH_PANELS_FROM = 1500;

/** The 3D Earth studio: globe, tool rail, panels, analysis drawer and timeline. */
/** A hotspot's name: its country, and the biggest town near it (or how far the nearest one is). */
/**
 * The date one picture of a layer is of, in words: the day for daily layers, the month for monthly
 * ones, the year for yearly ones ("15 липня 2025", "липень 2025", "2020").
 */
function imageryWhen(img: NonNullable<Variable['imagery']>, date: string, lang: 'uk' | 'en'): string {
  if (img.yearly) return date.slice(0, 4);
  return whenText({ from: img.time === 'daily' ? date : date.slice(0, 7) }, lang);
}

function hotspotName(h: Hotspot, code: string, cities: WorldCity[] | null, lang: 'uk' | 'en'): string {
  const country = code ? countryName(code, lang) : `${h.lat.toFixed(1)}°, ${h.lon.toFixed(1)}°`;
  const close = cities ? townsAround(cities, h.lat, h.lon, 300, 1)[0] : undefined;
  if (close) return lang === 'uk' ? `${country}, біля міста ${close.uk}` : `${country}, near ${close.en}`;
  const far = cities ? nearestCity(cities, h.lat, h.lon, 1500) : null;
  if (!far) return country;
  const km = Math.round(far.km / 10) * 10;
  return lang === 'uk' ? `${country}, ${km} км від міста ${far.city.uk}` : `${country}, ${km} km from ${far.city.en}`;
}


/**
 * The war's events as marks on the globe: several on one town laid around it, grouped when close
 * on screen; a massive attack bigger and in front, then the newest.
 */
function warHints(list: WarEvent[], lang: 'uk' | 'en', wave: (date: string) => string): GlobeHint[] {
  const at = spreadPoints(list);
  return list.map((e, i) => ({
    id: `${WAR_MARK}${e.id}`,
    lat: at[i].lat,
    lon: at[i].lon,
    label: warTitle(e, lang, wave),
    color: WAR_KINDS[e.kind].color,
    icon: WAR_KINDS[e.kind].icon,
    always: true,
    group: 'war',
    rank: (e.kind === 'mass' ? 1e5 : 0) + list.length - i,
    big: e.kind === 'mass',
  }));
}

export default function Explore() {
  const { lang, t } = useI18n();
  const s = useStudio();
  const liveText = useLiveText();
  const globe = useRef<GlobeApi | null>(null);
  const initial = useMemo(() => fromQuery(window.location.search), []);
  const [state, dispatch] = useReducer(reducer, initialState, (base): ExploreState => {
    const hydrated = { ...base, ...initial.state };
    return initial.caseToApply ? reducer(hydrated, { type: 'case', c: initial.caseToApply }) : hydrated;
  });
  // The camera: kept in a ref, so turning the globe does not render the page again (it did, several
  // times a second); only crossing the "close" distance below is a state.
  const view = useRef<GlobeView | null>(initial.view);
  const [near, setNear] = useState(!!initial.view && initial.view.distance < 2.0);
  // Regions and raions: fetched the first time the borders are on and the view comes close.
  const [nearOnce, setNearOnce] = useState(false);
  if (!nearOnce && state.borders && near) setNearOnce(true);
  const districts = useLoaded(loadDistricts, nearOnce);
  // On a screen too narrow for both side panels with the globe between them, the one opened last
  // stays and the other folds away (the rail opens it again).
  const sides = useRef({ panel: state.panel, analysis: state.analysisOpen });
  useEffect(() => {
    const was = sides.current;
    sides.current = { panel: state.panel, analysis: state.analysisOpen };
    if (window.innerWidth >= BOTH_PANELS_FROM || !state.panel || !state.analysisOpen) return;
    if (!was.analysis) dispatch({ type: 'panel', panel: null });
    else if (state.panel !== was.panel) dispatch({ type: 'analysis', open: false });
  }, [state.panel, state.analysisOpen]);
  // The place under the pointer: read by the readout alone, so moving the mouse does not render the
  // whole page again.
  const hover = useMemo(() => new HoverStore(), []);
  const onHover = useCallback(
    (p: GlobePoint | null) => {
      hover.set(p);
      if (p) setPointerSeen(true);
    },
    [hover],
  );
  const [loading, setLoading] = useState(false);
  const [missedCountry, setMissedCountry] = useState(false);

  // Borders, coastlines, capitals, seas and rivers: loaded the first time the borders go on.
  const [geoLabels, setGeoLabels] = useState<GeoLabels | null>(null);
  const [borderLines, setBorderLines] = useState<GeoBorders | null>(null);
  useEffect(() => {
    if (!state.borders || (geoLabels && borderLines)) return;
    let cancelled = false;
    loadBorders()
      .then((b) => !cancelled && setBorderLines(b))
      .catch(() => undefined);
    loadLabels()
      .then((l) => !cancelled && setGeoLabels(l))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [state.borders, geoLabels, borderLines]);

  // Countries picked as A or B: their outlines on the globe, and their real bounding boxes when
  // they came from a shared link.
  const [countryShapes, setCountryShapes] = useState<Map<string, GeoCountry> | null>(null);
  // Ukraine is outlined whenever borders or any Ukraine layer is on.
  const showUkraine = state.borders || state.aqi || state.front || state.war || state.blackout || state.radiation || state.panel === 'ukraine';
  const needsCountries = state.regionA?.kind === 'country' || state.regionB?.kind === 'country' || state.pickMode === 'country' || showUkraine;
  useEffect(() => {
    if (!needsCountries || countryShapes) return;
    loadCountries()
      .then(setCountryShapes)
      .catch(() => undefined);
  }, [needsCountries, countryShapes]);
  useEffect(() => {
    if (!countryShapes) return;
    const fix = (r: Region | null) => {
      if (r?.kind !== 'country') return null;
      const c = countryShapes.get(r.code);
      return c && (r.box.s !== c.box[0] || r.box.n !== c.box[2]) ? countryRegion(c) : null;
    };
    const a = fix(state.regionA);
    const b = fix(state.regionB);
    if (a || b) dispatch({ type: 'hydrate', state: { ...(a ? { regionA: a } : {}), ...(b ? { regionB: b } : {}) } });
  }, [countryShapes, state.regionA, state.regionB]);
  const outlines = useMemo<GlobeOutline[]>(() => {
    if (!countryShapes) return [];
    const out: GlobeOutline[] = [];
    for (const [id, r] of [['A', state.regionA], ['B', state.regionB]] as const) {
      const c = r?.kind === 'country' ? countryShapes.get(r.code) : null;
      if (c) out.push({ id, rings: c.rings });
    }
    const ua = showUkraine ? countryShapes.get('UA') : null;
    if (ua && !out.some((o) => o.rings === ua.rings)) out.push({ id: 'UA', rings: ua.rings });
    return out;
  }, [countryShapes, state.regionA, state.regionB, showUkraine]);

  const variable = state.variable ? variableById[state.variable] : null;
  const chartVariable = variableById[state.chartVariable];
  const activeCase = cases.find((c) => c.id === state.caseId) ?? null;

  // Camera from the link or the case, once the globe exists.
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (initial.view) globe.current?.jumpTo(initial.view.lat, initial.view.lon, initial.view.distance);
      else if (initial.caseToApply) {
        const c = initial.caseToApply.camera;
        globe.current?.flyTo(c.lat, c.lon, c.distance);
      }
    }, 50);
    return () => window.clearTimeout(id);
  }, [initial]);

  // Map layers
  const climate = useClimateLayer(state.variable === 'gistemp' || state.extra.includes('gistemp'), state.gistempMode, state.year, state.from, state.to);
  // The date a layer shows for a year. Monthly layers follow the month picker; daily ones use an
  // event's exact day, the middle of the season picked in the analysis, or their own day of the
  // year (ozone hole: 1 October).
  const dateOf = useCallback(
    (layer: Variable, img: NonNullable<Variable['imagery']>, year: number) => {
      // An exact day for this year: the event's day on the right, its "before" day on the left.
      const exact =
        img.time === 'daily' ? ([state.day, state.compareDay].find((d) => d && d.startsWith(String(year)) && d >= img.first && d <= img.last) ?? null) : null;
      if (state.blackout && layer.id === 'nightlights' && BLACKOUT_DATES[year]) return BLACKOUT_DATES[year];
      if (exact) return exact;
      if (img.time !== 'daily') return imageryDate(img, year, state.month);
      return state.season !== 'year' ? imageryDate(img, year, SEASON_MIDDLE[state.season], 15) : imageryDate(img, year);
    },
    [state.month, state.blackout, state.day, state.compareDay, state.season],
  );
  // One map layer for a year: imagery from GIBS for that date.
  const imageryOf = useCallback(
    (layer: Variable | null, year: number) => {
      const img = layer?.imagery;
      if (!layer || !img) return null;
      const date = dateOf(layer, img, year);
      // Points are drawn by the server at a fixed size, so finer levels just make them sharper.
      const wmsLevel = img.points ? 10 : (WMS_LEVEL[img.matrixSet] ?? 6);
      let source =
        img.via === 'mvt' && img.satellites
          ? firesSource(img.satellites, date)
          : img.via === 'wms'
            ? wmsSource(img.layer, wmsLevel, date)
            : wmtsSource(img.layer, img.matrixSet, img.format, img.static ? 'default' : date);
      if (img.gapFill) {
        // Swath gaps: filled from the other satellite of the same day, or left open before it flew.
        const fill = img.gapFill.find((f) => date >= f.first);
        source = gapFilledSource(source, fill ? wmtsSource(fill.layer, img.matrixSet, img.format, date) : null);
      }
      // Daily swaths: gaps between orbits and under clouds are filled from the nearest days.
      if (img.fillDays) source = daysSource(source, nearbyDates(img, date, img.fillDays).map((d) => wmtsSource(img.layer, img.matrixSet, img.format, d)));
      // Coarse grids: one level stretched smoothly; land-only data grown a little so the coast cut is clean.
      if (img.native !== undefined) source = nativeSource(source, img.native, img.landOnly ? 3 : 0);
      return { source, opacity: img.points || layer.id === 'truecolor' ? 1 : 0.85, points: img.points, landOnly: img.landOnly };
    },
    [dateOf],
  );
  const imageryFor = useCallback((year: number) => imageryOf(variable, year), [imageryOf, variable]);
  const imagery = useMemo(() => imageryFor(state.year), [imageryFor, state.year]);

  // ---------- live layers ----------
  // The city list: the Cities layer, names for points, towns for the smoke scenes.
  const cityList = useLoaded(loadCities);
  const live = useLiveManifest();
  const manifest = live.manifest;

  // Fires of the last 48 hours: for the layer, and for "what is near" under the pointer.
  const [pointerSeen, setPointerSeen] = useState(false);
  const [fireData, setFireData] = useState<LiveFires | null>(null);
  useEffect(() => {
    if ((!state.liveFires && !pointerSeen && state.panel !== 'fires') || !manifest?.fires) return;
    let cancelled = false;
    loadFires(manifest)
      .then((f) => !cancelled && setFireData(f))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [state.liveFires, pointerSeen, state.panel, manifest]);
  const liveFires = useMemo<GlobePoints | null>(() => {
    if (!fireData || !manifest) return null;
    // Ages were counted at the build; add the hours since then.
    const since = Math.max(0, (Date.now() - Date.parse(manifest.built)) / 3600_000);
    const time = new Float32Array(fireData.count);
    for (let i = 0; i < fireData.count; i++) time[i] = -(fireData.ageMin[i] / 60 + since);
    return { key: `live|${manifest.built}`, mode: 'live', lat: fireData.lat, lon: fireData.lon, time, size: fireData.frp };
  }, [fireData, manifest]);

  // Fire stories: the list, and the points of the one playing.
  const [stories, setStories] = useState<FireStory[] | null>(null);
  const [story, setStory] = useState<FireStory | null>(null);
  const [storyPoints, setStoryPoints] = useState<GlobePoints | null>(null);
  useEffect(() => {
    if (stories || (state.panel !== 'fires' && !story)) return;
    loadStories()
      .then((d) => setStories(d.stories))
      .catch(() => undefined);
  }, [state.panel, stories, story]);
  useEffect(() => {
    if (!story) {
      setStoryPoints(null);
      return;
    }
    let cancelled = false;
    loadStory(story)
      .then((pts) => !cancelled && setStoryPoints({ key: `story|${story.id}`, mode: 'story', lat: pts.lat, lon: pts.lon, time: pts.hours, size: pts.frp }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [story]);
  // Smoke scenes (a story's past days, or the next day over fires burning now): the side panel
  // goes, so the scene has the whole view.
  const closePanel = useCallback(() => dispatch({ type: 'panel', panel: null }), []);
  const smokeTarget = useMemo<{ current: SmokeTarget }>(
    () => ({
      current: {
        show: (layer) => globe.current?.setSmoke(layer),
        // On a wide screen the scene's panel covers the right: look a little east.
        look: ({ lat, lon, distance, box }) => globe.current?.flyTo(lat, lon + (window.innerWidth > 900 ? (box.e - box.w) * 0.18 : 0), distance),
        storyTime: (h) => globe.current?.setStoryTime(h),
      },
    }),
    [],
  );
  const smoke = useSmoke(smokeTarget, closePanel);
  const closeSmoke = smoke.close;
  // Where most fire burns now: connected areas of the last 48 hours, named after a town nearby.
  const hotList = useMemo(() => {
    if (!fireData || !manifest) return null;
    const since = Math.max(0, (Date.now() - Date.parse(manifest.built)) / 3600_000);
    return findHotspots(fireData, since, 10);
  }, [fireData, manifest]);
  // The country each hotspot is in, by its borders (Natural Earth).
  const [hotCountry, setHotCountry] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!hotList) return;
    let cancelled = false;
    void Promise.all(hotList.map((h) => countryAt(h.lat, h.lon).then((c) => [h.id, c?.code ?? ''] as const)))
      .then((pairs) => !cancelled && setHotCountry(Object.fromEntries(pairs)))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [hotList]);
  const hotspots = useMemo(() => hotList?.map((h) => ({ h, name: hotspotName(h, hotCountry[h.id] ?? '', cityList, lang) })) ?? null, [hotList, hotCountry, cityList, lang]);
  const openHotspot = useCallback(
    (h: Hotspot, name: string) => {
      if (!fireData || !manifest) return;
      setStory(null);
      dispatch({ type: 'set', state: { liveFires: true } });
      smoke.openForecast(h, name, fireData, manifest, cityList ?? [], lang);
    },
    [fireData, manifest, cityList, lang, smoke],
  );

  // Another story (or none): its smoke scene, if one was open, goes with the old one.
  const pickStory = useCallback(
    (st: FireStory | null) => {
      closeSmoke();
      setStory(st);
    },
    [closeSmoke],
  );
  const openStory = useCallback(
    (st: FireStory) => {
      pickStory(st);
      dispatch({ type: 'play', on: false });
      globe.current?.flyTo(st.camera.lat, st.camera.lon, st.camera.distance);
    },
    [pickStory],
  );
  // The archive day of the Fires layer, when it is on.
  const fireLayerOn = state.variable === 'fires' || state.extra.includes('fires');
  const archiveDay = fireLayerOn ? dateOf(variableById.fires, variableById.fires.imagery!, state.year) : null;
  // The live fires are about now: while two years are compared on the shutter, or while the archive
  // shows a day long past, today's points over it would read as that day's fires.
  const livePast = archiveDay !== null && archiveDay < daysAgo(3);
  const fires = story ? storyPoints : state.liveFires && state.compare === null && !livePast ? liveFires : null;

  // An area framed on the globe for its report: S or the frame button starts the frame.
  const areaText = useAreaText();
  const [selecting, setSelecting] = useState(false);
  const [area, setArea] = useState<GlobeBox | null>(null);
  const startSelect = useCallback(() => {
    setSelecting(true);
    globe.current?.startSelect();
  }, []);
  const onSelect = useCallback((box: GlobeBox | null) => {
    setSelecting(false);
    if (box) setArea(box);
  }, []);
  // The frame's size while it is dragged; red with advice once a side is over the limit.
  const describeFrame = useCallback(
    (box: GlobeBox | null) => {
      if (!box) return { text: areaText.select.liveNone, over: false };
      const { width, height, over } = liveSize(box);
      const nf = (n: number) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
      const size = `${nf(width)} × ${nf(height)}`;
      return { text: over ? areaText.select.liveOver(size, MAX_SIDE_KM) : areaText.select.live(size), over };
    },
    [areaText, lang],
  );
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // S, or the same key on a Ukrainian layout.
      if (e.code === 'KeyS' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        startSelect();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [startSelect]);

  // One fire clicked on the globe: its card, with why it burns. A live point is read from the 48-hour
  // data; a point of a fire story or of the archive layer from that day's archive.
  const [fireCard, setFireCard] = useState<{ fire: GlobeFire; x: number; y: number } | null>(null);
  const onFire = useCallback((fire: GlobeFire, x: number, y: number) => setFireCard({ fire, x, y }), []);
  const onFireHover = useCallback((on: boolean) => hover.setFire(on), [hover]);
  const fireWhere = useMemo<FireWhere | null>(() => {
    if (!fireCard) return null;
    const f = fireCard.fire;
    if (!f.archive && f.index !== null && fires === liveFires && fireData && manifest) return { kind: 'live', fires: fireData, index: f.index, built: manifest.built };
    if (!f.archive && f.index !== null && story && storyPoints?.time) {
      const day = new Date(Date.parse(`${story.start}T00:00:00Z`) + storyPoints.time[f.index] * 3600_000).toISOString().slice(0, 10);
      return { kind: 'archive', date: day, lat: f.lat, lon: f.lon };
    }
    return archiveDay ? { kind: 'archive', date: archiveDay, lat: f.lat, lon: f.lon } : null;
  }, [fireCard, fires, liveFires, fireData, manifest, story, storyPoints, archiveDay]);
  const fireInfo = useMemo<FireInfo | null>(() => {
    if (fireWhere?.kind !== 'live') return null;
    const { fires: d, index: i, built } = fireWhere;
    const ageH = d.ageMin[i] / 60 + Math.max(0, (Date.now() - Date.parse(built)) / 3600_000);
    return { lat: d.lat[i], lon: d.lon[i], ageH, seen: Date.now() - ageH * 3600_000, frp: d.frp[i], night: (d.flags[i] & 1) === 1, high: (d.flags[i] & 2) === 2 };
  }, [fireWhere]);
  // The card goes when what it was about leaves the globe.
  useEffect(() => {
    if (fireCard && !fireWhere) setFireCard(null);
  }, [fireCard, fireWhere]);

  // Air quality (SaveEcoBot), checked again every five minutes while shown.
  const [aqi, setAqi] = useState<{ stations: AqiStation[] | null; error: boolean }>({ stations: null, error: false });
  const wantAqi = state.aqi || state.panel === 'ukraine';
  useEffect(() => {
    if (!wantAqi) return;
    let cancelled = false;
    const load = () =>
      loadAqi()
        .then((stations) => !cancelled && setAqi({ stations, error: false }))
        .catch(() => !cancelled && setAqi((a) => ({ stations: a.stations, error: true })));
    void load();
    const id = window.setInterval(load, 5 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [wantAqi]);
  const [world, setWorld] = useState<{ built: string; p: AirPoint[] } | null>(null);
  useEffect(() => {
    if ((!state.aqi && !pointerSeen) || !manifest?.air || WAQI_TOKEN) return;
    let cancelled = false;
    loadAir(manifest)
      .then((d) => !cancelled && setWorld(d))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [state.aqi, pointerSeen, manifest]);
  // WAQI when a token is set; otherwise SaveEcoBot and Sensor.Community.
  const waqi = useWaqi(state.aqi || pointerSeen);
  const airStations = useMemo<AirStation[]>(() => mergeAir(aqi.stations ?? [], world, waqi.stations), [waqi.stations, aqi.stations, world]);
  const airIndex = useMemo(() => (airStations.length ? { index: new PointIndex(airStations.map((x) => x.lat), airStations.map((x) => x.lon)), aqi: airStations.map((x) => x.aqi) } : null), [airStations]);
  const stationLayer = useMemo<GlobeStations | null>(() => {
    if (!state.aqi || !airStations.length) return null;
    return {
      key: `air|${airStations.length}|${world?.built ?? ''}`,
      lat: airStations.map((x) => x.lat),
      lon: airStations.map((x) => x.lon),
      value: airStations.map((x) => x.aqi),
      color: airStations.map((x) => AQI_COLORS[aqiBand(x.aqi)]),
      old: airStations.map((x) => (isOld(x) ? 1 : 0)),
    };
  }, [state.aqi, airStations, world?.built]);
  const [airHover, setAirHover] = useState<{ i: number; x: number; y: number; pinned: boolean } | null>(null);
  const onStationHover = useCallback((i: number, x: number, y: number) => {
    setAirHover((h) => (h?.pinned ? h : i < 0 ? null : { i, x, y, pinned: false }));
  }, []);
  const onStationPick = useCallback((i: number) => {
    setAirHover((h) => ({ i, x: h?.x ?? window.innerWidth / 2, y: h?.y ?? window.innerHeight / 2, pinned: true }));
  }, []);

  // Background radiation at fixed stations (SaveEcoBot), checked again every five minutes while shown.
  const [radiation, setRadiation] = useState<RadStation[]>([]);
  useEffect(() => {
    if (!state.radiation) return;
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
  }, [state.radiation]);
  const radIndex = useMemo(() => (radiation.length ? new PointIndex(radiation.map((x) => x.lat), radiation.map((x) => x.lon)) : null), [radiation]);
  const radLayer = useMemo<GlobeStations | null>(() => {
    if (!state.radiation || !radiation.length) return null;
    return {
      key: `rad|${radiation.length}|${radiation[0]?.time ?? ''}`,
      lat: radiation.map((x) => x.lat),
      lon: radiation.map((x) => x.lon),
      value: radiation.map((x) => x.usv),
      label: radiation.map((x) => radLabel(x.usv, lang)),
      color: radiation.map((x) => RAD_COLORS[radBand(x.usv)]),
      old: radiation.map((x) => (isOldRad(x) ? 1 : 0)),
    };
  }, [state.radiation, radiation, lang]);
  const [radHover, setRadHover] = useState<{ i: number; x: number; y: number; pinned: boolean } | null>(null);
  const onRadHover = useCallback((i: number, x: number, y: number) => {
    setRadHover((h) => (h?.pinned ? h : i < 0 ? null : { i, x, y, pinned: false }));
  }, []);
  const onRadPick = useCallback((i: number) => {
    setAirHover((h) => (h?.pinned ? null : h));
    setRadHover((h) => ({ i, x: h?.x ?? window.innerWidth / 2, y: h?.y ?? window.innerHeight / 2, pinned: true }));
  }, []);

  // The front (DeepState): every version, one per day; the newest unless the slider moved.
  const [versions, setVersions] = useState<FrontVersion[] | null>(null);
  const [versionIndex, setVersionIndex] = useState(-1);
  const wantFront = state.front || state.panel === 'ukraine';
  useEffect(() => {
    if (!wantFront || versions) return;
    loadFrontHistory()
      .then((list) => {
        const daily = dailyVersions(list);
        setVersions(daily);
        setVersionIndex(daily.length - 1);
      })
      .catch(() => undefined);
  }, [wantFront, versions]);
  const [front, setFront] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; areas: FrontArea[] | null; id: number }>({ status: 'idle', areas: null, id: 0 });
  const version = versions?.[versionIndex] ?? null;
  useEffect(() => {
    if (!state.front || !version) return;
    let cancelled = false;
    // Dragging the slider passes many versions: load the one it rests on.
    const timer = window.setTimeout(() => {
      setFront((f) => ({ ...f, status: 'loading' }));
      loadFront(version.id)
        .then((areas) => !cancelled && setFront({ status: 'ready', areas, id: version.id }))
        .catch(() => !cancelled && setFront((f) => ({ ...f, status: 'error' })));
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [state.front, version]);
  const frontVector = useMemo<GlobeVector | null>(() => {
    if (!state.front || !front.areas) return null;
    const areas = front.areas;
    return { canvas: drawFront(areas), box: FRONT_BOX, key: `front|${front.id}`, draw: (box, width) => drawFront(areas, box, width) };
  }, [state.front, front.areas, front.id]);

  // The occupation timeline (DeepState, week by week since 2022): played on the front layer's
  // place on the globe. The painter repaints one canvas in place; the globe re-uploads it.
  const [occOpen, setOccOpen] = useState(false);
  const [occ, setOcc] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; history: OccHistory | null }>({ status: 'idle', history: null });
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
  const occPainter = useMemo(() => (occ.history ? new OccPainter(occ.history, occ.history.box, 1600, 'plate') : null), [occ.history]);
  const occPos = useRef(0);
  const [occPlaying, setOccPlaying] = useState(true);
  // One canvas for the whole playback, repainted in place; `draw` (the sharp close-up) is offered
  // only while paused, so playing never repaints the close-up.
  const occVector = useMemo<GlobeVector | null>(() => {
    if (!occPainter || !occ.history) return null;
    const history = occ.history;
    return {
      canvas: occPainter.canvas,
      box: occPainter.box,
      key: 'occupation',
      draw: occPlaying ? undefined : (box, width) => new OccPainter(history, box, width, 'plate').paint(occPos.current),
    };
  }, [occPainter, occ.history, occPlaying]);
  const onOccPos = useCallback(
    (pos: number, playing: boolean) => {
      if (!occPainter) return;
      occPos.current = pos;
      occPainter.paint(pos);
      setOccPlaying(playing);
      globe.current?.touchFront();
      // The next weeks are drawn ahead, between animation frames.
      const k = Math.floor(pos);
      window.setTimeout(() => {
        occPainter.warm(k + 1);
        occPainter.warm(k + 2);
      }, 0);
    },
    [occPainter],
  );
  const openOccupation = useCallback(() => {
    pickStory(null);
    setOccOpen(true);
    dispatch({ type: 'play', on: false });
    globe.current?.flyTo(46.0, 34.0, 1.5);
  }, [pickStory]);

  // Weather on the globe (GFS): the forecast hour closest to now, checked again every minute.
  const [frame, setFrame] = useState<WeatherFrame | null>(null);
  const wantWeather = (state.wind || state.field !== 'none' || pointerSeen) && !!manifest?.weather;
  useEffect(() => {
    if (!wantWeather || !manifest) return;
    let cancelled = false;
    loadFrame(manifest, nearestFrame(manifest))
      .then((f) => !cancelled && setFrame(f))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [wantWeather, manifest]);
  const globeWind = useMemo<GlobeWind | null>(() => (state.wind && frame ? { key: frame.time.toISOString(), sample: frame.wind } : null), [state.wind, frame]);
  // The field is painted in a worker (about 150 ms of work), then copied onto a canvas for the globe.
  const [globeField, setGlobeField] = useState<GlobeField | null>(null);
  useEffect(() => {
    if (state.field === 'none' || !frame) {
      setGlobeField(null);
      return;
    }
    const field = state.field;
    let cancelled = false;
    void paintFieldAsync(frame, field, worldView('equirect', 1440)).then((pic) => {
      if (cancelled) return;
      let canvas: HTMLCanvasElement;
      if (pic instanceof HTMLCanvasElement) canvas = pic;
      else {
        canvas = document.createElement('canvas');
        canvas.width = pic.width;
        canvas.height = pic.height;
        canvas.getContext('2d')!.drawImage(pic, 0, 0);
        pic.close();
      }
      setGlobeField({ canvas, key: `${field}|${frame.time.toISOString()}`, opacity: field === 'cloud' ? 0.9 : 1 });
    });
    return () => {
      cancelled = true;
    };
  }, [state.field, frame]);
  // A data layer needs an evenly lit globe: the night side would hide it. Night lights are the
  // opposite: they read best over the dark planet. The chosen style comes back with no layer.
  const globeLight: Light = state.variable === 'nightlights' ? 'night' : state.variable || state.field !== 'none' ? 'flat' : state.light;
  const flyUkraine = useCallback(() => globe.current?.flyTo(UKRAINE_VIEW.lat, UKRAINE_VIEW.lon, UKRAINE_VIEW.distance), []);

  // Ukraine war layer: the official list, painted once and draped over the globe.
  const [war, setWar] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; data: WarData | null }>({ status: 'idle', data: null });
  useEffect(() => {
    if (!state.war || war.data) return;
    let cancelled = false;
    setWar({ status: 'loading', data: null });
    loadWar()
      .then((data) => !cancelled && setWar({ status: 'ready', data }))
      .catch(() => !cancelled && setWar({ status: 'error', data: null }));
    return () => {
      cancelled = true;
    };
  }, [state.war, war.data]);
  const warCanvas = useMemo(() => (war.data ? drawWar(war.data) : null), [war.data]);
  const vector = useMemo<GlobeVector | null>(
    () =>
      state.war && warCanvas && war.data
        ? { canvas: warCanvas, box: WAR_BOX, key: war.data.edition, draw: (box, width) => drawWar(war.data!, box, width) }
        : null,
    [state.war, warCanvas, war.data],
  );

  // Ranges. The timeline follows the main layer, or the newest other layer that has years.
  const timed = [variable, ...[...state.extra].reverse().map((id) => variableById[id])].find((v) => v?.imagery && !v.imagery.static) ?? null;
  const anyGistemp = state.variable === 'gistemp' || state.extra.includes('gistemp');
  const yearRange: [number, number] = timed?.imagery ? imageryYears(timed.imagery) : GISTEMP_YEARS;
  const chartYears = chartVariable.years ?? GISTEMP_YEARS;
  const periodRange: [number, number] = state.variable === 'gistemp' ? GISTEMP_YEARS : chartYears;
  const from = Math.max(state.from, chartYears[0]);
  const to = Math.min(state.to, chartYears[1]);
  const dated = !!timed;
  const showYear = dated || (anyGistemp && state.gistempMode === 'year');
  const canPlay = dated || anyGistemp;

  // Before/after shutter: the left side shows `compare`, the right side the timeline year.
  const comparing = state.compare !== null && showYear;
  const sideLabel = useCallback(
    (year: number) => {
      const img = state.variable !== 'gistemp' ? variable?.imagery : undefined;
      return img && variable ? imageryWhen(img, dateOf(variable, img, year), lang) : String(year);
    },
    [state.variable, variable, dateOf, lang],
  );
  const leftYear = Math.min(yearRange[1], Math.max(yearRange[0], state.compare ?? yearRange[0]));
  const leftClimate = useClimateLayer(comparing && state.variable === 'gistemp', 'year', leftYear, state.from, state.to);
  const leftImagery = useMemo(() => (comparing ? imageryFor(leftYear) : null), [comparing, imageryFor, leftYear]);
  const leftData = comparing && state.variable === 'gistemp' ? leftClimate.overlay : null;
  const globeCompare = useMemo<GlobeCompare | null>(
    () =>
      comparing
        ? {
            imagery: leftImagery,
            data: leftData,
            // Each side names the picture it shows: one month or one day of the year, not the year.
            leftLabel: sideLabel(leftYear),
            rightLabel: sideLabel(state.year),
            handleLabel: s.timeline.handle,
          }
        : null,
    [comparing, leftImagery, leftData, leftYear, state.year, s.timeline.handle, sideLabel],
  );
  const compareStart = state.variable === 'gistemp' ? 1950 : yearRange[0];
  // The other layers on at the same time, for the same year. While two years are compared on the
  // shutter they would show one year on both sides, so they wait.
  const extraImagery = useMemo(
    () => (comparing ? [] : state.extra.map((id) => imageryOf(variableById[id], state.year)).filter((x) => x !== null)),
    [comparing, state.extra, imageryOf, state.year],
  );

  // Analysis
  const analysis = useAnalysis(state.chartVariable, state.regionA, state.regionB, state.season, from, Math.max(from + 1, to), state.chartView);

  // Event marks for the chart: only for this variable, and regional ones only where A or B is.
  const marks = useMemo(() => {
    const boxes = [state.regionA, state.regionB].filter((r) => r !== null).map((r) => regionBox(r));
    return eventsFor(state.chartVariable, boxes).map((e) => ({ year: e.year, label: e.label[lang], detail: e.detail[lang], source: e.source }));
  }, [state.chartVariable, state.regionA, state.regionB, lang]);

  // Clicking a year on the chart shows it on the globe: the map layer if it has years, otherwise
  // the chart variable's own layer.
  const onPickYear = (year: number, month?: number) => {
    // The left side of the shutter already shows it.
    if (comparing && year === state.compare) return;
    if (month) dispatch({ type: 'month', month });
    const target = variable && (variable.imagery || variable.id === 'gistemp') ? variable : chartVariable.imagery || chartVariable.id === 'gistemp' ? chartVariable : null;
    if (!target) return;
    if (target.id !== state.variable) dispatch({ type: 'variable', id: target.id });
    if (target.id === 'gistemp') dispatch({ type: 'mode', mode: 'year' });
    const [lo, hi] = target.imagery ? imageryYears(target.imagery) : GISTEMP_YEARS;
    dispatch({ type: 'year', year: Math.min(hi, Math.max(lo, year)) });
  };

  // Hints about anomalies: marks on the globe when zoomed in, a card when clicked.
  const [hintId, setHintId] = useState<string | null>(null);
  // Events of the layer on the globe show at any zoom; the rest when zoomed in.
  // Refineries struck by Ukraine: their own marks among the events, at any zoom while on.
  // Both sides: Russian plants Ukraine struck, Ukrainian plants Russia struck.
  const refineries = useLoaded(loadAllRefineries, state.refineries);
  const plants = useMemo(() => (refineries ? [...refineries.ru.refineries, ...(refineries.ua?.refineries ?? [])] : []), [refineries]);
  const [refId, setRefId] = useState<string | null>(null);
  // Russian strikes on Ukraine and the crimes of the occupation: a mark of its kind for each.
  // Also for the occupation timeline, which lists the events of each week.
  const warEvents = useLoaded(loadWarEvents, state.attacks || occOpen);
  const [warId, setWarId] = useState<string | null>(null);
  /** The card of a city picked on the globe or found by name; it and an event card replace each other. */
  const [cityCard, setCityCard] = useState<CityPlace | null>(null);
  const globeHints = useMemo<GlobeHint[]>(
    () => [
      ...hints.map((h) => {
        const always = !!h.layer && h.layer === state.variable;
        // The few marks of the layer on show pulse on their own; the rest of the news group when close.
        return { id: h.id, lat: h.lat, lon: h.lon, label: h.title[lang], color: HINT_KINDS[h.kind].color, icon: HINT_KINDS[h.kind].icon, always, ...(always ? {} : { group: 'news' }) };
      }),
      ...(state.refineries && refineries
        ? plants.map((r) => ({ id: `${REFINERY_MARK}${r.id}`, lat: r.lat, lon: r.lon, label: r.name[lang], color: refineryColor(r), icon: 'refinery', always: true, group: 'refinery', rank: r.strikes.length }))
        : []),
      ...(state.attacks && warEvents ? warHints(warEvents.events, lang, (d) => s.war.wave(whenText({ from: d }, lang))) : []),
    ],
    [lang, state.variable, state.refineries, refineries, plants, state.attacks, warEvents, s.war],
  );
  const [hintHover, setHintHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const onHintHover = useCallback((id: string | null, x: number, y: number) => setHintHover(id ? { id, x, y } : null), []);
  const onHint = useCallback((id: string) => {
    setCityCard(null);
    if (id.startsWith(REFINERY_MARK)) {
      setHintId(null);
      setWarId(null);
      setRefId(id.slice(REFINERY_MARK.length));
      return;
    }
    if (id.startsWith(WAR_MARK)) {
      setHintId(null);
      setRefId(null);
      setWarId(id.slice(WAR_MARK.length));
      return;
    }
    setRefId(null);
    setWarId(null);
    setHintId(id);
    dispatch({ type: 'panel', panel: null });
  }, []);
  // From the news list: the card opens and the camera flies there; the list stays open.
  const onNews = useCallback((h: Hint) => {
    setHintId(h.id);
    globe.current?.flyTo(h.lat, h.lon, h.show?.distance ?? 1.6);
  }, []);
  // The event's layer on its exact day, the camera over the place.
  const onShowEvent = useCallback(
    (h: Hint) => {
      if (!h.show) return;
      pickStory(null);
      dispatch({ type: 'show', variable: h.show.layer, date: h.show.date });
      globe.current?.flyTo(h.lat, h.lon, h.show.distance ?? 1.6);
    },
    [pickStory],
  );
  // Before and after on the shutter, on the days picked for a clear sky.
  const onCompareEvent = useCallback(
    (h: Hint) => {
      const c = h.compare;
      if (!c) return;
      pickStory(null);
      setHintId(null);
      dispatch({ type: 'show', variable: c.layer, date: c.after });
      dispatch({ type: 'compare', year: Number(c.before.slice(0, 4)), day: c.before });
      globe.current?.flyTo(h.lat, h.lon, c.distance ?? 1.6);
    },
    [pickStory],
  );
  const onEventStory = useCallback(
    (id: string) => {
      void loadStories()
        .then((d) => {
          setStories(d.stories);
          const st = d.stories.find((x) => x.id === id);
          if (st) openStory(st);
        })
        .catch(() => undefined);
    },
    [openStory],
  );
  // From a news card straight to the smoke of its fire story.
  const onEventSmoke = useCallback(
    (id: string) => {
      void loadStories()
        .then((d) => {
          setStories(d.stories);
          const st = d.stories.find((x) => x.id === id);
          if (!st) return;
          setHintId(null);
          openStory(st);
          smoke.openStory(st, cityList ?? [], lang);
        })
        .catch(() => undefined);
    },
    [openStory, smoke, cityList, lang],
  );

  const markers = useMemo<GlobeMarker[]>(() => {
    const out: GlobeMarker[] = [];
    if (state.regionA) out.push({ id: 'A', ...regionCentre(state.regionA), label: regionName(state.regionA, lang) });
    if (state.regionB) out.push({ id: 'B', ...regionCentre(state.regionB), label: regionName(state.regionB, lang) });
    return out;
  }, [state.regionA, state.regionB, lang]);

  // Playback: one year per step. Imagery for the next year is loaded first and the step waits
  // for it, so every frame shows a complete layer instead of a bare map.
  useEffect(() => {
    if (!state.playing) return;
    if (state.year >= yearRange[1]) {
      dispatch({ type: 'play', on: false });
      return;
    }
    let cancelled = false;
    const next = state.year + 1;
    // Point layers (fires) need a moment more for every day's detections to arrive.
    const dwell = (variable?.imagery?.points ? 1500 : variable?.imagery ? 900 : 450) / state.speed;
    const started = performance.now();
    const source = variable?.imagery ? imageryFor(next)?.source : null;
    const loaded = source && globe.current ? globe.current.preload(source) : Promise.resolve();
    void loaded.then(() => {
      const left = Math.max(0, dwell - (performance.now() - started));
      window.setTimeout(() => {
        if (!cancelled) dispatch({ type: 'year', year: next });
      }, left);
    });
    return () => {
      cancelled = true;
    };
  }, [state.playing, state.speed, state.year, yearRange, variable, imageryFor]);

  // Playback runs from a chosen year to the layer's last year.
  const [playFromRaw, setPlayFrom] = useState<number | null>(null);
  const playFrom = Math.min(yearRange[1] - 1, Math.max(yearRange[0], playFromRaw ?? (state.variable === 'gistemp' ? Math.max(yearRange[0], state.from) : yearRange[0])));
  const onPlay = (on: boolean) => {
    if (on) {
      if (state.variable === 'gistemp' && state.gistempMode !== 'year') dispatch({ type: 'mode', mode: 'year' });
      if (state.year >= yearRange[1] || state.year < playFrom) dispatch({ type: 'year', year: playFrom });
    }
    dispatch({ type: 'play', on });
  };

  // Share link follows the state and the camera.
  const query = toQuery(state, view.current);
  const shareUrl = `${window.location.origin}${window.location.pathname}?${query}`;
  const stateRef = useRef(state);
  stateRef.current = state;
  const urlTimer = useRef(0);
  const writeUrl = useCallback(() => {
    window.clearTimeout(urlTimer.current);
    urlTimer.current = window.setTimeout(
      () => window.history.replaceState(window.history.state, '', `${window.location.pathname}?${toQuery(stateRef.current, view.current)}`),
      400,
    );
  }, []);
  useEffect(writeUrl, [query, writeUrl]);
  useEffect(() => () => window.clearTimeout(urlTimer.current), []);
  const onView = useCallback(
    (v: GlobeView) => {
      view.current = v;
      setNear(v.distance < 2.0);
      writeUrl();
    },
    [writeUrl],
  );

  const openCase = useCallback((c: Case) => {
    dispatch({ type: 'case', c });
    dispatch({ type: 'panel', panel: null });
    globe.current?.flyTo(c.camera.lat, c.camera.lon, c.camera.distance);
  }, []);

  // One thing at a time on the right: an event's card and the analysis replace each other. Picking a
  // place on the globe for the analysis (or opening it) closes the card that was open; opening a card
  // folds the analysis away (it keeps its places and opens again from the rail).
  const closeCards = useCallback(() => {
    setHintId(null);
    setRefId(null);
    setWarId(null);
    setCityCard(null);
  }, []);
  const cardKey = hintId ?? refId ?? warId ?? (cityCard ? `city:${cityCard.lat},${cityCard.lon}` : null);
  const lastCard = useRef<string | null>(null);
  const lastAnalysis = useRef(state.analysisOpen);
  useEffect(() => {
    const opened = cardKey !== null && cardKey !== lastCard.current;
    lastCard.current = cardKey;
    if (!opened) return;
    // The list a card was opened from (news, a fire story's events) stays open beside it.
    if (state.analysisOpen) dispatch({ type: 'analysis', open: false });
    // Only a newly opened card decides; the analysis is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey]);
  useEffect(() => {
    const opened = state.analysisOpen && !lastAnalysis.current;
    lastAnalysis.current = state.analysisOpen;
    if (opened) closeCards();
  }, [state.analysisOpen, closeCards]);
  // A tool chosen on the rail: what was open before steps aside.
  const onRailPanel = useCallback(
    (panel: Panel | null) => {
      if (panel) closeCards();
      dispatch({ type: 'panel', panel });
    },
    [closeCards],
  );

  // Cities: the layer, the card of the one picked, and names for points that fall on a city.
  // The Cities layer belongs to "Borders and names", like the capitals, seas and rivers.
  const globeCities = useMemo(() => (state.borders && state.cities && cityList ? cityList : null), [state.borders, state.cities, cityList]);
  const onCity = useCallback(
    (id: number) => {
      const c = cityList?.[id];
      if (!c) return;
      setHintId(null);
      setRefId(null);
      setWarId(null);
      setCityCard(cityPlace(c));
    },
    [cityList],
  );
  // A shared link keeps a city only as a point: give it back its name and numbers.
  useEffect(() => {
    if (!cityList) return;
    for (const slot of ['A', 'B'] as const) {
      const r = slot === 'A' ? state.regionA : state.regionB;
      if (r?.kind !== 'point' || r.city || r.name) continue;
      const near = nearestCity(cityList, r.lat, r.lon, 1);
      if (near) dispatch({ type: 'region', slot, region: { ...cityRegion(cityPlace(near.city)), radiusKm: r.radiusKm } });
      else if (!r.place) void pointName(cityList, r.lat, r.lon).then((place) => dispatch({ type: 'regionPlace', slot, lat: r.lat, lon: r.lon, place }));
    }
  }, [cityList, state.regionA, state.regionB]);

  const onFound = useCallback((place: Found) => {
    dispatch({ type: 'weatherAt', place: { lat: place.lat, lon: place.lon, name: place.name } });
    if (place.kind === 'country') {
      dispatch({ type: 'borders', on: true });
      globe.current?.flyTo(place.lat, place.lon, place.big ? 2.2 : 1.45);
      return;
    }
    const c = place.city;
    setHintId(null);
    setRefId(null);
    setWarId(null);
    setCityCard(c ? cityPlace(c) : { name: place.name, lat: place.lat, lon: place.lon, code: place.code });
    globe.current?.flyTo(place.lat, place.lon, 1.12);
  }, []);
  const onCityCompare = useCallback(
    (slot: Slot) => {
      if (!cityCard) return;
      dispatch({ type: 'region', slot, region: cityRegion(cityCard) });
      setCityCard(null);
    },
    [cityCard],
  );

  // A country or a city typed into the analysis: the camera goes there.
  const onPlace = useCallback((slot: Slot, region: Region) => {
    setMissedCountry(false);
    dispatch({ type: 'region', slot, region });
    if (region.kind === 'country') {
      const b = region.box;
      const span = Math.max(b.n - b.s, (b.e >= b.w ? b.e - b.w : b.e + 360 - b.w) * Math.cos((region.lat * Math.PI) / 180));
      globe.current?.flyTo(region.lat, region.lon, span > 25 ? 2.6 : span > 8 ? 1.9 : 1.5);
    } else {
      const c = regionCentre(region);
      globe.current?.flyTo(c.lat, c.lon, 1.25);
    }
  }, []);
  const onYearMode = useCallback(
    (mode: 'period' | 'years') => {
      dispatch({ type: 'yearMode', mode });
      // The first time: the last year of the period, which the globe can show at once.
      if (mode === 'years' && !state.years.length) dispatch({ type: 'toggleYear', year: to });
    },
    [state.years.length, to],
  );

  const onPick = useCallback(
    (p: GlobePoint) => {
      setMissedCountry(false);
      dispatch({ type: 'weatherAt', place: { lat: p.lat, lon: p.lon } });
      // With the weather panel open, a click only moves the weather place.
      if (state.panel === 'weather' && !state.picking) return;
      const slot = state.picking ?? 'A';
      if (state.pickMode === 'country') {
        void countryAt(p.lat, p.lon).then((c) => {
          if (c) dispatch({ type: 'region', slot, region: countryRegion(c) });
          else setMissedCountry(true);
        });
        return;
      }
      dispatch({ type: 'region', slot, region: { kind: 'point', lat: p.lat, lon: p.lon, radiusKm: state.radiusKm } });
      // A name for the point instead of its coordinates: the nearest city and the country.
      void pointName(cityList, p.lat, p.lon).then((place) => dispatch({ type: 'regionPlace', slot, lat: p.lat, lon: p.lon, place }));
    },
    [state.picking, state.radiusKm, state.pickMode, state.panel, cityList],
  );

  // The colour map of the layer on the globe, to read values under the pointer.
  const [colorMap, setColorMap] = useState<ColorMap | null>(null);
  useEffect(() => {
    setColorMap(null);
    if (!state.variable) return;
    let cancelled = false;
    void loadColorMap(state.variable).then((m) => !cancelled && setColorMap(m));
    return () => {
      cancelled = true;
    };
  }, [state.variable]);

  // The value of the map layer under the pointer (read by the readout as the pointer moves).
  const layerLineAt = (p: GlobePoint): string | null => {
    let layerLine: string | null = null;
    // While two years are compared, the half of the shutter under the pointer decides the year read.
    const left = comparing && globe.current?.sideAt(p.lat, p.lon) === 'left';
    const year = left ? leftYear : state.year;
    if (state.variable === 'gistemp' && climate.data && climate.field) {
      const field = left ? leftClimate.field : climate.field;
      const meta = (left ? leftClimate.data : climate.data)?.meta ?? climate.data.meta;
      const v = field ? field.values[cellIndex(meta, p.lat, p.lon)] : NaN;
      const trend = state.gistempMode === 'trend';
      const unit = trend ? t.explore.readout.perDecade : '°C';
      const when = trend ? '' : ` (${year})`;
      layerLine = `${variableById.gistemp.name[lang]}${when}: ${Number.isFinite(v) ? `${numberFormat(lang, trend ? 2 : 1)(v)} ${unit}` : s.readout.noData}`;
    } else if (variable?.imagery?.points) {
      // Fire points of one archive day: whether a point is drawn under the pointer, and which day it is.
      const c = globe.current?.sampleImagery(p.lat, p.lon);
      const day = dateOf(variable, variable.imagery, year);
      layerLine = liveText.layerScale.fireDay(whenText({ from: day }, lang), !!c && c[3] > 40);
    } else if (variable) {
      // Any NASA GIBS layer: the colour under the pointer read back through the layer's colour map,
      // with the date that picture is of.
      const c = colorMap ? globe.current?.sampleImagery(p.lat, p.lon) : null;
      const hit = c && c[3] > 40 && colorMap ? lookup(colorMap, c[0], c[1], c[2]) : null;
      const value = hit ? entryText(variable.id, hit.entry, lang) : null;
      const img = variable.imagery;
      const when = img && !img.static ? ` (${imageryWhen(img, dateOf(variable, img, year), lang)})` : '';
      layerLine = `${variable.name[lang]}${when}: ${value ? (colorMap!.numeric ? liveText.layerScale.level(value, levelWord(hit!.at, lang)) : value) : colorMap ? liveText.layerScale.noValue : ''}`.replace(/: $/, '');
    }
    if (state.radiation) {
      // The nearest station within 25 km: a reading at a place, not a guess between stations.
      const station = nearestRad(radIndex, radiation, p.lat, p.lon);
      if (station) {
        const lt = liveText.ukraine;
        layerLine = lt.radiationAt(radLabel(station.s.usv, lang), lt.radiationLevel[radBand(station.s.usv)], numberFormat(lang, 0)(station.km));
      }
    }
    return layerLine;
  };

  const panelTitle = state.panel ? s.rail[state.panel] : '';

  // Everything that is on, in one list, each with its own off button.
  const o = s.onNow;
  const set = (part: Parameters<typeof dispatch>[0]) => () => dispatch(part);
  const onNow: OnItem[] = [
    ...[state.variable, ...[...state.extra].reverse()]
      .filter((id): id is VariableId => id !== null)
      .map((id) => ({ id: `layer-${id}`, label: variableById[id].name[lang], off: set({ type: 'layerOff', id }) })),
    ...(comparing && !state.blackout ? [{ id: 'compare', label: o.compare(leftYear, state.year), off: set({ type: 'compare', year: null }) }] : []),
    ...(state.blackout ? [{ id: 'blackout', label: o.blackout, off: set({ type: 'blackout', on: false }) }] : []),
    ...(state.liveFires ? [{ id: 'liveFires', label: o.liveFires, off: set({ type: 'set', state: { liveFires: false } }) }] : []),
    ...(state.aqi ? [{ id: 'aqi', label: o.aqi, off: set({ type: 'set', state: { aqi: false } }) }] : []),
    ...(state.radiation ? [{ id: 'radiation', label: o.radiation, off: set({ type: 'set', state: { radiation: false } }) }] : []),
    ...(state.front ? [{ id: 'front', label: o.front, off: set({ type: 'set', state: { front: false } }) }] : []),
    ...(state.attacks ? [{ id: 'attacks', label: s.war.layer, off: set({ type: 'set', state: { attacks: false } }) }] : []),
    ...(state.refineries ? [{ id: 'refineries', label: s.refinery.layer, off: set({ type: 'set', state: { refineries: false } }) }] : []),
    ...(state.war ? [{ id: 'war', label: o.war, off: set({ type: 'war', on: false }) }] : []),
    ...(state.wind ? [{ id: 'wind', label: o.wind, off: set({ type: 'set', state: { wind: false } }) }] : []),
    ...(state.field !== 'none' ? [{ id: 'field', label: o.field(liveText.weatherGlobe.fields[state.field]), off: set({ type: 'set', state: { field: 'none' } }) }] : []),
    ...(state.borders ? [{ id: 'borders', label: o.borders, off: set({ type: 'borders', on: false }) }] : []),
    ...(state.borders && state.cities ? [{ id: 'cities', label: o.cities, off: set({ type: 'set', state: { cities: false } }) }] : []),
  ];

  return (
    <main className="explore studio">
      <h1 className="visually-hidden">Earth System Detective: 3D</h1>
      <Globe
        label={t.explore.globe}
        fallback={t.explore.unavailable}
        fallbackHelp={t.explore.webglHelp}
        lang={lang}
        data={climate.overlay}
        imagery={imagery}
        extraImagery={extraImagery}
        showBorders={state.borders}
        vector={vector}
        markers={markers}
        compare={globeCompare}
        hints={globeHints}
        geo={geoLabels}
        borderLines={borderLines}
        districts={districts}
        labelLayers={state.labels}
        outlines={outlines}
        light={globeLight}
        relief={state.relief}
        fires={fires}
        stations={stationLayer}
        onStationHover={onStationHover}
        onStationPick={onStationPick}
        front={occOpen ? occVector : frontVector}
        radStations={radLayer}
        onRadHover={onRadHover}
        onRadPick={onRadPick}
        cities={globeCities}
        onCity={onCity}
        field={globeField}
        wind={globeWind}
        onHint={onHint}
        onHintHover={onHintHover}
        onFire={onFire}
        onFireHover={onFireHover}
        firePick={!state.analysisOpen && !selecting}
        onSelect={onSelect}
        describeFrame={describeFrame}
        area={area}
        onHover={onHover}
        onPick={onPick}
        onView={onView}
        onLoadingChange={setLoading}
        apiRef={globe}
      />
      <TopBar back center={<CountrySearch onFound={onFound} countriesOnly />} view="3d" />
      <Rail
        panel={state.panel}
        analysisOpen={state.analysisOpen}
        onPanel={onRailPanel}
        onAnalysis={(open) => dispatch({ type: 'analysis', open })}
      />

      {state.panel && (
        <Flyout title={panelTitle} onClose={() => dispatch({ type: 'panel', panel: null })}>
          {state.panel === 'layers' && (
            <LayersPanel
              variable={state.variable}
              extra={state.extra}
              onLayerOff={(id) => dispatch({ type: 'layerOff', id })}
              mode={state.gistempMode}
              borders={state.borders}
              labels={state.labels}
              onLabels={(labels) => dispatch({ type: 'labels', labels })}
              year={state.year}
              month={state.month}
              day={state.day}
              from={state.from}
              to={state.to}
              globalValue={climate.global?.value ?? null}
              war={state.war}
              warData={war.data}
              warStatus={war.status}
              onWar={(on) => dispatch({ type: 'war', on })}
              onVariable={(id) => dispatch({ type: 'variable', id })}
              onMode={(mode) => dispatch({ type: 'mode', mode })}
              onBorders={(on) => dispatch({ type: 'borders', on })}
              cities={state.cities}
              onCities={(on) => dispatch({ type: 'set', state: { cities: on } })}
            />
          )}
          {state.panel === 'fires' && (
            <FiresPanel
              archiveDay={archiveDay}
              onArchiveDay={(date) => dispatch({ type: 'show', variable: 'fires', date, keep: true })}
              comparing={state.compare !== null}
              liveHidden={livePast}
              liveFires={state.liveFires}
              onLiveFires={(on) => dispatch({ type: 'set', state: { liveFires: on } })}
              manifest={manifest}
              manifestError={live.error}
              liveCount={liveFires && state.liveFires ? liveFires.lat.length : null}
              stories={stories}
              storyId={story?.id ?? null}
              onStory={openStory}
              onUkraine={flyUkraine}
              hotspots={hotspots}
              onHotspot={openHotspot}
            />
          )}
          {state.panel === 'ukraine' && (
            <UkrainePanel
              aqi={state.aqi}
              radiation={state.radiation}
              front={state.front}
              war={state.war}
              liveFires={state.liveFires}
              blackout={state.blackout}
              onAqi={(on) => dispatch({ type: 'set', state: { aqi: on } })}
              onRadiation={(on) => dispatch({ type: 'set', state: { radiation: on } })}
              attacks={state.attacks}
              onAttacks={(on) => dispatch({ type: 'set', state: { attacks: on } })}
              attackCount={warEvents ? warEvents.events.length : null}
              refineries={state.refineries}
              onRefineries={(on) => dispatch({ type: 'set', state: { refineries: on } })}
              onFront={(on) => dispatch({ type: 'set', state: { front: on } })}
              onWar={(on) => dispatch({ type: 'war', on })}
              onLiveFires={(on) => dispatch({ type: 'set', state: { liveFires: on } })}
              onBlackout={(on) => {
                dispatch({ type: 'blackout', on });
                if (on) flyUkraine();
              }}
              onUkraine={flyUkraine}
              onOccupation={openOccupation}
              stations={aqi.stations}
              stationsError={aqi.error}
              manifest={manifest}
              versions={versions}
              versionIndex={Math.max(0, versionIndex)}
              onVersion={setVersionIndex}
              frontStatus={front.status}
              warData={war.data}
              warStatus={war.status}
            />
          )}
          {state.panel === 'cases' && <EventsPanel activeId={state.caseId} onOpen={openCase} newsId={hintId} onNews={onNews} />}
          {state.panel === 'weather' && (
            <WeatherGlobeControls
              wind={state.wind}
              field={state.field}
              manifest={manifest}
              frameTime={frame ? frame.time.toISOString() : null}
              onWind={(on) => dispatch({ type: 'set', state: { wind: on } })}
              onField={(f) => dispatch({ type: 'set', state: { field: f } })}
            />
          )}
          {state.panel === 'weather' && (
            <WeatherPanel
              place={state.weatherAt}
              regionA={state.regionA}
              regionB={state.regionB}
              onPlace={(place) => {
                dispatch({ type: 'weatherAt', place });
                globe.current?.flyTo(place.lat, place.lon, 1.8);
              }}
            />
          )}
          {state.panel === 'glossary' && <GlossaryPanel />}
          {state.panel === 'share' && <SharePanel url={shareUrl} />}
        </Flyout>
      )}

      {state.analysisOpen && (
        <AnalysisDrawer
          chartVariable={state.chartVariable}
          regionA={state.regionA}
          regionB={state.regionB}
          picking={state.picking}
          pickMode={state.pickMode}
          chartView={state.chartView}
          missedCountry={missedCountry}
          cities={cityList}
          onPickMode={(mode) => dispatch({ type: 'pickMode', mode })}
          onPlace={onPlace}
          yearRange={chartYears}
          yearMode={state.yearMode}
          years={state.years}
          onYearMode={onYearMode}
          onToggleYear={(year) => dispatch({ type: 'toggleYear', year })}
          onPeriod={(f, tt) => dispatch({ type: 'period', from: f, to: tt })}
          shutter={comparing && !state.blackout ? [leftYear, state.year] : null}
          onChartView={(v) => dispatch({ type: 'chartView', view: v })}
          radiusKm={state.radiusKm}
          season={state.season}
          from={from}
          to={to}
          activeCase={activeCase}
          analysis={analysis}
          marks={marks}
          mapYear={showYear ? state.year : null}
          onPickYear={onPickYear}
          onClose={() => dispatch({ type: 'analysis', open: false })}
          onChartVariable={(id) => dispatch({ type: 'chartVariable', id })}
          onPick={(slot) => dispatch({ type: 'picking', slot })}
          onRemoveB={() => dispatch({ type: 'region', slot: 'B', region: null })}
          onRadius={(km) => dispatch({ type: 'radius', km })}
          onSeason={(season) => dispatch({ type: 'season', season })}
          manifest={manifest}
        />
      )}

      {cityCard && (
        <CityCard
          place={cityCard}
          manifest={manifest}
          onCompare={onCityCompare}
          onWeather={() => {
            dispatch({ type: 'weatherAt', place: { lat: cityCard.lat, lon: cityCard.lon, name: cityCard.name } });
            dispatch({ type: 'panel', panel: 'weather' });
            setCityCard(null);
          }}
          onClose={() => setCityCard(null)}
        />
      )}

      {story && !smoke.state && (
        <StoryPlayer
          key={story.id}
          story={story}
          onTime={(h) => globe.current?.setStoryTime(h)}
          onClose={() => pickStory(null)}
          onSmoke={smokeSceneFor(story.id) ? () => smoke.openStory(story, cityList ?? [], lang) : undefined}
        />
      )}
      {story && smoke.state?.kind === 'story' && (
        <SmokePlayer
          key={`${smoke.state.scene.storyId}|${smoke.state.status}`}
          scene={smoke.state.scene}
          story={story}
          status={smoke.state.status}
          towns={smoke.state.towns}
          onTime={(h) => {
            smoke.layer.setTime(h);
            if (smoke.state?.kind === 'story') globe.current?.setStoryTime(smoke.state.offset + h);
          }}
          onClose={closeSmoke}
        />
      )}
      {smoke.state?.kind === 'forecast' && (
        <ForecastPlayer
          key={`${smoke.state.hotspot.id}|${smoke.state.status}`}
          hotspot={smoke.state.hotspot}
          title={smoke.state.title}
          start={smoke.state.start}
          hours={smoke.state.hours}
          status={smoke.state.status}
          weather={smoke.state.weather}
          air={smoke.state.air}
          onTime={(h) => smoke.layer.setTime(h)}
          onClose={closeSmoke}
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
      {occOpen && !story && occ.history && (
        <OccupationPlayer
          history={occ.history}
          onPos={onOccPos}
          onClose={() => setOccOpen(false)}
          events={warEvents?.events}
          onEvent={(e) => {
            setHintId(null);
            setRefId(null);
            setCityCard(null);
            setWarId(e.id);
            if (!e.wide) globe.current?.flyTo(e.lat, e.lon, 1.25);
          }}
        />
      )}
      {occOpen && !story && !occ.history && (
        <p className="explore__status" role="status">
          {occ.status === 'error' ? liveText.occupation.error : liveText.occupation.loading}
        </p>
      )}

      {radHover && !airHover && radiation[radHover.i] && (
        <RadCard station={radiation[radHover.i]} x={radHover.x} y={radHover.y} pinned={radHover.pinned} onClose={() => setRadHover(null)} />
      )}

      {airHover && airStations[airHover.i] && (
        <AirCard
          station={airStations[airHover.i]}
          x={airHover.x}
          y={airHover.y}
          pinned={airHover.pinned}
          frame={frame}
          fires={fireData}
          onClose={() => setAirHover(null)}
        />
      )}

      <MapStyle
        relief={state.relief}
        light={state.light}
        lightOverridden={globeLight !== state.light}
        borders={state.borders}
        onRelief={(on) => dispatch({ type: 'set', state: { relief: on } })}
        onLight={(l) => dispatch({ type: 'set', state: { light: l } })}
        onBorders={(on) => dispatch({ type: 'borders', on })}
      />
      <MapControls onZoom={(f) => globe.current?.zoomBy(f)} onHome={() => globe.current?.home()} onSelect={startSelect} selectLabel={areaText.select.button} selecting={selecting} />
      {selecting && (
        <p className="area-select area-select--hint" role="status">
          {areaText.select.hint}
        </p>
      )}
      {!selecting &&
        area &&
        (() => {
          const sz = boxSize(area);
          const side = Math.max(sz.width, sz.height);
          const nf = (n: number) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: n < 10 ? 1 : 0 }).format(n);
          return (
            <div className="area-select" role="group" aria-label={areaText.select.chosen('')}>
              <strong>{areaText.select.chosen(areaText.size(nf(sz.width), nf(sz.height), nf(sz.area)))}</strong>
              {side > MAX_SIDE_KM ? (
                <span className="note note--warn">{areaText.tooBig(nf(side), MAX_SIDE_KM)}</span>
              ) : (
                <Link className="chip-btn area-select__go" to={`/area?b=${boxText(area)}`}>
                  {areaText.select.open} →
                </Link>
              )}
              <button type="button" className="chip-btn" onClick={startSelect}>
                {areaText.select.again}
              </button>
              <button type="button" className="icon-btn icon-btn--bare" aria-label={s.close ?? 'Close'} onClick={() => setArea(null)}>
                <Icon name="close" size={18} />
              </button>
            </div>
          );
        })()}

      {!story && !occOpen && (dated || state.variable === 'gistemp' || state.analysisOpen) && (
        <Timeline
          year={showYear ? state.year : null}
          yearRange={yearRange}
          month={variable?.imagery?.time === 'monthly' ? state.month : null}
          from={state.variable === 'gistemp' ? state.from : from}
          to={state.variable === 'gistemp' ? state.to : to}
          periodRange={periodRange}
          playing={state.playing}
          speed={state.speed}
          canPlay={canPlay}
          compare={comparing ? leftYear : null}
          compareStart={compareStart}
          onCompare={(year) => dispatch({ type: 'compare', year })}
          onYear={(year) => dispatch(comparing ? { type: 'compareRight', year } : { type: 'year', year })}
          onMonth={(month) => dispatch({ type: 'month', month })}
          onPeriod={(f, tt) => dispatch({ type: 'period', from: f, to: tt })}
          onPlay={onPlay}
          onSpeed={(speed) => dispatch({ type: 'speed', speed })}
          playFrom={playFrom}
          onPlayFrom={(y) => {
            setPlayFrom(y);
            dispatch({ type: 'year', year: y });
          }}
          showPeriod={(state.analysisOpen && state.yearMode === 'period') || (state.variable === 'gistemp' && state.gistempMode !== 'year')}
        />
      )}

      {hintId && hintById[hintId] && (
        <HintCard
          hint={hintById[hintId]}
          onClose={() => setHintId(null)}
          onOpenCase={(id) => {
            const c = cases.find((x) => x.id === id);
            setHintId(null);
            if (c) openCase(c);
          }}
          onLayer={(id) => dispatch({ type: 'variable', id: id as VariableId })}
          onShow={onShowEvent}
          onCompare={onCompareEvent}
          onStory={onEventStory}
          onSmoke={onEventSmoke}
          onBlackout={() => {
            pickStory(null);
            dispatch({ type: 'blackout', on: true });
            flyUkraine();
          }}
        />
      )}
      {hintHover && !hintId && hintById[hintHover.id] && <HintPreview hint={hintById[hintHover.id]} x={hintHover.x} y={hintHover.y} />}
      {warId && warEvents && (state.attacks || occOpen) && (() => {
        const e = warEvents.events.find((x) => x.id === warId);
        return e ? <WarEventCard key={e.id} event={e} onClose={() => setWarId(null)} /> : null;
      })()}
      {refId && refineries && state.refineries && (() => {
        const r = plants.find((x) => x.id === refId);
        return r ? (
          <RefineryCard
            key={r.id}
            refinery={r}
            data={r.country === 'UA' && refineries.ua ? refineries.ua : refineries.ru}
            onClose={() => setRefId(null)}
            onSmoke={(s) => {
              setRefId(null);
              smoke.openRefinery({ id: r.id, name: r.name[lang], lat: r.lat, lon: r.lon }, s.date, s.fire ?? [], cityList ?? [], lang);
            }}
          />
        ) : null;
      })()}

      <OnNow items={onNow} onAllOff={() => dispatch({ type: 'allOff' })} />

      {fireCard && fireWhere && (
        <FireCard
          fire={fireInfo}
          where={fireWhere}
          frame={frame}
          x={fireCard.x}
          y={fireCard.y}
          town={(() => {
            const near = cityList ? nearestCity(cityList, fireCard.fire.lat, fireCard.fire.lon, 80) : null;
            return near ? { name: near.city[lang], km: near.km } : null;
          })()}
          war={null}
          onClose={() => setFireCard(null)}
        />
      )}
      {!airHover && !radHover && (
        <HoverReadout store={hover} lineAt={layerLineAt} fireHint={liveText.cursor.fireClick} frame={frame} fires={fireData} air={airIndex} hints={hints} />
      )}
      {loading && (
        <p className="explore__status" role="status">
          {s.imagery}
        </p>
      )}
    </main>
  );
}

/** The place under the pointer and whether a fire is there, for the readout alone. */
class HoverStore {
  private state: { point: GlobePoint | null; fire: boolean } = { point: null, fire: false };
  private listeners = new Set<() => void>();
  readonly get = () => this.state;
  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  set(p: GlobePoint | null) {
    if (p === this.state.point) return;
    this.state = { ...this.state, point: p };
    this.listeners.forEach((fn) => fn());
  }
  setFire(on: boolean) {
    if (on === this.state.fire) return;
    this.state = { ...this.state, fire: on };
    this.listeners.forEach((fn) => fn());
  }
}

/** The card under the pointer: renders on its own as the pointer moves. */
function HoverReadout({ store, lineAt, fireHint, ...rest }: { store: HoverStore; lineAt: (p: GlobePoint) => string | null; fireHint: string } & Omit<ComponentProps<typeof CursorInfo>, 'point' | 'layerLine' | 'hint'>) {
  const { point, fire } = useSyncExternalStore(store.subscribe, store.get);
  return <CursorInfo point={point} layerLine={point ? lineAt(point) : null} hint={fire ? fireHint : null} {...rest} />;
}
