import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  bearingDeg,
  compass,
  coveredKm,
  decodePolyline,
  nearestOnLines,
  overpassElements,
  parseOsrm,
  parseValhalla,
  placesFrom,
  plausibleOutline,
  ringsFromWays,
  ringsKm2,
  routeTo,
  settlementOutline,
  straightRoute,
} from './areaPlaces';
import type { Place } from './area';

const place = (name: string, lat: number, lon: number): Place => ({ name, kind: 'village', km: 0, lat, lon, inside: false });

describe('bearingDeg and compass', () => {
  it('measures from north, clockwise', () => {
    expect(bearingDeg({ lat: 50, lon: 30 }, { lat: 51, lon: 30 })).toBeCloseTo(0, 0);
    expect(Math.abs(bearingDeg({ lat: 50, lon: 30 }, { lat: 50, lon: 31 }) - 90)).toBeLessThan(1);
  });
  it('names the eight directions', () => {
    expect(compass(44)).toBe('ne');
    expect(compass(350)).toBe('n');
    expect(compass(225)).toBe('sw');
  });
});

describe('nearestOnLines', () => {
  it('measures to the middle of a segment, not only its ends', () => {
    const r = nearestOnLines([[{ lat: 50, lon: 30 }, { lat: 50, lon: 31 }]], { lat: 50.01, lon: 30.5 });
    expect(r!.km).toBeGreaterThan(1.09);
    expect(r!.km).toBeLessThan(1.13);
    expect(r!.at.lon).toBeCloseTo(30.5, 2);
  });
  it('says nothing when there are no lines', () => {
    expect(nearestOnLines([], { lat: 50, lon: 30 })).toBeNull();
  });
});

describe('placesFrom', () => {
  it('sorts by distance from the pin and gives the direction', () => {
    const r = placesFrom([place('Far', 50, 31), place('Near', 50.1, 30)], { lat: 50, lon: 30 });
    expect(r.map((p) => p.name)).toEqual(['Near', 'Far']);
    expect(r[0].dir).toBe('n');
    expect(r[1].dir).toBe('e');
    expect(r[0].km).toBeLessThan(r[1].km);
  });
});

describe('coveredKm', () => {
  const box = { s: 50, w: 30, n: 50.1, e: 30.2 };
  it('is the distance to the edge of the padded box, and negative outside it', () => {
    // Pin in the middle: east-west is the nearer edge, 0.1 + 0.06 deg of longitude = about 11.4 km.
    const r = coveredKm(box, 0.06, { lat: 50.05, lon: 30.1 });
    expect(r).toBeGreaterThan(11);
    expect(r).toBeLessThan(12);
    expect(coveredKm(box, 0.06, { lat: 51, lon: 30.1 })).toBeLessThan(0);
  });
});

describe('parseOsrm', () => {
  it('reads distance, time, the way to the road and the line', () => {
    const r = parseOsrm({ routes: [{ distance: 5300, duration: 420, geometry: { coordinates: [[30, 50], [30.1, 50.1]] } }], waypoints: [{ distance: 250 }] }, { lat: 50, lon: 30 });
    expect(r).toMatchObject({ km: 5.3, minutes: 7, walkKm: 0.25, source: 'osrm' });
    expect(r!.line).toEqual([{ lat: 50, lon: 30 }, { lat: 50, lon: 30 }, { lat: 50.1, lon: 30.1 }]);
  });
  it('gives null when there is no route', () => {
    expect(parseOsrm({ code: 'NoRoute' }, { lat: 50, lon: 30 })).toBeNull();
  });
});

describe('decodePolyline', () => {
  it('decodes the documented example', () => {
    const pts = decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@', 5);
    expect(pts).toHaveLength(3);
    expect(pts[0].lat).toBeCloseTo(38.5, 5);
    expect(pts[0].lon).toBeCloseTo(-120.2, 5);
    expect(pts[1].lat).toBeCloseTo(40.7, 5);
    expect(pts[1].lon).toBeCloseTo(-120.95, 5);
    expect(pts[2].lat).toBeCloseTo(43.252, 5);
    expect(pts[2].lon).toBeCloseTo(-126.453, 5);
  });
});

/** Encodes points as a polyline, for building a Valhalla-style fixture (6 decimals). */
const encode6 = (pts: [number, number][]): string => {
  let prevLat = 0;
  let prevLon = 0;
  const chunk = (d: number) => {
    let v = d < 0 ? ~(d << 1) : d << 1;
    let out = '';
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    return out + String.fromCharCode(v + 63);
  };
  return pts
    .map(([lat, lon]) => {
      const la = Math.round(lat * 1e6);
      const lo = Math.round(lon * 1e6);
      const r = chunk(la - prevLat) + chunk(lo - prevLon);
      prevLat = la;
      prevLon = lo;
      return r;
    })
    .join('');
};

describe('parseValhalla', () => {
  it('reads length, time and the shape (6 decimals)', () => {
    const shape = encode6([[50.001, 30.001], [50.05, 30.05]]);
    const r = parseValhalla({ trip: { summary: { length: 6.4, time: 540 }, legs: [{ shape }] } }, { lat: 50, lon: 30 });
    expect(r).toMatchObject({ km: 6.4, minutes: 9, source: 'valhalla' });
    expect(r!.line[1].lat).toBeCloseTo(50.001, 6);
    expect(r!.line[2].lon).toBeCloseTo(30.05, 6);
    expect(r!.walkKm).toBeLessThan(0.2);
  });
  it('gives null without a trip', () => {
    expect(parseValhalla({ error: 'x' }, { lat: 50, lon: 30 })).toBeNull();
  });
});

describe('straightRoute', () => {
  it('is a labelled straight line of two points', () => {
    const r = straightRoute({ lat: 50, lon: 30 }, { lat: 50.1, lon: 30 }, 'noRoute');
    expect(r).toMatchObject({ source: 'straight', why: 'noRoute' });
    expect(r.line).toHaveLength(2);
    expect(r.km).toBeGreaterThan(11);
    expect(r.km).toBeLessThan(11.2);
  });
});

// ---------- the network paths, with answers shaped like the services' own ----------

type Answer = { status: number; body: unknown } | 'offline';
const answer = (a: Answer) => {
  if (a === 'offline') throw new TypeError('Failed to fetch');
  return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body };
};
/** A fetch that answers by URL (and, for Overpass, by the query it is sent); every call is kept. */
const fakeFetch = (pick: (url: string, query: string | null) => Answer) =>
  vi.fn(async (url: string, init?: { body?: unknown }) => answer(pick(url, init?.body instanceof URLSearchParams ? init.body.get('data') : null)));

beforeEach(() => vi.stubGlobal('window', { setTimeout, clearTimeout }));
afterEach(() => vi.unstubAllGlobals());

const pin = { lat: 50.9402, lon: 29.8897 };
const goal = { lat: 50.9611, lon: 29.9534 };

/** OSRM's answer for a route of 6.8 km and 8 minutes, the pin 39 m from the road. */
const osrmOk = {
  code: 'Ok',
  routes: [
    {
      geometry: { coordinates: [[29.8901, 50.9405], [29.9012, 50.9455], [29.9534, 50.9611]], type: 'LineString' },
      legs: [{ steps: [], summary: '', weight: 512.3, duration: 498.1, distance: 6843.2 }],
      weight_name: 'routability',
      weight: 512.3,
      duration: 498.1,
      distance: 6843.2,
    },
  ],
  waypoints: [
    { hint: 'kQ8AgP___38AAAAA', distance: 38.71, name: 'вулиця Шевченка', location: [29.8901, 50.9405] },
    { hint: 'u3QAgP___38TAAAA', distance: 4.1, name: '', location: [29.9534, 50.9611] },
  ],
};
/** Valhalla's answer for a route of 7.1 km and 9 minutes. */
const valhallaOk = {
  trip: {
    locations: [
      { type: 'break', lat: pin.lat, lon: pin.lon, original_index: 0 },
      { type: 'break', lat: goal.lat, lon: goal.lon, original_index: 1 },
    ],
    legs: [
      {
        maneuvers: [{ type: 1, instruction: 'Drive east.', time: 540.2, length: 7.1, cost: 601.3, begin_shape_index: 0, end_shape_index: 2, travel_mode: 'drive', travel_type: 'car' }],
        summary: { has_time_restrictions: false, has_toll: false, has_highway: false, has_ferry: false, min_lat: 50.9403, min_lon: 29.89, max_lat: 50.9611, max_lon: 29.9534, time: 540.2, length: 7.1, cost: 601.3 },
        shape: encode6([[50.9403, 29.89], [50.95, 29.92], [50.9611, 29.9534]]),
      },
    ],
    summary: { has_time_restrictions: false, has_toll: false, has_highway: false, has_ferry: false, min_lat: 50.9403, min_lon: 29.89, max_lat: 50.9611, max_lon: 29.9534, time: 540.2, length: 7.1, cost: 601.3 },
    status_message: 'Found route between points',
    status: 0,
    units: 'kilometers',
    language: 'en-US',
  },
};
const osrmNoRoute: Answer = { status: 400, body: { code: 'NoRoute', message: 'Impossible route between points' } };
const valhallaNoPath: Answer = { status: 400, body: { error_code: 442, error: 'No path could be found for input', status_code: 400, status: 'Bad Request' } };
const valhallaNoRoad: Answer = { status: 400, body: { error_code: 171, error: 'No suitable edges near location', status_code: 400, status: 'Bad Request' } };
const isOsrm = (url: string) => url.startsWith('https://router.project-osrm.org/route/v1/driving/');
const isValhalla = (url: string) => url.startsWith('https://valhalla1.openstreetmap.de/route?json=');

describe('routeTo', () => {
  it('takes OSRM’s route and asks no one else', async () => {
    const f = fakeFetch((url) => (isOsrm(url) ? { status: 200, body: osrmOk } : 'offline'));
    vi.stubGlobal('fetch', f);
    const r = await routeTo(pin, goal);
    expect(r).toMatchObject({ source: 'osrm', minutes: 8, walkKm: 0.03871 });
    expect(r.km).toBeCloseTo(6.8432, 4);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0][0]).toBe(`https://router.project-osrm.org/route/v1/driving/${pin.lon},${pin.lat};${goal.lon},${goal.lat}?overview=full&geometries=geojson`);
  });

  it('asks Valhalla when OSRM is down or busy', async () => {
    for (const down of ['offline', { status: 502, body: null }, { status: 429, body: { message: 'Too Many Requests' } }] as Answer[]) {
      const f = fakeFetch((url) => (isOsrm(url) ? down : isValhalla(url) ? { status: 200, body: valhallaOk } : 'offline'));
      vi.stubGlobal('fetch', f);
      const r = await routeTo(pin, goal);
      expect(r).toMatchObject({ source: 'valhalla', km: 7.1, minutes: 9 });
      expect(f.mock.calls.map(([url]) => (isOsrm(url) ? 'osrm' : 'valhalla'))).toEqual(['osrm', 'valhalla']);
      const sent = JSON.parse(decodeURIComponent(f.mock.calls[1][0].split('json=')[1]));
      expect(sent).toEqual({ locations: [pin, goal], costing: 'auto' });
    }
  });

  it('draws a straight line saying no road route was found when a router answered so', async () => {
    vi.stubGlobal('fetch', fakeFetch((url) => (isOsrm(url) ? osrmNoRoute : valhallaNoPath)));
    expect(await routeTo(pin, goal)).toMatchObject({ source: 'straight', why: 'noRoute' });
    vi.stubGlobal('fetch', fakeFetch((url) => (isOsrm(url) ? 'offline' : valhallaNoRoad)));
    expect(await routeTo(pin, goal)).toMatchObject({ source: 'straight', why: 'noRoute' });
  });

  it('draws a straight line saying the routers did not answer when neither did', async () => {
    const f = fakeFetch((url) => (isOsrm(url) ? 'offline' : { status: 503, body: '<html>Service Unavailable</html>' }));
    vi.stubGlobal('fetch', f);
    const r = await routeTo(pin, goal);
    expect(r).toMatchObject({ source: 'straight', why: 'noAnswer', minutes: 0 });
    expect(r.line).toEqual([pin, goal]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('stops after OSRM when the pin has moved on', async () => {
    const ctrl = new AbortController();
    const f = fakeFetch(() => {
      ctrl.abort();
      return 'offline';
    });
    vi.stubGlobal('fetch', f);
    expect(await routeTo(pin, goal, ctrl.signal)).toMatchObject({ source: 'straight' });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

/** A closed ring around a box, as Overpass gives way geometry: [{lat, lon}], first point repeated last. */
const box4 = (s: number, w: number, n: number, e: number) => [
  { lat: s, lon: w },
  { lat: s, lon: e },
  { lat: n, lon: e },
  { lat: n, lon: w },
  { lat: s, lon: w },
];
/** An administrative boundary relation as `out geom` gives it: its ring split in two outer ways, the second running backwards, and a label node. */
const boundary = (id: number, tags: Record<string, string>, ring: { lat: number; lon: number }[]) => ({
  type: 'relation',
  id,
  bounds: { minlat: ring[0].lat, minlon: ring[0].lon, maxlat: ring[2].lat, maxlon: ring[2].lon },
  members: [
    { type: 'way', ref: id * 10 + 1, role: 'outer', geometry: ring.slice(0, 3) },
    { type: 'way', ref: id * 10 + 2, role: 'outer', geometry: ring.slice(2).reverse() },
    { type: 'node', ref: id * 10 + 3, role: 'label', lat: (ring[0].lat + ring[2].lat) / 2, lon: (ring[0].lon + ring[2].lon) / 2 },
  ],
  tags: { boundary: 'administrative', type: 'boundary', ...tags },
});
const overpassAnswer = (elements: unknown[]) => ({
  version: 0.6,
  generator: 'Overpass API 0.7.62.1 084b4234',
  osm3s: { timestamp_osm_base: '2026-12-04T10:00:00Z', timestamp_areas_base: '2026-12-04T09:00:00Z', copyright: 'The data included in this document is from www.openstreetmap.org.' },
  elements,
});
const isOverpass = (url: string) => /overpass/.test(url);
/** Overpass answering by query: the area around the pin, the area around the near place, the built-up land. */
const overpassBy = (atPin: unknown[], atNear: unknown[], built: unknown[]) =>
  fakeFetch((url, q) => {
    if (!isOverpass(url) || !q) return 'offline';
    if (q.includes('landuse')) return { status: 200, body: overpassAnswer(built) };
    return { status: 200, body: overpassAnswer(q.includes(`is_in(${pin.lat.toFixed(5)},`) ? atPin : atNear) };
  });

describe('settlementOutline', () => {
  // A village of about 2.2 × 2.1 km around the pin, and the big rural municipality around it.
  const village = boundary(101, { admin_level: '8', name: 'Іванків', 'name:en': 'Ivankiv' }, box4(50.93, 29.875, 50.95, 29.905));
  const ivankiv = { ...place('Іванків', 50.938, 29.89), kind: 'town' as const, inside: true };

  it('outlines the settlement the pin is in, joining its boundary ways', async () => {
    vi.stubGlobal('fetch', overpassBy([village], [], []));
    const r = await settlementOutline(pin, ivankiv, [ivankiv]);
    expect(r).toMatchObject({ name: 'Іванків', kind: 'admin', pinInside: true });
    expect(r!.rings).toHaveLength(1);
    expect(r!.rings[0]).toHaveLength(5);
    expect(ringsKm2(r!.rings)).toBeGreaterThan(4);
    expect(ringsKm2(r!.rings)).toBeLessThan(5);
  });

  it('prefers the near place’s own area over a more local one with another name', async () => {
    const district = boundary(102, { admin_level: '10', name: 'Мікрорайон' }, box4(50.938, 29.885, 50.942, 29.895));
    vi.stubGlobal('fetch', overpassBy([district, village], [], []));
    expect((await settlementOutline(pin, ivankiv, [ivankiv]))!.name).toBe('Іванків');
    // With no near place, the more local (higher admin level) wins.
    vi.stubGlobal('fetch', overpassBy([village, district], [], []));
    expect((await settlementOutline(pin, null, []))!.name).toBe('Мікрорайон');
  });

  it('skips a whole rural municipality and takes the village area inside it', async () => {
    // The Russian case: an admin level 8 "rural settlement" of 30 × 30 km, and a place=village area.
    const municipality = boundary(201, { admin_level: '8', name: 'Ивановское сельское поселение' }, box4(50.8, 29.7, 51.07, 30.13));
    const villageWay = { type: 'way', id: 301, bounds: {}, nodes: [1, 2, 3, 4, 1], geometry: box4(50.935, 29.88, 50.945, 29.9), tags: { place: 'village', name: 'Ивановка' } };
    vi.stubGlobal('fetch', overpassBy([municipality, villageWay], [], []));
    expect(await settlementOutline(pin, null, [])).toMatchObject({ name: 'Ивановка', pinInside: true });
  });

  it('counts an outline too big for its kind as not found', async () => {
    // The Brazilian case: the municipality has the town's name and is some 80 × 80 km.
    const town = { ...place('Chapada dos Guimarães', 50.95, 29.9), kind: 'town' as const, inside: true };
    const municipality = boundary(401, { admin_level: '8', name: 'Chapada dos Guimarães' }, box4(50.5, 29.3, 51.2, 30.4));
    vi.stubGlobal('fetch', overpassBy([municipality], [municipality], []));
    expect(await settlementOutline(pin, town, [town])).toBeNull();
  });

  it('outlines the near place when the pin is in none, or its built-up land', async () => {
    vi.stubGlobal('fetch', overpassBy([], [village], []));
    expect(await settlementOutline(pin, ivankiv, [ivankiv])).toMatchObject({ name: 'Іванків', kind: 'admin', pinInside: false });
    const houses = [
      { type: 'way', id: 501, bounds: {}, nodes: [1, 2, 3, 4, 1], geometry: box4(50.936, 29.886, 50.94, 29.892), tags: { landuse: 'residential' } },
      { type: 'way', id: 502, bounds: {}, nodes: [5, 6, 7, 8, 5], geometry: box4(50.941, 29.886, 50.944, 29.89), tags: { landuse: 'residential' } },
    ];
    const f = overpassBy([], [], houses);
    vi.stubGlobal('fetch', f);
    const r = await settlementOutline(pin, ivankiv, [ivankiv]);
    expect(r).toMatchObject({ name: 'Іванків', kind: 'residential', pinInside: false });
    expect(r!.rings).toHaveLength(2);
    // The pin first, then the near place, then the built-up land around it.
    const queries = f.mock.calls.map(([, init]) => (init!.body as URLSearchParams).get('data')!);
    expect(queries[0]).toContain(`is_in(${pin.lat.toFixed(5)},${pin.lon.toFixed(5)})`);
    expect(queries[1]).toContain(`is_in(${ivankiv.lat.toFixed(5)},${ivankiv.lon.toFixed(5)})`);
    expect(queries[2]).toContain(`around:1500,${ivankiv.lat.toFixed(5)},${ivankiv.lon.toFixed(5)}`);
  });

  it('is null when OpenStreetMap answered and has nothing', async () => {
    vi.stubGlobal('fetch', overpassBy([], [], []));
    expect(await settlementOutline(pin, ivankiv, [ivankiv])).toBeNull();
    expect(await settlementOutline(pin, null, [])).toBeNull();
  });

  it('throws, and never says "nothing", when Overpass ran out of time or no server answered', async () => {
    vi.stubGlobal('fetch', fakeFetch(() => ({ status: 200, body: { ...overpassAnswer([]), remark: 'runtime error: Query timed out in "query" at line 1 after 21 seconds.' } })));
    await expect(settlementOutline(pin, ivankiv, [ivankiv])).rejects.toThrow();
    // Two servers do not answer and kumi sends its HTML error page with a 200: no JSON to read.
    const f = vi.fn(async (url: string) => {
      if (url.includes('kumi')) return { ok: true, status: 200, json: async () => JSON.parse('<html><body>error</body></html>') as unknown };
      throw new TypeError('Failed to fetch');
    });
    vi.stubGlobal('fetch', f);
    await expect(settlementOutline(pin, ivankiv, [ivankiv])).rejects.toThrow();
    expect(f).toHaveBeenCalledTimes(3);
  });
});

describe('plausibleOutline', () => {
  /** A square of `km` a side near 50° N. */
  const square = (km: number) => [box4(50, 30, 50 + km / 111.32, 30 + km / (111.32 * Math.cos((50 * Math.PI) / 180)))];
  const known = (name: string, kind: Place['kind']) => [{ ...place(name, 50, 30), kind }];

  it('measures the area in km²', () => {
    expect(ringsKm2(square(10))).toBeCloseTo(100, 1);
  });

  it('allows a village up to 100 km², a town up to 400, a city up to 2500', () => {
    expect(plausibleOutline({ place: 'village', name: 'A' }, square(9), [])).toBe(true);
    expect(plausibleOutline({ place: 'village', name: 'A' }, square(12), [])).toBe(false);
    expect(plausibleOutline({ place: 'hamlet', name: 'A' }, square(12), [])).toBe(false);
    expect(plausibleOutline({ admin_level: '8', name: 'B' }, square(19), known('B', 'town'))).toBe(true);
    expect(plausibleOutline({ admin_level: '8', name: 'B' }, square(21), known('B', 'town'))).toBe(false);
    expect(plausibleOutline({ admin_level: '8', name: 'C' }, square(45), known('C', 'city'))).toBe(true);
    expect(plausibleOutline({ admin_level: '8', name: 'C' }, square(55), known('C', 'city'))).toBe(false);
  });

  it('holds an area that names no kind to the smallest limit', () => {
    expect(plausibleOutline({ admin_level: '8', name: 'Сільська рада' }, square(9), known('Село', 'city'))).toBe(true);
    expect(plausibleOutline({ admin_level: '8', name: 'Сільська рада' }, square(12), known('Село', 'city'))).toBe(false);
  });
});

describe('ringsFromWays', () => {
  it('joins ways end to end, turning a reversed one round', () => {
    const a = { lat: 50, lon: 30 };
    const b = { lat: 50, lon: 31 };
    const c = { lat: 51, lon: 31 };
    const rings = ringsFromWays([[a, b], [c, b], [c, a]]);
    expect(rings).toHaveLength(1);
    expect(rings[0]).toHaveLength(4);
    expect(rings[0][0]).toEqual(rings[0][3]);
  });
  it('drops ways that do not close', () => {
    expect(ringsFromWays([[{ lat: 50, lon: 30 }, { lat: 50, lon: 31 }]])).toEqual([]);
  });
});

describe('overpassElements', () => {
  it('returns the elements of a real answer, even an empty list', () => {
    expect(overpassElements({ elements: [{ type: 'way' }] })).toHaveLength(1);
    expect(overpassElements({ elements: [] })).toEqual([]);
  });
  it('throws on a remark (timeout or memory), a missing list or no answer', () => {
    expect(() => overpassElements({ remark: 'runtime error: Query timed out', elements: [] })).toThrow();
    expect(() => overpassElements({})).toThrow();
    expect(() => overpassElements(null)).toThrow();
  });
});
