// Russia's economy under sanctions and the strikes on its refineries, on the whole screen: what
// Wikipedia tells of the fuel crisis and the sanctions, and the numbers — GDP growth and inflation
// (World Bank) and the Bank of Russia's key rate. One chart for each measure (one axis each), with a
// tooltip under the pointer and the numbers in a table below.

import { useMemo, useState } from 'react';
import { loadRussiaEconomy, type EconomySeries } from '../../data/russiaEconomy';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import { EventFull } from './EventFull';
import { Icon } from './Icon';

const W = 640;
const H = 230;
const M = { l: 44, r: 16, t: 18, b: 30 };
const UP = '#3987e5';
const DOWN = '#d95926';

/** Round numbers for the gridlines: at most five steps over the range. */
function ticks(lo: number, hi: number): number[] {
  const span = hi - lo || 1;
  const step = [1, 2, 2.5, 5, 10, 20, 25, 50].find((s) => span / s <= 5) ?? 100;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/** A bar's outline from the baseline to its value, rounded 4 px at the value's end only. */
function bar(x: number, w: number, y0: number, y1: number): string {
  const r = Math.min(4, Math.abs(y1 - y0), w / 2);
  if (y1 < y0) return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
}

/** `end`: the day the data was built, where a rate's line ends. */
function EconomyChart({ s, end }: { s: EconomySeries; end: string }) {
  const { lang } = useI18n();
  const t = useStudio().economy;
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  // A rate moves in quarter points (4,25 %); yearly growth and inflation read well to one decimal.
  const nf = new Intl.NumberFormat(locale, s.kind === 'step' ? { maximumFractionDigits: 2 } : { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const [hover, setHover] = useState<number | null>(null);
  const step = s.kind === 'step';
  const vals = s.points.map((p) => p[1]);
  // Room under the lowest bar for its value's label, clear of the year labels.
  const lo = Math.min(0, ...vals) * 1.35;
  const hi = Math.max(0, ...vals) * 1.12 || 1;
  const grid = ticks(lo, hi);
  const [yLo, yHi] = [Math.min(lo, grid[0]), Math.max(hi, grid[grid.length - 1])];
  const y = (v: number) => M.t + ((yHi - v) / (yHi - yLo)) * (H - M.t - M.b);
  // Years as bands, or time along the axis for a rate that steps.
  const time = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const t0 = step ? time(String(s.points[0][0])) : 0;
  const t1 = step ? time(end) : 1;
  const xt = (ms: number) => M.l + ((ms - t0) / (t1 - t0)) * (W - M.l - M.r);
  const band = (W - M.l - M.r) / s.points.length;
  const bw = Math.min(24, band * 0.62);
  const xb = (i: number) => M.l + band * i + (band - bw) / 2;
  const fmtDate = (d: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
  const label = (i: number) => (step ? fmtDate(String(s.points[i][0])) : String(s.points[i][0]));
  // Direct labels only where the story is: the last value, the highest and the lowest.
  const marked = useMemo(() => {
    const iMax = vals.indexOf(Math.max(...vals));
    const iMin = vals.indexOf(Math.min(...vals));
    return new Set([vals.length - 1, iMax, iMin]);
  }, [vals]);
  const stepPath = step
    ? s.points.map((p, i) => `${i ? `H${xt(time(String(p[0]))).toFixed(1)}V` : `M${xt(time(String(p[0]))).toFixed(1)},`}${y(p[1]).toFixed(1)}`).join('') + `H${xt(t1).toFixed(1)}`
    : '';
  const years = step ? Array.from({ length: new Date(t1).getUTCFullYear() - new Date(t0).getUTCFullYear() + 1 }, (_, k) => new Date(t0).getUTCFullYear() + k) : [];
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    if (step) {
      const ms = t0 + ((px - M.l) / (W - M.l - M.r)) * (t1 - t0);
      let k = 0;
      s.points.forEach((p, i) => time(String(p[0])) <= ms && (k = i));
      setHover(k);
    } else setHover(Math.max(0, Math.min(s.points.length - 1, Math.floor((px - M.l) / band))));
  };
  const hx = hover === null ? 0 : step ? xt(time(String(s.points[hover][0]))) : xb(hover) + bw / 2;
  return (
    <figure className="econ__chart">
      <figcaption className="econ__title">{s.title[lang]}</figcaption>
      <div className="econ__plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={s.title[lang]} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          {grid.map((v) => (
            <g key={v} className="econ__grid">
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'econ__zero' : undefined} />
              <text x={M.l - 6} y={y(v) + 4} textAnchor="end">
                {nf.format(v).replace(/[.,]0$/, '')}
              </text>
            </g>
          ))}
          {!step &&
            s.points.map((p, i) => (
              <g key={String(p[0])}>
                <path d={bar(xb(i), bw, y(0), y(p[1]))} fill={s.kind === 'signed' && p[1] < 0 ? DOWN : UP} opacity={hover === null || hover === i ? 1 : 0.55} />
                <text className="econ__axis" x={xb(i) + bw / 2} y={H - 10} textAnchor="middle">
                  {s.points.length > 10 && i % 2 && i !== s.points.length - 1 ? '' : String(p[0]).slice(-2) === String(p[0]) ? p[0] : `’${String(p[0]).slice(-2)}`}
                </text>
                {marked.has(i) && (
                  <text className="econ__value" x={xb(i) + bw / 2} y={p[1] < 0 ? y(p[1]) + 14 : y(p[1]) - 6} textAnchor="middle">
                    {nf.format(p[1])}
                  </text>
                )}
              </g>
            ))}
          {step && (
            <>
              {years.map((yr) => (
                <text key={yr} className="econ__axis" x={xt(Date.UTC(yr, 0, 1))} y={H - 10} textAnchor="middle">
                  {xt(Date.UTC(yr, 0, 1)) >= M.l ? yr : ''}
                </text>
              ))}
              <path d={stepPath} className="econ__line" stroke={UP} />
              {s.points.map((p) => (
                <circle key={String(p[0])} cx={xt(time(String(p[0])))} cy={y(p[1])} r={4} fill={UP} className="econ__dot" />
              ))}
              {[...marked].map((i) => (
                <text key={`v${i}`} className="econ__value" x={xt(time(String(s.points[i][0])))} y={y(s.points[i][1]) - 9} textAnchor="middle">
                  {nf.format(s.points[i][1])}
                </text>
              ))}
            </>
          )}
          {hover !== null && step && <line className="econ__cross" x1={hx} x2={hx} y1={M.t} y2={H - M.b} />}
        </svg>
        {hover !== null && (
          <div className="econ__tip" style={{ left: `${(hx / W) * 100}%` }} role="status">
            <b>{label(hover)}</b> {nf.format(s.points[hover][1])} {s.unit}
          </div>
        )}
      </div>
      <details className="econ__table">
        <summary>{t.table}</summary>
        <table>
          <thead>
            <tr>
              <th>{step ? t.date : t.year}</th>
              <th>{s.unit}</th>
            </tr>
          </thead>
          <tbody>
            {s.points.map((p, i) => (
              <tr key={String(p[0])}>
                <td>{label(i)}</td>
                <td>{nf.format(p[1])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="legend__src">
        {t.source}{' '}
        <a href={s.source.url} target="_blank" rel="noreferrer">
          {s.source.title}
        </a>
      </p>
    </figure>
  );
}

export function RussiaEconomyButton() {
  const { lang } = useI18n();
  const t = useStudio().economy;
  const [open, setOpen] = useState(false);
  const data = useLoaded(loadRussiaEconomy, open);
  return (
    <>
      <button type="button" className="chip-btn econ__open" onClick={() => setOpen(true)}>
        <Icon name="analysis" size={15} />
        {t.open}
      </button>
      {open && (
        <EventFull kicker={t.kicker} title={t.title} onBack={() => setOpen(false)}>
          {!data && <p className="note">…</p>}
          {data && (
            <>
              <section className="econ__story">
                {data.text[lang].map((x) => (
                  <div key={x.url}>
                    <h2>{x.title}</h2>
                    <p>{x.text}</p>
                    <p className="legend__src">
                      <a href={x.url} target="_blank" rel="noreferrer">
                        {t.wiki}
                      </a>
                    </p>
                  </div>
                ))}
              </section>
              <section>
                <h2>{t.numbers}</h2>
                <p className="note">{t.numbersNote}</p>
                {data.series.map((s) => (
                  <EconomyChart key={s.id} s={s} end={data.built} />
                ))}
              </section>
            </>
          )}
        </EventFull>
      )}
    </>
  );
}
