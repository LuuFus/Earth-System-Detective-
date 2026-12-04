import { describe, expect, it } from 'vitest';
import { bearingDeg, compass, coveredKm, nearestOnLines, placesFrom } from './areaPlaces';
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
