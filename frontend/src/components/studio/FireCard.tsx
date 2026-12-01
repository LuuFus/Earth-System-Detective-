// The card of one fire, on the 2D map and on the globe: when a satellite saw it, how strong it is,
// what town is near, whether it is in a war zone, why it burns (data/fireCause.ts), and on the 2D
// map "where will the smoke go".

import { useEffect, useState } from 'react';
import type { FireReport, FireWhere } from '../../data/fireFacts';
import type { WeatherFrame } from '../../data/live';
import { useI18n } from '../../i18n/I18n';
import { useFireCauseText } from '../../i18n/fireCause';
import { useSmokeText } from '../../i18n/smoke';
import { Icon } from './Icon';

export type FireInfo = {
  lat: number;
  lon: number;
  /** Hours since the satellite saw it, and when (ms). */
  ageH: number;
  seen: number;
  /** Fire radiative power, MW. */
  frp: number;
  night: boolean;
  high: boolean;
};

type Props = {
  /** The fire, when it is known at once (a live point); an archive point is read with its cause. */
  fire: FireInfo | null;
  /** Where to read the cause from: the live layer or an archive day. */
  where: FireWhere;
  frame?: WeatherFrame | null;
  x: number;
  y: number;
  town: { name: string; km: number } | null;
  /** The hromada's status in the official list of war territories, if any. */
  war: 'occupied' | 'partly' | 'combat' | null;
  smokeOn?: boolean;
  onSmoke?: () => void;
  onClose: () => void;
};

/** FIRMS satellite codes as names. */
const SATELLITES: Record<string, string> = { N: 'Suomi NPP (VIIRS)', N20: 'NOAA-20 (VIIRS)', '1': 'NOAA-20 (VIIRS)', N21: 'NOAA-21 (VIIRS)', '2': 'NOAA-21 (VIIRS)', T: 'Terra (MODIS)', A: 'Aqua (MODIS)' };

/** Plain words for the fire power: under 10 MW small, under 50 moderate, under 200 strong. */
const powerBand = (frp: number) => (frp < 10 ? 0 : frp < 50 ? 1 : frp < 200 ? 2 : 3);

type State = { key: string; report: FireReport | null; failed: boolean; /** When it was read (ms), for "how long ago". */ readAt: number };
const whereKey = (w: FireWhere) => (w.kind === 'live' ? `live|${w.built}|${w.index}` : `archive|${w.date}|${w.lat.toFixed(4)},${w.lon.toFixed(4)}`);

/** The facts and cause of a fire, read once per fire (the reading code loads only when a card opens). */
function useFireReport(where: FireWhere, frame: WeatherFrame | null | undefined): State | null {
  const { lang } = useI18n();
  const key = whereKey(where);
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import('../../data/fireFacts')
      .then(({ fireReport }) => fireReport(where, lang, frame ?? null))
      .then((report) => !cancelled && setState({ key, report, failed: false, readAt: Date.now() }))
      .catch(() => !cancelled && setState({ key, report: null, failed: true, readAt: Date.now() }));
    return () => {
      cancelled = true;
    };
    // The frame only adds the weather: a new frame does not read the fire again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, lang]);
  return state?.key === key ? state : null;
}

export function FireCard({ fire, where, frame, x, y, town, war, smokeOn, onSmoke, onClose }: Props) {
  const { lang } = useI18n();
  const t = useSmokeText();
  const c = t.fireCard;
  const w = useFireCauseText();
  const state = useFireReport(where, frame);
  const report = state?.report ?? null;
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 0 });
  const date = (iso: string) => new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
  // An archive point: what the satellite measured comes with the report.
  const info: FireInfo | null =
    fire ??
    (report && state
      ? { lat: report.spot.lat, lon: report.spot.lon, ageH: (state.readAt - report.spot.at) / 3600_000, seen: report.spot.at, frp: report.spot.frp, night: report.spot.night, high: report.spot.high }
      : null);
  const place = town ?? (report?.facts.town ? { name: report.facts.town.name, km: report.facts.town.km } : null);
  const seen = info ? new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'short', year: info.ageH > 24 * 300 ? 'numeric' : undefined, hour: '2-digit', minute: '2-digit' }).format(new Date(info.seen)) : '';
  const ago = !info
    ? ''
    : info.ageH < 1
      ? lang === 'uk'
        ? 'менше години тому'
        : 'under an hour ago'
      : info.ageH < 72
        ? lang === 'uk'
          ? `${Math.round(info.ageH)} год тому`
          : `${Math.round(info.ageH)} h ago`
        : '';
  const width = 340;
  const left = Math.min(window.innerWidth - width - 12, Math.max(12, x + 18));
  const top = Math.max(70, Math.min(window.innerHeight - 420, y - 40));
  const ex = report?.explanation;
  return (
    <section className="air-card air-card--pinned fire-card" style={{ left, top, width, maxHeight: `calc(100dvh - ${top + 16}px)` }} aria-label={c.kind}>
      <header className="air-card__head">
        <div>
          <p className="air-card__kind">{c.kind}</p>
          <h2 className="air-card__title">{place ? c.near(place.name, Math.round(place.km)) : `${(info?.lat ?? (where.kind === 'archive' ? where.lat : 0)).toFixed(3)}, ${(info?.lon ?? (where.kind === 'archive' ? where.lon : 0)).toFixed(3)}`}</h2>
        </div>
        <button type="button" className="icon-btn icon-btn--bare" aria-label={c.close} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      {info && (
        <dl className="air-card__rows">
          <div>
            <dt>{c.seen}</dt>
            <dd>
              {seen}, {info.night ? c.night : c.day}
              {ago && ` · ${ago}`}
            </dd>
          </div>
          <div>
            <dt>{c.power}</dt>
            <dd>
              {nf.format(info.frp)} {lang === 'uk' ? 'МВт' : 'MW'} — {c.powerWords[powerBand(info.frp)]}
            </dd>
          </div>
          <div>
            <dt>{c.confidence}</dt>
            <dd>{info.high ? c.high : c.nominal}</dd>
          </div>
          {report?.satellite && (
            <div>
              <dt>{w.satellite}</dt>
              <dd>{SATELLITES[report.satellite] ?? report.satellite}</dd>
            </div>
          )}
        </dl>
      )}
      {war && <p className="air-card__meaning">{c.war[war]}</p>}

      <div className="fire-cause" aria-live="polite">
        <h3 className="fire-cause__title">{w.title}</h3>
        {!state && <p className="fire-cause__loading">{w.loading}</p>}
        {state && !ex && <p className="note">{w.failed}</p>}
        {ex && (
          <>
            <p className="fire-cause__head">
              <strong>{w.cause[ex.cause].head}</strong>
              <span className={`fire-cause__sure fire-cause__sure--${ex.confidence}`}>{w.confidence[ex.confidence]}</span>
            </p>
            <p className="fire-cause__text">{w.cause[ex.cause].text}</p>
            {ex.evidence.length > 0 && (
              <>
                <p className="fire-cause__sub">{w.because}</p>
                <ul className="fire-cause__list">
                  {ex.evidence.map((e, i) => (
                    <li key={i}>{w.evidence(e, (n) => nf.format(n), date)}</li>
                  ))}
                </ul>
              </>
            )}
            {ex.unknowns.length > 0 && (
              <>
                <p className="fire-cause__sub">{w.unknown}</p>
                <ul className="fire-cause__list fire-cause__list--muted">
                  {ex.unknowns.map((u) => (
                    <li key={u}>{w.unknowns[u]}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="air-card__fine">{w.sources}</p>
          </>
        )}
      </div>

      {onSmoke && (
        <button type="button" className="chip-btn fire-card__smoke" aria-pressed={smokeOn} onClick={onSmoke}>
          <Icon name="wind" size={16} />
          {smokeOn ? t.live.stop : t.live.button}
        </button>
      )}
    </section>
  );
}
