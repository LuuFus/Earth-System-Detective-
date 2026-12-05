// The facts about one fire for "why does it burn" (data/fireCause.ts): read in the browser from the
// data the site already uses, each part on its own, so a part that fails leaves only itself out.

import { detectionsNear, type Detection, type FireLayer } from '../components/globe/mvt';
import { cityRadiusKm, loadCities, nearestCity } from './cities';
import { loadColorMap, lookup } from './colormaps';
import { explain, distanceToRings, landClass, persistDays, strikeNear, type Explanation, type FireFacts, type FireSpot, type LandClass, type Neighbour } from './fireCause';
import { countryAt, loadCountries } from './geo';
import { volcanoKm } from './hotspots';
import type { LiveFires, WeatherFrame } from './live';
import { fireIndex, weatherAt } from './nearby';
import { loadOccHistory } from './frontHistory';
import { loadAllRefineries } from './refineries';
import { variableById } from './variables';
import { loadWarEvents } from './warEvents';

/** The full-scale invasion: fires before it are not put down to the war. */
const WAR_FROM = '2022-02-24';

/** The fire layers of the archive (VIIRS and MODIS). */
const LAYERS: FireLayer[] = variableById.fires.imagery!.satellites ?? [];
/** VIIRS only (375 m), for "the same square kilometre on earlier days". */
const VIIRS = LAYERS.filter((l) => (l.matrix ?? '500m') === '500m');

/** The land cover map: the newest year GIBS has (MODIS MCD12Q1). */
const LAND_LAYER = 'MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual';
const LAND_DATE = variableById.landcover.imagery!.last.slice(0, 10);
const LAND_Z = 7;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * What covers the land around a place: the classes of the 7 x 7 pixels (500 m each) around it on
 * the MODIS land cover map, water left out; the commonest one, its share and the next one.
 */
export async function landAround(lat: number, lon: number): Promise<FireFacts['land']> {
  const map = await loadColorMap('landcover');
  if (!map) return null;
  const span = 288 / 2 ** LAND_Z;
  const c = Math.floor((lon + 180) / span);
  const r = Math.floor((90 - lat) / span);
  const img = await loadImage(`https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/${LAND_LAYER}/default/${LAND_DATE}/500m/${LAND_Z}/${r}/${c}.png`);
  if (!img) return null;
  const size = img.naturalWidth || 512;
  const x = Math.floor(((lon + 180) / span - c) * size);
  const y = Math.floor(((90 - lat) / span - r) * size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 7;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, x - 3, y - 3, 7, 7, 0, 0, 7, 7);
  const px = ctx.getImageData(0, 0, 7, 7).data;
  const counts = new Map<LandClass, number>();
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const hit = lookup(map, px[i], px[i + 1], px[i + 2]);
    const cls = hit?.entry.label ? landClass(hit.entry.label) : null;
    if (!cls || cls === 'water') continue;
    counts.set(cls, (counts.get(cls) ?? 0) + 1);
    total++;
  }
  if (!total) return null;
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  return { main: ranked[0][0], share: ranked[0][1] / total, second: ranked[1]?.[0] ?? null };
}

/** On how many of the earlier days VIIRS saw heat within a kilometre of the place. */
export async function persistence(lat: number, lon: number, at: number): Promise<FireFacts['persist']> {
  const days = persistDays(at);
  const seen = await Promise.all(days.map((d) => detectionsNear(VIIRS, d, lat, lon, 1)));
  const read = seen.filter((x): x is Detection[] => x !== null);
  if (read.length < 4) return null;
  return { sampled: read.length, hot: read.filter((x) => x.length > 0).length };
}

const settle = <T,>(p: Promise<T>, fallback: T): Promise<T> => p.catch(() => fallback);

/** Where the fire is: the clicked spot and its neighbours, from the live layer or an archive day. */
export type FireWhere =
  | { kind: 'live'; fires: LiveFires; index: number; built: string }
  | { kind: 'archive'; date: string; lat: number; lon: number };

export type FireReport = { spot: FireSpot; facts: FireFacts; explanation: Explanation; satellite: string | null };

/** The detection itself, its neighbours and the facts around it; null when no detection is there. */
export async function fireReport(where: FireWhere, lang: 'uk' | 'en', frame: WeatherFrame | null): Promise<FireReport | null> {
  let spot: FireSpot;
  let around: Neighbour[];
  let hours: number;
  let satellite: string | null = null;
  if (where.kind === 'live') {
    const f = where.fires;
    const i = where.index;
    const built = Date.parse(where.built);
    spot = { lat: f.lat[i], lon: f.lon[i], at: built - f.ageMin[i] * 60_000, frp: f.frp[i], night: (f.flags[i] & 1) === 1, high: (f.flags[i] & 2) === 2, low: false };
    around = fireIndex(f)
      .within(spot.lat, spot.lon, 30)
      .map(({ i: j, km }) => ({ km, frp: f.frp[j], night: (f.flags[j] & 1) === 1, at: built - f.ageMin[j] * 60_000 }));
    hours = 48;
  } else {
    const list = await detectionsNear(LAYERS, where.date, where.lat, where.lon, 30);
    if (!list?.length) return null;
    // The detection the click meant: the nearest one within 3 km.
    const near = list as (Detection & { km: number })[];
    if (near[0].km > 3) return null;
    const d = near[0];
    spot = { lat: d.lat, lon: d.lon, at: d.at, frp: d.frp, night: d.night, high: d.high, low: d.low };
    satellite = d.satellite;
    // Around the detection itself (the click may be a little off it).
    around = near.map((n) => ({ km: Math.hypot((n.lat - d.lat) * 111.32, (n.lon - d.lon) * 111.32 * Math.cos((d.lat * Math.PI) / 180)), frp: n.frp, night: n.night, at: n.at })).filter((n) => n.km <= 30);
    hours = 24;
  }
  const { lat, lon, at } = spot;
  const nearUa = lat > 43.5 && lat < 53.5 && lon > 21.5 && lon < 41.5;
  const [land, persist, cities, country, plants, events, occ, shapes] = await Promise.all([
    settle(landAround(lat, lon), null),
    settle(persistence(lat, lon, at), null),
    settle(loadCities(), null),
    settle(countryAt(lat, lon), null),
    settle(loadAllRefineries(), null),
    nearUa ? settle(loadWarEvents(), null) : Promise.resolve(null),
    nearUa ? settle(loadOccHistory(), null) : Promise.resolve(null),
    nearUa ? settle(loadCountries(), null) : Promise.resolve(null),
  ]);

  // The nearest refinery of the strike data, and a strike on it a little before the fire.
  let refinery: FireFacts['refinery'] = null;
  for (const r of plants ? [...plants.ru.refineries, ...(plants.ua?.refineries ?? [])] : []) {
    const km = Math.hypot((r.lat - lat) * 111.32, (r.lon - lon) * 111.32 * Math.cos((lat * Math.PI) / 180));
    if (km > 6 || (refinery && km >= refinery.km)) continue;
    const struck = r.strikes.find((s) => {
      if (s.date.length < 10) return false;
      const dt = (at - Date.parse(`${s.date}T00:00:00Z`)) / 86_400_000;
      return dt >= -1 && dt <= 7;
    });
    refinery = { name: r.name[lang], km, struck: struck?.date ?? null };
  }

  const strike = events ? strikeNear(events.events, lat, lon, at) : null;
  // In Ukraine, from the full-scale invasion on: how far the occupied territory was in the week of
  // the fire (DeepState; the first week, 3 April 2022, for the weeks before it), and Russia, which
  // shells the border regions from across it. An older fire is not read as the war at all.
  const ua = country?.code === 'UA';
  const day = new Date(at).toISOString().slice(0, 10);
  const wartime = ua && day >= WAR_FROM;
  const weeks = occ?.frames.filter((f) => !f.pre) ?? [];
  const week = wartime ? ([...weeks].reverse().find((f) => f.date <= day) ?? weeks[0]) : undefined;
  const frontKm = week ? Math.round(distanceToRings(week.rings, lat, lon)) : null;
  const ru = wartime ? shapes?.get('RU') : null;
  const borderKm = ru ? Math.round(distanceToRings(ru.rings, lat, lon)) : null;
  const city = cities ? nearestCity(cities, lat, lon, 60) : null;
  const vk = volcanoKm(lat, lon);
  const wx = frame && where.kind === 'live' ? weatherAt(frame, lat, lon) : null;

  const facts: FireFacts = {
    spot,
    around,
    hours,
    land,
    persist,
    volcanoKm: Number.isFinite(vk) ? vk : null,
    refinery,
    frontKm,
    borderKm,
    strike: strike ? { title: strike.title[lang], date: strike.date, km: strike.km } : null,
    town: city ? { name: city.city[lang], km: city.km, inside: city.km <= Math.max(1.5, cityRadiusKm(city.city)) } : null,
    country: country?.code ?? null,
    weather: wx ? { temp: wx.temp, wind: wx.wind, precip: wx.precip } : null,
  };
  return { spot, facts, explanation: explain(facts), satellite };
}
