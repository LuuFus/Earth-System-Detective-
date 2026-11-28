// A Russian strike or a crime of the occupation: the photo, when and where, the dead and injured,
// how many missiles and drones, what it was done with (each weapon with its 3D model), a short
// account and the Wikipedia article with its sources. Opens on the whole screen too. The same card
// on the globe, on the map of Ukraine and in the occupation timeline.

import { useState } from 'react';
import { loadCities, nearestCity } from '../../data/cities';
import { whenText } from '../../data/hints';
import { loadWarDetail, loadWeapons, WAR_KINDS, warTitle, type WarEvent } from '../../data/warEvents';
import { PhotoSlider, TargetMap } from './EventMedia';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import { EventFull, FullButton } from './EventFull';
import { Icon, type IconName } from './Icon';
import { WeaponList } from './WeaponList';

export function WarKindBadge({ event, size = 34 }: { event: WarEvent; size?: number }) {
  const k = WAR_KINDS[event.kind];
  return (
    <span className="kind-badge" style={{ ['--hint' as string]: k.color, width: size, height: size }} aria-hidden="true">
      <Icon name={k.icon as IconName} size={Math.round(size * 0.52)} />
    </span>
  );
}

export function WarEventCard({ event, onClose }: { event: WarEvent; onClose: () => void }) {
  const { lang } = useI18n();
  const s = useStudio();
  const t = s.war;
  const [full, setFull] = useState(false);
  const weapons = useLoaded(loadWeapons, event.weapons.length > 0);
  // The long account: fetched with the card, so the full page opens at once.
  const detail = useLoaded(() => loadWarDetail(event.id), true, event.id);
  const cities = useLoaded(loadCities);
  const nf = new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB');
  const when = whenText({ from: event.date }, lang);
  const title = warTitle(event, lang, (d) => t.wave(whenText({ from: d }, lang)));
  const near = cities && !event.wide ? nearestCity(cities, event.lat, event.lon, 40) : null;
  const where = event.wide ? t.acrossUkraine : near ? (near.km < 8 ? near.city[lang] : lang === 'uk' ? `${near.city.uk} (за ${Math.round(near.km)} км)` : `${near.city.en} (${Math.round(near.km)} km away)`) : event.place;
  const num = (n: number, min?: boolean) => (min ? t.atLeast(nf.format(n)) : nf.format(n));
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
          <dd className="war__dead">{num(event.deaths, event.deathsMin)}</dd>
        </div>
      )}
      {event.injured !== undefined && (
        <div>
          <dt>{t.injured}</dt>
          <dd>{num(event.injured, event.injuredMin)}</dd>
        </div>
      )}
      {(event.missiles || event.drones) && (
        <div>
          <dt>{t.launched}</dt>
          <dd>{[event.missiles && `${t.missiles}: ${nf.format(event.missiles)}`, event.drones && `${t.drones}: ${nf.format(event.drones)}`].filter(Boolean).join(' · ')}</dd>
        </div>
      )}
    </dl>
  );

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
      <TargetMap title={event.route ? t.routeTitle : t.mapTitle} main={event} targets={detail?.targets ?? []} wide={event.wide} route={event.route} launches={detail?.launches} />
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
      {text && (
        <div>
          <p>{text}</p>
          {english && t.english && <p className="note">{t.english}</p>}
          {lang === 'uk' && event.translated && <p className="note">{t.translated}</p>}
        </div>
      )}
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
