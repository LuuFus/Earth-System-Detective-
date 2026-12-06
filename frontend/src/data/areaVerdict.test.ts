import { describe, expect, it } from 'vitest';
import { atHeight, type AreaFacts, type Climate, type Relief } from './area';
import { cropsFor, farmVerdict, fertility, fireRisk, floodRisk, houseVerdict, solarVerdict, terrain, texture } from './areaVerdict';
import type { Soil } from './soil';

const box = { s: 49.3, w: 33.7, n: 49.4, e: 33.85 };

/** Central Ukraine: 560 mm of rain, 8.8 °C, warm summers. */
const steppe: Climate = {
  rain: 560,
  rainMonths: [35, 32, 33, 38, 50, 70, 70, 50, 45, 38, 40, 45],
  temp: 8.8,
  tempMonths: [-4, -3, 2, 10, 16, 20, 22, 21, 15, 9, 3, -2],
  dayMonths: [-1, 0, 6, 15, 21, 25, 27, 26, 20, 14, 6, 1],
  nightMonths: [-8, -7, -2, 5, 11, 15, 17, 16, 10, 4, 0, -5],
  hottest: 34,
  coldest: -21,
  recordHot: 40,
  recordCold: -34,
  frostDays: 136,
  sun: 3.4,
  wind: 2.9,
  humidity: 75,
  growingMonths: 7,
};
/** A 9 x 9 grid of heights over the box: `at(i, j)` for row i (south to north) and column j. */
function relief(at: (i: number, j: number) => number, slope = 0.8): Relief {
  const grid = [];
  for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) grid.push({ lat: box.s + ((i + 0.5) / 9) * (box.n - box.s), lon: box.w + ((j + 0.5) / 9) * (box.e - box.w), h: at(i, j) });
  const hs = grid.map((g) => g.h);
  return { min: Math.min(...hs), max: Math.max(...hs), mean: hs.reduce((a, x) => a + x, 0) / hs.length, slopeMax: slope * 3, slopeMedian: slope, points: 81, spacingKm: 4.4, grid };
}
const plateau = relief(() => 118);
const river = (km: number, h = 95, name = 'Хорол') => ({ name, km, lat: 49.35, lon: 33.78, points: [{ lat: 49.35, lon: 33.78, h }] });

const chernozem: Soil = { soc: 34, ph: 7, clay: 26, sand: 18, silt: 56, nitrogen: 4, cec: 28, cells: 6 };

/** A field in the steppe: everything known, nothing wrong. */
function field(over: Partial<AreaFacts> = {}): AreaFacts {
  return {
    box,
    country: { code: 'UA', uk: 'Україна', en: 'Ukraine' },
    land: { shares: [['crop', 0.85], ['cropmix', 0.1]], water: 0 },
    relief: plateau,
    soil: chernozem,
    climate: steppe,
    water: { permanent: 0, sometimes: 0, seldom: 0, sampled: 40000 },
    osm: { places: [{ name: 'Хорол', kind: 'town', km: 2.1, lat: 49.36, lon: 33.8, inside: false }], placesAll: [], river: { ...river(6), points: [{ lat: 49.35, lon: 33.78 }] }, dams: [], reservoirs: [], roadKm: 0.4, powerKm: 1.2, roadCrosses: false, powerCrosses: false, roads: [], power: [], coast: [], lakes: [], protectedAreas: [], linesKnown: true, aroundKnown: true },
    heights: { river: 95, bed: river(6).points, dams: [], reservoirs: [] },
    fires: { sampled: 104, fireDays: 1, detections: 1, years: 2, from: '2024-12-01', to: '2026-11-29', days: [] },
    green: { ndvi: 0.6, date: '2026-07-01' },
    density: 40,
    war: { occupiedEver: false, occupiedNow: false, nowShare: 0, everShare: 0, earlyGap: false, since: null, frontKm: 190, borderKm: 160 },
    ...over,
  };
}

describe('soil', () => {
  it('rates a chernozem as fertile', () => {
    const f = fertility(chernozem, 'Chernozems');
    expect(f.level).toBe('good');
    expect(f.why.map((w) => w.k)).toEqual(expect.arrayContaining(['wrb', 'humusHigh', 'phGood', 'cecHigh', 'tex_loam']));
  });

  it('rates sand with little humus as poor', () => {
    expect(fertility({ soc: 3, ph: 5.2, clay: 5, sand: 85, silt: 10, nitrogen: 0.3, cec: 4, cells: 1 }, 'Arenosols').level).toBe('poor');
  });

  it('does not call peat fertile', () => {
    const f = fertility({ soc: 180, ph: 4.5, clay: 10, sand: 30, silt: 60, nitrogen: 8, cec: 60, cells: 1 }, 'Histosols');
    expect(f.level).not.toBe('good');
    expect(f.why.map((w) => w.k)).toContain('peat');
  });

  it('names textures', () => {
    expect(texture({ clay: 26, sand: 18 })).toBe('loam');
    expect(texture({ clay: 5, sand: 85 })).toBe('sand');
    expect(texture({ clay: 55, sand: 10 })).toBe('clay');
  });

  it('uses the soil type alone when the tiles have nothing', () => {
    expect(fertility(null, 'Podzols').level).toBe('poor');
    expect(fertility(null, null).level).toBe('unknown');
  });
});

describe('water', () => {
  it('a high field far from the river is safe', () => {
    expect(floodRisk(field()).risk).toBe('none');
  });

  it('land that is under water some of the time floods', () => {
    const r = floodRisk(field({ water: { permanent: 0.02, sometimes: 0.12, seldom: 0.05, sampled: 1000 } }));
    expect(r.risk).toBe('high');
    expect(r.why.map((w) => w.k)).toContain('floodsOften');
  });

  it('a meadow a metre above a river next to it is at risk', () => {
    const r = river(0, 95, 'Дніпро');
    const f = field({ relief: relief(() => 96, 0.2), osm: { ...field().osm!, river: { ...r, points: r.points.map(({ lat, lon }) => ({ lat, lon })) } }, heights: { river: 95, bed: r.points, dams: [], reservoirs: [] } });
    const out = floodRisk(f);
    expect(out.risk).toBe('high');
    expect(out.why.map((w) => w.k)).toEqual(expect.arrayContaining(['riverThrough', 'lowBand']));
  });

  it('a big area with a river along one edge: only that part is at risk', () => {
    // The southern row of the grid lies 1 m over the river, the rest 20 m and more.
    const f = field({ relief: relief((i) => (i === 0 ? 96 : 115 + i)), heights: { river: 95, bed: [{ lat: box.s, lon: 33.78, h: 95 }], dams: [], reservoirs: [] } });
    const out = floodRisk(f);
    expect(out.risk).toBe('medium');
    expect(out.why.map((w) => w.k)).toContain('lowPart');
  });

  it('a river that falls along its way: each place against the bed next to it', () => {
    // The bed drops 30 m across the box; every point stands 12 m over the bed beside it.
    const bed = Array.from({ length: 9 }, (_, j) => ({ lat: 49.35, lon: box.w + ((j + 0.5) / 9) * (box.e - box.w), h: 100 - j * 3.75 }));
    const f = field({ relief: relief((_, j) => 112 - j * 3.75), heights: { river: 70, bed, dams: [], reservoirs: [] } });
    const out = floodRisk(f);
    expect(out.why.map((w) => w.k)).toContain('highAbove');
    expect(out.risk).toBe('none');
  });

  it('does not call a river never water', () => {
    const out = floodRisk(field({ water: { permanent: 0.003, sometimes: 0, seldom: 0, sampled: 1000 } }));
    expect(out.why.map((w) => w.k)).toContain('someWater');
    expect(out.why.map((w) => w.k)).not.toContain('neverWater');
  });

  it('warns of a reservoir standing above a low riverside area', () => {
    const f = field({
      relief: relief(() => 6, 0.2),
      osm: { ...field().osm!, river: { ...river(1, 4, 'Дніпро'), points: [{ lat: 49.35, lon: 33.78 }] }, reservoirs: [{ name: 'Каховське', km: 25, lat: 47.3, lon: 34, height: null, km2: 2000 }] },
      heights: { river: 4, bed: [{ lat: 49.35, lon: 33.78, h: 4 }], dams: [], reservoirs: [16] },
    });
    expect(floodRisk(f).why.map((w) => w.k)).toContain('damAbove');
  });

  it('a reservoir near a high field is no threat', () => {
    const f = field({ osm: { ...field().osm!, reservoirs: [{ name: 'Ставок', km: 3, lat: 49.4, lon: 33.9, height: null, km2: 1.2 }] }, heights: { river: 95, bed: [{ lat: 49.35, lon: 33.78, h: 95 }], dams: [], reservoirs: [120] } });
    expect(floodRisk(f).why.map((w) => w.k)).toContain('damNear');
  });
});

describe('fire', () => {
  it('counts fire days a year from the weekly sample', () => {
    const r = fireRisk(field({ fires: { sampled: 104, fireDays: 10, detections: 30, years: 2, from: '', to: '', days: [] } }));
    expect(r.perYear).toBe(35);
    expect(r.risk).toBe('high');
  });

  it('reads heat on most days as a flare, not wildfires', () => {
    const r = fireRisk(field({ fires: { sampled: 100, fireDays: 80, detections: 300, years: 2, from: '', to: '', days: [] } }));
    // Heat on most days with no location to check: not called a flare, and not rated rare.
    expect(r.risk).toBe('high');
    expect(r.why[0].k).toBe('fireWeekly');
  });

  it('reads heat on most days at one spot as a flare or a plant', () => {
    const days = Array.from({ length: 80 }, (_, i) => ({ date: `d${i}`, pts: [{ lat: 49.35 + (i % 2) * 0.0005, lon: 33.78, frp: 5, night: false }] }));
    const r = fireRisk(field({ fires: { sampled: 100, fireDays: 80, detections: 80, years: 2, from: '', to: '', days } }));
    expect(r.risk).toBe('low');
    expect(r.why[0].k).toBe('fireStatic');
  });

  it('heat on most days in different places is not a flare', () => {
    const days = Array.from({ length: 80 }, (_, i) => ({ date: `d${i}`, pts: [{ lat: 49.3 + (i % 20) * 0.004, lon: 33.7 + (i % 7) * 0.02, frp: 5, night: false }] }));
    const r = fireRisk(field({ fires: { sampled: 100, fireDays: 80, detections: 80, years: 2, from: '', to: '', days } }));
    expect(r.risk).toBe('high');
    expect(r.why[0].k).toBe('fireWeekly');
  });
});

describe('terrain from a coarse grid', () => {
  it('a mountain frame with gentle averaged slopes is still steep', () => {
    const t = terrain(field({ relief: relief((i) => 400 + 175 * i, 3.9) }));
    expect(t.level).toBe('steep');
    expect(t.range).toBeGreaterThanOrEqual(600);
  });

  it('a relief range of 250 m is at least hilly', () => {
    expect(terrain(field({ relief: relief((i) => 100 + 35 * i, 1) })).level).toBe('moderate');
  });

  it('says "easy to build on" only for flat ground with a small range', () => {
    expect(houseVerdict(field()).why.map((w) => w.k)).toContain('flatGround');
    expect(houseVerdict(field({ relief: relief((i) => 100 + 15 * i, 1) })).why.map((w) => w.k)).not.toContain('flatGround');
  });
});

describe('solar', () => {
  it('scales the yield to PVGIS for a tilted panel (x 0.92)', () => {
    expect(solarVerdict(field({ climate: { ...steppe, sun: 3.17 } })).kwhPerKw).toBe(1064);
  });

  it('Lutsk is moderate, Kyiv moderate, a sunny south is worth it, a grey north is less sun', () => {
    expect(solarVerdict(field({ climate: { ...steppe, sun: 3.17 } })).level).toBe('fair');
    expect(solarVerdict(field({ climate: { ...steppe, sun: 3.32 } })).level).toBe('fair');
    expect(solarVerdict(field({ climate: { ...steppe, sun: 4.2 } })).level).toBe('good');
    expect(solarVerdict(field({ climate: { ...steppe, sun: 2.5 } })).level).toBe('poor');
  });
});

describe('settlements and rain words', () => {
  const near = (kind: 'town' | 'village' | 'hamlet') => field({ osm: { ...field().osm!, places: [{ name: 'Х', kind, km: 1.2, lat: 49.36, lon: 33.8, inside: false }] } });
  it('claims shops and a school only for a town or a city', () => {
    expect(houseVerdict(near('town')).why.map((w) => w.k)).toContain('villageNear');
    expect(houseVerdict(near('hamlet')).why.map((w) => w.k)).toContain('settlementNear');
    expect(houseVerdict(near('village')).why.map((w) => w.k)).not.toContain('villageNear');
  });

  it('says droughts are common when it is hot and the rain is under 550 mm', () => {
    const hot = { ...steppe, rain: 481, hottest: 36 };
    expect(farmVerdict(field({ climate: hot }), 'Chernozems').why.map((w) => w.k)).toContain('rainOkDroughty');
    expect(farmVerdict(field(), 'Chernozems').why.map((w) => w.k)).toContain('rainOk');
  });
});

describe('answers', () => {
  it('a chernozem field in central Ukraine is not harsh: -21 °C is an ordinary winter night there', () => {
    expect(houseVerdict(field()).why.map((w) => w.k)).not.toContain('harshWinter');
  });

  it('a chernozem field near a town is good for a house and a farm', () => {
    expect(houseVerdict(field()).level).toBe('good');
    expect(farmVerdict(field(), 'Chernozems').level).toBe('good');
  });

  it('land that was occupied is not for building until it is demined', () => {
    const f = field({ war: { occupiedEver: true, occupiedNow: false, nowShare: 0, everShare: 1, earlyGap: false, since: '2022-03-01', frontKm: 60, borderKm: 120 } });
    const h = houseVerdict(f);
    expect(h.level).toBe('poor');
    expect(h.why[0].k).toBe('mines');
    expect(farmVerdict(f, 'Chernozems').why.map((w) => w.k)).toContain('minesField');
  });

  it('a nature reserve is not for building', () => {
    expect(houseVerdict(field({ osm: { ...field().osm!, protectedAreas: [{ name: 'Нижньосульський', share: 0.9 }] } })).level).toBe('poor');
  });

  it('a reserve over a corner of the area only asks to check the plot', () => {
    const h = houseVerdict(field({ osm: { ...field().osm!, protectedAreas: [{ name: 'Буртівський', share: 0.15 }] } }));
    expect(h.level).toBe('fair');
    expect(h.why.map((w) => w.k)).toContain('protectedPart');
  });

  it('the desert is no place for a farm without water', () => {
    const desert: Climate = { ...steppe, rain: 20, rainMonths: Array(12).fill(1.7), tempMonths: [14, 16, 20, 25, 29, 32, 33, 33, 30, 25, 19, 15], temp: 24, hottest: 45, coldest: 4, growingMonths: 12, sun: 6.5 };
    const f = field({ climate: desert, soil: { soc: 3, ph: 8.5, clay: 15, sand: 60, silt: 25, nitrogen: 0.3, cec: 17, cells: 1 }, land: { shares: [['barren', 1]], water: 0 }, war: null });
    expect(farmVerdict(f, null).level).toBe('poor');
    expect(solarVerdict(f).level).toBe('good');
    expect(houseVerdict(f).why.map((w) => w.k)).toContain('extremeHeat');
  });

  it('frozen ground is hard to live on', () => {
    const tundra: Climate = { ...steppe, temp: -11, tempMonths: [-38, -35, -25, -12, 0, 10, 15, 11, 3, -10, -28, -36], coldest: -50, growingMonths: 3, sun: 2.4 };
    const f = field({ climate: tundra, war: null });
    expect(houseVerdict(f).level).toBe('fair');
    expect(farmVerdict(f, 'Cryosols').level).toBe('poor');
    expect(cropsFor(f)).toEqual([]);
  });

  it('steepness comes from the median slope', () => {
    expect(terrain(field({ relief: relief((i, j) => 400 + 30 * (i + j), 25) })).level).toBe('steep');
  });
});

describe('crops', () => {
  it('the steppe grows wheat, sunflower and corn, not rice or cotton', () => {
    const ids = cropsFor(field()).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['wheat', 'sunflower', 'corn']));
    expect(ids).not.toContain('rice');
    expect(ids).not.toContain('cotton');
    expect(ids).not.toContain('tropical');
  });

  it('a dry place with a river near grows only with watering', () => {
    const dry = { ...steppe, rain: 300 };
    const f = field({ climate: dry, osm: { ...field().osm!, river: { ...river(1, 95, 'Дніпро'), points: [{ lat: 49.35, lon: 33.78 }] } } });
    const corn = cropsFor(f).find((c) => c.id === 'corn');
    expect(corn?.water).toBe(true);
  });

  it('the wet tropics grow tropical crops and rice', () => {
    const tropics: Climate = { ...steppe, rain: 2300, tempMonths: Array(12).fill(27), temp: 27, hottest: 33, coldest: 22, growingMonths: 12, frostDays: 0 };
    const ids = cropsFor(field({ climate: tropics, soil: { ...chernozem, ph: 5.2 } })).map((c) => c.id);
    expect(ids).toContain('tropical');
    expect(ids).toContain('rice');
    expect(ids).not.toContain('wheat');
  });
});

describe('accuracy fixes', () => {
  it('moves the climate up a mountain: 1500 m above the cell is about 10 °C colder', () => {
    const up = atHeight({ ...steppe, cellHeight: 400 }, 1900);
    expect(up.shifted).toBeCloseTo(-9.75, 1);
    expect(up.temp).toBeCloseTo(steppe.temp - 9.75, 1);
    expect(up.growingMonths).toBeLessThan(steppe.growingMonths);
    expect(atHeight({ ...steppe, cellHeight: 120 }, 140).shifted).toBe(0);
  });

  it('an acid mountain soil full of humus is not called fertile', () => {
    expect(fertility({ soc: 71, ph: 5.4, clay: 23, sand: 39, silt: 38, nitrogen: 5, cec: 24, cells: 4 }, null).level).toBe('fair');
  });

  it('a lake in the frame is not a flood; land below the sea is', () => {
    const lake = floodRisk(field({ water: { permanent: 0.37, sometimes: 0, seldom: 0, sampled: 1000 } }));
    expect(lake.risk).toBe('none');
    const polder = floodRisk(field({ relief: relief((i) => -8 + i), water: { permanent: 0.1, sometimes: 0, seldom: 0, sampled: 1000 }, osm: { ...field().osm!, river: null }, heights: { river: null, bed: [], dams: [], reservoirs: [] } }));
    expect(polder.why.map((w) => w.k)).toContain('belowSea');
    expect(polder.risk).toBe('medium');
  });
});
