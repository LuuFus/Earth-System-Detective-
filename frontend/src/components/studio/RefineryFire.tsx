// "View the fire" for a refinery strike: the days NASA's satellites saw the plant burn after it, the
// fire's power each day, the satellite picture of each of those days (NASA Worldview: true colour
// with the fires the satellite saw), a button that plays the smoke with the wind of those days on
// the globe or the map, and the air at the plant before and after from Copernicus CAMS (a model,
// not a measurement: its grid is coarse, so one plant's smoke does not always show in it).

import { useEffect, useState } from 'react';
import { whenText } from '../../data/hints';
import type { SatName, Strike } from '../../data/refineries';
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

/**
 * The picture of a day around the plant from NASA Worldview's snapshots: as the eye sees (true colour,
 * with the fires the satellite saw) or in short-wave infrared, where fire glows through smoke.
 */
const SAT_BOX = { dLat: 0.4, dLon: 0.62 };
const SAT_LABEL: Record<SatName, string> = { NOAA20: 'VIIRS · NOAA-20', NOAA21: 'VIIRS · NOAA-21', SNPP: 'VIIRS · Suomi NPP', Terra: 'MODIS · Terra', Aqua: 'MODIS · Aqua' };
function satLayers(sat: SatName, infra: boolean): string {
  if (sat === 'Terra' || sat === 'Aqua') return infra ? `MODIS_${sat}_CorrectedReflectance_Bands721` : `MODIS_${sat}_CorrectedReflectance_TrueColor,MODIS_${sat}_Thermal_Anomalies_All`;
  return infra ? `VIIRS_${sat}_CorrectedReflectance_BandsM11-I2-I1` : `VIIRS_${sat}_CorrectedReflectance_TrueColor,VIIRS_${sat}_Thermal_Anomalies_375m_All`;
}
function satUrl(lat: number, lon: number, date: string, sat: SatName, infra = false) {
  const bbox = [lat - SAT_BOX.dLat, lon - SAT_BOX.dLon, lat + SAT_BOX.dLat, lon + SAT_BOX.dLon].map((v) => v.toFixed(3)).join(',');
  return `https://wvs.earthdata.nasa.gov/api/v1/snapshot?REQUEST=GetSnapshot&TIME=${date}&BBOX=${bbox}&CRS=EPSG:4326&LAYERS=${satLayers(sat, infra)}&FORMAT=image/jpeg&WIDTH=640&HEIGHT=440`;
}
/** When the chosen satellite has no picture: the others, in this order. */
const FALLBACK: SatName[] = ['NOAA20', 'SNPP', 'NOAA21', 'Terra', 'Aqua'];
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

/**
 * The plant from space, day by day: the day before the strike, then every day the fire was seen (or
 * the strike's day and the next), each from the satellite that saw it with the fewest clouds; as the
 * eye sees it or in infrared, where the fire shows through the smoke.
 */
function SatelliteDays({ lat, lon, strike }: { lat: number; lon: number; strike: Strike }) {
  const { lang } = useI18n();
  const t = useStudio().refinery;
  const picks: { date: string; sat?: SatName; cloud?: number }[] = strike.fire?.length
    ? strike.fire.map((d) => ({ date: d.date, sat: d.sat, cloud: d.cloud }))
    : strike.satDays?.length
      ? strike.satDays
      : [{ date: strike.date }, { date: shift(strike.date, 1) }];
  const before = shift(strike.date, -1);
  const list = [{ date: before, sat: strike.satBefore }, ...picks.filter((d) => d.date !== before)];
  const [i, setI] = useState(Math.min(1, list.length - 1));
  const [infra, setInfra] = useState(false);
  // A satellite with no picture of the day: the next one.
  const [failed, setFailed] = useState<Record<string, number>>({});
  const day = list[i];
  const order = [...(day.sat ? [day.sat] : []), ...FALLBACK.filter((x) => x !== day.sat)];
  const tries = failed[`${day.date}|${infra}`] ?? 0;
  const which = order[tries];
  return (
    <figure className="ref-sat">
      <div className="ref-sat__mode" role="group" aria-label={t.satMode}>
        <button type="button" className="chip-btn" aria-pressed={!infra} onClick={() => setInfra(false)}>
          {t.satTrue}
        </button>
        <button type="button" className="chip-btn" aria-pressed={infra} onClick={() => setInfra(true)}>
          {t.satInfra}
        </button>
      </div>
      <div className="ref-sat__frame">
        {which ? (
          <img
            key={`${day.date}-${which}-${infra}`}
            src={satUrl(lat, lon, day.date, which, infra)}
            alt={t.satAlt(whenText({ from: day.date }, lang))}
            width={640}
            height={440}
            loading="lazy"
            onError={() => setFailed((m) => ({ ...m, [`${day.date}|${infra}`]: tries + 1 }))}
          />
        ) : (
          <p className="note">{t.satNone}</p>
        )}
        <span className="ref-sat__plant" aria-hidden="true" />
        {which && <span className="ref-sat__tag">{which === day.sat && day.cloud !== undefined ? t.satClear(SAT_LABEL[which], day.cloud) : SAT_LABEL[which]}</span>}
      </div>
      <div className="ref-sat__days" role="group" aria-label={t.satDays}>
        {list.map((d, k) => (
          <button key={d.date} type="button" className="chip-btn" aria-pressed={k === i} onClick={() => setI(k)}>
            {k === 0 ? t.satBefore : whenText({ from: d.date }, lang)}
          </button>
        ))}
      </div>
      <figcaption className="legend__src">
        {infra ? t.satInfraNote : t.satNote}{' '}
        <a href={worldviewUrl(lat, lon, day.date)} target="_blank" rel="noreferrer">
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
      <SatelliteDays lat={lat} lon={lon} strike={strike} />
      <h4>{t.airTitle}</h4>
      {air === 'loading' && <p className="note">…</p>}
      {air === 'error' && <p className="note">{t.airError}</p>}
      {Array.isArray(air) && (
        <ul className="air-cmp">
          {air.map((a) => {
            const ratio = a.before > 0 ? a.after / a.before : 1;
            const top = Math.max(a.before, a.after, 1e-9);
            const up = ratio >= 1.5;
            const times = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 1 }).format(ratio);
            return (
              <li key={a.key} className={up ? 'air-cmp__row air-cmp__row--up' : 'air-cmp__row'}>
                <p className="air-cmp__say">
                  <b>{up ? t.airSay(t.airNames[a.key], lang === 'uk' ? `${times} раза` : `${times} times`) : t.airSame(t.airNames[a.key])}</b>
                  <span>{t.airWhat[a.key]}</span>
                </p>
                <div className="air-cmp__bars" aria-hidden="true">
                  <span className="air-cmp__bar air-cmp__bar--before" style={{ width: `${(a.before / top) * 100}%` }} />
                  <span className="air-cmp__bar air-cmp__bar--after" style={{ width: `${(a.after / top) * 100}%` }} />
                </div>
                <p className="air-cmp__nums">
                  <span>
                    {t.airBefore}: <b>{nf.format(a.before)}</b>
                  </span>
                  <span>
                    {t.airAfter}: <b>{nf.format(a.after)}</b> {t.airUnit}
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="legend__src">{t.fireMethod}</p>
    </div>
  );
}
