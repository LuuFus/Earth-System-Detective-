// Why a fire burns: what the data around one fire detection says, and the cause that follows from
// it, with how sure that is. Every reason is a fact read from data:
// - the detection itself (NASA FIRMS: power, day or night, confidence) and the others around it
//   (how many, how strong, whether they burn day and night);
// - what covers the land there (MODIS land cover, MCD12Q1, 500 m);
// - whether the same square kilometre burned on many earlier days (a gas flare, a plant or a volcano
//   does; a field or a forest does not), from the VIIRS archive;
// - known places: volcanoes, the oil refineries in the strike data, the front line (DeepState),
//   recorded Russian strikes, towns;
// - the season: fires of a kind that come back every year in that region at that time (the
//   well-known burning seasons NASA describes), only ever as support for what the data shows.
// When the data does not point anywhere, the answer says so.

import { distanceKm } from './nearby';

export type LandClass = 'forest' | 'shrub' | 'savanna' | 'grass' | 'wetland' | 'crop' | 'cropmix' | 'urban' | 'snow' | 'barren' | 'water';

/** A detection: where and when, and what the satellite measured. */
export type FireSpot = {
  lat: number;
  lon: number;
  /** When it was seen, ms (UTC). */
  at: number;
  /** Fire radiative power, MW. */
  frp: number;
  night: boolean;
  high: boolean;
  low: boolean;
};

/** Another detection near the fire (the same 48 hours, or the same archive day). */
export type Neighbour = { km: number; frp: number; night: boolean; at: number };

export type FireFacts = {
  spot: FireSpot;
  /** Detections within 30 km (the fire itself included), nearest first. */
  around: Neighbour[];
  /** Hours the neighbours cover: 48 for the live layer, 24 for an archive day. */
  hours: number;
  /** What covers the land around the fire: the commonest class and its share; null when unknown. */
  land: { main: LandClass; share: number; second: LandClass | null } | null;
  /** Earlier days checked for heat in the same square kilometre, and on how many of them it was there. */
  persist: { sampled: number; hot: number } | null;
  volcanoKm: number | null;
  refinery: { name: string; km: number; struck: string | null } | null;
  /** The front: distance to occupied territory (DeepState, latest), 0 inside it. Null away from Ukraine. */
  frontKm: number | null;
  /** In Ukraine: the distance to Russia, which shells the border regions. */
  borderKm: number | null;
  /** A recorded Russian strike within 20 km and two days of the fire. */
  strike: { title: string; date: string; km: number } | null;
  /** The nearest town and whether the fire is inside its built-up area. */
  town: { name: string; km: number; inside: boolean } | null;
  country: string | null;
  weather: { temp: number; wind: number; precip: number } | null;
};

export type CauseId = 'volcano' | 'flare' | 'refinery' | 'strike' | 'war' | 'agri' | 'forest' | 'grass' | 'savanna' | 'shrub' | 'wetland' | 'urban' | 'unknown';
export type Confidence = 'high' | 'medium' | 'low' | 'none';

/** Evidence, as keys with numbers; the card puts them into words. */
export type Evidence =
  | { k: 'volcano'; km: number }
  | { k: 'persist'; hot: number; sampled: number }
  | { k: 'notPersist'; sampled: number }
  | { k: 'refinery'; name: string; km: number }
  | { k: 'refineryStruck'; name: string; date: string }
  | { k: 'strike'; title: string; date: string; km: number }
  | { k: 'front'; km: number }
  | { k: 'border'; km: number }
  | { k: 'occupied' }
  | { k: 'land'; land: LandClass; share: number }
  | { k: 'scattered'; n: number; km: number; medianFrp: number }
  | { k: 'cluster'; n: number; totalFrp: number }
  | { k: 'dayNight'; day: number; night: number }
  | { k: 'dayOnly'; n: number }
  | { k: 'power'; frp: number }
  | { k: 'single' }
  | { k: 'season'; season: SeasonId }
  | { k: 'town'; name: string; km: number }
  | { k: 'dry'; temp: number; wind: number }
  | { k: 'lowConfidence' };

/** Regions where a kind of fire comes back at the same time every year. */
export type SeasonId = 'riceStubble' | 'wheatStubble' | 'seAsia' | 'sahel' | 'southAfrica' | 'ukraineStubble' | 'springGrass' | 'amazon' | 'indonesia' | 'northAustralia' | 'boreal' | 'westNorthAmerica' | 'mesoamerica';

type Season = { id: SeasonId; box: [number, number, number, number]; months: number[]; lands: LandClass[] };
/** [south, west, north, east], months 1-12, the land the season's fires are on. */
const SEASONS: Season[] = [
  // Punjab, Haryana and the plain of the Ganges: rice straw burned after the harvest before wheat is sown.
  { id: 'riceStubble', box: [24, 68, 33, 88], months: [10, 11], lands: ['crop', 'cropmix'] },
  { id: 'wheatStubble', box: [24, 68, 33, 88], months: [4, 5], lands: ['crop', 'cropmix'] },
  // Mainland South-East Asia: fields and forest cleared by fire before the rains.
  { id: 'seAsia', box: [10, 92, 28, 110], months: [2, 3, 4], lands: ['crop', 'cropmix', 'forest', 'savanna', 'shrub'] },
  // Africa's savannas burn in their dry season: north of the equator in winter, south of it in winter there.
  { id: 'sahel', box: [0, -18, 16, 45], months: [11, 12, 1, 2, 3], lands: ['savanna', 'grass', 'shrub', 'crop', 'cropmix'] },
  { id: 'southAfrica', box: [-35, 10, 0, 42], months: [5, 6, 7, 8, 9, 10], lands: ['savanna', 'grass', 'shrub', 'crop', 'cropmix'] },
  // Ukraine, southern Russia and Kazakhstan: stubble after the grain harvest, dry grass in spring.
  { id: 'ukraineStubble', box: [44, 22, 56, 80], months: [7, 8, 9], lands: ['crop', 'cropmix', 'grass'] },
  { id: 'springGrass', box: [44, 22, 60, 135], months: [3, 4, 5], lands: ['crop', 'cropmix', 'grass', 'wetland', 'savanna'] },
  // The Amazon and the Cerrado: forest cleared and pastures burned in the dry season.
  { id: 'amazon', box: [-25, -75, 5, -40], months: [7, 8, 9, 10], lands: ['forest', 'savanna', 'grass', 'crop', 'cropmix', 'shrub'] },
  // Sumatra and Kalimantan: land clearing, and the peat under it catching fire.
  { id: 'indonesia', box: [-8, 95, 6, 120], months: [8, 9, 10], lands: ['forest', 'wetland', 'crop', 'cropmix', 'savanna'] },
  // Northern Australia's savannas, burned early in the dry season to prevent worse fires later.
  { id: 'northAustralia', box: [-20, 120, -10, 146], months: [5, 6, 7, 8, 9, 10, 11], lands: ['savanna', 'grass', 'shrub'] },
  // The northern forests: Siberia, Canada and Alaska in summer, many fires lit by lightning.
  { id: 'boreal', box: [55, -170, 72, -50], months: [5, 6, 7, 8], lands: ['forest', 'shrub', 'wetland', 'savanna'] },
  { id: 'boreal', box: [55, 60, 72, 180], months: [5, 6, 7, 8], lands: ['forest', 'shrub', 'wetland', 'savanna'] },
  { id: 'westNorthAmerica', box: [30, -125, 50, -100], months: [6, 7, 8, 9, 10], lands: ['forest', 'shrub', 'grass', 'savanna'] },
  // Mexico and Central America: fields and pastures burned before the rains.
  { id: 'mesoamerica', box: [8, -106, 23, -77], months: [3, 4, 5], lands: ['crop', 'cropmix', 'forest', 'savanna', 'shrub', 'grass'] },
];

/** The yearly fire season this place and month fall in, for this land (null: none known). */
export function seasonAt(lat: number, lon: number, month: number, land: LandClass | null): SeasonId | null {
  for (const s of SEASONS) {
    const [south, west, north, east] = s.box;
    if (lat < south || lat > north || lon < west || lon > east || !s.months.includes(month)) continue;
    if (land && !s.lands.includes(land)) continue;
    return s.id;
  }
  return null;
}

/** IGBP class names (as GIBS gives them) in the groups the explanation uses. */
export function landClass(label: string): LandClass | null {
  const l = label.toLowerCase();
  if (l.includes('forest')) return 'forest';
  if (l.includes('shrub')) return 'shrub';
  if (l.includes('savanna')) return 'savanna';
  if (l.includes('grassland')) return 'grass';
  if (l.includes('wetland')) return 'wetland';
  if (l.includes('mosaic')) return 'cropmix';
  if (l.includes('cropland')) return 'crop';
  if (l.includes('urban') || l.includes('built')) return 'urban';
  if (l.includes('snow') || l.includes('ice')) return 'snow';
  if (l.includes('barren')) return 'barren';
  if (l.includes('water')) return 'water';
  return null;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1];
};

export type Explanation = { cause: CauseId; confidence: Confidence; evidence: Evidence[]; /** What cannot be told from space, as keys. */ unknowns: ('ignition' | 'oneDay' | 'clouds' | 'occupied' | 'smallFires')[] };

/**
 * The cause the facts point to. Strong single signs come first (a volcano, a refinery, heat on
 * most earlier days, a recorded strike), then the front, then what burns (the land) and how
 * (many small fires by day are fields being burned; a big fire burning day and night is a forest
 * or a steppe on fire).
 */
export function explain(f: FireFacts): Explanation {
  const ev: Evidence[] = [];
  const unknowns: Explanation['unknowns'] = [];
  const s = f.spot;
  const month = new Date(s.at).getUTCMonth() + 1;
  const near10 = f.around.filter((n) => n.km <= 10);
  const near30 = f.around;
  const near2 = f.around.filter((n) => n.km <= 2);
  const persistent = !!f.persist && f.persist.sampled >= 5 && f.persist.hot >= Math.max(3, Math.ceil(f.persist.sampled * 0.45));
  const land = f.land?.main ?? null;
  if (s.low) ev.push({ k: 'lowConfidence' });

  const done = (cause: CauseId, confidence: Confidence): Explanation => {
    if (cause !== 'volcano' && cause !== 'flare' && cause !== 'refinery') unknowns.push('ignition');
    if (f.hours <= 24) unknowns.push('oneDay');
    return { cause, confidence: s.low && confidence === 'high' ? 'medium' : confidence, evidence: ev, unknowns };
  };

  // A volcano: its lava glows for the satellites.
  if (f.volcanoKm !== null && f.volcanoKm <= 15) {
    ev.push({ k: 'volcano', km: f.volcanoKm });
    if (f.persist && f.persist.hot > 0) ev.push({ k: 'persist', hot: f.persist.hot, sampled: f.persist.sampled });
    return done('volcano', 'high');
  }

  // An oil refinery: its flares burn every day; a big fire after a strike is something else.
  if (f.refinery && f.refinery.km <= 4) {
    ev.push({ k: 'refinery', name: f.refinery.name, km: f.refinery.km });
    if (f.refinery.struck) {
      ev.push({ k: 'refineryStruck', name: f.refinery.name, date: f.refinery.struck });
      ev.push({ k: 'power', frp: s.frp });
      return done('strike', 'high');
    }
    if (f.persist) ev.push(persistent ? { k: 'persist', hot: f.persist.hot, sampled: f.persist.sampled } : { k: 'notPersist', sampled: f.persist.sampled });
    return done('refinery', persistent ? 'high' : 'medium');
  }

  // A recorded strike nearby within two days.
  if (f.strike) {
    ev.push({ k: 'strike', title: f.strike.title, date: f.strike.date, km: f.strike.km });
    if (f.frontKm !== null && f.frontKm <= 30) ev.push(f.frontKm === 0 ? { k: 'occupied' } : { k: 'front', km: f.frontKm });
    return done('strike', f.strike.km <= 8 ? 'high' : 'medium');
  }

  // Heat in the same square kilometre on most of the earlier days: a gas flare or a plant.
  if (persistent) {
    ev.push({ k: 'persist', hot: f.persist!.hot, sampled: f.persist!.sampled });
    if (land) ev.push({ k: 'land', land, share: f.land!.share });
    if (f.town?.inside) ev.push({ k: 'town', name: f.town.name, km: f.town.km });
    return done('flare', f.persist!.hot >= f.persist!.sampled * 0.7 ? 'high' : 'medium');
  }
  if (f.persist && f.persist.sampled >= 5) ev.push({ k: 'notPersist', sampled: f.persist.sampled });

  // The front and the border with Russia: shelling and fighting set fields, steppe and forests
  // alight every day.
  const front = f.frontKm !== null && f.frontKm <= 25;
  const border = f.borderKm !== null && f.borderKm <= 20;
  if (front || border) {
    if (front) ev.push(f.frontKm === 0 ? { k: 'occupied' } : { k: 'front', km: f.frontKm! });
    else ev.push({ k: 'border', km: f.borderKm! });
    if (land) ev.push({ k: 'land', land, share: f.land!.share });
    if (near30.length > 1) ev.push({ k: 'cluster', n: near30.length, totalFrp: Math.round(near30.reduce((a, n) => a + n.frp, 0)) });
    if (f.frontKm === 0) unknowns.push('occupied');
    const close = (front && f.frontKm! <= 12) || (border && f.borderKm! <= 10);
    return done('war', close ? 'high' : 'medium');
  }

  if (land) ev.push({ k: 'land', land, share: f.land!.share });
  const day = near10.filter((n) => !n.night).length;
  const night = near10.length - day;
  const totalFrp10 = near10.reduce((a, n) => a + n.frp, 0);
  const medianFrp30 = median(near30.map((n) => n.frp));
  const season = seasonAt(s.lat, s.lon, month, land);
  const weatherDry = f.weather && f.weather.precip < 0.1 && (f.weather.temp >= 25 || f.weather.wind >= 7);

  // Bare ground or desert: there is nothing there to burn, so the heat is a gas flare or a plant
  // (a flare's place is checked on only a few days, so it may have been missed on them).
  if (land === 'barren' && f.land!.share >= 0.6) {
    ev.push({ k: 'power', frp: s.frp });
    if (f.town?.inside) ev.push({ k: 'town', name: f.town.name, km: f.town.km });
    return done('flare', 'medium');
  }

  // A town: the land map says built-up. (Inside a town's radius but on fields, the fields decide.)
  if (land === 'urban' || (!land && f.town?.inside)) {
    if (f.town) ev.push({ k: 'town', name: f.town.name, km: f.town.km });
    unknowns.push('smallFires');
    return done('urban', f.town?.inside && land === 'urban' ? 'medium' : 'low');
  }
  if (f.town?.inside) ev.push({ k: 'town', name: f.town.name, km: f.town.km });

  // Fields: many small fires scattered over the land, by day — straw and stubble being burned.
  if (land === 'crop' || land === 'cropmix') {
    const scattered = near30.length >= 4 && medianFrp30 < 20;
    if (scattered) ev.push({ k: 'scattered', n: near30.length, km: 30, medianFrp: Math.round(medianFrp30) });
    if (near10.length >= 2 && night === 0) ev.push({ k: 'dayOnly', n: near10.length });
    if (season) ev.push({ k: 'season', season });
    if (near30.length <= 1) ev.push({ k: 'single' });
    const signs = (scattered ? 1 : 0) + (near10.length >= 2 && night === 0 ? 1 : 0) + (season ? 1 : 0) + (land === 'crop' && f.land!.share >= 0.6 ? 1 : 0);
    return done('agri', signs >= 3 ? 'high' : signs >= 1 ? 'medium' : 'low');
  }

  // Forest: a fire that keeps burning (day and night, several passes) or a strong one.
  if (land === 'forest') {
    const big = near2.length >= 3 || totalFrp10 >= 100 || s.frp >= 50;
    if (near10.length > 1) ev.push({ k: 'cluster', n: near10.length, totalFrp: Math.round(totalFrp10) });
    if (day && night) ev.push({ k: 'dayNight', day, night });
    else if (near10.length <= 1) ev.push({ k: 'single' });
    ev.push({ k: 'power', frp: s.frp });
    if (season) ev.push({ k: 'season', season });
    if (weatherDry) ev.push({ k: 'dry', temp: f.weather!.temp, wind: f.weather!.wind });
    return done('forest', big && (day && night ? true : !!season) ? 'high' : 'medium');
  }

  // Grass, steppe, savanna, shrubs and marshes.
  if (land === 'grass' || land === 'savanna' || land === 'shrub' || land === 'wetland') {
    if (near10.length > 1) ev.push({ k: 'cluster', n: near10.length, totalFrp: Math.round(totalFrp10) });
    if (day && night) ev.push({ k: 'dayNight', day, night });
    if (season) ev.push({ k: 'season', season });
    if (weatherDry) ev.push({ k: 'dry', temp: f.weather!.temp, wind: f.weather!.wind });
    if (near30.length <= 1) ev.push({ k: 'single' });
    return done(land, season || near10.length >= 3 ? 'medium' : 'low');
  }

  // Nothing points anywhere: say so.
  ev.push({ k: 'power', frp: s.frp });
  if (near30.length <= 1) ev.push({ k: 'single' });
  unknowns.push('clouds');
  return done('unknown', 'none');
}

// ---------- gathering the facts ----------

/** The distance from a place to a set of rings (flat lon, lat pairs), km; 0 inside an odd number of them. */
export function distanceToRings(rings: ArrayLike<number>[], lat: number, lon: number): number {
  const kx = Math.cos((lat * Math.PI) / 180) * 111.32;
  const ky = 111.32;
  let inside = false;
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
      const x1 = (r[j] - lon) * kx;
      const y1 = (r[j + 1] - lat) * ky;
      const x2 = (r[i] - lon) * kx;
      const y2 = (r[i + 1] - lat) * ky;
      if (y1 > 0 !== y2 > 0 && 0 < ((x2 - x1) * (0 - y1)) / (y2 - y1) + x1) inside = !inside;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const t = dx || dy ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / (dx * dx + dy * dy))) : 0;
      best = Math.min(best, Math.hypot(x1 + t * dx, y1 + t * dy));
    }
  }
  return inside ? 0 : best;
}

/** The days before `at` the archive is checked for heat at the same place. */
export function persistDays(at: number): string[] {
  return [3, 6, 10, 15, 21, 30, 45, 60].map((d) => new Date(at - d * 86_400_000).toISOString().slice(0, 10));
}

/** A strike from the list within 20 km and two days of the fire (YYYY-MM-DD dates). */
export function strikeNear<T extends { date: string; lat: number; lon: number; kind: string; wide?: boolean }>(events: T[], lat: number, lon: number, at: number): (T & { km: number }) | null {
  let best: (T & { km: number }) | null = null;
  for (const e of events) {
    if (e.kind === 'crime' || e.wide || e.date.length < 10) continue;
    const dt = (at - Date.parse(`${e.date}T12:00:00Z`)) / 86_400_000;
    if (dt < -1 || dt > 2.5) continue;
    const km = distanceKm(lat, lon, e.lat, e.lon);
    if (km <= 20 && (!best || km < best.km)) best = { ...e, km };
  }
  return best;
}
