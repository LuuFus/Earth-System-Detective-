// The report on an area chosen on the globe (/area?b=s,w,n,e): what covers it, its soil and relief,
// water and floods, climate, fires, people and roads, and in Ukraine the war; then plain answers —
// can one build a house, farm, what grows, are solar panels worth it — each with its facts; and
// questions to Gemini with the user's own key.

import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AreaMap } from '../components/AreaMap';
import { Explain, type SoilTypeAnswer, type StatId } from '../components/area/Explain';
import { FireList } from '../components/area/FireList';
import { HeightPicture } from '../components/area/HeightPicture';
import { Seasons } from '../components/area/Seasons';
import { TopBar } from '../components/TopBar';
import { boxSize, boxText, centre, MAX_SIDE_KM, parseBox, readArea, type AreaFacts, type AreaPart, type Box, type Osm, type Place } from '../data/area';
import { firmsEvents, mergeFires } from '../data/areaFires';
import { coveredKm, nearestOnLines, placesFrom, routeTo, settlementOutline, type LatLon, type Route } from '../data/areaPlaces';
import { cropsFor, farmVerdict, fertility, fireRisk, floodRisk, houseVerdict, solarVerdict, terrain, type Level, type Risk, type Why } from '../data/areaVerdict';
import { bedHeights, checkedRiverKm, type Bed } from '../data/floodZone';
import { askGemini, GeminiError, getGeminiKey, setGeminiKey } from '../data/gemini';
import { useMyCity, type City } from '../data/city';
import { distanceKm } from '../data/nearby';
import { bigWaterNear, climateCached, climateYear, dailyAt, farPoint, fromPower, KYIV_CLIMATE, seaByProbe, type ClimateYear } from '../data/seasons';
import { countryExact } from '../data/geo';
import { soilType } from '../data/soil';
import { variableById } from '../data/variables';
import { wrbName, useAreaText } from '../i18n/area';
import { useExplainText } from '../i18n/areaExplain';
import { useI18n } from '../i18n/I18n';

type SoilTypeState = SoilTypeAnswer;

const WAITING_SOIL: SoilTypeState = { status: 'wait', name: null, probability: 0, others: [] };

/** Each part: undefined while it loads, null when its source had nothing. */
function useArea(box: Box | null) {
  const [facts, setFacts] = useState<Partial<AreaFacts>>({});
  const [wrb, setWrb] = useState<SoilTypeState>(WAITING_SOIL);
  const key = box ? [box.s, box.w, box.n, box.e].join(',') : '';
  useEffect(() => {
    if (!box) return;
    let live = true;
    setFacts({});
    setWrb(WAITING_SOIL);
    void readArea(box, (part: AreaPart | 'country', value) => live && setFacts((f) => ({ ...f, [part]: value })));
    const c = centre(box);
    // ISRIC answering with no class means no soil here (water, built-up); no answer at all is another thing.
    void soilType(c.lat, c.lon).then((t) => live && setWrb(!t ? { ...WAITING_SOIL, status: 'down' } : t.name ? { status: 'ok', name: t.name, probability: t.probability, others: t.others } : { ...WAITING_SOIL, status: 'none' }));
    return () => {
      live = false;
    };
    // One read per area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { facts, wrb };
}

/** Kyiv's place, for the city comparison when no city is chosen (its seasons are kept in KYIV_CLIMATE). */
const KYIV = { lat: 50.45, lon: 30.52 };
/** A city this close to the area's middle is the area itself: comparing a place with itself says nothing. */
const SAME_PLACE_KM = 15;

/**
 * The seasons of the area and what to compare them with, read from the daily weather after the page
 * has shown its first screen. Every answer is kept with the area (and city) it was found for, so an
 * old one is never shown after the area changes. `mine` is undefined while it loads and null when
 * the daily data could not be read; `far` and `city` are undefined until they are known, null when
 * there is nothing to compare with.
 */
function useSeasons(box: Box | null, osm: Osm | null | undefined, myCity: City | null) {
  const key = box ? boxText(box) : '';
  // What the map told about the coast: not yet, nothing (it failed), only places (the lines request failed), or everything.
  const osmState = osm === undefined ? 'wait' : osm === null ? 'none' : osm.linesKnown ? 'lines' : 'places';
  const cityKey = `${key}|${myCity?.lat}|${myCity?.lon}`;
  const [mine, setMine] = useState<{ key: string; v: ClimateYear | null } | null>(null);
  const [far, setFar] = useState<{ key: string; v: { climate: ClimateYear; kind: 'sea' | 'lake'; name: string; km: number } | null } | null>(null);
  const [city, setCity] = useState<{ key: string; v: { name: string | null; at: LatLon; climate: ClimateYear } | null } | null>(null);
  useEffect(() => {
    if (!box) return;
    let live = true;
    const c = centre(box);
    dailyAt(c)
      .then((d) => (d ? climateYear(d, c.lat < 0) : null))
      .catch(() => null)
      .then((v) => live && setMine({ key, v }));
    return () => {
      live = false;
    };
    // One read per area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!box || osm === undefined) return;
    const c = centre(box);
    let live = true;
    const done = (v: NonNullable<typeof far>['v']) => live && setFar({ key, v });
    // Without the coast lines the sea is looked for by probing for water around the area.
    const findWater = async () => (osm && bigWaterNear(osm, c)) || (!osm?.linesKnown ? await seaByProbe(c, async (p) => !!(await countryExact(p.lat, p.lon))) : null);
    void findWater()
      .catch(() => null)
      .then((water) => {
        if (!water) return done(null);
        return farPoint(c, water.at)
          .then(async (p) => {
            const d = p ? await dailyAt(p) : null;
            return p && d ? { climate: climateYear(d, p.lat < 0), kind: water.kind, name: water.name, km: distanceKm(c.lat, c.lon, p.lat, p.lon) } : null;
          })
          .catch(() => null)
          .then(done);
      });
    return () => {
      live = false;
    };
    // Looked up once the area's water is known, once per area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, osmState]);
  useEffect(() => {
    if (!box) return;
    let live = true;
    const kyiv = { name: null, at: KYIV, climate: KYIV_CLIMATE };
    (myCity ? climateCached(myCity).catch(() => null) : Promise.resolve(null))
      .then((c) => (myCity && c ? { name: myCity.name, at: { lat: myCity.lat, lon: myCity.lon }, climate: c } : kyiv))
      .then((v) => live && setCity({ key: cityKey, v }));
    return () => {
      live = false;
    };
    // One read per area and chosen city.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cityKey]);
  const here = box ? centre(box) : null;
  const cityNow = city?.key === cityKey ? city.v : undefined;
  return {
    mine: mine?.key === key ? mine.v : undefined,
    far: far?.key === key ? far.v : undefined,
    // The city is skipped when it is the area itself.
    city: cityNow && here && distanceKm(here.lat, here.lon, cityNow.at.lat, cityNow.at.lon) >= SAME_PLACE_KM ? cityNow : null,
  };
}

/** A river this close to the area (km) gets the "+N m" slider; a farther one does not flood it. */
const RIVER_NEAR_KM = 10;

type RiverBed = { state: 'wait' | 'unchecked' | 'noRiver' | 'failed'; bed: null } | { state: 'ok'; bed: Bed[] };

/**
 * The river's level along its bed, for the "+N m" slider: read from the height tiles the slider
 * paints with, once OpenStreetMap has found a river within 10 km. Rivers that could not be checked
 * (the request for them failed) are said to be unchecked, never absent. The answer is kept with the
 * bed points it was read for, so an old area's river is never painted on a new one.
 */
function useRiverBed(osm: Osm | null | undefined): RiverBed {
  const river = osm?.linesKnown && osm.river && osm.river.km <= RIVER_NEAR_KM ? osm.river : null;
  const key = river ? river.points.map((p) => `${p.lat},${p.lon}`).join(';') : '';
  const [read, setRead] = useState<{ key: string; bed: Bed[] | null } | null>(null);
  useEffect(() => {
    if (!river) return;
    let live = true;
    void bedHeights(river.points)
      .catch(() => null)
      .then((bed) => live && setRead({ key, bed }));
    return () => {
      live = false;
    };
    // One read per river bed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (osm === undefined) return { state: 'wait', bed: null };
  if (!osm?.linesKnown) return { state: 'unchecked', bed: null };
  if (!river) return { state: 'noRiver', bed: null };
  if (read?.key !== key) return { state: 'wait', bed: null };
  return read.bed ? { state: 'ok', bed: read.bed } : { state: 'failed', bed: null };
}

const LEVEL_CLASS: Record<Level, string> = { good: 'good', fair: 'fair', poor: 'poor', unknown: 'unknown' };
const RISK_CLASS: Record<Risk, string> = { high: 'poor', medium: 'fair', low: 'good', none: 'good', unknown: 'unknown' };

type Outline = Awaited<ReturnType<typeof settlementOutline>>;

/**
 * The road route to the nearest settlement and that settlement's borders, for the pin where it
 * rests: looked up 600 ms after the pin stops, only once OpenStreetMap's places are in, and never
 * holding anything else up. An answer is kept with the pin it was found for, so an old one is never
 * shown (or let overwrite a newer one) after the pin moves.
 */
function useRouteAndOutline(ready: boolean, pin: LatLon, nearest: (Place & { km: number }) | null, near: (Place & { km: number }) | null, places: Place[], boxKey: string) {
  const key = `${boxKey}|${pin.lat}|${pin.lon}`;
  const [route, setRoute] = useState<{ key: string; route: Route | null } | null>(null);
  const [outline, setOutline] = useState<{ key: string; found: Outline | 'failed' } | null>(null);
  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      const live = () => !ctrl.signal.aborted;
      if (nearest && nearest.km > 0.5) void routeTo(pin, nearest, ctrl.signal).then((r) => live() && setRoute({ key, route: r }));
      else setRoute({ key, route: null });
      settlementOutline(pin, near, places)
        .then((found) => live() && setOutline({ key, found }))
        .catch(() => live() && setOutline({ key, found: 'failed' }));
    }, 600);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
    // Looked up again when the pin or the nearest place changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, nearest?.name, nearest?.lat, nearest?.lon, near?.name]);
  return {
    route: route?.key === key ? route : null,
    outline: outline?.key === key ? outline : null,
  };
}

export default function Area() {
  const [params] = useSearchParams();
  const box = useMemo(() => parseBox(params.get('b')), [params]);
  const t = useAreaText();
  const { lang } = useI18n();
  const nf = (n: number, digits = 0) => (Number.isFinite(n) ? new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: digits }).format(n) : '—');
  /** One decimal always ("1,0"), for the walk to the road in km. */
  const nf1 = (n: number) => (Number.isFinite(n) ? new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n) : '—');
  const size = box ? boxSize(box) : null;
  const tooBig = size ? Math.max(size.width, size.height) > MAX_SIDE_KM : false;
  const { facts, wrb } = useArea(box && !tooBig ? box : null);
  const [myCity] = useMyCity();
  const seasons = useSeasons(box && !tooBig ? box : null, facts.osm, myCity);
  const riverBed = useRiverBed(facts.osm);
  const place = facts.osm?.places[0] ?? null;
  const country = facts.country ? facts.country[lang] : null;
  // The nearest settlement in OpenStreetMap, or else the nearest town of the site's own list.
  const title = place ? t.title(place.name) : facts.town ? t.title(facts.town.name[lang], facts.town.km) : t.title(null);
  // The pin the distances are measured from: the middle of the area until the user drags it (a new area starts again in its middle).
  const boxKey = box ? boxText(box) : '';
  const [dragged, setDragged] = useState<{ key: string; p: LatLon } | null>(null);
  const pin = dragged?.key === boxKey ? dragged.p : box ? centre(box) : { lat: 0, lon: 0 };
  const osmPlaces = facts.osm?.placesAll;
  const fromPin = useMemo(() => placesFrom(osmPlaces ?? [], { lat: pin.lat, lon: pin.lon }), [osmPlaces, pin.lat, pin.lon]);
  // The nearest place on the area or within 1.5 km of the pin: the one outlined when no settlement contains the pin.
  const nearPin = useMemo(() => fromPin.find((p) => p.inside || p.km <= 1.5) ?? null, [fromPin]);
  const lookup = useRouteAndOutline(osmPlaces !== undefined, pin, fromPin[0] ?? null, nearPin, fromPin, boxKey);
  // Every fire of the area (burnt areas from EFFIS and the FIRMS events), once both sources have answered.
  const effis = facts.effis;
  const firmsDays = facts.fires?.days;
  const allFires = useMemo(() => (effis === undefined || facts.fires === undefined ? null : mergeFires(effis?.fires ?? [], firmsEvents(firmsDays ?? []))), [effis, facts.fires, firmsDays]);
  // Null is a source that did not answer: both null means the fires could not be checked at all.
  const firesDown = effis === null && facts.fires === null;
  const firesPartial = effis === null || facts.fires === null || (effis?.missing.length ?? 0) > 0;
  const burns = useMemo(() => (allFires ?? []).filter((f) => f.outline).map((f) => ({ id: f.id, year: Number(f.start.slice(0, 4)), rings: f.outline! })), [allFires]);
  const [focus, setFocus] = useState<{ tick: number; points: LatLon[] } | null>(null);
  const showFire = (id: string) => {
    const f = allFires?.find((x) => x.id === id);
    if (!f) return;
    setFocus((cur) => ({ tick: (cur?.tick ?? 0) + 1, points: f.outline ? f.outline.flat() : [{ lat: f.lat, lon: f.lon }] }));
    document.getElementById('area-map')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    document.title = `${title} · Earth System Detective`;
  }, [title]);
  // The one "What is this?" panel open under the number cards, if any.
  const explainText = useExplainText();
  const [explain, setExplain] = useState<StatId | null>(null);
  const closeExplain = (id: StatId) => {
    setExplain(null);
    document.getElementById(`area-what-${id}`)?.focus();
  };
  // The soil-type sentence of the answers opens the soil panel and brings it into view.
  const openSoil = () => {
    setExplain('soilType');
    requestAnimationFrame(() => {
      const panel = document.getElementById('area-explain-soilType');
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };

  if (!box || tooBig || !size) {
    return (
      <main className="war area">
        <TopBar back sources />
        <div className="war__inner">
          <header className="war__head">
            <p className="about__kicker">{t.kicker}</p>
            <h1 className="city__title">{t.title(null)}</h1>
            <p className="city__lead">{tooBig && size ? t.tooBig(nf(Math.max(size.width, size.height)), MAX_SIDE_KM) : t.noBox}</p>
            <Link className="chip-btn" to="/explore">
              {t.toGlobe}
            </Link>
          </header>
        </div>
      </main>
    );
  }

  const f = facts as AreaFacts;
  const all = { ...f, box } as AreaFacts;
  const why = (w: Why) => t.why(w, nf);
  /** A shift in °C with its sign, as "−3,2". */
  const signed = (x: number) => `${x > 0 ? '+' : '−'}${nf(Math.abs(x), 1)}`;
  const loaded = (part: AreaPart) => facts[part] !== undefined;
  const fert = fertility(f.soil, wrb.name);
  const flood = floodRisk(all);
  const fire = fireRisk(all);
  const relief = terrain(all);
  const house = houseVerdict(all);
  const farm = farmVerdict(all, wrb.name);
  const solar = solarVerdict(all);
  const crops = cropsFor(all);
  const areaText = nf(size.area, size.area < 10 ? 1 : 0);
  const sizeText = t.size(nf(size.width, size.width < 10 ? 1 : 0), nf(size.height, size.height < 10 ? 1 : 0), nf(size.area, size.area < 10 ? 1 : 0));
  const pctOf = (x: number) => (x > 0 && x < 0.0005 ? '<0,1%' : `${nf(x * 100, x < 0.1 ? 1 : 0)}%`);
  const landYear = variableById.landcover.imagery?.last.slice(0, 4) ?? '';
  const spacing = f.relief ? nf(f.relief.spacingKm, 1) : '—';
  const everWater = f.water ? f.water.permanent + f.water.sometimes + f.water.seldom : NaN;
  const ready = (['land', 'relief', 'soil', 'climate', 'water', 'osm', 'fires'] as AreaPart[]).every(loaded);

  // The stat cards: a value, what it is, and its source; a part still loading shows "…". Each has a "What is this?" panel.
  const stat = (id: StatId, part: AreaPart, value: string | null, label: string, source: string) => ({ id, part, value: !loaded(part) ? '…' : (value ?? '—'), label, source });
  const stats = [
    stat('height', 'relief', f.relief ? `${nf(f.relief.min)}–${nf(f.relief.max)} ${t.units.m}` : null, t.stats.height, t.sources.relief),
    stat('rain', 'climate', f.climate ? `${nf(f.climate.rain)} ${t.units.mm}` : null, t.stats.rain, t.sources.climate),
    stat('temp', 'climate', f.climate ? `${nf(f.climate.temp, 1)} °C` : null, t.stats.temp, t.sources.climate),
    stat('humus', 'soil', f.soil ? `${nf(f.soil.soc)} ${t.units.gkg}` : null, t.stats.humus, t.sources.soil),
    { id: 'soilType' as StatId, part: 'soil' as AreaPart, value: wrb.status === 'wait' ? '…' : wrb.name ? t.soilTypeValue(wrbName(wrb.name, lang), nf(wrb.probability), wrb.probability < 50) : '—', label: t.stats.soilType, source: t.sources.soilType },
    stat('fires', 'fires', f.fires ? `≈ ${nf(fire.perYear)}` : null, t.stats.fires, t.sources.fires),
    stat('village', 'osm', place ? (place.inside ? t.inside : `${nf(place.km, place.km < 10 ? 1 : 0)} ${t.units.km}`) : null, place ? t.stats.village(place.name) : t.stats.village('—'), t.sources.osm),
    stat('water', 'water', f.water ? `${nf(everWater * 100, everWater < 0.1 ? 1 : 0)}%` : null, f.water ? t.stats.water(pctOf(f.water.permanent), pctOf(f.water.sometimes + f.water.seldom)) : t.stats.water('—', '—'), t.sources.water),
    stat('green', 'green', f.green ? nf(f.green.ndvi, 2) : null, t.stats.green, f.green ? t.greenAt(f.green.date) : t.sources.green),
    stat('sun', 'climate', f.climate ? `${nf(f.climate.sun, 1)} ${t.units.kwh}` : null, t.stats.sun, t.sources.climate),
  ];

  // What the page adds after the first screen, as lines for Gemini; whatever is missing or NaN is left out.
  const num = (n: number | undefined, digits = 0) => (n !== undefined && Number.isFinite(n) ? nf(n, digits) : null);
  const seasonLines = seasons.mine
    ? (['winter', 'spring', 'summer', 'autumn'] as const).map((id) => {
        const x = seasons.mine!.seasons[id];
        const v = x ? [num(x.day, 1), num(x.night, 1), num(x.rain), num(x.rainyDays)] : [];
        return v.some(Boolean) ? t.factsSeason(t.seasons.names[id], v[0], v[1], v[2], v[3]) : '';
      })
    : [];
  const fireLines = (allFires ?? []).slice(0, 10).map((x) => t.factsFire(x.start, x.end, x.ha !== null ? num(x.ha) : null));
  const routeData = lookup.route?.route;
  const routeFact = routeData && routeData.source !== 'straight' && fromPin[0] ? t.factsRoute(t.fromWho(dragged?.key === boxKey), nf(routeData.km, 1), routeData.minutes, fromPin[0].name) : '';
  const outlineFound = lookup.outline && lookup.outline.found !== 'failed' ? lookup.outline.found : null;
  const outlineFact = outlineFound ? t.factsOutline(t.atPin(dragged?.key === boxKey), outlineFound.name, outlineFound.pinInside) : '';

  // Everything the page says, as text: what Gemini is told.
  const factsText = [
    `${title}. ${sizeText}${country ? `, ${country}` : ''}. ${box.s.toFixed(4)}..${box.n.toFixed(4)} N, ${box.w.toFixed(4)}..${box.e.toFixed(4)} E.`,
    ...stats.map((s) => `${s.label}: ${s.value} (${s.source})`),
    `${t.landCover}: ${(f.land?.shares ?? []).map(([k, v]) => `${t.land[k]} ${nf(v * 100)}%`).join(', ')}`,
    `${t.fertility[fert.level]}. ${fert.why.map(why).join(' ')}`,
    `${t.terrainTitle}: ${relief.why.map(why).join(' ')}`,
    `${t.flood[flood.risk]}. ${flood.why.map(why).join(' ')}`,
    f.climate ? t.climateText(nf(f.climate.rain), nf(f.climate.temp, 1), f.climate.growingMonths, nf(f.climate.frostDays), nf(f.climate.hottest), nf(f.climate.coldest), nf(f.climate.recordHot), nf(f.climate.recordCold)) : '',
    `${t.fire[fire.risk](areaText)}. ${fire.why.map(why).join(' ')}`,
    t.factsEstimates,
    f.climate?.shifted ? t.heightFix(signed(f.climate.shifted), nf(f.relief?.mean ?? NaN), nf(f.climate.cellHeight ?? NaN)) : '',
    `${t.places} (${t.fromWho(false).toLowerCase()}): ${(f.osm?.places ?? []).map((p) => `${p.name} ${nf(p.km, 1)} km`).join(', ')}`,
    `${t.house} ${t.levels.house[house.level]}. ${house.why.map(why).join(' ')}`,
    `${t.farm} ${t.levels.farm[farm.level]}. ${farm.why.map(why).join(' ')}`,
    `${t.crops}: ${crops.map((c) => `${t.cropNames[c.id]}${c.water ? ` ${t.water}` : ''}`).join(', ')}`,
    `${t.solar} ${t.levels.solar[solar.level]}. ${solar.why.map(why).join(' ')}`,
    ...seasonLines,
    fireLines.length ? `${t.factsFires}: ${fireLines.join('; ')}` : '',
    routeFact,
    outlineFact,
  ]
    .filter(Boolean)
    .join('\n');

  // The soil-type sentence links to the soil panel.
  const reasons = (list: Why[]) => (
    <ul className="area-why">
      {list.map((w, i) => (
        <li key={i} className={`area-why__item area-why__item--${w.sign > 0 ? 'plus' : w.sign < 0 ? 'minus' : 'neutral'}`}>
          {w.k === 'wrb' ? (
            <a
              className="area-why__link"
              href="#area-explain-soilType"
              onClick={(e) => {
                e.preventDefault();
                openSoil();
              }}
            >
              {why(w)}
            </a>
          ) : (
            why(w)
          )}
        </li>
      ))}
    </ul>
  );
  // The way by road to the nearest settlement and whether the pin is inside one (both load after the first screen).
  const moved = dragged?.key === boxKey;
  const nearest = fromPin[0] ?? null;
  const routeLine = (() => {
    if (!nearest || nearest.km <= 0.5) return null;
    const from = t.fromWho(moved);
    if (!lookup.route) return <p className="note">{t.routeLoading}</p>;
    const r = lookup.route.route;
    if (!r) return null;
    // The way on foot to the road: not said under 20 m, in metres under 1 km, else in km with one decimal.
    const walkM = Math.round(r.walkKm * 1000);
    const walk = walkM < 20 ? null : walkM < 1000 ? `${nf(walkM)} ${t.units.m}` : `${nf1(r.walkKm)} ${t.units.km}`;
    return <p>{r.source === 'straight' ? t.routeStraight(from, nearest.name, nf(r.km, r.km < 10 ? 1 : 0), r.why) : t.routeBy(from, nearest.name, nf(r.km, r.km < 10 ? 1 : 0), r.minutes, walk)}</p>;
  })();
  const outlineLine = (() => {
    if (!lookup.outline) return <p className="note">{t.outlineLoading}</p>;
    const o = lookup.outline.found;
    if (o === 'failed') return <p className="note">{t.outlineFailed}</p>;
    if (!o) return <p className="note">{t.outlineNone(t.ofPin(moved))}</p>;
    if (o.pinInside) return <p>{t.outlineIn(t.atPin(moved), o.name)}</p>;
    // Outlined, but not the pin's own settlement: say how far it is from the pin and on which side.
    const place = fromPin.find((p) => p.name === o.name);
    return <p>{place ? t.outlineNearby(t.ofPin(moved), o.name, nf(place.km, place.km < 10 ? 1 : 0), t.dirs[place.dir]) : t.outlineNone(t.ofPin(moved))}</p>;
  })();
  // Roads and power lines: the verdict's lines (from the middle) until the pin is moved, then from the pin.
  const km1 = (km: number) => nf(km, 1);
  const pinLines = (() => {
    if (!f.osm || dragged?.key !== boxKey) return reasons(house.why.filter((w) => ['road', 'noRoad', 'power'].includes(w.k)));
    if (!f.osm.linesKnown) return null;
    // Roads were read only up to 0.06 degrees around the box: a line is only called absent within that reach.
    const reach = coveredKm(box, 0.06, pin);
    if (reach < 1) return <p className="note">{t.linesNotChecked}</p>;
    const road = nearestOnLines(f.osm.roads, pin);
    const line = nearestOnLines(f.osm.power, pin);
    const reachText = nf(Math.floor(reach), 0);
    return (
      <ul className="area-why">
        {road && road.km <= reach ? (
          <li className="area-why__item area-why__item--plus">{t.roadFromPin(km1(road.km))}</li>
        ) : (
          <li className="area-why__item area-why__item--minus">{t.noRoadFromPin(reachText)}</li>
        )}
        {line && line.km <= reach ? (
          <li className="area-why__item area-why__item--plus">{t.powerFromPin(km1(line.km))}</li>
        ) : (
          <li className="area-why__item area-why__item--neutral">{t.noPowerFromPin(reachText)}</li>
        )}
      </ul>
    );
  })();
  // Under the slider, or why there is none. "No river" says only how far from the area's edges was
  // searched (whole km, at its pole-ward edge, where the east-west reach is shortest); the slider
  // itself shows for a river up to 10 km away, which may be found farther north or south.
  const riverSearchKm = nf(Math.floor(checkedRiverKm(Math.max(Math.abs(box.s), Math.abs(box.n)))));
  const riverNote = riverBed.state === 'ok' ? t.rise.note : riverBed.state === 'noRiver' ? t.rise.noRiver(riverSearchKm) : t.rise[riverBed.state];
  // The height picture's caption: rivers were read and none was found near (not "its level is unknown").
  const noRiverKm = f.osm?.linesKnown && !f.osm.river ? riverSearchKm : null;
  const badge = (cls: string, text: string) => <span className={`area-badge area-badge--${cls}`}>{text}</span>;
  const wait = (part: AreaPart) => (!loaded(part) ? <p className="note area-wait">{t.loading}</p> : facts[part] === null ? <p className="note">{t.noData}</p> : null);

  return (
    <main className="war area">
      <TopBar back sources />
      <div className="war__inner">
        <header className="war__head">
          <p className="about__kicker">{t.kicker}</p>
          <h1 className="city__title">{title}</h1>
          <p className="city__lead">{t.lead(sizeText, country)}</p>
          <nav className="war__nav" aria-label={t.kicker}>
            {(['answers', 'map', 'land', 'water', 'climate', 'fire', 'people', ...(f.war ? ['war'] : []), 'ask'] as (keyof typeof t.nav)[]).map((id) => (
              <a key={id} className="chip-btn" href={`#area-${id}`}>
                {t.nav[id]}
              </a>
            ))}
          </nav>
        </header>

        <section id="area-map" className="area__map" aria-labelledby="area-map-h">
          <h2 id="area-map-h" className="visually-hidden">
            {t.mapTitle}
          </h2>
          <AreaMap
            box={box}
            zoneText={t.mapZone}
            floodBed={riverBed.bed}
            riseLabel={(m) => t.rise.label(nf(m))}
            floodNote={riverNote}
            riseFailed={t.rise.tilesFailed}
            fitLabel={t.mapFit}
            attribution={t.attribution}
            label={t.mapTitle}
            pin={pin}
            onPin={(p) => setDragged({ key: boxKey, p })}
            places={fromPin.slice(0, 8)}
            pinLabel={t.pinLabel}
            resetLabel={t.pinReset}
            placeLabel={(name, km) => t.placeLabel(name, nf(km, km < 10 ? 1 : 0))}
            moved={dragged?.key === boxKey}
            onReset={() => setDragged(null)}
            route={lookup.route?.route ?? null}
            outline={lookup.outline && lookup.outline.found && lookup.outline.found !== 'failed' ? lookup.outline.found.rings : null}
            burns={burns}
            burnsLabel={t.mapBurns}
            focus={focus}
          />
          <p className="note">{t.mapNote}</p>
        </section>

        <section className="war__tally" aria-labelledby="area-tally">
          <h2 id="area-tally" className="war__h2">
            {t.tallyTitle}
          </h2>
          {/* An open panel follows its card and spans the grid, so it shows under that card's row. */}
          <ul className="war-tally area-tally">
            {stats.map((s) => (
              <Fragment key={s.id}>
                <li>
                  <strong>{s.value}</strong>
                  <span>{s.label}</span>
                  <small>{s.source}</small>
                  <button
                    type="button"
                    id={`area-what-${s.id}`}
                    className="chip-btn area-tally__what"
                    aria-expanded={explain === s.id}
                    aria-controls={`area-explain-${s.id}`}
                    onClick={() => setExplain(explain === s.id ? null : s.id)}
                  >
                    {explainText.what}
                  </button>
                </li>
                {explain === s.id && (
                  <li id={`area-explain-${s.id}`} className="area-explain" tabIndex={-1}>
                    <Explain id={s.id} facts={facts} wrb={wrb} nf={nf} seasons={seasons.mine} noRiverKm={noRiverKm} />
                    <button type="button" className="chip-btn area-explain__close" onClick={() => closeExplain(s.id)}>
                      {explainText.close}
                    </button>
                  </li>
                )}
              </Fragment>
            ))}
          </ul>
          <p className="note">{t.tallyNote}</p>
        </section>

        <section id="area-answers" className="area-sec" aria-labelledby="area-answers-h">
          <h2 id="area-answers-h" className="war__h2">
            {t.answersTitle}
          </h2>
          <p className="city__lead">{t.answersNote}</p>
          {!ready && <p className="note area-wait">{t.loading}</p>}
          <div className="area-answers">
            <article className="area-answer">
              <h3>{t.house}</h3>
              {badge(LEVEL_CLASS[house.level], t.levels.house[house.level])}
              {reasons(house.why)}
            </article>
            <article className="area-answer">
              <h3>{t.farm}</h3>
              {badge(LEVEL_CLASS[farm.level], t.levels.farm[farm.level])}
              {reasons(farm.why)}
            </article>
            <article className="area-answer">
              <h3>{t.crops}</h3>
              {crops.length ? (
                <ul className="area-crops">
                  {crops.map((c) => (
                    <li key={c.id}>
                      {t.cropNames[c.id]}
                      {c.water && <small> {t.water}</small>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="note">{loaded('climate') ? t.noCrops : t.loading}</p>
              )}
              <p className="note">{t.cropsNote}</p>
            </article>
            <article className="area-answer">
              <h3>{t.solar}</h3>
              {badge(LEVEL_CLASS[solar.level], t.levels.solar[solar.level])}
              {reasons(solar.why)}
            </article>
          </div>
        </section>

        <section id="area-land" className="area-sec" aria-labelledby="area-land-h">
          <h2 id="area-land-h" className="war__h2">
            {t.landTitle}
          </h2>
          <div className="area-cols">
            <div>
              <h3 className="area-h3">{t.landCover}</h3>
              {wait('land') ?? (
                <ul className="area-bars">
                  {[...(f.land?.shares ?? []), ...(f.land && f.land.water > 0.005 ? ([['water', f.land.water]] as const) : [])].slice(0, 6).map(([k, v]) => (
                    <li key={k}>
                      <span>{t.land[k]}</span>
                      <span className="area-bars__bar" style={{ ['--w' as string]: `${Math.max(2, v * 100)}%` }} />
                      <b>{nf(v * 100)}%</b>
                    </li>
                  ))}
                </ul>
              )}
              <p className="note">{t.landAt(landYear)}</p>
            </div>
            <div>
              <h3 className="area-h3">{t.soilTitle}</h3>
              {badge(LEVEL_CLASS[fert.level], t.fertility[fert.level])}
              {wrb.status === 'wait' && <p className="note area-wait">{t.soilTypeWait}</p>}
              {wrb.status === 'none' && <p className="note">{t.soilTypeNone}</p>}
              {wrb.status === 'down' && <p className="note">{t.soilTypeDown}</p>}
              {wrb.status === 'ok' && wrb.name && (
                <p>
                  {t.soilTypeValue(wrbName(wrb.name, lang), nf(wrb.probability), wrb.probability < 50).replace(/^./, (ch) => ch.toUpperCase())}
                  {wrb.others.length > 0 && ` ${t.soilTypeNext(wrb.others.map(([n, p]) => `${wrbName(n, lang)} ${nf(p)}%`).join(', '))}`}
                </p>
              )}
              {wait('soil') ?? reasons(fert.why)}
              <p className="note">
                {t.sources.soil}; {t.sources.soilType}. {t.soilRule}
              </p>
            </div>
          </div>
          <h3 className="area-h3">{t.terrainTitle}</h3>
          {wait('relief') ?? reasons(relief.why)}
          {f.relief && <p className="note">{t.terrainSource(spacing)}</p>}
        </section>

        <section id="area-water" className="area-sec" aria-labelledby="area-water-h">
          <h2 id="area-water-h" className="war__h2">
            {t.waterTitle}
          </h2>
          {badge(RISK_CLASS[flood.risk], t.flood[flood.risk])}
          <p className="note">{t.floodEstimate}</p>
          {reasons(flood.why)}
          {f.relief && <HeightPicture min={f.relief.min} max={f.relief.max} river={f.heights?.river ?? null} riverPending={f.heights === undefined} noRiverKm={noRiverKm} />}
          {(!loaded('water') || !loaded('osm') || !loaded('heights')) && <p className="note area-wait">{t.loading}</p>}
          <p className="note">{t.waterMapNote(spacing)}</p>
          <p className="note">{t.waterSource}</p>
        </section>

        <section id="area-climate" className="area-sec" aria-labelledby="area-climate-h">
          <h2 id="area-climate-h" className="war__h2">
            {t.climateTitle}
          </h2>
          {wait('climate') ??
            (f.climate && (
              <>
                <p className="city__lead">{t.climateText(nf(f.climate.rain), nf(f.climate.temp, 1), f.climate.growingMonths, nf(f.climate.frostDays), nf(f.climate.hottest), nf(f.climate.coldest), nf(f.climate.recordHot), nf(f.climate.recordCold))}</p>
                {f.climate.shifted ? <p className="note">{t.heightFix(signed(f.climate.shifted), nf(f.relief?.mean ?? NaN), nf(f.climate.cellHeight ?? NaN))}</p> : null}
                <p className="note">{t.climateSource}</p>
                {seasons.mine === undefined ? (
                  <p className="note area-wait">{t.loading}</p>
                ) : (
                  <Seasons
                    mine={seasons.mine ?? fromPower(f.climate, centre(box).lat < 0)}
                    source={seasons.mine ? 'era5' : 'power'}
                    far={seasons.mine && seasons.far ? { climate: seasons.far.climate, water: t.seasons.waterName(seasons.far.kind, seasons.far.name), km: Math.round(seasons.far.km) } : null}
                    city={seasons.mine && seasons.city ? { name: seasons.city.name ?? t.seasons.kyiv, climate: seasons.city.climate } : null}
                    nf={nf}
                  />
                )}
              </>
            ))}
        </section>

        <section id="area-fire" className="area-sec" aria-labelledby="area-fire-h">
          <h2 id="area-fire-h" className="war__h2">
            {t.fireTitle}
          </h2>
          {badge(RISK_CLASS[fire.risk], t.fire[fire.risk](areaText))}
          {wait('fires') ?? reasons(fire.why)}
          <p className="note">{t.fireNote}</p>
          <p className="note">{t.sources.fires}</p>
          <h3 className="area-h3">{t.fires.title}</h3>
          {allFires === null ? (
            <p className="note area-wait">{t.loading}</p>
          ) : (
            <>
              {firesDown ? (
                <p className="note note--warn">{t.fires.bothDown}</p>
              ) : (
                <>
                  {effis === null && <p className="note note--warn">{t.fires.effisDown}</p>}
                  {facts.fires === null && <p className="note note--warn">{t.fires.firmsDown}</p>}
                </>
              )}
              {effis && effis.missing.length > 0 && <p className="note note--warn">{t.fires.effisMissing}</p>}
              {effis?.truncated && <p className="note note--warn">{t.fires.effisTruncated}</p>}
              {allFires.length ? (
                <FireList fires={allFires} places={osmPlaces ?? []} country={country} onShow={showFire} />
              ) : (
                !firesDown && <p className="note">{firesPartial ? t.fires.nonePartial : t.fires.none}</p>
              )}
              <p className="note">{t.fires.note}</p>
            </>
          )}
        </section>

        <section id="area-people" className="area-sec" aria-labelledby="area-people-h">
          <h2 id="area-people-h" className="war__h2">
            {t.peopleTitle}
          </h2>
          {wait('osm') ??
            (f.osm && (
              <>
                <h3 className="area-h3">{t.places}</h3>
                {fromPin.length ? (
                  <ul className="area-places">
                    {fromPin.slice(0, 8).map((p) => (
                      <li key={`${p.name}${p.lat}`}>{dragged?.key !== boxKey && p.inside ? t.fromPinInside(p.name, nf(p.km, p.km < 10 ? 1 : 0), t.dirs[p.dir]) : t.fromPin(p.name, nf(p.km, p.km < 10 ? 1 : 0), t.dirs[p.dir])}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="note">{t.noPlaces}</p>
                )}
                {routeLine}
                {outlineLine}
                {pinLines}
                <p className="note">{dragged?.key === boxKey ? `${t.pinNoteMoved} ${t.placesNoteMoved}` : t.pinNote}</p>
                {f.density !== undefined && f.density !== null && (
                  <p className="note">
                    {nf(f.density)} {t.units.perKm} · {t.sources.density}
                  </p>
                )}
                <p className="note">{t.sources.osm}</p>
                <p className="note">{t.sources.routes}</p>
              </>
            ))}
        </section>

        {f.war && (
          <section id="area-war" className="area-sec" aria-labelledby="area-war-h">
            <h2 id="area-war-h" className="war__h2">
              {t.warTitle}
            </h2>
            {f.war.occupiedEver || f.war.occupiedNow ? (
              reasons(house.why.filter((w) => ['occupiedNow', 'frontNear', 'mines'].includes(w.k)))
            ) : (
              <p className="city__lead">{f.war.earlyGap ? t.warGap : t.warNone}</p>
            )}
            <p className="note">
              {t.frontKm(f.war.frontKm)}
              {f.war.borderKm !== null && ` ${t.borderKm(f.war.borderKm)}`}
            </p>
          </section>
        )}

        <AskArea factsText={factsText} ready={ready} />

        <footer className="war__foot">
          <p className="note">{t.method}</p>
          <p className="note">{t.attribution}</p>
        </footer>
      </div>
    </main>
  );
}

/** Questions to Gemini with the user's own key, answered from the report's facts. */
function AskArea({ factsText, ready }: { factsText: string; ready: boolean }) {
  const t = useAreaText();
  const { lang } = useI18n();
  const [key, setKey] = useState(getGeminiKey);
  const [draft, setDraft] = useState('');
  const [question, setQuestion] = useState('');
  const [state, setState] = useState<{ busy: boolean; answer: string | null; model: string; error: string | null }>({ busy: false, answer: null, model: '', error: null });
  const ask = async () => {
    if (!question.trim() || !key) return;
    if (!ready) return setState({ busy: false, answer: null, model: '', error: t.errors.wait });
    setState({ busy: true, answer: null, model: '', error: null });
    try {
      const r = await askGemini(key, factsText, question.trim(), lang);
      setState({ busy: false, answer: r.text, model: r.model, error: null });
    } catch (e) {
      const kind = e instanceof GeminiError ? e.kind : 'other';
      setState({ busy: false, answer: null, model: '', error: kind === 'other' ? `${t.errors.other}: ${e instanceof Error ? e.message : String(e)}` : t.errors[kind] });
    }
  };
  return (
    <section id="area-ask" className="area-sec area-ask" aria-labelledby="area-ask-h">
      <h2 id="area-ask-h" className="war__h2">
        {t.askTitle}
      </h2>
      <p className="city__lead">{t.askNote}</p>
      {!key ? (
        <form
          className="area-ask__key"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            setGeminiKey(draft.trim());
            setKey(draft.trim());
            setDraft('');
          }}
        >
          <label>
            <span>{t.keyLabel}</span>
            <input type="password" autoComplete="off" spellCheck={false} value={draft} onChange={(e) => setDraft(e.target.value)} />
          </label>
          <button type="submit" className="chip-btn">
            {t.keySave}
          </button>
          <a className="chip-btn" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
            {t.keyGet} ↗
          </a>
          <p className="note">{t.keyNote}</p>
        </form>
      ) : (
        <form
          className="area-ask__form"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <label>
            <span>{t.question}</span>
            <textarea rows={2} value={question} placeholder={t.placeholder} onChange={(e) => setQuestion(e.target.value)} />
          </label>
          <div className="area-ask__row">
            <button type="submit" className="chip-btn area-ask__go" disabled={state.busy || !question.trim()}>
              {state.busy ? t.asking : t.ask}
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => {
                setGeminiKey('');
                setKey('');
              }}
            >
              {t.keyForget}
            </button>
          </div>
        </form>
      )}
      {state.error && <p className="note note--warn">{state.error}</p>}
      {state.answer && (
        <div className="area-ask__answer" aria-live="polite">
          <p className="note">{t.answerBy(state.model)}</p>
          {state.answer
            .replace(/\*\*(.+?)\*\*/g, '$1')
            .split(/\n+/)
            .filter((p) => p.trim())
            .map((p, i) => (
              <p key={i}>{p.replace(/^\s*[-*]\s+/, '• ')}</p>
            ))}
        </div>
      )}
    </section>
  );
}
