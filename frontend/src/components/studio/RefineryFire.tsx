// "View the fire" for a refinery strike: the days NASA's satellites saw the plant burn after it, the
// fire's power each day, the satellite picture of each of those days (NASA Worldview: true colour
// with the fires the satellite saw), a button that plays the smoke with the wind of those days on
// the globe or the map, and the air at the plant before and after from Copernicus CAMS (a model,
// not a measurement: its grid is coarse, so one plant's smoke does not always show in it).

import { useEffect, useState } from 'react';
import { whenText } from '../../data/hints';
import type { Strike } from '../../data/refineries';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';

type Air = { key: 'pm2_5' | 'carbon_monoxide' | 'sulphur_dioxide' | 'nitrogen_dioxide'; before: number; after: number };

const shift = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

async function airAround(lat: number, lon: number, date: string): Promise<Air[] | null> {
  const keys: Air['key'][] = ['pm2_5', 'carbon_monoxide', 'sulphur_dioxide', 'nitrogen_dioxide'];
  const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=${keys.join(',')}&start_date=${shift(date, -5)}&end_date=${shift(date, 3)}&timezone=UTC`;
  const r = await fetch(url);
  if (!r.ok) return null;
  const d = (await r.json()) as { hourly?: Record<string, (number | null)[]> & { time: string[] } };
  if (!d.hourly) return null;
  const out: Air[] = [];
  for (const k of keys) {
    const byDay = new Map<string, number>();
    d.hourly.time.forEach((t, i) => {
      const v = d.hourly![k]?.[i];
      if (v == null) return;
      const day = t.slice(0, 10);
      byDay.set(day, Math.max(byDay.get(day) ?? 0, v));
    });
    const before = [...byDay].filter(([day]) => day < shift(date, -1)).map(([, v]) => v);
    const after = [...byDay].filter(([day]) => day >= shift(date, -1)).map(([, v]) => v);
    if (before.length && after.length) out.push({ key: k, before: before.reduce((a, b) => a + b, 0) / before.length, after: Math.max(...after) });
  }
  return out;
}

/** The picture of a day around the plant: VIIRS true colour and the fires it saw, from NASA Worldview's snapshots. */
const SAT_BOX = { dLat: 0.55, dLon: 0.85 };
function satUrl(lat: number, lon: number, date: string, sat: 'NOAA20' | 'SNPP') {
  const bbox = [lat - SAT_BOX.dLat, lon - SAT_BOX.dLon, lat + SAT_BOX.dLat, lon + SAT_BOX.dLon].map((v) => v.toFixed(3)).join(',');
  const layers = `VIIRS_${sat}_CorrectedReflectance_TrueColor,VIIRS_${sat}_Thermal_Anomalies_375m_All`;
  return `https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot&TIME=${date}&BBOX=${bbox}&CRS=EPSG:4326&LAYERS=${layers}&FORMAT=image/jpeg&WIDTH=640&HEIGHT=440`;
}
function worldviewUrl(lat: number, lon: number, date: string) {
  const v = [lon - SAT_BOX.dLon * 2, lat - SAT_BOX.dLat * 2, lon + SAT_BOX.dLon * 2, lat + SAT_BOX.dLat * 2].map((x) => x.toFixed(2)).join(',');
  return `https://worldview.earthdata.nasa.gov/?v=${v}&t=${date}-T12:00:00Z&l=VIIRS_NOAA20_Thermal_Anomalies_375m_All,VIIRS_NOAA20_CorrectedReflectance_TrueColor`;
}

/** The same place at 30 m a pixel (NASA HLS), about 10 x 10 km: the plant's tanks and units show. */
const HLS_BOX = { dLat: 0.045, dLon: 0.065 };
function hlsUrl(lat: number, lon: number, date: string, sat: 'S30' | 'L30') {
  const bbox = [lat - HLS_BOX.dLat, lon - HLS_BOX.dLon, lat + HLS_BOX.dLat, lon + HLS_BOX.dLon].map((v) => v.toFixed(4)).join(',');
  return `https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot&TIME=${date}&BBOX=${bbox}&CRS=EPSG:4326&LAYERS=HLS_${sat}_Nadir_BRDF_Adjusted_Reflectance&FORMAT=image/jpeg&WIDTH=960&HEIGHT=660`;
}

/** Before and after the strike, one picture over the other: the slider moves the line between them. */
function BeforeAfter({ lat, lon, views }: { lat: number; lon: number; views: NonNullable<Strike['views']> }) {
  const { lang } = useI18n();
  const t = useStudio().refinery;
  const [cut, setCut] = useState(50);
  const before = whenText({ from: views.before.date }, lang);
  const after = whenText({ from: views.after.date }, lang);
  return (
    <figure className="ref-compare">
      <div className="ref-compare__frame">
        <img src={hlsUrl(lat, lon, views.before.date, views.before.sat)} alt={t.compareAlt(t.before, before)} width={960} height={660} loading="lazy" />
        <img
          className="ref-compare__after"
          src={hlsUrl(lat, lon, views.after.date, views.after.sat)}
          alt={t.compareAlt(t.after, after)}
          width={960}
          height={660}
          loading="lazy"
          style={{ clipPath: `inset(0 0 0 ${cut}%)` }}
        />
        <span className="ref-compare__line" style={{ left: `${cut}%` }} aria-hidden="true" />
        <span className="ref-compare__tag ref-compare__tag--before">
          {t.before} · {before}
        </span>
        <span className="ref-compare__tag ref-compare__tag--after">
          {t.after} · {after}
        </span>
        <span className="ref-sat__plant" aria-hidden="true" />
      </div>
      <input className="ref-compare__range" type="range" min={0} max={100} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label={t.compareRange} />
      <figcaption className="legend__src">{t.compareNote}</figcaption>
    </figure>
  );
}

/** The plant from space, day by day: the day before the strike, then every day the fire was seen (or the strike's day and the next). */
function SatelliteDays({ lat, lon, strike, days }: { lat: number; lon: number; strike: string; days: string[] }) {
  const { lang } = useI18n();
  const t = useStudio().refinery;
  const seen = days.length ? days : [strike, shift(strike, 1)];
  const list = [shift(strike, -1), ...seen.filter((d) => d !== shift(strike, -1))];
  const [i, setI] = useState(Math.min(1, list.length - 1));
  // NOAA-20 first; Suomi NPP when NOAA-20 has no picture of that day.
  const [sat, setSat] = useState<Record<string, 'NOAA20' | 'SNPP' | 'none'>>({});
  const day = list[i];
  const which = sat[day] ?? 'NOAA20';
  return (
    <figure className="ref-sat">
      <div className="ref-sat__frame">
        {which !== 'none' ? (
          <img
            key={`${day}-${which}`}
            src={satUrl(lat, lon, day, which)}
            alt={t.satAlt(whenText({ from: day }, lang))}
            width={640}
            height={440}
            loading="lazy"
            onError={() => setSat((m) => ({ ...m, [day]: which === 'NOAA20' ? 'SNPP' : 'none' }))}
          />
        ) : (
          <p className="note">{t.satNone}</p>
        )}
        <span className="ref-sat__plant" aria-hidden="true" />
      </div>
      <div className="ref-sat__days" role="group" aria-label={t.satDays}>
        {list.map((d, k) => (
          <button key={d} type="button" className="chip-btn" aria-pressed={k === i} onClick={() => setI(k)}>
            {k === 0 ? t.satBefore : whenText({ from: d }, lang)}
          </button>
        ))}
      </div>
      <figcaption className="legend__src">
        {t.satNote}{' '}
        <a href={worldviewUrl(lat, lon, day)} target="_blank" rel="noreferrer">
          NASA Worldview
        </a>
      </figcaption>
    </figure>
  );
}

export function RefineryFire({ strike, lat, lon, onSmoke }: { strike: Strike; lat: number; lon: number; onSmoke?: () => void }) {
  const { lang } = useI18n();
  const t = useStudio().refinery;
  const [air, setAir] = useState<Air[] | null | 'loading' | 'error'>('loading');
  useEffect(() => {
    let cancelled = false;
    airAround(lat, lon, strike.date)
      .then((a) => !cancelled && setAir(a ?? 'error'))
      .catch(() => !cancelled && setAir('error'));
    return () => {
      cancelled = true;
    };
  }, [lat, lon, strike.date]);
  const days = strike.fire ?? [];
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 0 });
  const peak = days.reduce((a, d) => (d.mw > a.mw ? d : a), days[0]);
  const max = Math.max(...days.map((d) => d.mw), 1);
  return (
    <div className="ref-fire">
      {days.length > 0 && (
        <>
          <p>{t.fireDays(days.length, whenText({ from: days[0].date }, lang), whenText({ from: days[days.length - 1].date }, lang))}</p>
          <p className="note">{t.firePeak(nf.format(peak.mw), whenText({ from: peak.date }, lang), peak.pixels)}</p>
          <svg className="ref-fire__bars" viewBox={`0 0 ${days.length * 34} 70`} role="img" aria-label={t.fireChart}>
            {days.map((d, i) => {
              const h = Math.max(3, (d.mw / max) * 52);
              return (
                <g key={d.date}>
                  <rect x={i * 34 + 6} y={56 - h} width={22} height={h} rx={3} />
                  <text x={i * 34 + 17} y={68} textAnchor="middle">
                    {d.date.slice(8, 10)}
                  </text>
                </g>
              );
            })}
          </svg>
          {onSmoke && (
            <button type="button" className="chip-btn ref-fire__smoke" onClick={onSmoke}>
              {t.smokePlay}
            </button>
          )}
        </>
      )}
      {!days.length && <p className="note">{t.noFireSeen}</p>}
      {strike.views && (
        <>
          <h4>{t.compareTitle}</h4>
          <BeforeAfter lat={lat} lon={lon} views={strike.views} />
        </>
      )}
      <h4>{t.satTitle}</h4>
      <SatelliteDays lat={lat} lon={lon} strike={strike.date} days={days.map((d) => d.date)} />
      <h4>{t.airTitle}</h4>
      {air === 'loading' && <p className="note">…</p>}
      {air === 'error' && <p className="note">{t.airError}</p>}
      {Array.isArray(air) && (
        <table className="ref-fire__air">
          <thead>
            <tr>
              <th />
              <th>{t.airBefore}</th>
              <th>{t.airAfter}</th>
            </tr>
          </thead>
          <tbody>
            {air.map((a) => {
              const ratio = a.before > 0 ? a.after / a.before : 1;
              return (
                <tr key={a.key}>
                  <th scope="row">{t.airNames[a.key]}</th>
                  <td>{nf.format(a.before)}</td>
                  <td className={ratio >= 1.5 ? 'ref-fire__up' : undefined}>
                    {nf.format(a.after)}
                    {ratio >= 1.5 && <small> ×{ratio.toFixed(1)}</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="legend__src">{t.fireMethod}</p>
    </div>
  );
}
