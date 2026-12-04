import { describe, expect, it } from 'vitest';
import { bearingDeg, compass, coveredKm, decodePolyline, nearestOnLines, overpassElements, parseOsrm, parseValhalla, placesFrom, ringsFromWays, straightRoute } from './areaPlaces';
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
    const r = straightRoute({ lat: 50, lon: 30 }, { lat: 50.1, lon: 30 });
    expect(r.source).toBe('straight');
    expect(r.line).toHaveLength(2);
    expect(r.km).toBeGreaterThan(11);
    expect(r.km).toBeLessThan(11.2);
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
