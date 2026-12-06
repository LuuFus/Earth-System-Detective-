// Trend statistics for a yearly series: Theil-Sen slope with its confidence interval,
// the Mann-Kendall test, ordinary least squares with a t-test, and the Weatherhead et al.
// (1998) estimate of how many years a trend needs before it can be detected. Monthly series
// use the seasonal Mann-Kendall test (Hirsch, Slack and Smith 1982).
//
// Neighbouring years are often alike (a warm year tends to follow a warm one), and a test that
// takes them as independent finds "steady changes" too often. So the tests here allow for it:
// - Mann-Kendall: Var(S) grows by 1 + 2 Σ (1 − k/n) r1^k, r1 the lag-1 autocorrelation of the
//   values with the Theil-Sen trend taken away (Hamed and Rao 1998; Yue and Wang 2004, AR(1) form);
// - least squares and the band ahead: the effective number of values n(1 − r1)/(1 + r1)
//   (Santer et al. 2000);
// - seasonal Mann-Kendall: the covariance between months (Hirsch and Slack 1984).
// With no autocorrelation every number is the textbook one; those are kept in `raw`.

export type Point = { x: number; y: number };

export type TrendStats = {
  /** Number of values tested (years, or months for the seasonal test). */
  n: number;
  /** Years the values span: the verdict needs at least MIN_YEARS of them. */
  years: number;
  /** Seasonal Mann-Kendall: each month compared only with the same month of other years. */
  seasonal: boolean;
  /** Pairs the Mann-Kendall test compared: the later value higher, lower, or equal. */
  pairsUp: number;
  pairsDown: number;
  pairsTie: number;
  /** Variance of S (tie-corrected) as if every value were independent, kept so the explanation can show the arithmetic. */
  varS: number;
  /**
   * Var(S) the test uses: `varS` times the autocorrelation factor (yearly values), or with the
   * covariance between months added (seasonal test). Never below `varS`.
   */
  varSAdj: number;
  /** Lag-1 autocorrelation of the detrended values the Mann-Kendall test allowed for, 0 to 0.95 (0 for the seasonal test). */
  ar1: number;
  /** Theil-Sen slope, units per year. */
  sen: number;
  senIntercept: number;
  /** 95% confidence interval of the Theil-Sen slope (Gilbert 1987, from `varSAdj`), units per year. */
  senLow: number;
  senHigh: number;
  /** Mann-Kendall S, its z-score and two-sided p-value (from `varSAdj`). */
  mkS: number;
  mkZ: number;
  mkP: number;
  /** Least-squares slope (units per year), its standard error, t statistic and two-sided p-value, all with `nEff`. */
  olsSlope: number;
  olsIntercept: number;
  olsSe: number;
  olsT: number;
  olsP: number;
  r2: number;
  /** Effective number of independent values for least squares, n(1 − r1)/(1 + r1) with r1 = max(0, phi) (Santer et al. 2000). */
  nEff: number;
  /** Lag-1 autocorrelation of the least-squares residuals. */
  phi: number;
  /** Standard deviation of the residuals. */
  residualSd: number;
  /** Mean of the years and their sum of squared deviations, for prediction intervals. */
  xMean: number;
  sxx: number;
  /** Total years needed to detect the trend (Weatherhead 1998), or null if no trend. */
  yearsNeeded: number | null;
  /** The same tests as if every value were independent of its neighbours (what SciPy and the textbooks give). */
  raw: { mkZ: number; mkP: number; senLow: number; senHigh: number; olsSe: number; olsT: number; olsP: number };
};

export type Verdict = 'significant' | 'weak' | 'insufficient';

export const ALPHA = 0.05;
export const MIN_YEARS = 10;
/**
 * Below this many years a period is a short window: its rate is dominated by year-to-year swings,
 * and a line carried on from it overshoots (a backtest on GISTEMP and NASA POWER: the 95% band held
 * 74% of real outcomes for 10-year windows, 94% for 20 and 96% for 30). WMO uses 30 years.
 */
export const SHORT_YEARS = 20;

const Z975 = 1.959963984540054;

export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

function erf(x: number): number {
  // Abramowitz and Stegun 7.1.26, error below 1.5e-7.
  const sign = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a);
  return sign * y;
}

function logGamma(x: number): number {
  // Lanczos approximation.
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularised incomplete beta I_x(a, b) by continued fraction (Numerical Recipes 6.4). */
function incompleteBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(1 - x, b, a);
  let f = 1;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  f = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    f *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const delta = d * c;
    f *= delta;
    if (Math.abs(delta - 1) < 1e-12) break;
  }
  return (front * f) / a;
}

/** Two-sided p-value of Student's t with `df` degrees of freedom. */
export function studentTwoSided(t: number, df: number): number {
  if (!Number.isFinite(t) || df <= 0) return NaN;
  return incompleteBeta(df / (df + t * t), df / 2, 0.5);
}

function median(sorted: number[]): number {
  const n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

/** Mann-Kendall S over values in time order, its tie-corrected variance, and every pairwise slope. */
function kendall(xs: number[], ys: number[]) {
  const n = xs.length;
  let up = 0;
  let down = 0;
  let tie = 0;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = ys[j] - ys[i];
      if (d > 0) up++;
      else if (d < 0) down++;
      else tie++;
      slopes.push(d / (xs[j] - xs[i]));
    }
  }
  const counts = new Map<number, number>();
  ys.forEach((y) => counts.set(y, (counts.get(y) ?? 0) + 1));
  let ties = 0;
  counts.forEach((t) => {
    if (t > 1) ties += t * (t - 1) * (2 * t + 5);
  });
  const varS = (n * (n - 1) * (2 * n + 5) - ties) / 18;
  return { s: up - down, varS, up, down, tie, slopes };
}

/** z with the continuity correction, and its two-sided p-value. */
function kendallTest(s: number, varS: number) {
  const sd = Math.sqrt(varS);
  const mkZ = sd > 0 ? (s > 0 ? (s - 1) / sd : s < 0 ? (s + 1) / sd : 0) : 0;
  return { mkZ, mkP: 2 * (1 - normalCdf(Math.abs(mkZ))) };
}

/** Gilbert (1987): the 95% interval of the Theil-Sen slope from ranks given by the MK variance. */
function senInterval(sorted: number[], varS: number): [number, number] {
  const count = sorted.length;
  const cAlpha = Z975 * Math.sqrt(varS);
  const m1 = Math.round((count - cAlpha) / 2);
  const m2 = Math.round((count + cAlpha) / 2) + 1;
  return [sorted[Math.min(count - 1, Math.max(0, m1 - 1))], sorted[Math.min(count - 1, Math.max(0, m2 - 1))]];
}

/**
 * Weatherhead et al. (1998): n* = [3.3 sigma / |omega| * sqrt((1 + phi) / (1 - phi))]^(2/3) years,
 * the years after which a trend of omega a year would most likely (about 9 times in 10) be seen.
 * The formula is written for monthly noise: yearly noise enters as sqrt(12) times its own SD.
 */
function weatherhead(sigma: number, perYear: number, phi: number): number | null {
  if (!(Math.abs(perYear) > 0)) return null;
  const v = Math.pow(((3.3 * sigma) / Math.abs(perYear)) * Math.sqrt((1 + phi) / (1 - phi)), 2 / 3);
  return Number.isFinite(v) ? v : null;
}

/** Lag-1 autocorrelation of values in time order, their mean taken away. */
function lag1(v: number[]): number {
  const n = v.length;
  if (n < 3) return 0;
  const m = v.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    den += (v[i] - m) ** 2;
    if (i > 0) num += (v[i] - m) * (v[i - 1] - m);
  }
  return den > 0 ? num / den : 0;
}

/**
 * How much Var(S) grows when neighbouring values are alike, for an AR(1) series with lag-1
 * autocorrelation r1 (rho_k = r1^k): 1 + 2 Σ_{k=1}^{n-1} (1 − k/n) r1^k (Hamed and Rao 1998,
 * Yue and Wang 2004). r1 is clipped to [0, 0.95]: unlike neighbours never make a test surer.
 */
export function autocorrelationFactor(n: number, r1: number): number {
  const r = Math.min(0.95, Math.max(0, r1));
  let f = 1;
  let rk = 1;
  for (let k = 1; k < n; k++) {
    rk *= r;
    if (rk < 1e-12) break;
    f += 2 * (1 - k / n) * rk;
  }
  return f;
}

/** Santer et al. (2000): independent values worth n values with lag-1 autocorrelation r1 (clipped to [0, 0.95]), at least 3. */
export function effectiveN(n: number, r1: number): number {
  const r = Math.min(0.95, Math.max(0, r1));
  return Math.min(n, Math.max(3, (n * (1 - r)) / (1 + r)));
}

/**
 * Least squares with a t-test, the residual noise and its lag-1 autocorrelation. The slope's
 * standard error and the test use the effective number of values (Santer et al. 2000):
 * SE · sqrt((n − 2)/(nEff − 2)), t with nEff − 2 degrees of freedom.
 */
function leastSquares(xs: number[], ys: number[]) {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i] - mx) ** 2;
    sxy += (xs[i] - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  }
  const olsSlope = sxy / sxx;
  const olsIntercept = my - olsSlope * mx;
  const residuals = ys.map((y, i) => y - (olsIntercept + olsSlope * xs[i]));
  const sse = residuals.reduce((a, r) => a + r * r, 0);
  const df = n - 2;
  const se = Math.sqrt(sse / df / sxx);
  const r2 = syy > 0 ? 1 - sse / syy : 0;
  const residualSd = Math.sqrt(sse / df);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    den += residuals[i] ** 2;
    if (i > 0) num += residuals[i] * residuals[i - 1];
  }
  const phi = den > 0 ? Math.max(-0.95, Math.min(0.95, num / den)) : 0;
  const nEff = effectiveN(n, phi);
  const dfEff = Math.max(1, nEff - 2);
  const seEff = se * Math.sqrt(df / dfEff);
  // Values exactly on a line leave no noise: any slope is then certain, a flat line is no trend.
  const test = (s: number, d: number) => {
    const t = s > 0 ? olsSlope / s : olsSlope === 0 ? 0 : Math.sign(olsSlope) * Infinity;
    return { t, p: Number.isFinite(t) ? studentTwoSided(t, d) : 0 };
  };
  const iid = test(se, df);
  const eff = test(seEff, dfEff);
  return {
    olsSlope,
    olsIntercept,
    olsSe: seEff,
    olsT: eff.t,
    olsP: eff.p,
    r2,
    nEff,
    phi,
    residualSd,
    xMean: mx,
    sxx,
    rawOls: { olsSe: se, olsT: iid.t, olsP: iid.p },
  };
}

export function trendStats(points: Point[]): TrendStats | null {
  const pts = points.filter((p) => Number.isFinite(p.y));
  const n = pts.length;
  if (n < 3) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const mk = kendall(xs, ys);
  const slopes = mk.slopes.sort((a, b) => a - b);
  const sen = median(slopes);
  const senIntercept = median(xs.map((x, i) => ys[i] - sen * x).sort((a, b) => a - b));
  // Neighbouring years alike: Var(S) grows (AR(1) of the values with the Sen trend taken away).
  const ar1 = Math.min(0.95, Math.max(0, lag1(ys.map((y, i) => y - sen * xs[i]))));
  const varSAdj = mk.varS * autocorrelationFactor(n, ar1);
  const { mkZ, mkP } = kendallTest(mk.s, varSAdj);
  const [senLow, senHigh] = senInterval(slopes, varSAdj);
  const iid = kendallTest(mk.s, mk.varS);
  const [rawLow, rawHigh] = senInterval(slopes, mk.varS);
  const { rawOls, ...ls } = leastSquares(xs, ys);
  return {
    n,
    years: n,
    seasonal: false,
    pairsUp: mk.up,
    pairsDown: mk.down,
    pairsTie: mk.tie,
    varS: mk.varS,
    varSAdj,
    ar1,
    sen,
    senIntercept,
    senLow,
    senHigh,
    mkS: mk.s,
    mkZ,
    mkP,
    ...ls,
    // Weatherhead's formula is written for monthly noise: yearly noise counts sqrt(12) times.
    yearsNeeded: weatherhead(Math.sqrt(12) * ls.residualSd, sen, ls.phi),
    raw: { mkZ: iid.mkZ, mkP: iid.mkP, senLow: rawLow, senHigh: rawHigh, ...rawOls },
  };
}

/**
 * Hirsch and Slack (1984): the covariance of the Mann-Kendall S of two seasons over the same n
 * years, (K_gh + 4 Σ_j R_jg R_jh − n(n + 1)²) / 3, where K_gh counts the pairs of years in which
 * both seasons moved the same way (+1) or opposite ways (−1), and R_jg is the rank of year j
 * within season g. A missing value counts as no move and takes the middle rank (n + 1) / 2.
 */
function seasonCovariance(g: number[], h: number[]): number {
  const n = g.length;
  const sgn = (v: number) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  let k = 0;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = (g[j] - g[i]) * (h[j] - h[i]);
      if (Number.isFinite(d)) k += sgn(d);
    }
  }
  const rank = (v: number[], j: number) => {
    if (!Number.isFinite(v[j])) return (n + 1) / 2;
    let s = 0;
    for (let i = 0; i < n; i++) if (Number.isFinite(v[i])) s += sgn(v[j] - v[i]);
    return (n + 1 + s) / 2;
  };
  let rr = 0;
  for (let j = 0; j < n; j++) rr += rank(g, j) * rank(h, j);
  return (k + 4 * rr - n * (n + 1) ** 2) / 3;
}

/**
 * Seasonal Mann-Kendall test (Hirsch, Slack and Smith 1982) for monthly values: each month is
 * compared only with the same month of other years, so the seasonal cycle does not count as a
 * trend. S is the sum over the months; its variance is the sum of the months' variances plus
 * the covariance between every two months (Hirsch and Slack 1984): a warm year tends to be warm
 * in many months at once, so the months are not twelve independent tests. The slope is the median
 * of the same-month slopes (the seasonal Kendall slope). Least squares and the noise use the values
 * with each month's own mean taken away.
 */
export function seasonalTrendStats(points: (Point & { season: number })[]): TrendStats | null {
  const pts = points.filter((p) => Number.isFinite(p.y)).sort((a, b) => a.x - b.x);
  if (pts.length < 6) return null;
  const bySeason = new Map<number, Point[]>();
  for (const p of pts) {
    const list = bySeason.get(p.season) ?? [];
    list.push(p);
    bySeason.set(p.season, list);
  }
  let s = 0;
  let varS = 0;
  let up = 0;
  let down = 0;
  let tie = 0;
  const slopes: number[] = [];
  const mean = new Map<number, number>();
  bySeason.forEach((list, season) => {
    mean.set(season, list.reduce((a, p) => a + p.y, 0) / list.length);
    if (list.length < 2) return;
    const k = kendall(
      list.map((p) => p.x),
      list.map((p) => p.y),
    );
    s += k.s;
    varS += k.varS;
    up += k.up;
    down += k.down;
    tie += k.tie;
    for (const v of k.slopes) slopes.push(v);
  });
  if (!slopes.length) return null;
  // The covariance between months, on one table of years (a month missing in a year is NaN).
  const yearList = [...new Set(pts.map((p) => Math.floor(p.x)))].sort((a, b) => a - b);
  const yearIndex = new Map(yearList.map((y, i) => [y, i]));
  const table = [...bySeason.values()]
    .filter((list) => list.length >= 2)
    .map((list) => {
      const row = new Array<number>(yearList.length).fill(NaN);
      for (const p of list) row[yearIndex.get(Math.floor(p.x))!] = p.y;
      return row;
    });
  let cov = 0;
  for (let g = 0; g < table.length; g++) for (let h = g + 1; h < table.length; h++) cov += 2 * seasonCovariance(table[g], table[h]);
  // Months that move against each other would shrink the variance: never let that make a test surer.
  const varSAdj = varS + Math.max(0, cov);
  const { mkZ, mkP } = kendallTest(s, varSAdj);
  const iid = kendallTest(s, varS);
  slopes.sort((a, b) => a - b);
  const sen = median(slopes);
  const xs = pts.map((p) => p.x);
  const level = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const anomalies = pts.map((p) => p.y - mean.get(p.season)! + level);
  const senIntercept = median(xs.map((x, i) => anomalies[i] - sen * x).sort((a, b) => a - b));
  const [senLow, senHigh] = senInterval(slopes, varSAdj);
  const [rawLow, rawHigh] = senInterval(slopes, varS);
  const { rawOls, ...ls } = leastSquares(xs, anomalies);
  return {
    n: pts.length,
    years: Math.floor(xs[xs.length - 1]) - Math.floor(xs[0]) + 1,
    seasonal: true,
    pairsUp: up,
    pairsDown: down,
    pairsTie: tie,
    varS,
    varSAdj,
    ar1: 0,
    sen,
    senIntercept,
    senLow,
    senHigh,
    mkS: s,
    mkZ,
    mkP,
    ...ls,
    // Weatherhead's formula is written for monthly noise and a trend per year.
    yearsNeeded: weatherhead(ls.residualSd, sen, ls.phi),
    raw: { mkZ: iid.mkZ, mkP: iid.mkP, senLow: rawLow, senHigh: rawHigh, ...rawOls },
  };
}

export function verdict(stats: TrendStats | null): Verdict {
  if (!stats || stats.years < MIN_YEARS) return 'insufficient';
  return stats.mkP < ALPHA ? 'significant' : 'weak';
}

/** Years still missing before the trend is likely detectable, if it carries on as it is. */
export function yearsStillNeeded(stats: TrendStats | null): number | null {
  if (!stats) return null;
  const forTest = Math.max(0, MIN_YEARS - stats.years);
  if (stats.yearsNeeded === null) return forTest || null;
  return Math.max(forTest, Math.ceil(stats.yearsNeeded - stats.years));
}

/** Student t quantile: the t with two-sided p-value `p` (bisection on the exact distribution). */
export function studentQuantile(p: number, df: number): number {
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (studentTwoSided(mid, df) > p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export type Band = { x: number; mid: number; low: number; high: number };

/**
 * Where a single year is likely to fall if the trend goes on: the Theil-Sen line, with the 95%
 * least-squares prediction interval around it, t * s * sqrt(1 + (1/n + (x - mean)^2 / Sxx) * k),
 * where k = (n - 2)/(nEff - 2) and t has nEff - 2 degrees of freedom (Santer et al. 2000): alike
 * neighbouring years make the line less certain. Not a weather forecast: it only continues the
 * measured trend.
 */
export function trendBand(stats: TrendStats, x: number): Band {
  const mid = stats.senIntercept + stats.sen * x;
  const df = Math.max(1, stats.nEff - 2);
  const t = studentQuantile(ALPHA, df);
  const inflate = Math.max(1, stats.n - 2) / df;
  const half = t * stats.residualSd * Math.sqrt(1 + (1 / stats.n + (x - stats.xMean) ** 2 / stats.sxx) * inflate);
  return { x, mid, low: mid - half, high: mid + half };
}

/** The same for one value of a series: its trend over the points, carried on to `x`. */
export function forecastAt(points: Point[], x: number): Band | null {
  const stats = trendStats(points);
  return stats && stats.n >= MIN_YEARS ? trendBand(stats, x) : null;
}

/**
 * Where a single value is likely to fall when there is no steady change to carry on: the usual
 * level (the mean), with the 95% range for one value, t * s * sqrt(1 + 1/n), t with n - 1 degrees
 * of freedom.
 */
export function levelBand(points: Point[], x: number): Band | null {
  const ys = points.map((p) => p.y).filter(Number.isFinite);
  const n = ys.length;
  if (n < 3) return null;
  const mid = ys.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(ys.reduce((a, y) => a + (y - mid) ** 2, 0) / (n - 1));
  const half = studentQuantile(ALPHA, n - 1) * sd * Math.sqrt(1 + 1 / n);
  return { x, mid, low: mid - half, high: mid + half };
}

/**
 * Whether two trends really differ: the two-sided p-value of z = (b1 − b2) / sqrt(SE1² + SE2²)
 * on the least-squares slopes, with the standard errors that allow for alike neighbouring years.
 */
export function slopeDifferenceP(a: TrendStats, b: TrendStats): number {
  const se = Math.hypot(a.olsSe, b.olsSe);
  if (!(se > 0)) return a.olsSlope === b.olsSlope ? 1 : 0;
  const z = (a.olsSlope - b.olsSlope) / se;
  return 2 * (1 - normalCdf(Math.abs(z)));
}
