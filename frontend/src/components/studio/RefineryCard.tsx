// A refinery hit by strikes: where it is, how big, and every strike with its sources and what the
// satellites saw on those days. Opens on the whole screen too. The same card on the globe and on
// the map of Ukraine.

import { useState } from 'react';
import { whenText } from '../../data/hints';
import { ownerText, refineryColor, regionText, strikesNewestFirst, type Refinery, type Refineries, type Strike } from '../../data/refineries';
import { CAMPAIGN_WEAPONS, loadWeapons } from '../../data/warEvents';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import { EventFull, FullButton } from './EventFull';
import { Icon } from './Icon';
import { WeaponList } from './WeaponList';
import { RefineryFire } from './RefineryFire';

export function RefineryCard({ refinery, data, onClose, onSmoke }: { refinery: Refinery; data: Refineries; onClose: () => void; onSmoke?: (strike: Strike) => void }) {
  const { lang } = useI18n();
  const studio = useStudio();
  const t = studio.refinery;
  const weapons = useLoaded(loadWeapons);
  const [full, setFull] = useState(false);
  // The strike whose fire is open, by date.
  const [fireOf, setFireOf] = useState<string | null>(null);
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 1 });
  const list = strikesNewestFirst(refinery);
  const checked = list.filter((s) => s.seen !== undefined);
  const seenCount = checked.filter((s) => s.seen).length;

  const ua = refinery.country === 'UA';
  const kind = ua ? t.kindUa : t.kind;
  const about = refinery.about?.[lang] ?? refinery.about?.en;
  const aboutInEnglish = lang === 'uk' && !refinery.about?.uk && !!refinery.about?.en;
  const satellite = (s: Strike) => {
    if (s.seen === undefined) return s.month ? null : refinery.approx ? t.approxNoSat : t.notChecked(whenText({ from: data.firmsUntil }, lang));
    if (!s.seen) return t.notSeen;
    return t.seen(s.seen.pixels, nf.format(s.seen.mw), whenText({ from: s.seen.date }, lang));
  };

  const body = (
    <>
      <dl className="hint-card__meta">
        <div>
          <dt>{t.where}</dt>
          <dd>
            {regionText(refinery, lang)}
            {refinery.approx && <small className="refinery__approx"> · {t.approx}</small>}
          </dd>
        </div>
        <div>
          <dt>{t.operator}</dt>
          <dd>{ownerText(refinery, lang)}</dd>
        </div>
        {refinery.capacityMtpa !== null && (
          <div>
            <dt>{t.capacity}</dt>
            <dd>{t.mtpa(nf.format(refinery.capacityMtpa))}</dd>
          </div>
        )}
      </dl>
      {about && (
        <p>
          {about}
          {aboutInEnglish && <small className="refinery__lang"> ({t.inEnglish})</small>}
        </p>
      )}
      {list.length > 0 ? <p className="note">{t.summary(list.length, checked.length, seenCount)}</p> : <p className="note">{t.noDated}</p>}
      <ol className="refinery__strikes">
        {list.map((s) => (
          <li key={s.date}>
            <strong>{whenText({ from: s.date }, lang)}</strong>
            {s.text && (s.text[lang] ?? s.text.uk ?? s.text.en) && (
              <span className="refinery__what">
                {s.text[lang] ?? s.text.uk ?? s.text.en}
                {lang === 'uk' && !s.text.uk && <small className="refinery__lang"> ({t.inEnglish})</small>}
              </span>
            )}
            {satellite(s) && <span className={`refinery__sat${s.seen ? ' refinery__sat--seen' : ''}`}>{satellite(s)}</span>}
            {!s.month && !refinery.approx && (
              <button type="button" className="chip-btn ref-fire__open" aria-expanded={fireOf === s.date} onClick={() => setFireOf((d) => (d === s.date ? null : s.date))}>
                {fireOf === s.date ? t.fireHide : s.seen ? t.fireShow : t.viewShow}
              </button>
            )}
            {!s.month && !refinery.approx && fireOf === s.date && <RefineryFire strike={s} lat={refinery.lat} lon={refinery.lon} onSmoke={onSmoke && s.fire?.length ? () => onSmoke(s) : undefined} />}
            {s.sources.length > 0 && (
              <span className="refinery__src">
                {s.sources.map((src, i) => (
                  <span key={src.url}>
                    {i > 0 && ', '}
                    <a href={src.url} target="_blank" rel="noreferrer" title={src.title}>
                      {src.work || new URL(src.url).hostname}
                    </a>
                  </span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ol>
      {!ua && (
        <div>
        <h3>{studio.weapon.ours}</h3>
        <p className="note">{studio.weapon.oursNote}</p>
        {weapons && <WeaponList ids={CAMPAIGN_WEAPONS} data={weapons} />}
        </div>
      )}
      <p className="legend__src">
        {ua ? t.methodUa : t.method}{' '}
        {!ua && (
          <>
            <a href={data.url} target="_blank" rel="noreferrer">
              Wikipedia
            </a>
            {' · '}
          </>
        )}
        <a href={(lang === 'uk' && refinery.wikiUk) || refinery.wiki} target="_blank" rel="noreferrer">
          {t.article}
        </a>
      </p>
    </>
  );

  return (
    <section className="hint-card refinery-card" role="dialog" aria-labelledby={`ref-${refinery.id}`}>
      <header className="hint-card__head">
        <span className="kind-badge" style={{ ['--hint' as string]: refineryColor(refinery), width: 34, height: 34 }} aria-hidden="true">
          <Icon name="refinery" size={18} />
        </span>
        <div>
          <p className="refinery__kicker">{kind}</p>
          <h2 className="hint-card__title" id={`ref-${refinery.id}`}>
            {refinery.name[lang]}
          </h2>
        </div>
        <FullButton onClick={() => setFull(true)} />
        <button type="button" className="icon-btn icon-btn--bare" aria-label={t.close} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      {full && (
        <EventFull kicker={kind} title={refinery.name[lang]} onBack={() => setFull(false)}>
          {body}
        </EventFull>
      )}
      <div className="hint-card__body">{body}</div>
    </section>
  );
}
