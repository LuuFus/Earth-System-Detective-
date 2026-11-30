import { describe, expect, it } from 'vitest';
import { spreadPoints } from './spread';

describe('spreadPoints', () => {
  it('leaves lone marks where they are', () => {
    const at = spreadPoints([{ lat: 50.45, lon: 30.52 }, { lat: 49.84, lon: 24.03 }]);
    expect(at).toEqual([{ lat: 50.45, lon: 30.52 }, { lat: 49.84, lon: 24.03 }]);
  });

  it('lays marks on one place apart, around their middle, within a few kilometres', () => {
    const kyiv = { lat: 50.45, lon: 30.523 };
    const at = spreadPoints(Array.from({ length: 8 }, () => kyiv));
    const keys = new Set(at.map((p) => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`));
    expect(keys.size).toBe(8);
    for (const p of at) {
      expect(Math.abs(p.lat - kyiv.lat)).toBeLessThan(0.1);
      expect(Math.abs(p.lon - kyiv.lon)).toBeLessThan(0.15);
    }
    // The first stays on the place itself.
    expect(at[0].lat).toBeCloseTo(kyiv.lat, 9);
    expect(at[0].lon).toBeCloseTo(kyiv.lon, 9);
  });
});
