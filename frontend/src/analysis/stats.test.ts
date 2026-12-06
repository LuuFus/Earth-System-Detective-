// The trend statistics against values computed independently (SciPy and the textbook formulas in
// tests/reference/make_stats_reference.py), plus a few cases worked out by hand.

import { describe, expect, it } from 'vitest';
import reference from '../../tests/reference/stats-reference.json';
import {
  autocorrelationFactor,
  effectiveN,
  levelBand,
  normalCdf,
  seasonalTrendStats,
  slopeDifferenceP,
  studentTwoSided,
  trendBand,
  trendStats,
  verdict,
  yearsStillNeeded,
  type Point,
} from './stats';

type Case = {
  name: string;
  kind: 'yearly' | 'seasonal';
  x: number[];
  y: number[];
  season?: number[];
  mkS: number;
  varS: number;
  mkZ: number;
  mkP: number;
  sen: number;
  olsSlope?: number;
  olsIntercept?: number;
  olsP?: number;
  r2?: number;
};

const cases = (reference as { cases: Case[] }).cases;

// The reference values take every year as independent: they are the `raw` tests. The tests the
// verdict uses allow for alike neighbouring years and are checked further down.
describe('trendStats against SciPy', () => {
  for (const c of cases.filter((k) => k.kind === 'yearly')) {
    it(c.name, () => {
      const s = trendStats(c.x.map((x, i) => ({ x, y: c.y[i] })))!;
      expect(s).not.toBeNull();
      expect(s.mkS).toBe(c.mkS);
      expect(s.varS).toBeCloseTo(c.varS, 6);
      expect(s.raw.mkZ).toBeCloseTo(c.mkZ, 6);
      // The normal CDF is an approximation good to about 1e-7.
      expect(Math.abs(s.raw.mkP - c.mkP)).toBeLessThan(1e-6);
      expect(s.sen).toBeCloseTo(c.sen, 9);
      expect(s.olsSlope).toBeCloseTo(c.olsSlope!, 9);
      expect(s.olsIntercept).toBeCloseTo(c.olsIntercept!, 6);
      expect(Math.abs(s.raw.olsP - c.olsP!)).toBeLessThan(1e-6);
      expect(s.r2).toBeCloseTo(c.r2!, 9);
      expect(s.pairsUp + s.pairsDown + s.pairsTie).toBe((c.x.length * (c.x.length - 1)) / 2);
      // Allowing for neighbours never makes a test surer.
      expect(s.varSAdj).toBeGreaterThanOrEqual(s.varS);
      expect(s.mkP).toBeGreaterThanOrEqual(s.raw.mkP - 1e-12);
      expect(s.olsP).toBeGreaterThanOrEqual(s.raw.olsP - 1e-12);
    });
  }
});

describe('seasonalTrendStats against the reference', () => {
  for (const c of cases.filter((k) => k.kind === 'seasonal')) {
    it(c.name, () => {
      const s = seasonalTrendStats(c.x.map((x, i) => ({ x, y: c.y[i], season: c.season![i] })))!;
      expect(s.seasonal).toBe(true);
      expect(s.mkS).toBe(c.mkS);
      expect(s.varS).toBeCloseTo(c.varS, 6);
      expect(s.raw.mkZ).toBeCloseTo(c.mkZ, 6);
      expect(Math.abs(s.raw.mkP - c.mkP)).toBeLessThan(1e-6);
      expect(s.sen).toBeCloseTo(c.sen, 9);
      expect(s.years).toBe(30);
      expect(s.varSAdj).toBeGreaterThanOrEqual(s.varS);
    });
  }
});

/** A seeded random number generator (mulberry32) and normal values from it (Box-Muller). */
function gauss(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}

/** Yearly values with a trend and AR(1) noise of lag-1 autocorrelation `phi`. */
function ar1Series(n: number, slope: number, phi: number, seed: number): Point[] {
  const g = gauss(seed);
  let e = g();
  return Array.from({ length: n }, (_, i) => {
    if (i) e = phi * e + Math.sqrt(1 - phi * phi) * g();
    return { x: 1981 + i, y: slope * i + e };
  });
}

describe('autocorrelation', () => {
  it('no autocorrelation: the corrected tests are the textbook ones', () => {
    expect(autocorrelationFactor(30, 0)).toBe(1);
    expect(autocorrelationFactor(30, -0.4)).toBe(1);
    expect(effectiveN(30, 0)).toBe(30);
    expect(effectiveN(30, -0.4)).toBe(30);
    // Values that swing up and down every year: neighbours are unalike, nothing is corrected.
    const zigzag = Array.from({ length: 30 }, (_, i) => ({ x: 1990 + i, y: 0.05 * i + (i % 2 ? 0.4 : -0.4) }));
    const s = trendStats(zigzag)!;
    expect(s.ar1).toBe(0);
    expect(s.varSAdj).toBe(s.varS);
    expect(s.mkP).toBe(s.raw.mkP);
    expect(s.senLow).toBe(s.raw.senLow);
    expect(s.senHigh).toBe(s.raw.senHigh);
    expect(s.nEff).toBe(30);
    expect(s.olsP).toBe(s.raw.olsP);
    expect(s.olsSe).toBe(s.raw.olsSe);
  });

  it('the factor follows 1 + 2 Σ (1 − k/n) r^k', () => {
    const n = 5;
    const r = 0.5;
    let want = 1;
    for (let k = 1; k < n; k++) want += 2 * (1 - k / n) * r ** k;
    expect(autocorrelationFactor(n, r)).toBeCloseTo(want, 12);
    // Santer et al. (2000): n(1 − r)/(1 + r).
    expect(effectiveN(45, 0.25)).toBeCloseTo(27, 12);
  });

  it('positive autocorrelation widens the tests and the band', () => {
    const s = trendStats(ar1Series(40, 0.03, 0.6, 7))!;
    expect(s.ar1).toBeGreaterThan(0.2);
    expect(s.varSAdj).toBeGreaterThan(s.varS * 1.5);
    expect(s.mkP).toBeGreaterThan(s.raw.mkP);
    expect(s.senHigh - s.senLow).toBeGreaterThan(s.raw.senHigh - s.raw.senLow);
    expect(s.nEff).toBeLessThan(s.n);
    expect(s.olsSe).toBeGreaterThan(s.raw.olsSe);
    expect(s.olsP).toBeGreaterThan(s.raw.olsP);
    // The band with nEff is wider than the textbook one.
    const band = trendBand(s, 2035);
    const plain = trendBand({ ...s, nEff: s.n }, 2035);
    expect(band.high - band.low).toBeGreaterThan(plain.high - plain.low);
  });

  it('no trend with AR(1) noise: "steady change" about 5% of the time, not 10-15%', () => {
    let corrected = 0;
    let textbook = 0;
    const runs = 400;
    for (let k = 0; k < runs; k++) {
      const s = trendStats(ar1Series(30, 0, 0.3, 1000 + k))!;
      if (verdict(s) === 'significant') corrected++;
      if (s.raw.mkP < 0.05) textbook++;
    }
    expect(corrected / runs).toBeLessThan(0.09);
    expect(textbook).toBeGreaterThan(corrected);
  });
});

describe('seasonal covariance (Hirsch and Slack 1984)', () => {
  /** Twelve months a year that all share the year's swing: the months are not independent. */
  const shared = (years: number, slope: number, seed: number) => {
    const g = gauss(seed);
    const out: (Point & { season: number })[] = [];
    for (let y = 0; y < years; y++) {
      const year = g();
      for (let m = 0; m < 12; m++) out.push({ x: 1990 + y + (m + 0.5) / 12, y: 10 * Math.sin((m / 12) * 2 * Math.PI) + slope * y + year + 0.2 * g(), season: m });
    }
    return out;
  };

  it('months that move together: the variance grows and p with it', () => {
    const s = seasonalTrendStats(shared(30, 0.02, 3))!;
    expect(s.varSAdj).toBeGreaterThan(3 * s.varS);
    expect(s.mkP).toBeGreaterThan(s.raw.mkP);
  });

  it('independent months: the covariance adds almost nothing', () => {
    const g = gauss(11);
    const pts: (Point & { season: number })[] = [];
    for (let y = 0; y < 30; y++) for (let m = 0; m < 12; m++) pts.push({ x: 1990 + y + (m + 0.5) / 12, y: m + g(), season: m });
    const s = seasonalTrendStats(pts)!;
    expect(s.varSAdj / s.varS).toBeLessThan(1.6);
  });

  it('a missing month counts as no move', () => {
    const pts = shared(20, 0.05, 5).filter((_, i) => i !== 40);
    const s = seasonalTrendStats(pts)!;
    expect(Number.isFinite(s.varSAdj)).toBe(true);
    expect(s.varSAdj).toBeGreaterThanOrEqual(s.varS);
  });
});

describe('years needed (Weatherhead 1998)', () => {
  it('yearly noise counts √12 times: n* grows by 12^(1/3)', () => {
    const s = trendStats(ar1Series(45, 0.02, 0, 21))!;
    const monthly = Math.pow(((3.3 * s.residualSd) / Math.abs(s.sen)) * Math.sqrt((1 + s.phi) / (1 - s.phi)), 2 / 3);
    expect(s.yearsNeeded!).toBeCloseTo(monthly * Math.cbrt(12), 9);
  });
});

describe('two trends compared', () => {
  it('the same line twice does not differ', () => {
    const s = trendStats(ar1Series(40, 0.02, 0.2, 9))!;
    // The normal CDF is good to about 1e-7.
    expect(slopeDifferenceP(s, s)).toBeCloseTo(1, 6);
  });

  it('a slope three times another, with little noise, differs', () => {
    const a = trendStats(Array.from({ length: 40 }, (_, i) => ({ x: 1985 + i, y: 0.06 * i + (i % 3) * 0.05 })))!;
    const b = trendStats(Array.from({ length: 40 }, (_, i) => ({ x: 1985 + i, y: 0.02 * i + (i % 3) * 0.05 })))!;
    expect(slopeDifferenceP(a, b)).toBeLessThan(0.001);
  });

  it('noisy slopes 1.3 times apart do not differ', () => {
    const a = trendStats(ar1Series(45, 0.026, 0.2, 31))!;
    const b = trendStats(ar1Series(45, 0.02, 0.2, 32))!;
    expect(slopeDifferenceP(a, b)).toBeGreaterThan(0.05);
  });
});

describe('the usual level when nothing steady changes', () => {
  it('mean ± t · s · √(1 + 1/n)', () => {
    const pts = [1, 2, 3, 4, 5].map((y, i) => ({ x: 2000 + i, y }));
    const b = levelBand(pts, 2010)!;
    expect(b.mid).toBe(3);
    // s = √2.5, t(0.975, 4) = 2.776.
    expect(b.high - b.mid).toBeCloseTo(2.776445 * Math.sqrt(2.5) * Math.sqrt(1.2), 4);
    expect(levelBand(pts.slice(0, 2), 2010)).toBeNull();
  });
});

describe('worked by hand', () => {
  it('ten rising values: every pair goes up', () => {
    const s = trendStats(Array.from({ length: 10 }, (_, i) => ({ x: 2010 + i, y: 3 + 1.5 * i })))!;
    expect(s.mkS).toBe(45);
    expect(s.varS).toBe(125);
    expect(s.mkZ).toBeCloseTo(44 / Math.sqrt(125), 12);
    expect(s.sen).toBe(1.5);
    expect(s.senLow).toBe(1.5);
    expect(s.senHigh).toBe(1.5);
    expect(verdict(s)).toBe('significant');
  });

  it('a flat series has no trend and no test', () => {
    const s = trendStats(Array.from({ length: 12 }, (_, i) => ({ x: 2000 + i, y: 5 })))!;
    expect(s.mkS).toBe(0);
    expect(s.mkZ).toBe(0);
    expect(s.sen).toBe(0);
    expect(s.yearsNeeded).toBeNull();
    expect(s.olsP).toBe(1);
  });

  it('missing values are left out, too few values give no answer', () => {
    expect(trendStats([{ x: 1, y: 1 }, { x: 2, y: Number.NaN }, { x: 3, y: 2 }])).toBeNull();
    const s = trendStats([1, 2, Number.NaN, 4, 5].map((y, i) => ({ x: i, y })))!;
    expect(s.n).toBe(4);
  });

  it('fewer than ten years: not enough for a verdict', () => {
    const s = trendStats(Array.from({ length: 8 }, (_, i) => ({ x: 2000 + i, y: i })));
    expect(verdict(s)).toBe('insufficient');
    expect(yearsStillNeeded(s)).toBeGreaterThanOrEqual(2);
  });

  it('the trend band widens away from the data', () => {
    const c = cases.find((k) => k.name === 'warming')!;
    const s = trendStats(c.x.map((x, i) => ({ x, y: c.y[i] })))!;
    const near = trendBand(s, s.xMean);
    const far = trendBand(s, 2060);
    expect(far.high - far.low).toBeGreaterThan(near.high - near.low);
    expect(near.low).toBeLessThan(near.mid);
    expect(near.high).toBeGreaterThan(near.mid);
  });
});

describe('distributions', () => {
  it('normal CDF', () => {
    // The error function is approximated to about 1e-7 (Abramowitz and Stegun 7.1.26).
    expect(normalCdf(0)).toBeCloseTo(0.5, 7);
    expect(normalCdf(1.959963984540054)).toBeCloseTo(0.975, 6);
    expect(normalCdf(-3)).toBeCloseTo(0.0013499, 6);
  });

  it("Student's t, two-sided", () => {
    // Textbook values: t(0.975, 10) = 2.228, t(0.975, 30) = 2.042.
    expect(studentTwoSided(2.228138852, 10)).toBeCloseTo(0.05, 6);
    expect(studentTwoSided(2.042272456, 30)).toBeCloseTo(0.05, 6);
    expect(studentTwoSided(0, 5)).toBeCloseTo(1, 9);
  });
});
