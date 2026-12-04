import { describe, expect, it } from 'vitest';
import { byYear, causeFromLand, dedupeEffis, effisResult, firmsEvents, isSmall, mergeFires, parseEffis, pickCause, spanFromHits, type AreaFire, type FireDay, type FireLand } from './areaFires';

import type { Explanation } from './fireCause';

const box = { s: 51.2, w: 29.5, n: 51.5, e: 30.3 };

/** A burnt area near Chornobyl as EFFIS answers: every property a string, coordinates [lon, lat]. */
const chornobyl = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: {
        type: 'Polygon',
        coordinates: [[[29.8, 51.3], [30.0, 51.3], [30.0, 51.4], [29.8, 51.4], [29.8, 51.3]]],
      },
      properties: {
        id: '24806',
        FIREDATE: '2020-04-08 00:00:00',
        FINALDATE: '2020-04-30 00:00:00',
        COUNTRY: 'UA',
        AREA_HA: '11075',
        BROADLEA: '0.57',
        CONIFER: '52.2',
        MIXED: '22.9',
        SCLEROPH: '0',
        TRANSIT: '0',
        OTHERNATLC: '19.8',
        AGRIAREAS: '4.33',
        ARTIFSURF: '0.14',
        OTHERLC: '0.05',
      },
    },
  ],
};

const fire = (over: Partial<AreaFire>): AreaFire => ({
  id: 'x',
  source: 'firms',
  start: '2024-04-10',
  end: '2024-04-10',
  ha: null,
  land: null,
  lat: 51.35,
  lon: 29.9,
  outline: null,
  firmsDays: [],
  detections: 1,
  ...over,
});

describe('parseEffis', () => {
  it('reads dates, area, land cover and outline of a burnt area', () => {
    const [f] = parseEffis(chornobyl, box);
    expect(f.id).toBe('effis-archive-24806');
    expect(f.source).toBe('effis');
    expect(f.start).toBe('2020-04-08');
    expect(f.end).toBe('2020-04-30');
    expect(f.ha).toBe(11075);
    expect(f.land!.forest).toBeCloseTo(0.757, 3);
    expect(f.land!.grass).toBeCloseTo(0.198, 3);
    expect(f.land!.crop).toBeCloseTo(0.0433, 4);
    expect(causeFromLand(f.land)).toBe('forest');
    expect(f.lat).toBeCloseTo(51.35, 5);
    expect(f.lon).toBeCloseTo(29.9, 5);
    expect(f.outline).toHaveLength(1);
  });

  it('answers an empty list for what is not a feature collection', () => {
    expect(parseEffis({}, box)).toEqual([]);
    expect(parseEffis('x', box)).toEqual([]);
    expect(parseEffis(null, box)).toEqual([]);
  });

  it('keeps a MultiPolygon, drops what lies outside the box and repeated ids', () => {
    const multi = {
      features: [
        { geometry: { type: 'MultiPolygon', coordinates: [[[[29.6, 51.3], [29.7, 51.3], [29.7, 51.4], [29.6, 51.3]]], [[[29.9, 51.3], [30.0, 51.3], [30.0, 51.4], [29.9, 51.3]]]] }, properties: { id: '1', FIREDATE: '2022-07-24 10:19:00', FINALDATE: '2022-07-24 10:19:00', AREA_HA: '30' } },
        { geometry: { type: 'MultiPolygon', coordinates: [[[[29.6, 51.3], [29.7, 51.3], [29.7, 51.4], [29.6, 51.3]]]] }, properties: { id: '1', FIREDATE: '2022-07-24', FINALDATE: '2022-07-24', AREA_HA: '30' } },
        { geometry: { type: 'Polygon', coordinates: [[[35, 48], [35.1, 48], [35.1, 48.1], [35, 48]]] }, properties: { id: '2', FIREDATE: '2022-07-24', FINALDATE: '2022-07-24', AREA_HA: '5' } },
      ],
    };
    const out = parseEffis(multi, box);
    expect(out).toHaveLength(1);
    expect(out[0].start).toBe('2022-07-24');
    expect(out[0].outline).toHaveLength(2);
    expect(out[0].land).toBeNull();
  });
});

describe('causeFromLand', () => {
  it('lets the share of half or more win', () => {
    expect(causeFromLand({ forest: 0.1, grass: 0.6, crop: 0.2, other: 0.1 })).toBe('grass');
    expect(causeFromLand({ forest: 0.1, grass: 0.2, crop: 0.6, other: 0.1 })).toBe('agri');
    expect(causeFromLand({ forest: 0.4, grass: 0.3, crop: 0.2, other: 0.1 })).toBe('unknown');
    expect(causeFromLand(null)).toBe('unknown');
  });
});

describe('firmsEvents', () => {
  const pt = (lat: number, lon: number) => ({ lat, lon, frp: 5, night: false });

  it('joins days 7 days apart 2 km apart, and keeps a day 40 days later apart', () => {
    const days: FireDay[] = [
      { date: '2024-08-01', pts: [pt(50, 30)] },
      { date: '2024-08-08', pts: [pt(50.018, 30)] },
      { date: '2024-09-17', pts: [pt(50, 30)] },
    ];
    const events = firmsEvents(days);
    expect(events).toHaveLength(2);
    const [first, second] = events.sort((a, z) => a.start.localeCompare(z.start));
    expect(first.start).toBe('2024-08-01');
    expect(first.end).toBe('2024-08-08');
    expect(first.firmsDays).toEqual(['2024-08-01', '2024-08-08']);
    expect(first.detections).toBe(2);
    expect(first.id).toBe('firms-2024-08-01-50.009-30.000');
    expect(second.start).toBe('2024-09-17');
    expect(isSmall(second)).toBe(true);
  });

  it('keeps fires far apart on the same day apart', () => {
    const events = firmsEvents([{ date: '2024-08-01', pts: [pt(50, 30), pt(50.5, 30)] }]);
    expect(events).toHaveLength(2);
  });
});

describe('mergeFires', () => {
  const burn = fire({
    id: 'effis-1',
    source: 'effis',
    start: '2024-04-10',
    end: '2024-04-20',
    ha: 100,
    detections: 0,
    outline: [[{ lat: 51.3, lon: 29.8 }, { lat: 51.3, lon: 30 }, { lat: 51.4, lon: 30 }, { lat: 51.4, lon: 29.8 }]],
    lat: 51.35,
    lon: 29.9,
  });

  it('folds a FIRMS event inside the outline and keeps one outside, newest first', () => {
    const inside = fire({ id: 'firms-in', start: '2024-04-12', end: '2024-04-14', firmsDays: ['2024-04-12', '2024-04-14'], detections: 4, lat: 51.35, lon: 29.9 });
    const outside = fire({ id: 'firms-out', start: '2024-04-12', end: '2024-04-12', firmsDays: ['2024-04-12'], lat: 51.0, lon: 29.9 });
    const later = fire({ id: 'firms-late', start: '2024-06-01', end: '2024-06-01', firmsDays: ['2024-06-01'], lat: 51.35, lon: 29.9 });
    const out = mergeFires([burn], [inside, outside, later]);
    expect(out.map((f) => f.id)).toEqual(['firms-late', 'firms-out', 'effis-1']);
    const merged = out.find((f) => f.id === 'effis-1')!;
    expect(merged.firmsDays).toEqual(['2024-04-12', '2024-04-14']);
    expect(merged.detections).toBe(4);
    // The inputs stay as they were.
    expect(burn.firmsDays).toEqual([]);
  });
});

describe('byYear', () => {
  it('splits big fires from small ones and counts the small by days and months', () => {
    const burn = fire({ id: 'effis-1', source: 'effis', start: '2024-04-10', end: '2024-04-20', ha: 100 });
    const small = ['2024-04-02', '2024-04-09', '2024-08-01', '2024-08-15', '2024-08-20'].map((d) => fire({ id: `firms-${d}`, start: d, end: d, firmsDays: [d] }));
    const years = byYear([burn, ...small]);
    expect(years).toEqual([{ year: 2024, big: [burn], small: { days: 5, months: [4, 8] } }]);
  });

  it('puts years newest first and big fires by size', () => {
    const a = fire({ id: 'a', source: 'effis', start: '2023-05-01', end: '2023-05-02', ha: 10 });
    const b = fire({ id: 'b', source: 'effis', start: '2024-05-01', end: '2024-05-02', ha: 10 });
    const c = fire({ id: 'c', source: 'effis', start: '2024-06-01', end: '2024-06-02', ha: 500 });
    const years = byYear([a, b, c]);
    expect(years.map((y) => y.year)).toEqual([2024, 2023]);
    expect(years[0].big.map((f) => f.id)).toEqual(['c', 'b']);
  });
});

describe('spanFromHits', () => {
  const dates = ['2020-04-06', '2020-04-07', '2020-04-08', '2020-04-09', '2020-04-10'];

  it('runs from the first day with fire to the last, counting calendar days', () => {
    expect(spanFromHits(dates, [false, true, true, false, true])).toEqual({ first: '2020-04-07', last: '2020-04-10', length: 4 });
  });

  it('is null when no day had fire', () => {
    expect(spanFromHits(dates, [false, false, false, false, false])).toBeNull();
  });
});

describe('spanFromHits with days not read', () => {
  const dates = ['2020-04-06', '2020-04-07', '2020-04-08', '2020-04-09'];

  it('leaves a day that could not be read out of the span', () => {
    expect(spanFromHits(dates, [null, true, null, true])).toEqual({ first: '2020-04-07', last: '2020-04-09', length: 3 });
  });

  it('is null when nothing was seen, read or not', () => {
    expect(spanFromHits(dates, [null, false, null, false])).toBeNull();
  });
});

describe('dedupeEffis', () => {
  const burn = (id: string, start: string, lat: number): AreaFire => fire({ id, source: 'effis', start, end: start, lat, lon: 30 });

  it('drops an NRT burn a day apart and 1 km away, keeps others and their ids', () => {
    const archive = [burn('effis-archive-1', '2024-04-10', 50)];
    const nrt = [burn('effis-nrt-9', '2024-04-11', 50.005), burn('effis-nrt-1', '2024-04-10', 50.05), burn('effis-nrt-2', '2024-04-20', 50)];
    expect(dedupeEffis(archive, nrt).map((f) => f.id)).toEqual(['effis-archive-1', 'effis-nrt-1', 'effis-nrt-2']);
  });
});

describe('effisResult', () => {
  const answer = (id: string, n = 1) => ({
    features: Array.from({ length: n }, (_, i) => ({
      geometry: { type: 'Polygon', coordinates: [[[29.8, 51.3], [30, 51.3], [30, 51.4], [29.8, 51.3]]] },
      properties: { id: `${id}${i}`, FIREDATE: `2020-0${i + 1}-08 00:00:00`, FINALDATE: `2020-0${i + 1}-09`, AREA_HA: '10' },
    })),
  });

  it('is null when both layers failed', () => {
    expect(effisResult(null, null, box, 500)).toBeNull();
  });

  it('names the layer that failed and keeps what the other gave', () => {
    const r = effisResult(answer('a'), null, box, 500)!;
    expect(r.missing).toEqual(['nrt']);
    expect(r.truncated).toBe(false);
    expect(r.fires.map((f) => f.id)).toEqual(['effis-archive-a0']);
    expect(effisResult(null, answer('n'), box, 500)!.missing).toEqual(['archive']);
  });

  it('is an empty list, not null, when EFFIS answered with no fires', () => {
    expect(effisResult({ features: [] }, { features: [] }, box, 500)).toEqual({ fires: [], missing: [], truncated: false });
  });

  it('flags a layer that returned as many features as asked for', () => {
    expect(effisResult(answer('a', 3), answer('n', 1), box, 3)!.truncated).toBe(true);
    expect(effisResult(answer('a', 2), answer('n', 1), box, 3)!.truncated).toBe(false);
  });
});

describe('pickCause', () => {
  const ex = (cause: Explanation['cause']): Explanation => ({ cause, confidence: 'high', evidence: [], unknowns: [] });
  const land = (o: Partial<FireLand>): FireLand => ({ forest: 0, grass: 0, crop: 0, other: 0, ...o });

  it('lets EFFIS land overrule a land-based cause', () => {
    expect(pickCause(ex('savanna'), land({ forest: 0.91 }))).toEqual({ cause: 'forest', confidence: 'medium', fromEffis: true });
  });
  it('keeps causes that are signals of their own', () => {
    expect(pickCause(ex('war'), land({ forest: 0.91 })).cause).toBe('war');
  });
  it('uses the land alone when there is no explanation', () => {
    expect(pickCause(null, land({ crop: 0.6 }))).toEqual({ cause: 'agri', confidence: 'low', fromEffis: true });
  });
  it('is unknown with nothing to go on', () => {
    expect(pickCause(null, null).cause).toBe('unknown');
  });
});
