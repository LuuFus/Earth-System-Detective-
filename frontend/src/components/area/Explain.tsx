// What one number of the area report means: the panel that a stat card's "What is this?" button opens.
// Everything comes from the facts the page has already read, so opening a panel asks no source for
// anything new. A missing fact is said to be missing (or still loading), never guessed.

import type { ReactNode } from 'react';
import type { AreaFacts } from '../../data/area';
import { fireRisk, solarVerdict } from '../../data/areaVerdict';
import { photoPage, photoUrl } from '../../data/photos';
import { KYIV_CLIMATE, type ClimateYear } from '../../data/seasons';
import { soilPhotos } from '../../data/soilPhotos';
import { useAreaText, wrbName } from '../../i18n/area';
import { SOIL_TRAITS, useExplainText } from '../../i18n/areaExplain';
import { useI18n } from '../../i18n/I18n';
import { HeightPicture } from './HeightPicture';

export type StatId = 'height' | 'rain' | 'temp' | 'humus' | 'soilType' | 'fires' | 'village' | 'water' | 'green' | 'sun';

/** The soil type from ISRIC: still asked for, not answered, or named. */
export type SoilTypeAnswer = { status: 'wait' | 'none' | 'down' | 'ok'; name: string | null; probability: number; others: [string, number][] };

type N = (n: number, digits?: number) => string;

/** A yearly mean from the seasons: each season's (day + night) / 2, averaged, so only "≈"; NaN when a season is unknown. */
const yearMean = (c: ClimateYear) => {
  const seasons = Object.values(c.seasons);
  return seasons.reduce((sum, s) => sum + (s.day + s.night) / 2, 0) / seasons.length;
};
/**
 * Kyiv's, from ERA5 2021–2025. It is compared only with the area's mean made the same way from the same
 * data: the card's NASA POWER mean for 2001–2025 is another model and other years, 1–2 °C apart.
 */
const KYIV_MEAN = yearMean(KYIV_CLIMATE);

/** What an ordinary flat uses in a year, kWh: a rough figure of ours, not from a source (the panel says so). */
const FLAT_KWH = 2000;

type Stop = { at: number; label: string };

/**
 * A bar from `min` to `max` with labelled marks (alternately above and below it, so neighbours do not
 * collide) and a dot at `value`: none when the value is unknown, held at the end when beyond the bar.
 */
export function ScaleBar({ value, min, max, stops }: { value: number; min: number; max: number; stops: Stop[] }) {
  const share = (x: number) => Math.min(Math.max((x - min) / (max - min), 0), 1);
  const at = (x: number) => ({ left: `${share(x) * 100}%` });
  const edge = (x: number) => (share(x) < 0.1 ? ' area-scale__stop--start' : share(x) > 0.9 ? ' area-scale__stop--end' : '');
  return (
    <div className="area-scale">
      <ol className="area-scale__stops">
        {stops.map((s, i) => (
          <li key={s.at} className={`area-scale__stop area-scale__stop--${i % 2 ? 'below' : 'above'}${edge(s.at)}`} style={at(s.at)}>
            {s.label}
          </li>
        ))}
      </ol>
      <div className="area-scale__track" aria-hidden="true">
        {stops.map((s) => (
          <i key={s.at} className="area-scale__tick" style={at(s.at)} />
        ))}
        {Number.isFinite(value) && <b className="area-scale__dot" style={at(value)} />}
      </div>
    </div>
  );
}

/**
 * `seasons`: the area's own ERA5 seasons that the climate section reads (undefined while they load,
 * null when they could not be read), for comparing the temperature with Kyiv's like with like.
 * `noRiverKm`: set when no river was found near the area, how far from its edges was searched.
 */
export function Explain({ id, facts, wrb, nf, seasons, noRiverKm = null }: { id: StatId; facts: Partial<AreaFacts>; wrb: SoilTypeAnswer; nf: N; seasons?: ClimateYear | null; noRiverKm?: string | null }) {
  const x = useExplainText();
  const t = useAreaText();
  const { lang } = useI18n();
  // A part still loading, or one whose source had nothing.
  const gap = (part: keyof AreaFacts) => (facts[part] === undefined ? <p className="note area-wait">{t.loading}</p> : <p className="note">{t.noData}</p>);
  const scale = (value: number, max: number, stops: Stop[]) => (
    <>
      <ScaleBar value={value} min={0} max={max} stops={stops} />
      <p className="note">{x.dot}</p>
    </>
  );
  const c = facts.climate;

  const panel = (title: string, body: ReactNode) => (
    <>
      <h3 className="area-explain__title">{title}</h3>
      {body}
    </>
  );

  switch (id) {
    case 'height': {
      const r = facts.relief;
      return panel(
        x.height.title,
        <>
          <p>{x.height.text}</p>
          {r ? <HeightPicture min={r.min} max={r.max} river={facts.heights?.river ?? null} riverPending={facts.heights === undefined} noRiverKm={noRiverKm} /> : gap('relief')}
        </>,
      );
    }
    case 'rain':
      return panel(
        x.rain.title,
        c && Number.isFinite(c.rain) ? (
          <>
            <p>{x.rain.text(nf(c.rain))}</p>
            {scale(c.rain, 1500, x.rain.stops)}
          </>
        ) : (
          gap('climate')
        ),
      );
    case 'temp': {
      const here = seasons ? yearMean(seasons) : NaN;
      return panel(
        x.temp.title,
        <>
          {c && Number.isFinite(c.temp) ? <p>{x.temp.text(nf(c.temp, 1))}</p> : gap('climate')}
          {seasons === undefined ? (
            <p className="note area-wait">{x.temp.vsWait}</p>
          ) : Number.isFinite(here) ? (
            <>
              <p>{x.temp.vsKyiv(nf(here, 1), nf(KYIV_MEAN, 1), here - KYIV_MEAN, nf)}</p>
              <p className="note">{x.temp.note}</p>
            </>
          ) : (
            <p className="note">{x.temp.vsNone}</p>
          )}
        </>,
      );
    }
    case 'humus': {
      const s = facts.soil;
      return panel(
        x.humus.title,
        s && Number.isFinite(s.soc) ? (
          <>
            <p>{x.humus.text(nf(s.soc))}</p>
            {scale(s.soc, 40, x.humus.stops)}
          </>
        ) : (
          gap('soil')
        ),
      );
    }
    case 'soilType':
      return panel(wrb.name ? `${x.soil.title}: ${t.soilTypeValue(wrbName(wrb.name, lang), nf(wrb.probability), wrb.probability < 50)}` : x.soil.title, <SoilBody wrb={wrb} nf={nf} />);
    case 'fires': {
      const fire = fireRisk(facts as AreaFacts);
      // Heat on most days is a flare or a plant: then the usual scale of fires does not apply.
      const flare = fire.why.find((w) => w.k === 'fireStatic' || w.k === 'fireWeekly');
      return panel(
        x.fires.title,
        <>
          {facts.fires ? (
            <>
              <p>{x.fires.text(nf(fire.perYear))}</p>
              <p>{flare ? t.why(flare, nf) : x.fires.scale}</p>
              <p className="note">{t.fireNote}</p>
            </>
          ) : (
            gap('fires')
          )}
          <a href="#area-fire">{x.fires.link}</a>
        </>,
      );
    }
    case 'village': {
      const place = facts.osm?.places[0];
      const km = place ? nf(place.km, place.km < 10 ? 1 : 0) : '';
      return panel(
        x.village.title,
        <>
          {!facts.osm ? gap('osm') : place ? <p>{place.inside ? x.village.inside(place.name, km) : x.village.text(place.name, km)}</p> : <p className="note">{t.noPlaces}</p>}
          <a href="#area-map">{x.village.link}</a>
        </>,
      );
    }
    case 'water': {
      const w = facts.water;
      // As on the card; a share too small to show as 0.1% is not called 0%.
      const pct = (v: number) => (v > 0 && v < 0.0005 ? `<${nf(0.1, 1)}%` : `${nf(v * 100, v < 0.1 ? 1 : 0)}%`);
      return panel(
        x.water.title,
        <>
          {w ? (
            <>
              <p>{x.water.text(pct(w.permanent + w.sometimes + w.seldom))}</p>
              {/* The two blues of the map's flood zone, with the share of the area in each. */}
              <ul className="area-explain__legend">
                <li>
                  <i className="area-map__swatch area-map__swatch--always" aria-hidden="true" />
                  {t.mapZone.always}: {x.water.share(pct(w.permanent))}
                </li>
                <li>
                  <i className="area-map__swatch area-map__swatch--sometimes" aria-hidden="true" />
                  {t.mapZone.sometimes}: {x.water.share(pct(w.sometimes + w.seldom))}
                </li>
                <li className="note">{t.mapZone.source}</li>
              </ul>
              <p className="note">{x.water.always}</p>
            </>
          ) : (
            gap('water')
          )}
          <a href="#area-map">{x.water.link}</a>
        </>,
      );
    }
    case 'green': {
      const g = facts.green;
      return panel(
        x.green.title,
        g && Number.isFinite(g.ndvi) ? (
          <>
            <p>{x.green.text(nf(g.ndvi, 2))}</p>
            {scale(g.ndvi, 1, x.green.stops)}
          </>
        ) : (
          gap('green')
        ),
      );
    }
    case 'sun': {
      const kwh = solarVerdict(facts as AreaFacts).kwhPerKw;
      return panel(
        x.sun.title,
        c && Number.isFinite(kwh) ? (
          <>
            <p>{x.sun.text(nf(c.sun, 1))}</p>
            <p>{x.sun.panels(nf(kwh), nf((kwh / FLAT_KWH) * 100))}</p>
          </>
        ) : (
          gap('climate')
        ),
      );
    }
  }
}

/** The soil type: its photo with the credit, what it is good and bad for, and where it is found. */
function SoilBody({ wrb, nf }: { wrb: SoilTypeAnswer; nf: N }) {
  const x = useExplainText().soil;
  const t = useAreaText();
  const { lang } = useI18n();
  if (wrb.status === 'wait') return <p className="note area-wait">{t.soilTypeWait}</p>;
  if (wrb.status === 'down') return <p className="note">{t.soilTypeDown}</p>;
  if (!wrb.name) return <p className="note">{t.soilTypeNone}</p>;
  const traits = SOIL_TRAITS[wrb.name];
  if (!traits) return <p>{x.unknown(wrb.name)}</p>;
  const photo = soilPhotos[wrb.name];
  const list = (items: typeof traits.plus, sign: 'plus' | 'minus') => (
    <ul className="area-why">
      {items.map((item) => (
        <li key={item.en} className={`area-why__item area-why__item--${sign}`}>
          {item[lang]}
        </li>
      ))}
    </ul>
  );
  return (
    <div className={`area-explain__soil${photo ? '' : ' area-explain__soil--text'}`}>
      {photo && (
        <figure className="area-explain__photo">
          <a href={photoPage(photo)} target="_blank" rel="noreferrer">
            <img src={photoUrl(photo, 240)} alt={photo.caption[lang]} loading="lazy" decoding="async" />
          </a>
          <figcaption>
            {photo.caption[lang]}
            <small>
              {x.photo}: {photo.author}, {photo.license}, Wikimedia Commons
            </small>
          </figcaption>
        </figure>
      )}
      <div className="area-explain__traits">
        <h4>{x.plus}</h4>
        {list(traits.plus, 'plus')}
        <h4>{x.minus}</h4>
        {list(traits.minus, 'minus')}
        <h4>{x.where}</h4>
        <p>{traits.where[lang]}</p>
        {wrb.others.length > 0 && <p>{t.soilTypeNext(wrb.others.map(([n, p]) => `${wrbName(n, lang)} ${nf(p)}%`).join(', '))}</p>}
        {photo && <p className="note">{x.photoNote}</p>}
        <p className="note">{x.model}</p>
      </div>
    </div>
  );
}
