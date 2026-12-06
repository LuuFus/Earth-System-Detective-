// Whether a trend may be carried on past the period ("Show where it leads"), and the expected next
// year of one month for the seasonal chart. A straight line is carried on only where it means
// something: a steady change, measured over a long enough window, in a series without a known
// turning point or known data jumps, and not into a limit the quantity cannot pass.

import { clampTo } from './facts';
import { levelBand, SHORT_YEARS, trendBand, trendStats, verdict, type Band, type Point, type TrendStats } from './stats';

/** Years the trend is carried on after the period, when asked for. */
export const AHEAD = 10;

type Bounds = { min?: number; max?: number };

/** What of a variable decides whether its line may be carried on (a `Variable` fits). */
export type AheadRules = { ratio?: boolean; bounds?: Bounds; noExtrapolate?: unknown; dry?: { below: number } };

/**
 * Why a line is not carried on:
 * - `turning`: the quantity has a known turning point (the ozone hole);
 * - `dry`: rain in a desert, where the series has known jumps;
 * - `short`: fewer than SHORT_YEARS years, where a line carried on overshoots;
 * - `weak`: no steady change, so no line to carry on;
 * - `bound`: a count or a ratio whose straight line would reach its limit (fires falling to zero).
 */
export type AheadBlock = 'turning' | 'dry' | 'short' | 'weak' | 'bound';

/** Mean of the finite values, NaN with none. */
export function meanOf(points: Point[]): number {
  const v = points.map((p) => p.y).filter(Number.isFinite);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
}

/** The place is too dry for its rain series to be trusted (mean of the yearly values below the limit). */
export function isDry(rules: Pick<AheadRules, 'dry'>, points: Point[]): boolean {
  const m = meanOf(points);
  return !!rules.dry && Number.isFinite(m) && m < rules.dry.below;
}

/** A value at or past a limit the quantity cannot pass. */
export function reachesBound(v: number, bounds?: Bounds): boolean {
  if (!bounds) return false;
  return (bounds.min !== undefined && v <= bounds.min) || (bounds.max !== undefined && v >= bounds.max);
}

/** The Theil-Sen line reaches a limit within `years` after `to`. */
export function lineReachesBound(stats: TrendStats, to: number, years: number, bounds?: Bounds): boolean {
  for (let x = to + 1; x <= to + years; x++) if (reachesBound(stats.senIntercept + stats.sen * x, bounds)) return true;
  return false;
}

/** Why the trend of yearly `points` (period ending `to`) must not be carried on `years`, or null when it may. */
export function aheadBlock(rules: AheadRules, stats: TrendStats | null, points: Point[], to: number, years = AHEAD): AheadBlock | null {
  if (rules.noExtrapolate) return 'turning';
  if (isDry(rules, points)) return 'dry';
  if (!stats || stats.years < SHORT_YEARS) return 'short';
  if (verdict(stats) !== 'significant') return 'weak';
  if (rules.ratio && lineReachesBound(stats, to, years, rules.bounds)) return 'bound';
  return null;
}

const clampBand = (b: Band, bounds?: Bounds): Band => ({ x: b.x, mid: clampTo(b.mid, bounds), low: clampTo(b.low, bounds), high: clampTo(b.high, bounds) });

/**
 * The expected value of one month next year (the seasonal chart): that month's own trend carried
 * on when the trend is steady and, for a count or a ratio, stays clear of its limit; otherwise the
 * month's usual level. Both with the 95% range for a single value, kept inside the limits.
 */
export function expectedNext(points: Point[], x: number, rules: Pick<AheadRules, 'ratio' | 'bounds'>): Band | null {
  const s = trendStats(points);
  if (s && verdict(s) === 'significant') {
    const b = trendBand(s, x);
    if (!(rules.ratio && reachesBound(b.mid, rules.bounds))) return clampBand(b, rules.bounds);
  }
  const flat = levelBand(points, x);
  return flat && clampBand(flat, rules.bounds);
}
