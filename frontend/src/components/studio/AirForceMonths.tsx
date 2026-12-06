// How many drones and how many missiles Russia launched at Ukraine each month since October 2022,
// as the Air Force reported them: two small bar charts, each on its own scale (thousands of drones,
// hundreds of missiles: one scale would flatten the missiles). Pointing at a month, or stepping
// with the arrow keys, tells its numbers and how many were shot down; a table holds them all.

import { useState } from 'react';
import { loadAirForce, type AirForceMonths as Months } from '../../data/warEvents';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';

const W = 300;
const H = 40;
const GAP = 1.5;

/** A bar with its top rounded and its foot square on the baseline. */
function bar(x: number, w: number, h: number): string {
  if (h <= 0) return '';
  const r = Math.min(2, w / 2, h);
  const y = H - h;
  return `M${x} ${H}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${H}Z`;
}

function Bars({ data, color, at, label, onAt }: { data: number[]; color: string; at: number; label: string; onAt: (i: number) => void }) {
  const max = Math.max(1, ...data);
  const step = W / data.length;
  const pick = (clientX: number, el: SVGSVGElement) => {
    const r = el.getBoundingClientRect();
    onAt(Math.max(0, Math.min(data.length - 1, Math.floor(((clientX - r.left) / r.width) * data.length))));
  };
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={label}
      tabIndex={0}
      style={{ ['--bar' as string]: color }}
      onPointerMove={(e) => pick(e.clientX, e.currentTarget)}
      onPointerDown={(e) => pick(e.clientX, e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onAt(Math.max(0, at - 1));
        else if (e.key === 'ArrowRight') onAt(Math.min(data.length - 1, at + 1));
        else return;
        e.preventDefault();
      }}
    >
      <line x1={0} x2={W} y1={H + 0.5} y2={H + 0.5} className="af-months__base" />
      {data.map((v, i) => (
        <path key={i} d={bar(i * step + GAP / 2, step - GAP, (v / max) * (H - 2))} className={`af-months__bar${i === at ? ' af-months__bar--on' : ''}`} />
      ))}
    </svg>
  );
}

/** The first month in which the Air Force stopped giving the number of some missiles. */
const PARTIAL_FROM = '2026-08';

export function AirForceMonthsChart() {
  const { lang } = useI18n();
  const t = useStudio().war.months;
  const data = useLoaded(loadAirForce);
  const [at, setAt] = useState<number | null>(null);
  if (!data?.months.length) return null;
  const m: Months['months'] = data.months;
  const i = at ?? m.length - 1;
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB');
  const pct = (down: number, all: number) => (all ? Math.round((down / all) * 100) : 0);
  // From August 2026 some missiles go uncounted: the share shot down would look better than it is.
  const missilePct = (ym: string, down: number, all: number) => (ym >= PARTIAL_FROM ? null : pct(down, all));
  const monthName = (ym: string, short = false) => {
    const [y, mo] = ym.split('-').map(Number);
    return new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { month: short ? 'short' : 'long', year: 'numeric' }).format(new Date(y, mo - 1, 15));
  };
  // "лист. 2026" → "11.2026": short enough for a narrow panel's table.
  const shortMonth = (ym: string) => `${ym.slice(5)}.${ym.slice(0, 4)}`;
  const [, dl, dd, ml, md] = m[i];
  // The years along the bottom, at each January.
  const step = W / m.length;
  const years = m.map(([ym], k) => (ym.endsWith('-01') ? { k, y: ym.slice(0, 4) } : null)).filter(Boolean) as { k: number; y: string }[];
  return (
    <section className="af-months" aria-label={t.title}>
      <p className="af-months__title">{t.title}</p>
      <div className="af-months__row">
        <div className="af-months__head">
          <span>{t.drones}</span>
          <b>{nf.format(dl)}</b>
        </div>
        <Bars data={m.map((r) => r[1])} color="var(--flight-drone)" at={i} label={t.drones} onAt={setAt} />
      </div>
      <div className="af-months__row">
        <div className="af-months__head">
          <span>{t.missiles}</span>
          <b>{nf.format(ml)}</b>
        </div>
        <Bars data={m.map((r) => r[3])} color="var(--flight-missile)" at={i} label={t.missiles} onAt={setAt} />
        <svg viewBox={`0 0 ${W} 11`} preserveAspectRatio="none" aria-hidden="true" style={{ height: 11 }}>
          {years.map(({ k, y }) => (
            <text key={y} x={k * step} y={9} className="af-months__axis" textAnchor={k * step > W - 30 ? 'end' : 'start'}>
              {y}
            </text>
          ))}
        </svg>
      </div>
      <p className="af-months__readout" aria-live="polite">
        <b>{monthName(m[i][0])}</b>: {t.readout(nf.format(dl), pct(dd, dl), nf.format(ml), missilePct(m[i][0], md, ml))}
      </p>
      <details className="af-months__table">
        <summary>{t.table}</summary>
        <table className="af__table af-months__grid">
          <caption>{t.tableNote}</caption>
          <thead>
            <tr>
              <th scope="col">{t.month}</th>
              <th scope="col">{t.drones}</th>
              <th scope="col">{t.missiles}</th>
            </tr>
          </thead>
          <tbody>
            {[...m].reverse().map(([ym, a, b, c, d]) => (
              <tr key={ym}>
                <th scope="row">{shortMonth(ym)}</th>
                <td>
                  {nf.format(a)} <small>{pct(b, a)}%</small>
                </td>
                <td>
                  {nf.format(c)} <small>{missilePct(ym, d, c) ?? '—'}{ym >= PARTIAL_FROM ? '' : '%'}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="legend__src">
        {t.note}{' '}
        <a href={data.source.url} target="_blank" rel="noreferrer">
          {data.source.title}
        </a>{' '}
        ({data.source.author}, {data.source.license})
      </p>
    </section>
  );
}
