// What the facts about an area (data/area.ts) mean for people: how fertile the soil is, how likely
// floods and fires are, how steep and how remote it is, and the answers to "can I build a house
// here", "a farm", "what grows here", "are solar panels worth it". Rules only, each answer with the
// facts behind it; where a fact is missing the answer says the data is short instead of guessing.

import type { LandClass } from './fireCause';
import { centre, lowOverRiver, type AreaFacts, type Climate } from './area';
import { bearingDeg, compass } from './areaPlaces';
import type { Soil } from './soil';
import type { FireDay } from './areaFires';

export type Level = 'good' | 'fair' | 'poor' | 'unknown';
export type Risk = 'high' | 'medium' | 'low' | 'none' | 'unknown';

/** A fact behind an answer, as a key with numbers (the page puts it into words); `sign` says whether it helps. */
export type Why = { k: string; sign: 1 | 0 | -1; v?: Record<string, number | string> };

// ---------- soil ----------

/** Reference soil groups (WRB) by how good they are for crops. */
const WRB: Record<string, Level> = {
  Chernozems: 'good',
  Phaeozems: 'good',
  Kastanozems: 'good',
  Luvisols: 'good',
  Fluvisols: 'good',
  Andosols: 'good',
  Vertisols: 'fair',
  Cambisols: 'fair',
  Retisols: 'fair',
  Albeluvisols: 'fair',
  Umbrisols: 'fair',
  Nitisols: 'fair',
  Planosols: 'fair',
  Stagnosols: 'fair',
  Lixisols: 'fair',
  Calcisols: 'fair',
  Gleysols: 'poor',
  Histosols: 'poor',
  Podzols: 'poor',
  Arenosols: 'poor',
  Leptosols: 'poor',
  Regosols: 'poor',
  Solonetz: 'poor',
  Solonchaks: 'poor',
  Gypsisols: 'poor',
  Durisols: 'poor',
  Ferralsols: 'poor',
  Acrisols: 'poor',
  Alisols: 'poor',
  Plinthosols: 'poor',
  Cryosols: 'poor',
  Technosols: 'poor',
};

/** Every reference soil group the table knows (the soil panel has words, and maybe a photo, for each). */
export const WRB_GROUPS: string[] = Object.keys(WRB);

export const wrbLevel = (name: string | null | undefined): Level => (name ? (WRB[name] ?? 'unknown') : 'unknown');

/** Soil texture in plain words from clay and sand (%). */
export function texture(s: Pick<Soil, 'clay' | 'sand'>): 'sand' | 'sandyLoam' | 'loam' | 'clayLoam' | 'clay' {
  if (s.sand >= 70) return 'sand';
  if (s.clay >= 45) return 'clay';
  if (s.clay >= 30) return 'clayLoam';
  if (s.sand >= 50) return 'sandyLoam';
  return 'loam';
}

/**
 * Fertility from the topsoil: humus (organic carbon), acidity, how much it holds nutrients, its
 * texture and nitrogen; the soil type from ISRIC when it answered. Points add up to 0..10.
 */
export function fertility(soil: Soil | null | undefined, wrb: string | null | undefined): { level: Level; score: number; why: Why[] } {
  if (!soil || !Number.isFinite(soil.soc)) {
    const l = wrbLevel(wrb);
    return { level: l, score: l === 'good' ? 8 : l === 'fair' ? 5 : l === 'poor' ? 2 : NaN, why: wrb ? [{ k: 'wrb', sign: l === 'good' ? 1 : l === 'poor' ? -1 : 0, v: { name: wrb } }] : [] };
  }
  const why: Why[] = [];
  let score = 0;
  // Humus: dark, fertile soils hold 2% and more organic carbon in the plough layer; over 8% is peat.
  if (soil.soc > 80) why.push({ k: 'peat', sign: -1, v: { soc: soil.soc } });
  else if (soil.soc >= 20) {
    score += 3;
    why.push({ k: 'humusHigh', sign: 1, v: { soc: soil.soc } });
  } else if (soil.soc >= 10) {
    score += 2;
    why.push({ k: 'humusMid', sign: 0, v: { soc: soil.soc } });
  } else {
    score += soil.soc >= 5 ? 1 : 0;
    why.push({ k: 'humusLow', sign: -1, v: { soc: soil.soc } });
  }
  // Acidity: most crops like pH 6 to 7.5.
  if (soil.ph >= 6 && soil.ph <= 7.5) {
    score += 2;
    why.push({ k: 'phGood', sign: 1, v: { ph: soil.ph } });
  } else if (soil.ph < 5.5) why.push({ k: 'phAcid', sign: -1, v: { ph: soil.ph } });
  else if (soil.ph > 8.3) why.push({ k: 'phAlkaline', sign: -1, v: { ph: soil.ph } });
  else {
    score += 1;
    why.push({ k: soil.ph < 6 ? 'phSlightAcid' : 'phSlightAlkaline', sign: 0, v: { ph: soil.ph } });
  }
  // Nutrients the soil can hold (CEC).
  if (soil.cec >= 20) {
    score += 2;
    why.push({ k: 'cecHigh', sign: 1, v: { cec: soil.cec } });
  } else if (soil.cec >= 10) {
    score += 1;
    why.push({ k: 'cecMid', sign: 0, v: { cec: soil.cec } });
  } else why.push({ k: 'cecLow', sign: -1, v: { cec: soil.cec } });
  const tex = texture(soil);
  if (tex === 'loam' || tex === 'clayLoam') {
    score += 2;
    why.push({ k: `tex_${tex}`, sign: 1, v: { clay: soil.clay, sand: soil.sand } });
  } else if (tex === 'sandyLoam') {
    score += 1;
    why.push({ k: 'tex_sandyLoam', sign: 0, v: { clay: soil.clay, sand: soil.sand } });
  } else why.push({ k: `tex_${tex}`, sign: -1, v: { clay: soil.clay, sand: soil.sand } });
  if (Number.isFinite(soil.nitrogen) && soil.nitrogen >= 2) {
    score += 1;
    why.push({ k: 'nHigh', sign: 1, v: { n: soil.nitrogen } });
  }
  const l = wrbLevel(wrb);
  if (wrb) why.unshift({ k: 'wrb', sign: l === 'good' ? 1 : l === 'poor' ? -1 : 0, v: { name: wrb } });
  if (l === 'good') score = Math.max(score, 7);
  if (l === 'poor') score = Math.min(score, 5);
  // An acid, a very alkaline or a peat soil is not fertile as it is, however much humus it holds.
  if (soil.ph < 5.5 || soil.ph > 8.3 || soil.soc > 80) score = Math.min(score, 5);
  return { level: score >= 7 ? 'good' : score >= 4 ? 'fair' : 'poor', score, why };
}

// ---------- water ----------

export function floodRisk(f: AreaFacts): { risk: Risk; why: Why[] } {
  const why: Why[] = [];
  const w = f.water;
  const r = f.relief;
  const river = f.osm?.river ?? null;
  let level = 0; // 0 none, 1 low, 2 medium, 3 high
  const up = (l: number) => (level = Math.max(level, l));
  if (w) {
    const ever = w.permanent + w.sometimes + w.seldom;
    const pct = (x: number) => Math.round(x * 1000) / 10;
    // Open water is not a flood: the land around it is judged by its height over the water.
    if (w.permanent > 0.3) why.push({ k: 'mostlyWater', sign: 0, v: { pct: pct(w.permanent) } });
    else if (w.permanent >= 0.002) why.push({ k: 'someWater', sign: 0, v: { pct: pct(w.permanent) } });
    if (w.sometimes >= 0.05) {
      why.push({ k: 'floodsOften', sign: -1, v: { pct: pct(w.sometimes) } });
      up(3);
    } else if (w.sometimes + w.seldom >= 0.01) {
      why.push({ k: 'floodsSometimes', sign: -1, v: { pct: pct(w.sometimes + w.seldom) } });
      up(2);
    } else if (ever === 0) why.push({ k: 'neverWater', sign: 1 });
    else if (w.sometimes + w.seldom > 0) {
      why.push({ k: 'floodsRare', sign: 0, v: { pct: pct(w.sometimes + w.seldom) } });
      up(1);
    }
  }
  // Land below the sea: dikes and pumps keep it dry; it would flood if they failed.
  if (r && r.min < 0) {
    why.push({ k: 'belowSea', sign: -1, v: { min: Math.round(r.min) } });
    up(2);
  }
  const low = r && f.heights ? lowOverRiver(r, f.heights.bed) : null;
  // The grid's spacing, km: a valley floor narrower than it is not resolved.
  const spacing = r ? Math.round(r.spacingKm * 10) / 10 : 0;
  if (river) {
    const name = river.name || '—';
    if (river.km === 0) why.push({ k: 'riverThrough', sign: 0, v: { name } });
    else why.push({ k: 'riverAt', sign: river.km <= 3 ? 0 : 1, v: { name, km: Math.round(river.km * 10) / 10 } });
    if (low) {
      const lowPct = Math.round(low.low * 100);
      if (low.low >= 0.25) {
        why.push({ k: 'lowBand', sign: -1, v: { pct: lowPct, name } });
        up(3);
      } else if (low.low >= 0.03) {
        why.push({ k: 'lowPart', sign: -1, v: { pct: lowPct, name } });
        up(2);
      }
      if (low.mid >= 0.05) {
        why.push({ k: 'midBand', sign: 0, v: { pct: Math.round(low.mid * 100), name } });
        up(1);
      }
      if (low.low < 0.03 && low.mid < 0.05 && Number.isFinite(low.minAbove)) why.push({ k: 'highAbove', sign: 1, v: { m: Math.round(low.minAbove), name, km: spacing } });
    }
  }
  // Dams and reservoirs: water standing above the river near the area.
  const dam = damBreak(f, low);
  if (dam) {
    why.push(dam);
    if (dam.sign === -1) up(2);
  }
  if (f.osm && !f.osm.linesKnown) why.push({ k: 'riversUnknown', sign: 0 });
  if (!w && !river) return { risk: 'unknown', why };
  return { risk: (['none', 'low', 'medium', 'high'] as Risk[])[level], why };
}

/**
 * A rough dam-break check: a large reservoir (1 km² and more) or a long dam within 40 km whose water
 * stands well above the river by the area, and parts of the area lie low over that river. Not a
 * flood model: whether the water would come depends on the valley and on whether the dam is upstream.
 */
function damBreak(f: AreaFacts, low: ReturnType<typeof lowOverRiver>): Why | null {
  const osm = f.osm;
  const level = f.heights?.river ?? null;
  if (!osm || level === null) return null;
  const items = [
    ...osm.reservoirs.map((x, i) => ({ name: x.name, km: x.km, h: f.heights?.reservoirs[i] ?? null })),
    ...osm.dams.map((x, i) => ({ name: x.name, km: x.km, h: f.heights?.dams[i] ?? null })),
  ].filter((x) => x.h !== null && x.km <= 40);
  if (!items.length) return null;
  const lowParts = !!low && low.low + low.mid >= 0.05;
  const above = items.filter((x) => x.h! > level + 5).sort((a, z) => a.km - z.km)[0];
  if (above && lowParts) return { k: 'damAbove', sign: -1, v: { name: above.name || '—', km: Math.round(above.km), dh: Math.round(above.h! - level) } };
  const nearest = items.sort((a, z) => a.km - z.km)[0];
  return { k: 'damNear', sign: 0, v: { name: nearest.name || '—', km: Math.round(nearest.km) } };
}

// ---------- fire ----------

/**
 * Whether the days with fire show heat at one spot (a flare, a plant): on at least 70% of those days
 * a detection lies within about 1 km of the same place. Without the points of the days it cannot be told.
 */
export function heatAtOneSpot(days: FireDay[] | undefined): boolean {
  if (!days?.length) return false;
  // 0.01° cells (about 1 km); a day counts for a cell and its eight neighbours.
  const perCell = new Map<string, number>();
  for (const d of days) {
    const cells = new Set<string>();
    for (const p of d.pts) {
      const i = Math.round(p.lat * 100);
      const j = Math.round(p.lon * 100);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add(`${i + a},${j + b}`);
    }
    for (const c of cells) perCell.set(c, (perCell.get(c) ?? 0) + 1);
  }
  return Math.max(...perCell.values()) / days.length >= 0.7;
}

/**
 * How often a satellite saw fire inside the frame (not a wildfire danger rating: a bigger frame catches
 * more fires, and most detections in Ukraine are stubble burning and war). The 5 and 20 days a year
 * cut-offs are a rule of thumb, not a standard.
 */
export function fireRisk(f: AreaFacts): { risk: Risk; perYear: number; why: Why[] } {
  const h = f.fires;
  const why: Why[] = [];
  if (!h) return { risk: 'unknown', perYear: NaN, why };
  const share = h.fireDays / h.sampled;
  const perYear = Math.round(share * 365);
  const forest = landShare(f, ['forest', 'savanna', 'shrub', 'grass']);
  if (share > 0.5) {
    // Heat on most days: a flare or a plant only when it is seen at the same spot; otherwise many fires are as likely.
    if (heatAtOneSpot(h.days)) {
      why.push({ k: 'fireStatic', sign: 0, v: { days: h.fireDays, sampled: h.sampled } });
      return { risk: 'low', perYear, why };
    }
    why.push({ k: 'fireWeekly', sign: -1, v: { days: h.fireDays, sampled: h.sampled } });
  } else if (!h.fireDays) why.push({ k: 'noFires', sign: 1, v: { sampled: h.sampled } });
  else why.push({ k: 'fireDays', sign: -1, v: { days: h.fireDays, sampled: h.sampled, perYear } });
  if (forest >= 0.4 && h.fireDays) why.push({ k: 'fuel', sign: -1, v: { pct: Math.round(forest * 100) } });
  const c = f.climate;
  if (c && c.rain < 450 && c.hottest >= 30) why.push({ k: 'dryHot', sign: -1, v: { rain: Math.round(c.rain), hot: Math.round(c.hottest) } });
  const risk: Risk = perYear >= 20 ? 'high' : perYear >= 5 ? 'medium' : perYear > 0 ? 'low' : 'none';
  return { risk, perYear, why };
}

// ---------- the rest of the picture ----------

export function landShare(f: AreaFacts, classes: LandClass[]): number {
  return (f.land?.shares ?? []).filter(([k]) => classes.includes(k)).reduce((a, [, v]) => a + v, 0);
}

/**
 * How steep the ground is. The slopes are averaged between grid points several km apart, so a mountain
 * frame can show gentle ones: the relief range (highest minus lowest sample) lifts the level too:
 * 600 m and more is at least steep (mountainous), 250 m and more at least moderate (hilly).
 */
export function terrain(f: AreaFacts): { level: 'flat' | 'gentle' | 'moderate' | 'steep' | 'unknown'; range: number; why: Why[] } {
  const r = f.relief;
  if (!r) return { level: 'unknown', range: NaN, why: [] };
  const s = r.slopeMedian;
  const range = r.max - r.min;
  const bySlope = s < 3 ? 0 : s < 8 ? 1 : s < 15 ? 2 : 3;
  const byRange = range >= 600 ? 3 : range >= 250 ? 2 : 0;
  const rank = Math.max(bySlope, byRange);
  const level = (['flat', 'gentle', 'moderate', 'steep'] as const)[rank];
  return {
    level,
    range,
    why: [
      {
        k: `slope_${level}`,
        sign: level === 'steep' ? -1 : level === 'moderate' ? 0 : 1,
        v: { median: Math.round(s * 10) / 10, max: Math.round(r.slopeMax), min: Math.round(r.min), maxH: Math.round(r.max), range: Math.round(range), km: Math.round(r.spacingKm * 10) / 10, points: r.points },
      },
    ],
  };
}

export function rainLevel(c: Climate): 'desert' | 'dry' | 'enough' | 'wet' | 'veryWet' {
  return c.rain < 250 ? 'desert' : c.rain < 450 ? 'dry' : c.rain < 900 ? 'enough' : c.rain < 1800 ? 'wet' : 'veryWet';
}

// ---------- the answers ----------

export type Verdict = { level: Level; why: Why[] };

const pick = (bad: boolean, fair: boolean): Level => (bad ? 'poor' : fair ? 'fair' : 'good');

/** Can one build a house and live here? */
export function houseVerdict(f: AreaFacts): Verdict {
  const why: Why[] = [];
  let bad = false;
  let fair = false;
  const flood = floodRisk(f);
  const fire = fireRisk(f);
  const t = terrain(f);
  const war = f.war;
  if (war?.occupiedNow) {
    bad = true;
    why.push({ k: 'occupiedNow', sign: -1, v: { share: Math.round(war.nowShare * 100) } });
  } else if (war && war.frontKm <= 25) {
    bad = true;
    why.push({ k: 'frontNear', sign: -1, v: { km: war.frontKm } });
  } else if (war?.occupiedEver) {
    bad = true;
    why.push({ k: 'mines', sign: -1, v: { since: war.since ?? '' } });
  } else if (war?.borderKm !== null && war?.borderKm !== undefined && war.borderKm <= 20) {
    fair = true;
    why.push({ k: 'borderNear', sign: -1, v: { km: war.borderKm } });
  }
  const prot = f.osm?.protectedAreas[0];
  // A protected area over most of the box rules building out; over a part, check the plot.
  if (prot && prot.share >= 0.5) {
    bad = true;
    why.push({ k: 'protected', sign: -1, v: { name: prot.name } });
  } else if (prot) {
    fair = true;
    why.push({ k: 'protectedPart', sign: -1, v: { name: prot.name } });
  }
  // Floods: most of the area under threat rules it out; a part of it asks to build higher up.
  const atRisk = Math.max(0, ...flood.why.filter((w) => w.k === 'lowBand' || w.k === 'floodsOften').map((w) => Number(w.v?.pct ?? 0)));
  if (flood.risk === 'high' && atRisk >= 50) {
    bad = true;
    why.push({ k: 'floodHigh', sign: -1 });
  } else if (flood.risk === 'high') {
    fair = true;
    why.push({ k: 'floodHighPart', sign: -1 });
  } else if (flood.risk === 'medium') {
    fair = true;
    why.push({ k: 'floodMedium', sign: -1 });
  } else if (flood.risk === 'none' || flood.risk === 'low') why.push({ k: 'floodLow', sign: 1 });
  if (t.level === 'steep') {
    fair = true;
    why.push({ k: 'steep', sign: -1 });
  } else if (t.level === 'flat' && t.range < 100) why.push({ k: 'flatGround', sign: 1 });
  if (fire.risk === 'high' && landShare(f, ['forest', 'shrub', 'savanna', 'grass']) >= 0.4) {
    fair = true;
    why.push({ k: 'wildfire', sign: -1, v: { perYear: fire.perYear } });
  }
  // Distances here are from the middle of the box: the verdict describes the area, not a pin.
  const place = f.osm?.places[0];
  if (place) {
    const dir = compass(bearingDeg(centre(f.box), place));
    // Shops, a school and power are claimed only for a town or a city; a village or hamlet is just named (it may be abandoned).
    if (place.km <= 3 || place.inside) why.push({ k: place.kind === 'town' || place.kind === 'city' ? 'villageNear' : 'settlementNear', sign: place.kind === 'town' || place.kind === 'city' ? 1 : 0, v: { name: place.name, km: Math.round(place.km * 10) / 10, dir, kind: place.kind } });
    else if (place.km > 15) {
      fair = true;
      why.push({ k: 'remote', sign: -1, v: { name: place.name, km: Math.round(place.km), dir } });
    } else why.push({ k: 'villageAt', sign: 0, v: { name: place.name, km: Math.round(place.km), dir, kind: place.kind } });
  }
  if (f.osm?.linesKnown) {
    const { roadKm, powerKm, roadCrosses, powerCrosses } = f.osm;
    if (!roadCrosses && (roadKm === null || roadKm > 5)) {
      fair = true;
      why.push({ k: 'noRoad', sign: -1 });
    } else why.push({ k: 'road', sign: 1, v: { km: Math.round((roadKm ?? 0) * 10) / 10, crosses: roadCrosses ? 1 : 0 } });
    if (powerCrosses || (powerKm !== null && powerKm <= 3)) why.push({ k: 'power', sign: 1, v: { km: Math.round((powerKm ?? 0) * 10) / 10, crosses: powerCrosses ? 1 : 0 } });
  }
  const c = f.climate;
  if (c) {
    if (c.temp < -3) {
      fair = true;
      why.push({ k: 'permafrost', sign: -1, v: { t: Math.round(c.temp) } });
    } else if (c.coldest <= -30) {
      fair = true;
      why.push({ k: 'harshWinter', sign: -1, v: { t: Math.round(c.coldest) } });
    }
    if (c.hottest >= 42) {
      fair = true;
      why.push({ k: 'extremeHeat', sign: -1, v: { t: Math.round(c.hottest) } });
    }
    if (c.rain < 150) {
      fair = true;
      why.push({ k: 'noWater', sign: -1, v: { rain: Math.round(c.rain) } });
    }
  }
  if ((f.water?.permanent ?? 0) > 0.5) {
    bad = true;
    why.push({ k: 'onWater', sign: -1 });
  }
  // What could not be checked is said, not taken as absent.
  if (f.osm && !f.osm.aroundKnown) why.push({ k: 'protectedUnknown', sign: 0 });
  if (!f.osm && !f.relief && !f.water) return { level: 'unknown', why };
  return { level: pick(bad, fair), why };
}

/** Farming: crops and livestock. */
export function farmVerdict(f: AreaFacts, wrb: string | null): Verdict {
  const why: Why[] = [];
  let bad = false;
  let fair = false;
  const fert = fertility(f.soil, wrb);
  const c = f.climate;
  const t = terrain(f);
  const flood = floodRisk(f);
  const war = f.war;
  if (war?.occupiedNow || (war && war.frontKm <= 25)) {
    bad = true;
    why.push({ k: war.occupiedNow ? 'occupiedNow' : 'frontNear', sign: -1, v: { km: war.frontKm, share: Math.round(war.nowShare * 100) } });
  } else if (war?.occupiedEver) {
    bad = true;
    why.push({ k: 'minesField', sign: -1 });
  }
  if (fert.level === 'good') why.push({ k: 'soilGood', sign: 1 });
  else if (fert.level === 'fair') {
    fair = true;
    why.push({ k: 'soilFair', sign: 0 });
  } else if (fert.level === 'poor') {
    fair = true;
    why.push({ k: 'soilPoor', sign: -1 });
  }
  if (c) {
    const rl = rainLevel(c);
    if (rl === 'desert') {
      bad = true;
      why.push({ k: 'rainDesert', sign: -1, v: { rain: Math.round(c.rain) } });
    } else if (rl === 'dry') {
      fair = true;
      why.push({ k: 'rainDry', sign: -1, v: { rain: Math.round(c.rain) } });
    } else if (c.hottest > 30 && c.rain < 550) why.push({ k: 'rainOkDroughty', sign: 0, v: { rain: Math.round(c.rain), hot: Math.round(c.hottest) } });
    else why.push({ k: 'rainOk', sign: 1, v: { rain: Math.round(c.rain) } });
    if (c.growingMonths <= 3) {
      bad = true;
      why.push({ k: 'shortSeason', sign: -1, v: { months: c.growingMonths } });
    } else if (c.growingMonths <= 4) {
      fair = true;
      why.push({ k: 'coolSeason', sign: -1, v: { months: c.growingMonths } });
    } else why.push({ k: 'season', sign: 1, v: { months: c.growingMonths } });
  }
  if (t.level === 'steep') {
    fair = true;
    why.push({ k: 'steepFarm', sign: -1 });
  }
  if (flood.risk === 'high' || flood.risk === 'medium') {
    fair = flood.risk === 'high' || fair;
    why.push({ k: flood.risk === 'high' ? 'floodFarm' : 'floodFarmPart', sign: -1 });
  }
  const crop = landShare(f, ['crop', 'cropmix']);
  if (crop >= 0.4) why.push({ k: 'alreadyFields', sign: 1, v: { pct: Math.round(crop * 100) } });
  if (f.osm?.protectedAreas.some((x) => x.share >= 0.5)) {
    fair = true;
    why.push({ k: 'protectedFarm', sign: -1 });
  }
  if (!c && fert.level === 'unknown') return { level: 'unknown', why };
  return { level: pick(bad, fair), why };
}

/**
 * Solar panels: the sun on the ground and the yield of 1 kW of panels a year.
 * The yield is scaled to PVGIS (EU JRC) for a panel tilted 35° to the south with 14% losses: for five
 * Ukrainian places (Kyiv, Odesa steppe, Verkhovyna, Chernihiv, Lutsk) PVGIS gave about 1.15 times the
 * "sun x 365 x 0.8" figure of this site (flat ground, 80% reaches the socket), so the factor is
 * 0.8 x 1.15 = 0.92. Verdict in kWh per kW a year: 1250 and more worth it, 950 to 1249 moderate, less
 * "less sun" (PVGIS: Berlin about 1060, Madrid about 1630; Kyiv comes out about 1115, Lutsk about 1065).
 */
export const SOLAR_FACTOR = 0.92;

export function solarVerdict(f: AreaFacts): Verdict & { kwhPerKw: number } {
  const c = f.climate;
  if (!c || !Number.isFinite(c.sun)) return { level: 'unknown', why: [], kwhPerKw: NaN };
  const kwhPerKw = Math.round(c.sun * 365 * SOLAR_FACTOR);
  const level: Level = kwhPerKw >= 1250 ? 'good' : kwhPerKw >= 950 ? 'fair' : 'poor';
  return { level, kwhPerKw, why: [{ k: 'sun', sign: level === 'good' ? 1 : level === 'fair' ? 0 : -1, v: { sun: Math.round(c.sun * 10) / 10, kwh: kwhPerKw } }] };
}

// ---------- what grows ----------

export type CropId = 'wheat' | 'barley' | 'rye' | 'corn' | 'sunflower' | 'soy' | 'rapeseed' | 'potato' | 'buckwheat' | 'vegetables' | 'grapes' | 'orchard' | 'rice' | 'sorghum' | 'cotton' | 'tropical' | 'pasture';

type Crop = { id: CropId; months: number; warm: number; rain: [number, number]; ph: [number, number]; coldest?: number; tropical?: boolean };

/** Rough needs: growing months (mean 5 °C and more), the warmest month's mean, rain a year (mm) without watering, soil pH. */
const CROPS: Crop[] = [
  { id: 'wheat', months: 5, warm: 15, rain: [300, 900], ph: [5.5, 8.3] },
  { id: 'barley', months: 4, warm: 13, rain: [250, 800], ph: [6, 8.5] },
  { id: 'rye', months: 4, warm: 13, rain: [350, 900], ph: [4.5, 7.5] },
  { id: 'corn', months: 5, warm: 20, rain: [500, 1300], ph: [5.5, 7.8] },
  { id: 'sunflower', months: 5, warm: 19, rain: [350, 850], ph: [6, 8.2] },
  { id: 'soy', months: 5, warm: 20, rain: [450, 1100], ph: [6, 7.5] },
  { id: 'rapeseed', months: 6, warm: 15, rain: [450, 900], ph: [5.5, 8] },
  { id: 'potato', months: 4, warm: 14, rain: [400, 1000], ph: [4.8, 6.8] },
  { id: 'buckwheat', months: 4, warm: 15, rain: [450, 900], ph: [4.8, 7.5] },
  { id: 'vegetables', months: 5, warm: 18, rain: [400, 1200], ph: [6, 7.5] },
  { id: 'grapes', months: 6, warm: 20, rain: [350, 900], ph: [5.5, 8.3], coldest: -20 },
  { id: 'orchard', months: 5, warm: 16, rain: [450, 1100], ph: [5.8, 7.8], coldest: -30 },
  { id: 'rice', months: 6, warm: 22, rain: [1100, 4000], ph: [5, 7.5] },
  { id: 'sorghum', months: 6, warm: 22, rain: [300, 800], ph: [5.5, 8.5] },
  { id: 'cotton', months: 7, warm: 24, rain: [500, 1300], ph: [5.8, 8] },
  { id: 'tropical', months: 12, warm: 24, rain: [1200, 4000], ph: [4.5, 7], tropical: true },
  { id: 'pasture', months: 4, warm: 12, rain: [350, 2500], ph: [4.5, 8.5] },
];

/**
 * Crops whose needs the climate and soil meet, best fits first; `water` marks those that grow here
 * only with watering (too little rain, but a river or reservoir is close).
 */
export function cropsFor(f: AreaFacts): { id: CropId; water: boolean }[] {
  const c = f.climate;
  if (!c) return [];
  const warm = Math.max(...c.tempMonths.filter(Number.isFinite));
  const coldMean = Math.min(...c.tempMonths.filter(Number.isFinite));
  const ph = f.soil?.ph;
  const waterNear = !!f.osm?.river && f.osm.river.km <= 5;
  const out: { id: CropId; water: boolean; fit: number }[] = [];
  for (const crop of CROPS) {
    if (c.growingMonths < crop.months || warm < crop.warm) continue;
    if (crop.coldest !== undefined && c.coldest < crop.coldest) continue;
    if (crop.tropical && coldMean < 18) continue;
    if (!crop.tropical && crop.id !== 'pasture' && crop.id !== 'rice' && coldMean > 22) continue; // the wet tropics: other crops
    if (ph !== undefined && Number.isFinite(ph) && (ph < crop.ph[0] - 0.3 || ph > crop.ph[1] + 0.3)) continue;
    let water = false;
    if (c.rain < crop.rain[0]) {
      if (!waterNear || c.rain < crop.rain[0] * 0.4) continue;
      water = true;
    }
    if (c.rain > crop.rain[1] * 1.3) continue;
    const fit = (water ? 0 : 2) + (c.growingMonths - crop.months >= 1 ? 1 : 0) + (warm - crop.warm >= 2 ? 1 : 0);
    out.push({ id: crop.id, water, fit });
  }
  return out.sort((a, z) => z.fit - a.fit).slice(0, 9).map(({ id, water }) => ({ id, water }));
}
