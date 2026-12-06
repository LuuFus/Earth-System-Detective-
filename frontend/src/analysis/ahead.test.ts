import { describe, expect, it } from 'vitest';
import { variableById } from '../data/variables';
import { aheadBlock, expectedNext, isDry, lineReachesBound } from './ahead';
import { trendStats, type Point } from './stats';

/** A steady rise with a little year-to-year wiggle (not autocorrelated). */
const rising = (from: number, to: number, start: number, perYear: number): Point[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: start + perYear * i + (i % 2 ? 0.1 : -0.1) }));

describe('carrying a line on', () => {
  const t2m = variableById.t2m;

  it('a steady change over 30 years may be carried on', () => {
    const pts = rising(1996, 2025, 8, 0.05);
    expect(aheadBlock(t2m, trendStats(pts), pts, 2025)).toBeNull();
  });

  it('not from a short window: fewer than 20 years', () => {
    const pts = rising(2016, 2025, 8, 0.15);
    expect(aheadBlock(t2m, trendStats(pts), pts, 2025)).toBe('short');
    const p19 = rising(2007, 2025, 8, 0.15);
    expect(aheadBlock(t2m, trendStats(p19), p19, 2025)).toBe('short');
    const p20 = rising(2006, 2025, 8, 0.15);
    expect(aheadBlock(t2m, trendStats(p20), p20, 2025)).toBeNull();
  });

  it('not without a steady change', () => {
    const flat = Array.from({ length: 30 }, (_, i) => ({ x: 1996 + i, y: 8 + (i % 2 ? 0.3 : -0.3) }));
    expect(aheadBlock(t2m, trendStats(flat), flat, 2025)).toBe('weak');
  });

  it('never for the ozone hole: it has a turning point', () => {
    const pts = rising(1979, 2025, 5, 0.3);
    expect(aheadBlock(variableById.ozone, trendStats(pts), pts, 2025)).toBe('turning');
  });

  it('not for rain in a desert (below 150 mm a year)', () => {
    const cairo = rising(1996, 2025, 20, 4);
    expect(isDry(variableById.precip, cairo)).toBe(true);
    expect(aheadBlock(variableById.precip, trendStats(cairo), cairo, 2025)).toBe('dry');
    const kyiv = rising(1996, 2025, 600, 2);
    expect(aheadBlock(variableById.precip, trendStats(kyiv), kyiv, 2025)).toBeNull();
  });

  it('not for a count whose straight line falls to zero', () => {
    const fires = rising(2000, 2025, 300, -10);
    const s = trendStats(fires)!;
    expect(lineReachesBound(s, 2025, 10, { min: 0 })).toBe(true);
    expect(aheadBlock(variableById.fires, s, fires, 2025)).toBe('bound');
    // The same line for a temperature has no limit to reach.
    expect(aheadBlock(t2m, s, fires, 2025)).toBeNull();
  });
});

describe('next year of one month (the seasonal chart)', () => {
  it('a steady month carries its trend on', () => {
    const pts = rising(1996, 2025, 20, 0.1);
    const b = expectedNext(pts, 2026, {})!;
    expect(b.mid).toBeGreaterThan(22.9);
  });

  it('a month with no steady change keeps its usual level', () => {
    const pts = Array.from({ length: 30 }, (_, i) => ({ x: 1996 + i, y: 20 + (i % 2 ? 1 : -1) }));
    const b = expectedNext(pts, 2026, {})!;
    expect(b.mid).toBeCloseTo(20, 9);
  });

  it('a count heading for zero keeps its usual level, inside the limits', () => {
    const pts = rising(2000, 2025, 260, -10);
    const b = expectedNext(pts, 2026, { ratio: true, bounds: { min: 0 } })!;
    expect(b.mid).toBeGreaterThan(100);
    expect(b.low).toBeGreaterThanOrEqual(0);
  });
});
