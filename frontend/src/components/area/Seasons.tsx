// The four seasons of a place and how it compares: day and night temperature, rain, rainy days,
// dry spells, the wettest and driest month and the frosts, with a month chart, and (when both sides
// have data) how much warmer or rainier it is near big water than 50 km from the middle of the area,
// away from the water (saying so when that place lies 50 m or more higher or lower), and than in a city.
// A value that is NaN is never shown: its line is left out.

import { heightGap, seasonDiff, type ClimateYear, type SeasonId } from '../../data/seasons';
import { useAreaText } from '../../i18n/area';

type N = (n: number, digits?: number) => string;

const SEASON_ORDER: SeasonId[] = ['winter', 'spring', 'summer', 'autumn'];

export type SeasonsProps = {
  /** The seasons of the area itself; ERA5 daily data, or NASA POWER monthly means when `source` is 'power'. */
  mine: ClimateYear;
  source: 'era5' | 'power';
  /** A land point about 50 km from the middle of the area, away from big water, with the water's label and that distance. */
  far: { climate: ClimateYear; water: string; km: number } | null;
  /** The city to compare with (the user's own, or Kyiv). */
  city: { name: string; climate: ClimateYear } | null;
  nf: N;
};

/** 'MM-DD' as a month index and a day, or null. */
const parseDay = (v: string | null) => {
  const m = /^(\d\d)-(\d\d)$/.exec(v ?? '');
  const month = m ? Number(m[1]) - 1 : -1;
  return m && month >= 0 && month < 12 ? { month, day: Number(m[2]) } : null;
};

/** A month index that really is one (the wettest and driest are NaN when no month has rain data). */
const validMonth = (m: number) => Number.isInteger(m) && m >= 0 && m < 12;

export function Seasons({ mine, source, far, city, nf }: SeasonsProps) {
  const t = useAreaText();
  const s = t.seasons;
  const farDiff = far ? seasonDiff(mine, far.climate) : null;
  const cityDiff = city ? seasonDiff(mine, city.climate) : null;
  // A far place much higher or lower: the comparison stays, and says that height explains part of it.
  const gap = far ? heightGap(mine, far.climate) : null;
  const heightText = gap === null ? null : s.heightPart(gap, nf);

  /** The parts of one season's comparison: temperature by day and night, and rain relative to the other place. */
  const parts = (diff: ReturnType<typeof seasonDiff>[SeasonId], other: ClimateYear, id: SeasonId) =>
    [s.tempPart('day', diff.day, nf), s.tempPart('night', diff.night, nf), s.rainPart(other.seasons[id].rain > 0 ? (diff.rain / other.seasons[id].rain) * 100 : NaN, nf)].filter((x): x is string => x !== null).join(', ');

  const wet = validMonth(mine.wettest) ? { month: mine.wettest, days: mine.months[mine.wettest].rainyDays, mm: mine.months[mine.wettest].rain } : null;
  const dry = validMonth(mine.driest) && mine.driest !== mine.wettest ? { month: mine.driest } : null;
  const extremes = s.extremes(wet, dry, nf);
  const last = parseDay(mine.lastFrost);
  const first = parseDay(mine.firstFrost);
  const frost = mine.years > 0 ? (last || first ? s.frost(last, first, nf) : s.noFrost) : null;

  const summary = [extremes, frost].filter(Boolean).join('; ').replace(/^./, (c) => c.toUpperCase());
  const summaryText = summary ? `${summary}.` : '';

  return (
    <div className="area-seasons-wrap">
      <MonthChart months={mine.months} labels={t.months} nf={nf} />
      <div className="area-seasons">
        {SEASON_ORDER.map((id) => {
          const st = mine.seasons[id];
          const lines = [s.temp(st.day, st.night, nf), s.rain(st.rain, st.rainyDays, nf), id === 'winter' ? s.snow(st.snowDays, nf) : null, s.dry(st.dryRun, nf)].filter((x): x is string => !!x);
          const water = far && farDiff ? parts(farDiff[id], far.climate, id) : '';
          const cityText = city && cityDiff ? parts(cityDiff[id], city.climate, id) : '';
          return (
            <section key={id} className="area-season" aria-label={s.names[id]}>
              <h3>{s.names[id]}</h3>
              {lines.map((l) => (
                <p key={l}>{l}</p>
              ))}
              {(water || cityText) && (
                <div className="area-season__cmp">
                  {water && far && <p>{s.vsWater(far.water, nf(far.km), water, heightText)}</p>}
                  {cityText && city && <p>{s.vsCity(city.name, cityText)}</p>}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {summaryText && <p className="city__lead">{summaryText}</p>}
      {source === 'era5' && (far || city) && <p className="note">{s.compareNote}</p>}
      {source === 'power' && <p className="note">{s.fallbackNote}</p>}
      <p className="note">{source === 'era5' ? s.source : t.sources.climate}</p>
    </div>
  );
}

const W = 380;
const H = 250;
const LEFT = 30;
const TOP = { y0: 14, y1: 108 };
const RAIN = { base: 232, max: 84 };

/** Lines of the points that are numbers; a gap (NaN) breaks the line instead of being drawn as zero. */
const runs = (v: number[], x: (i: number) => number, y: (v: number) => number) => {
  const out: string[] = [];
  let cur: string[] = [];
  v.forEach((val, i) => {
    if (Number.isFinite(val)) cur.push(`${x(i)},${y(val)}`);
    else if (cur.length) {
      out.push(cur.join(' '));
      cur = [];
    }
  });
  if (cur.length) out.push(cur.join(' '));
  return out;
};

/**
 * Month by month: day and night temperature as two lines above, rain as bars below with the number
 * of rainy days over each bar. Its viewBox is narrow (380) so the text stays readable on a phone.
 */
export function MonthChart({ months, labels, nf }: { months: ClimateYear['months']; labels: string[]; nf: N }) {
  const t = useAreaText();
  const s = t.seasons;
  const temps = months.flatMap((m) => [m.day, m.night]).filter(Number.isFinite);
  const tMax = Math.max(...temps, 20);
  const tMin = Math.min(...temps, 0);
  const rains = months.map((m) => m.rain).filter(Number.isFinite);
  const maxRain = Math.max(10, ...rains);
  const step = (W - LEFT - 4) / 12;
  const x = (i: number) => LEFT + (i + 0.5) * step;
  const yT = (v: number) => TOP.y0 + (1 - (v - tMin) / (tMax - tMin)) * (TOP.y1 - TOP.y0);
  const label = `${s.chart}: ${months.map((m, i) => s.chartMonth(labels[i], nf(m.rain), Number.isFinite(m.rainyDays) ? nf(m.rainyDays) : '', nf(m.day, 1), nf(m.night, 1))).join('; ')}`;
  return (
    <figure className="area-chart area-chart--months">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {temps.length > 0 && tMin < 0 && <line x1={LEFT} x2={W - 4} y1={yT(0)} y2={yT(0)} className="area-chart__zero" />}
        {temps.length > 0 && (
          <>
            <text x={LEFT - 4} y={yT(tMax) + 4} className="area-chart__t area-chart__t--axis">
              {nf(tMax)}°
            </text>
            <text x={LEFT - 4} y={yT(tMin) + 4} className="area-chart__t area-chart__t--axis">
              {nf(tMin)}°
            </text>
          </>
        )}
        {runs(months.map((m) => m.night), x, yT).map((p) => (
          <polyline key={`n${p}`} points={p} className="area-chart__night" />
        ))}
        {runs(months.map((m) => m.day), x, yT).map((p) => (
          <polyline key={`d${p}`} points={p} className="area-chart__temp" />
        ))}
        {months.map((m, i) => {
          if (!Number.isFinite(m.rain)) return null;
          const bh = (m.rain / maxRain) * RAIN.max;
          return (
            <g key={i}>
              <rect x={x(i) - step * 0.36} y={RAIN.base - bh} width={step * 0.72} height={bh} rx={2} className="area-chart__rain">
                <title>{`${labels[i]}: ${nf(m.rain)} mm`}</title>
              </rect>
              {Number.isFinite(m.rainyDays) && (
                <text x={x(i)} y={RAIN.base - bh - 3} className="area-chart__t">
                  {nf(m.rainyDays)}
                </text>
              )}
            </g>
          );
        })}
        {labels.map((m, i) => (
          <text key={m} x={x(i)} y={H - 6} className="area-chart__m">
            {m}
          </text>
        ))}
      </svg>
      <figcaption className="note">
        <span className="area-chart__key area-chart__key--day">{s.legend.day}</span> <span className="area-chart__key area-chart__key--night">{s.legend.night}</span>{' '}
        <span className="area-chart__key area-chart__key--rain">{s.legend.rain}</span>
        {months.some((m) => Number.isFinite(m.rainyDays)) ? ` · ${s.chartHint}` : ''}
      </figcaption>
    </figure>
  );
}
