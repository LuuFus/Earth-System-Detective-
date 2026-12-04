// The fires of an area, year by year: each big fire as a card (when, how big, what burnt, how long
// it burnt, the likely cause, the source) and the small ones as one line per year. How long a fire
// burnt and why take dozens of requests, so they run by themselves only for the 3 biggest fires;
// every other card has a button.

import { useEffect, useRef, useState } from 'react';
import type { Place } from '../../data/area';
import { byYear, burnSpan, pickCause, type AreaFire, type BurnSpan } from '../../data/areaFires';
import { placesFrom } from '../../data/areaPlaces';
import { fireReport, type FireReport } from '../../data/fireFacts';
import { useAreaText } from '../../i18n/area';
import { useFireCauseText } from '../../i18n/fireCause';
import { useI18n } from '../../i18n/I18n';

type Detail = { status: 'loading' } | { status: 'done'; span: BurnSpan | null; report: FireReport | null };

const AUTO_DETAILS = 3;
const BIG_PER_YEAR = 6;

/** How long and why for the fires asked about: the biggest few at once, the rest on request. */
function useFireDetails(fires: AreaFire[], lang: 'uk' | 'en') {
  const [details, setDetails] = useState<Record<string, Detail>>({});
  const started = useRef(new Set<string>());
  const language = useRef(lang);
  language.current = lang;

  const load = async (f: AreaFire) => {
    if (started.current.has(f.id)) return;
    started.current.add(f.id);
    setDetails((d) => ({ ...d, [f.id]: { status: 'loading' } }));
    const span = await burnSpan(f).catch(() => null);
    // The cause is read on the first day the satellite saw it, else on the day the fire began.
    const date = f.firmsDays[0] ?? span?.first ?? f.start;
    const report = await fireReport({ kind: 'archive', date, lat: f.lat, lon: f.lon }, language.current, null).catch(() => null);
    setDetails((d) => ({ ...d, [f.id]: { status: 'done', span, report } }));
  };

  const biggest = fires
    .filter((f) => f.source === 'effis' || f.detections > 3)
    .sort((a, z) => (z.ha ?? -1) - (a.ha ?? -1))
    .slice(0, AUTO_DETAILS);
  const autoKey = biggest.map((f) => f.id).join('|');
  useEffect(() => {
    let live = true;
    void (async () => {
      // One after another, so the three do not crowd the tile servers together.
      for (const f of biggest) {
        if (!live) return;
        await load(f);
      }
    })();
    return () => {
      live = false;
    };
    // Started again only when the set of biggest fires changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey]);

  return { details, load };
}

export function FireList({ fires, places, onShow }: { fires: AreaFire[]; places: Place[]; onShow: (id: string) => void }) {
  const t = useAreaText();
  const { lang } = useI18n();
  const years = byYear(fires);
  const { details, load } = useFireDetails(fires, lang);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const dayWord = (n: number) => t.fires.dayWord[new Intl.PluralRules(locale).select(n)];
  const monthName = (m: number) => new Date(Date.UTC(2000, m - 1, 1)).toLocaleDateString(locale, { month: 'long', timeZone: 'UTC' });

  return (
    <div className="area-fires">
      {years.map(({ year, big, small }) => {
        const shown = open.has(year) ? big : big.slice(0, BIG_PER_YEAR);
        return (
          <section key={year} className="area-year" aria-label={String(year)}>
            <h4 className="area-year__h">{year}</h4>
            {shown.map((f) => (
              <FireCard key={f.id} fire={f} places={places} detail={details[f.id]} onAsk={() => void load(f)} onShow={() => onShow(f.id)} />
            ))}
            {big.length > BIG_PER_YEAR && (
              <button type="button" className="chip-btn" onClick={() => setOpen((o) => new Set(o.has(year) ? [...o].filter((y) => y !== year) : [...o, year]))}>
                {open.has(year) ? t.fires.fewer : t.fires.more(big.length - BIG_PER_YEAR)}
              </button>
            )}
            {small.days > 0 && <p className="note">{t.fires.small(`${small.days} ${dayWord(small.days)}`, small.months.map(monthName).join(', '))}</p>}
          </section>
        );
      })}
    </div>
  );
}

function FireCard({ fire, places, detail, onAsk, onShow }: { fire: AreaFire; places: Place[]; detail: Detail | undefined; onAsk: () => void; onShow: () => void }) {
  const t = useAreaText();
  const c = useFireCauseText();
  const { lang } = useI18n();
  const locale = lang === 'uk' ? 'uk-UA' : 'en-GB';
  const nf = (n: number, digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);
  const day = (iso: string, withYear = true) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
  /** "14–17 квітня 2020", or both ends in full when they differ by more than the day. */
  const range = (a: string, b: string) => {
    if (a === b) return day(a);
    if (a.slice(0, 7) === b.slice(0, 7)) return `${Number(a.slice(8))}–${day(b)}`;
    return a.slice(0, 4) === b.slice(0, 4) ? `${day(a, false)} – ${day(b)}` : `${day(a)} – ${day(b)}`;
  };
  const dayWord = (n: number) => t.fires.dayWord[new Intl.PluralRules(locale).select(n)];
  const done = detail?.status === 'done' ? detail : null;
  const span = done?.span ?? null;

  const landName = (() => {
    const l = fire.land;
    if (!l) return null;
    const top = (
      [
        [t.land.forest, l.forest],
        [t.land.grass, l.grass],
        [t.land.crop, l.crop],
        [t.fires.landOther, l.other],
      ] as const
    ).reduce((m, x) => (x[1] > m[1] ? x : m));
    return top[1] > 0 ? `${top[0]} ${nf(Math.round(top[1] * 100))}%` : null;
  })();

  // The one nearest settlement to the fire itself.
  const near = placesFrom(places, fire)[0];

  // The reported cause, unless what EFFIS mapped under the burn says otherwise (see `pickCause`).
  const cause = (() => {
    if (!done) return null;
    const e = done.report?.explanation ?? null;
    const p = pickCause(e, fire.land);
    if (p.cause === 'unknown') return null;
    // Land-naming evidence goes when EFFIS's land won; one line says what EFFIS mapped instead.
    const kept = (e && !p.fromEffis ? e.evidence : e ? e.evidence.filter((x) => x.k !== 'land') : []).slice(0, 2).map((x) => c.evidence(x, (n) => nf(n), (iso) => day(iso.slice(0, 10))));
    return { id: p.cause, confidence: p.confidence, evidence: p.fromEffis && landName ? [t.fires.effisLand(landName), ...kept] : kept, fromLand: p.fromEffis && !e };
  })();

  const spanLine = (() => {
    if (!done) return null;
    if (!span) return t.fires.noSpan;
    const days = `${span.length} ${dayWord(span.length)}`;
    return [t.fires.lasted(span.capped ? t.fires.atLeast(days) : days, range(span.first, span.last)), span.unread > 0 ? t.fires.unread(`${span.unread} ${dayWord(span.unread)}`) : ''].filter(Boolean).join(' ');
  })();

  return (
    <article className="area-fire">
      <h5 className="area-fire__head">
        {span ? range(span.first, span.last) : fire.source === 'effis' ? day(fire.start) : range(fire.start, fire.end)}
        {' · '}
        {fire.ha !== null ? t.fires.ha(nf(fire.ha)) : t.fires.areaUnknown}
        {landName && ` · ${landName}`}
      </h5>
      {fire.source === 'effis' && !span && (
        <p className="note">
          {t.fires.detected(day(fire.start))}
          {fire.end !== fire.start && `, ${t.fires.mapped(day(fire.end))}`}
        </p>
      )}
      {fire.source === 'firms' && !span && <p className="note">{t.fires.seen(range(fire.start, fire.end))}</p>}
      {near && (
        <p className="note">
          {t.fires.near} {t.fromPin(near.name, nf(near.km, near.km < 10 ? 1 : 0), t.dirs[near.dir])}
        </p>
      )}
      {spanLine && <p>{spanLine}</p>}
      {done && (cause ? <p>{t.fires.cause(c.cause[cause.id].head, c.confidence[cause.confidence].toLowerCase())}</p> : <p>{t.fires.causeUnknown}</p>)}
      {done && cause?.fromLand && <p className="note">{t.fires.causeFromLand}</p>}
      {cause && cause.evidence.length > 0 && (
        <ul className="area-why">
          {cause.evidence.map((line, i) => (
            <li key={i} className="area-why__item area-why__item--neutral">
              {line}
            </li>
          ))}
        </ul>
      )}
      <div className="area-fire__row">
        {!detail && (
          <button type="button" className="chip-btn" onClick={onAsk}>
            {t.fires.ask}
          </button>
        )}
        {detail?.status === 'loading' && <span className="note area-wait">{t.fires.checking}</span>}
        <button type="button" className="chip-btn" onClick={onShow}>
          {t.fires.show}
        </button>
        <span className="note">{fire.source === 'effis' ? t.fires.sourceEffis : t.fires.sourceFirms}</span>
      </div>
    </article>
  );
}
