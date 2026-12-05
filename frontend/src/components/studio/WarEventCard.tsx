// A Russian strike or a crime of the occupation: the photo, when and where, the dead and injured,
// how many missiles and drones, what it was done with (each weapon with its 3D model), a short
// account and the Wikipedia article with its sources. Opens on the whole screen too. The same card
// on the globe, on the map of Ukraine and in the occupation timeline.

import { useState } from 'react';
import { loadCities, nearestCity } from '../../data/cities';
import { whenText } from '../../data/hints';
import { loadWarDetail, loadWeapons, WAR_KINDS, warTitle, type AirForceReport, type WarEvent, type Weapons } from '../../data/warEvents';
import { GlyphBadge } from '../glyphs';
import { PhotoSlider, TargetMap } from './EventMedia';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import { EventFull, FullButton } from './EventFull';
import { Icon } from './Icon';
import { WeaponList } from './WeaponList';
import { Resizer } from '../ui/Resizer';

export function WarKindBadge({ event, size = 34 }: { event: WarEvent; size?: number }) {
  const k = WAR_KINDS[event.kind];
  return <GlyphBadge name={k.icon} color={k.color} size={size} />;
}

/** "2026-06-01 18:00" → "1 черв., 18:00"; a day alone → "16 груд. 2022". */
function reportTime(s: string, lang: 'uk' | 'en', withYear: boolean): string {
  const [d, t] = s.split(' ');
  const [y, m, day] = d.split('-').map(Number);
  const date = new Date(y, m - 1, day, ...(t ? t.split(':').map(Number) : [12, 0]));
  return new Intl.DateTimeFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), ...(t ? { hour: '2-digit', minute: '2-digit' } : {}) }).format(date);
}

/**
 * What the Air Force reported for the attack: each model launched and shot down, the totals of
 * drones and missiles, the places hit, and the reports themselves.
 */
function AirForceBlock({ af, weapons, compact }: { af: AirForceReport; weapons: Weapons | null; compact?: boolean }) {
  const { lang } = useI18n();
  const t = useStudio().war.af;
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB');
  const name = (line: AirForceReport['lines'][number]) =>
    [...line.w.map((id) => weapons?.weapons.find((w) => w.id === id)?.name[lang] ?? id), ...(line.names ?? []).map((n) => n[lang])].join(' + ') || line.model;
  const sameDay = af.from.slice(0, 10) === af.to.slice(0, 10);
  const when = t.window(reportTime(af.from, lang, sameDay || af.from.length <= 10), reportTime(af.to, lang, true));
  const lost = af.drones[2] + af.missiles[2];
  const Heading = compact ? 'h3' : 'h2';
  return (
    <section className="af">
      <Heading>{t.title}</Heading>
      <p className="af__when">{when}</p>
      <table className="af__table">
        <thead>
          <tr>
            <th scope="col">{t.model}</th>
            <th scope="col">{t.launched}</th>
            <th scope="col">{t.down}</th>
          </tr>
        </thead>
        <tbody>
          {af.lines.map((l) => (
            <tr key={l.model}>
              <th scope="row">{name(l)}</th>
              <td>{nf.format(l.launched)}</td>
              <td>{nf.format(l.destroyed)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {af.drones[0] > 0 && (
            <tr>
              <th scope="row">{t.drones}</th>
              <td>{nf.format(af.drones[0])}</td>
              <td>{nf.format(af.drones[1])}</td>
            </tr>
          )}
          {af.missiles[0] > 0 && (
            <tr>
              <th scope="row">{t.missiles}</th>
              <td>{nf.format(af.missiles[0])}</td>
              <td>{nf.format(af.missiles[1])}</td>
            </tr>
          )}
        </tfoot>
      </table>
      {(lost > 0 || af.hits) && (
        <p className="af__hits">
          {[lost > 0 && t.lost(nf.format(lost)), af.hits && t.hits(af.hits), af.debris && t.debris(af.debris)].filter(Boolean).join('; ')}
        </p>
      )}
      <p className="legend__src">
        {af.sources.map((url, i) => (
          <span key={url}>
            {i > 0 && ' · '}
            <a href={url} target="_blank" rel="noreferrer">
              {af.sources.length > 1 ? `${t.report(1)} ${i + 1}` : t.report(1)}
            </a>
          </span>
        ))}
        {af.sources.length > 0 && ' · '}
        {t.note}
      </p>
    </section>
  );
}

/** What the account says the attack did to the power grid, with the regions it names. */
function EnergyBlock({ energy, compact }: { energy: NonNullable<WarEvent['energy']>; compact?: boolean }) {
  const { lang } = useI18n();
  const t = useStudio().war.energy;
  const lines = energy[lang] ?? energy.en ?? energy.uk ?? [];
  if (!lines.length) return null;
  const Heading = compact ? 'h3' : 'h2';
  return (
    <section className="energy">
      <Heading>
        <Icon name="bulb" size={16} /> {t.title}
      </Heading>
      <ul className="energy__list">
        {lines.slice(0, compact ? 2 : 4).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {energy.regions && energy.regions.length > 0 && (
        <p className="energy__regions" aria-label={t.regions}>
          {energy.regions.map((r) => (
            <span key={r.en} className="chip">
              {r[lang]}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

export function WarEventCard({ event, onClose }: { event: WarEvent; onClose: () => void }) {
  const { lang } = useI18n();
  const s = useStudio();
  const t = s.war;
  const [full, setFull] = useState(false);
  const weapons = useLoaded(loadWeapons, event.weapons.length > 0 || !!event.af);
  // The long account: fetched with the card, so the full page opens at once.
  const detail = useLoaded(() => loadWarDetail(event.id), true, event.id);
  // A strike's own map in the card: where it hit and where it came from.
  const flights = !!detail && (event.kind === 'mass' || (event.kind === 'strike' && !!detail.launches?.length));
  const cities = useLoaded(loadCities);
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB');
  const when = whenText({ from: event.date }, lang);
  const title = warTitle(event, lang, (d) => t.wave(whenText({ from: d }, lang)));
  const near = cities && !event.wide ? nearestCity(cities, event.lat, event.lon, 40) : null;
  const where = event.wide ? (event.mainPlace ? t.hardest(event.mainPlace[lang]) : t.acrossUkraine) : near ? (near.km < 8 ? near.city[lang] : lang === 'uk' ? `${near.city.uk} (за ${Math.round(near.km)} км)` : `${near.city.en} (${Math.round(near.km)} km away)`) : event.place;
  const num = (n: number, min?: boolean, max?: number) => (max ? `${nf.format(n)}–${nf.format(max)}` : min ? t.atLeast(nf.format(n)) : nf.format(n));
  const counted = event.deaths !== undefined || event.injured !== undefined;
  const text = event.text[lang] ?? event.text.en;
  const english = lang === 'uk' && !event.text.uk && !!event.text.en;
  const article = (lang === 'uk' && event.wiki.uk) || event.wiki.en;

  const photo = event.photo && (
    <figure className="hint-card__photo">
      <img src={event.photo.src} alt="" loading="lazy" />
      <figcaption>
        <a href={event.photo.page} target="_blank" rel="noreferrer">
          {t.photo(event.photo.author, event.photo.license)}
        </a>
      </figcaption>
    </figure>
  );

  // In the page's language; a Ukrainian translation is marked as one, and English shows only when
  // nothing else exists.
  const story = detail ? (lang === 'uk' ? (detail.sections.uk.length ? detail.sections.uk : detail.sections.en) : detail.sections.en.length ? detail.sections.en : detail.sections.uk) : [];
  const storyNote =
    detail && lang === 'uk' ? (detail.sections.uk.length ? (detail.translated ? t.translated : null) : t.englishOnly) : lang === 'en' && event.ukOnly ? t.ukrainianOnly : null;
  const photos = detail?.photos.length ? detail.photos : event.photo ? [event.photo] : [];

  const meta = (
    <dl className="hint-card__meta">
      <div>
        <dt>{t.when}</dt>
        <dd>
          <time dateTime={event.date}>{when}</time>
        </dd>
      </div>
      <div>
        <dt>{t.where}</dt>
        <dd>{where}</dd>
      </div>
      {event.deaths !== undefined && (
        <div>
          <dt>{t.dead}</dt>
          <dd className="war__dead">{num(event.deaths, event.deathsMin, event.deathsMax)}</dd>
        </div>
      )}
      {event.injured !== undefined && (
        <div>
          <dt>{t.injured}</dt>
          <dd>{num(event.injured, event.injuredMin, event.injuredMax)}</dd>
        </div>
      )}
      {(event.missiles || event.drones) && (
        <div>
          <dt>{t.launched}</dt>
          <dd>{[event.missiles && `${t.missiles}: ${nf.format(event.missiles)}`, event.drones && `${t.drones}: ${nf.format(event.drones)}`].filter(Boolean).join(' · ')}</dd>
        </div>
      )}
      {event.af && (event.af.drones[1] > 0 || event.af.missiles[1] > 0) && (
        <div>
          <dt>{t.af.down}</dt>
          <dd>{[event.af.missiles[1] > 0 && `${t.missiles}: ${nf.format(event.af.missiles[1])}`, event.af.drones[1] > 0 && `${t.drones}: ${nf.format(event.af.drones[1])}`].filter(Boolean).join(' · ')}</dd>
        </div>
      )}
    </dl>
  );
  const tollNote = counted && <p className="note war__toll-note">{event.tollNote ? `${event.tollNote[lang]} ${t.tollFrom}` : t.tollFrom}</p>;

  const links = (
    <p className="legend__src">
      <a href={article} target="_blank" rel="noreferrer">
        {t.article}
      </a>
      {lang === 'uk' && event.wiki.uk && (
        <>
          {' · '}
          <a href={event.wiki.en} target="_blank" rel="noreferrer">
            {t.articleEn}
          </a>
        </>
      )}
    </p>
  );

  const full_ = (
    <>
      <PhotoSlider photos={photos} />
      {meta}
      {tollNote}
      {story.length > 0 && (
        <section className="war-story">
          <h2>{t.story}</h2>
          {storyNote && <p className="note">{storyNote}</p>}
          {story.map((s, i) => (
            <div key={i}>
              {s.title && <h3>{s.title}</h3>}
              <p>{s.text}</p>
            </div>
          ))}
        </section>
      )}
      {!story.length && text && <p>{text}</p>}
      {event.af && <AirForceBlock af={event.af} weapons={weapons} />}
      {event.energy && <EnergyBlock energy={event.energy} />}
      <TargetMap title={event.route ? t.routeTitle : event.kind === 'crime' ? t.mapTitle : t.mapFlights} main={event} targets={detail?.targets ?? []} wide={event.wide} route={event.route} launches={detail?.launches} />
      <section>
        <h2>{t.weapons}</h2>
        {event.weapons.length === 0 && <p className="note">{t.noWeapons}</p>}
        {weapons && <WeaponList ids={event.weapons} data={weapons} />}
      </section>
      {(detail?.sources.length ?? 0) > 0 && (
        <section>
          <h2>{t.sources}</h2>
          <ul className="war__sources">
            {detail!.sources.map((src) => (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noreferrer">
                  {src.title || src.work || new URL(src.url).hostname}
                </a>
                {src.work && src.title && <span> · {src.work}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {links}
    </>
  );

  const body = (
    <>
      <button type="button" className="chip-btn war__more" onClick={() => setFull(true)}>
        <Icon name="expand" size={15} />
        {t.details}
      </button>
      {meta}
      {tollNote}
      {text && (
        <div>
          <p>{text}</p>
          {english && t.english && <p className="note">{t.english}</p>}
          {lang === 'uk' && event.translated && <p className="note">{t.translated}</p>}
        </div>
      )}
      {flights && <TargetMap compact title={t.mapFlights} main={event} targets={detail?.targets ?? []} wide={event.wide} route={event.route} launches={detail?.launches} />}
      {event.af && <AirForceBlock compact af={event.af} weapons={weapons} />}
      {event.energy && <EnergyBlock compact energy={event.energy} />}
      <div>
        <h3>{t.weapons}</h3>
        {event.weapons.length === 0 && <p className="note">{t.noWeapons}</p>}
        {weapons && <WeaponList ids={event.weapons} data={weapons} />}
      </div>
      {event.sources && event.sources.length > 0 && (
        <div>
          <h3>{t.sources}</h3>
          <ul className="war__sources">
            {event.sources.map((src) => (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noreferrer">
                  {src.title || src.work || new URL(src.url).hostname}
                </a>
                {src.work && src.title && <span> · {src.work}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {links}
    </>
  );

  return (
    <section className="hint-card war-card" role="dialog" aria-labelledby={`war-${event.id}`}>
      <Resizer name="card" edge="left" min={320} maxShare={0.55} label={s.flyout.resize} host=".studio, .weather-map" />
      {photo}
      <header className="hint-card__head">
        <WarKindBadge event={event} />
        <div>
          <p className="refinery__kicker">{t.kinds[event.kind]}</p>
          <h2 className="hint-card__title" id={`war-${event.id}`}>
            {title}
          </h2>
        </div>
        <FullButton onClick={() => setFull(true)} />
        <button type="button" className="icon-btn icon-btn--bare" aria-label={t.close} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      {full && (
        <EventFull kicker={`${t.kinds[event.kind]} · ${when}`} title={title} onBack={() => setFull(false)}>
          {full_}
        </EventFull>
      )}
      <div className="hint-card__body">{body}</div>
    </section>
  );
}
