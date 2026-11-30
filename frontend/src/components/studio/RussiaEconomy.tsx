// Russia's economy under sanctions and the strikes on its refineries, on the whole screen: what
// Wikipedia tells of the fuel crisis and the sanctions, and the numbers — GDP growth and inflation
// (World Bank) and the Bank of Russia's key rate. One chart for each measure (one axis each), with a
// tooltip under the pointer and the numbers in a table below.

import { useEffect, useMemo, useState } from 'react';
import { loadRefineries } from '../../data/refineries';
import { loadRussiaEconomy, type EconomySeries, type MonthlySeries, type RussiaEconomy } from '../../data/russiaEconomy';
import { PhotoSlider } from './EventMedia';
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
/** Oil and the strikes: each on its own chart, so one colour each. */
const OIL = '#c9962b';
const STRIKE = '#d9572b';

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

/** `end`: the day the data was built, where a rate's line ends; `forecast`: years after the measured ones, drawn apart. */
function EconomyChart({ s: measured, end, forecast }: { s: EconomySeries; end: string; forecast?: [number, number][] }) {
  const s = forecast?.length ? { ...measured, points: [...measured.points, ...forecast] } : measured;
  const firstForecast = measured.points.length;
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
                <path
                  d={bar(xb(i), bw, y(0), y(p[1]))}
                  fill={s.kind === 'signed' && p[1] < 0 ? DOWN : UP}
                  className={i >= firstForecast ? 'econ__bar--forecast' : undefined}
                  opacity={hover === null || hover === i ? 1 : 0.55}
                />
                <text className="econ__axis" x={xb(i) + bw / 2} y={H - 10} textAnchor="middle">
                  {s.points.length > 10 && i % 2 && i !== s.points.length - 1 ? '' : String(p[0]).slice(-2) === String(p[0]) ? p[0] : `’${String(p[0]).slice(-2)}`}
                </text>
                {(marked.has(i) || i === firstForecast) && (
                  <text className="econ__value" x={xb(i) + bw / 2} y={p[1] < 0 ? y(p[1]) + 14 : y(p[1]) - 6} textAnchor="middle">
                    {nf.format(p[1])}
                  </text>
                )}
                {i === firstForecast && (
                  <text className="econ__forecast-tag" x={xb(i)} y={M.t - 4}>
                    {t.forecast} →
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
            {!step && hover >= firstForecast && ` (${t.forecast})`}
          </div>
        )}
      </div>
      <details className="econ__table" data-folded>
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
                <td>
                  {label(i)}
                  {!step && i >= firstForecast && ` (${t.forecast})`}
                </td>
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

/** A value a month (the rouble, oil): a line with the month under the pointer and the numbers in a table. */
function MonthlyChart({ s }: { s: MonthlySeries }) {
  const { lang } = useI18n();
  const t = useStudio().economy;
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const nf = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const [hover, setHover] = useState<number | null>(null);
  const vals = s.points.map((p) => p[1]);
  const lo = Math.min(...vals) * 0.92;
  const hi = Math.max(...vals) * 1.06;
  const grid = ticks(lo, hi).filter((v) => v >= lo && v <= hi);
  const y = (v: number) => M.t + ((hi - v) / (hi - lo)) * (H - M.t - M.b);
  const x = (i: number) => M.l + (i / Math.max(1, s.points.length - 1)) * (W - M.l - M.r);
  const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const month = (ym: string, short = false) => {
    const [yy, mm] = ym.split('-').map(Number);
    return new Intl.DateTimeFormat(locale, { month: short ? 'short' : 'long', year: 'numeric' }).format(new Date(yy, mm - 1, 15));
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    setHover(Math.max(0, Math.min(s.points.length - 1, Math.round(((px - M.l) / (W - M.l - M.r)) * (s.points.length - 1)))));
  };
  const last = s.points.length - 1;
  return (
    <figure className="econ__chart">
      <figcaption className="econ__title">{s.title[lang]}</figcaption>
      <div className="econ__plot">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={s.title[lang]} onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          {grid.map((v) => (
            <g key={v} className="econ__grid">
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} />
              <text x={M.l - 6} y={y(v) + 4} textAnchor="end">
                {nf.format(v)}
              </text>
            </g>
          ))}
          {s.points.map(([ym], i) =>
            ym.endsWith('-01') ? (
              <text key={ym} className="econ__axis" x={x(i)} y={H - 10} textAnchor="middle">
                {ym.slice(0, 4)}
              </text>
            ) : null,
          )}
          <path d={d} className="econ__line" stroke={s.id === 'brent' ? OIL : UP} />
          <circle cx={x(last)} cy={y(vals[last])} r={4} fill={s.id === 'brent' ? OIL : UP} />
          <text className="econ__value" x={x(last) - 6} y={y(vals[last]) - 9} textAnchor="end">
            {nf.format(vals[last])}
          </text>
          {hover !== null && (
            <>
              <line className="econ__cross" x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} />
              <circle cx={x(hover)} cy={y(vals[hover])} r={4.5} fill={s.id === 'brent' ? OIL : UP} className="econ__dot" />
            </>
          )}
        </svg>
        {hover !== null && (
          <div className="econ__tip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
            <b>{month(s.points[hover][0])}</b> {nf.format(vals[hover])} {s.unit}
          </div>
        )}
      </div>
      <details className="econ__table" data-folded>
        <summary>{t.table}</summary>
        <table>
          <tbody>
            {[...s.points].reverse().map(([ym, v]) => (
              <tr key={ym}>
                <td>{month(ym, true)}</td>
                <td>{nf.format(v)}</td>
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

/** Strikes on Russian refineries each month: bars, the month and its number under the pointer. */
function StrikesChart({ points }: { points: [string, number][] }) {
  const { lang } = useI18n();
  const t = useStudio().economy;
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const [hover, setHover] = useState<number | null>(null);
  // Every month from the first strike to the last, the quiet ones too.
  const months = useMemo(() => {
    const out: [string, number][] = [];
    const have = new Map(points);
    let [yy, mm] = points[0][0].split('-').map(Number);
    const [y1, m1] = points[points.length - 1][0].split('-').map(Number);
    while (yy < y1 || (yy === y1 && mm <= m1)) {
      const k = `${yy}-${String(mm).padStart(2, '0')}`;
      out.push([k, have.get(k) ?? 0]);
      mm += 1;
      if (mm > 12) [yy, mm] = [yy + 1, 1];
    }
    return out;
  }, [points]);
  const max = Math.max(...months.map((m) => m[1]), 1);
  const band = (W - M.l - M.r) / months.length;
  const bw = Math.max(2, band - 2);
  const y = (v: number) => M.t + ((max - v) / max) * (H - M.t - M.b);
  const month = (ym: string) => {
    const [yy, mm] = ym.split('-').map(Number);
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(yy, mm - 1, 15));
  };
  const grid = ticks(0, max).filter((v) => Number.isInteger(v));
  return (
    <figure className="econ__chart">
      <figcaption className="econ__title">{t.strikesTitle}</figcaption>
      <div className="econ__plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={t.strikesTitle}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - box.left) / box.width) * W;
            setHover(Math.max(0, Math.min(months.length - 1, Math.floor((px - M.l) / band))));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {grid.map((v) => (
            <g key={v} className="econ__grid">
              <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className={v === 0 ? 'econ__zero' : undefined} />
              <text x={M.l - 6} y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {months.map(([ym, n], i) => (
            <g key={ym}>
              {n > 0 && <path d={bar(M.l + i * band + 1, bw, y(0), y(n))} fill={STRIKE} opacity={hover === null || hover === i ? 1 : 0.55} />}
              {ym.endsWith('-01') && (
                <text className="econ__axis" x={M.l + i * band} y={H - 10}>
                  {ym.slice(0, 4)}
                </text>
              )}
            </g>
          ))}
        </svg>
        {hover !== null && (
          <div className="econ__tip" style={{ left: `${((M.l + (hover + 0.5) * band) / W) * 100}%` }} role="status">
            <b>{month(months[hover][0])}</b> {months[hover][1]}
          </div>
        )}
      </div>
      <p className="legend__src">{t.strikesNote}</p>
    </figure>
  );
}

/** What the page tells, with the numbers it needs: built when the data is there. */
function EconomyPage({ data }: { data: RussiaEconomy }) {
  const { lang } = useI18n();
  const t = useStudio().economy;
  const refineries = useLoaded(loadRefineries);
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const nf1 = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const series = (id: string) => data.series.find((x) => x.id === id);
  const gdp = series('gdp');
  const cpi = series('cpi');
  const rate = series('rate');
  const rub = data.monthly?.find((m) => m.id === 'rub');
  const oil = data.monthly?.find((m) => m.id === 'brent');
  // The strike count: every dated strike on the map of refineries, and the plants hit.
  const struck = refineries?.refineries.filter((r) => r.strikes.length) ?? [];
  const dates = struck.flatMap((r) => r.strikes.map((s) => s.date)).sort();
  const when = (d: string) => new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(`${d.slice(0, 7)}-15T12:00:00Z`));
  const fc = data.forecast?.gdp ?? [];
  const published = data.forecast?.published ? new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(new Date(`${data.forecast.published}T12:00:00Z`)) : '';
  const wiki = data.text[lang];
  const last = <T,>(a: T[] | undefined) => (a && a.length ? a[a.length - 1] : undefined);
  const lastRate = last(rate?.points);
  const lastCpi = last(cpi?.points);
  const lastGdp = last(gdp?.points);
  const lastRub = last(rub?.points);
  return (
    <div className="econ">
      {dates.length > 0 && <p className="econ__lead">{t.lead(dates.length, struck.length, when(dates[0]), when(dates[dates.length - 1]))}</p>}
      <section aria-label={t.now}>
        <h2 className="visually-hidden">{t.now}</h2>
        <dl className="econ-now">
          {lastRate && (
            <div>
              <dt>{t.nowRate}</dt>
              <dd className="econ-now__value">{nf1.format(lastRate[1])}%</dd>
              <dd className="econ-now__note">{t.nowRateNote}</dd>
            </div>
          )}
          {lastCpi && (
            <div>
              <dt>{t.nowCpi(Number(lastCpi[0]))}</dt>
              <dd className="econ-now__value">{nf1.format(lastCpi[1])}%</dd>
              <dd className="econ-now__note">{t.nowCpiNote}</dd>
            </div>
          )}
          {lastGdp && (
            <div>
              <dt>{t.nowGdp(Number(lastGdp[0]))}</dt>
              <dd className="econ-now__value">{nf1.format(lastGdp[1])}%</dd>
              <dd className="econ-now__note">{t.nowGdpNote}</dd>
            </div>
          )}
          {lastRub && (
            <div>
              <dt>{t.nowRub}</dt>
              <dd className="econ-now__value">{nf1.format(lastRub[1])} ₽</dd>
              <dd className="econ-now__note">{t.nowRubNote}</dd>
            </div>
          )}
        </dl>
      </section>
      {/* Commons captions are in whatever language the photographer wrote: the author and licence stay. */}
      {data.photos && data.photos.length > 0 && <PhotoSlider photos={data.photos.map(({ caption: _, ...p }) => p)} />}

      <section className="econ__part">
        <h2>{t.happened}</h2>
        <p>{t.happenedText}</p>
        {data.strikes && data.strikes.length > 0 && <StrikesChart points={data.strikes} />}
      </section>

      <section className="econ__part">
        <h2>{t.why}</h2>
        {t.whyText.map((x) => (
          <p key={x}>{x}</p>
        ))}
      </section>

      <section className="econ__part">
        <h2>{t.people}</h2>
        <p>{t.peopleText}</p>
        {cpi && <EconomyChart s={cpi} end={data.built} />}
        {rate && <EconomyChart s={rate} end={data.built} />}
      </section>

      {(rub || oil) && (
        <section className="econ__part">
          <h2>{t.money}</h2>
          <p>{t.moneyText}</p>
          {rub && <MonthlyChart s={rub} />}
          {oil && <MonthlyChart s={oil} />}
        </section>
      )}

      {gdp && (
        <section className="econ__part">
          <h2>{t.next}</h2>
          {fc.length >= 2 && <p>{t.nextText(fc[0][0], nf1.format(fc[0][1]), fc[1][0], nf1.format(fc[1][1]), published)}</p>}
          <EconomyChart s={gdp} end={data.built} forecast={fc} />
          {data.forecast?.source && (
            <p className="legend__src">
              {t.source}{' '}
              <a href={data.forecast.source.url} target="_blank" rel="noreferrer">
                {data.forecast.source.title}
              </a>
            </p>
          )}
        </section>
      )}

      <section className="econ__part">
        <h2>{t.words}</h2>
        <dl className="econ-words">
          {t.glossary.map(([term, meaning]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="econ__part">
        <h2>{t.sources}</h2>
        <ul className="war__sources">
          {wiki.map((x) => (
            <li key={x.url}>
              <a href={x.url} target="_blank" rel="noreferrer">
                {x.title}
              </a>
              <span> · Wikipedia</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function RussiaEconomyButton() {
  const t = useStudio().economy;
  const [open, setOpen] = useState(false);
  // Fetched with the button (a few kilobytes), so the page opens at once.
  const [state, setState] = useState<{ data: RussiaEconomy | null; failed: boolean; attempt: number }>({ data: null, failed: false, attempt: 0 });
  useEffect(() => {
    let cancelled = false;
    loadRussiaEconomy()
      .then((data) => !cancelled && setState((s) => ({ ...s, data, failed: false })))
      .catch(() => !cancelled && setState((s) => ({ ...s, failed: true })));
    return () => {
      cancelled = true;
    };
  }, [state.attempt]);
  return (
    <>
      <button type="button" className="chip-btn econ__open" onClick={() => setOpen(true)}>
        <Icon name="analysis" size={15} />
        {t.open}
      </button>
      {open && (
        <EventFull kicker={t.kicker} title={t.title} onBack={() => setOpen(false)}>
          {!state.data && !state.failed && <p className="note">{t.loading}</p>}
          {!state.data && state.failed && (
            <div role="alert">
              <p>{t.error}</p>
              <button type="button" className="chip-btn" onClick={() => setState((s) => ({ ...s, failed: false, attempt: s.attempt + 1 }))}>
                {t.retry}
              </button>
            </div>
          )}
          {state.data && <EconomyPage data={state.data} />}
        </EventFull>
      )}
    </>
  );
}
