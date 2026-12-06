import { afterEach, describe, expect, it, vi } from 'vitest';
import { AROUND_KM, boxSize, climateAt, liveSize, padKm } from './area';

describe('liveSize', () => {
  it('measures the frame like the summary after release', () => {
    const s = liveSize({ s: 46.2, w: 32.2, n: 47.2, e: 33.2 });
    expect(s.width).toBeCloseTo(76.4, 0);
    expect(s.height).toBeCloseTo(111.3, 1);
    expect(s.over).toBe(false);
  });
  it('is over the limit when either side is longer than 150 km', () => {
    expect(liveSize({ s: 46, w: 32, n: 48, e: 33 }).over).toBe(true);
    expect(liveSize({ s: 46.2, w: 32, n: 47.2, e: 34.5 }).over).toBe(true);
  });
  it('is not over the limit at exactly 150 km', () => {
    const deg = 150 / 111.32;
    expect(liveSize({ s: 0, w: 0, n: deg, e: 1 }).over).toBe(false);
  });
});

describe('padKm', () => {
  it('pads by km on each axis, so the east-west reach is as long as the north-south one', () => {
    const b = { s: 50, w: 30, n: 50.1, e: 30.2 };
    const p = padKm(b, AROUND_KM);
    const before = boxSize(b);
    const after = boxSize(p);
    expect(after.height - before.height).toBeCloseTo(2 * AROUND_KM, 0);
    // The width is measured at the middle latitude, a little off the pole-ward one used for the padding.
    expect(after.width - before.width).toBeGreaterThan(2 * AROUND_KM - 1);
    expect(after.width - before.width).toBeLessThan(2 * AROUND_KM + 2);
    expect(p.w).toBeLessThan(b.w - 0.45);
  });
});

describe('climateAt', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('leaves the usual day and night temperatures empty: POWER has only the yearly extremes', async () => {
    const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'ANN'];
    const series = (v: number) => Object.fromEntries(months.map((m) => [m, v]));
    const body = { geometry: { coordinates: [30.5, 50.4, 180] }, properties: { parameter: { PRECTOTCORR: series(1.7), T2M: series(8), T2M_MAX: series(35), T2M_MIN: series(-30), T2M_MAX_AVG: series(32), T2M_MIN_AVG: series(-21), FROST_DAYS: series(120), ALLSKY_SFC_SW_DWN: series(12), WS2M: series(3), RH2M: series(75) } } };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => body })));
    const c = await climateAt(50.4, 30.5);
    expect(c?.dayMonths.every(Number.isNaN)).toBe(true);
    expect(c?.nightMonths.every(Number.isNaN)).toBe(true);
    // The hottest day and coldest night of a usual year still come from the extremes.
    expect(c?.hottest).toBe(32);
    expect(c?.coldest).toBe(-21);
  });
});
