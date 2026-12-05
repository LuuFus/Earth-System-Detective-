import { useEffect, useRef, useState } from 'react';
import { loadAllRefineries } from '../data/refineries';
import { useLoaded } from '../hooks/useLoaded';
import { useLiveText } from '../i18n/live';
import { Icon } from './studio/Icon';

type Item = { name: string; what: { uk: string; en: string }; url: string };

const GROUPS: { id: 'nasa' | 'weather' | 'ukraine' | 'maps'; items: Item[] }[] = [
  {
    id: 'nasa',
    items: [
      {
        name: 'NASA GIBS / Worldview',
        what: {
          uk: 'Знімки й карти шарів: Blue Marble, Landsat, MODIS (Terra, Aqua), VIIRS, модель MERRA-2, OMI (Aura), AIRS (Aqua), AMSR2 (GCOM-W1), GPM IMERG, GHRSST MUR, SEDAC GPW, рельєф ASTER',
          en: 'Imagery and layer maps: Blue Marble, Landsat, MODIS (Terra, Aqua), VIIRS, the MERRA-2 model, OMI (Aura), AIRS (Aqua), AMSR2 (GCOM-W1), GPM IMERG, GHRSST MUR, SEDAC GPW, ASTER relief',
        },
        url: 'https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api',
      },
      { name: 'NASA Black Marble', what: { uk: 'Вогні міст на нічній стороні глобуса', en: 'City lights on the night side of the globe' }, url: 'https://blackmarble.gsfc.nasa.gov/' },
      { name: 'VIIRS Day/Night Band (Suomi NPP)', what: { uk: 'Шар «Нічні вогні»: знімок однієї ночі', en: 'The Night lights layer: one night’s image' }, url: 'https://www.earthdata.nasa.gov/data/instruments/viirs' },
      { name: 'NASA FIRMS', what: { uk: 'Пожежі й теплові аномалії, зараз і в архівах', en: 'Fires and thermal anomalies, now and archived' }, url: 'https://www.earthdata.nasa.gov/data/tools/firms' },
      { name: 'NASA GISS GISTEMP v4', what: { uk: 'Аномалії температури з 1880 року', en: 'Temperature anomalies since 1880' }, url: 'https://data.giss.nasa.gov/gistemp/' },
      { name: 'NASA POWER', what: { uk: 'Температура, опади, вологість, вітер у точці', en: 'Temperature, rain, humidity and wind at a point' }, url: 'https://power.larc.nasa.gov/' },
      { name: 'NASA Ozone Watch', what: { uk: 'Озонова діра', en: 'The ozone hole' }, url: 'https://ozonewatch.gsfc.nasa.gov/' },
      { name: 'NASA Image and Video Library', what: { uk: 'Відео на головній', en: 'Video on the home page' }, url: 'https://images.nasa.gov/' },
    ],
  },
  {
    id: 'weather',
    items: [
      { name: 'NOAA NCEP GFS', what: { uk: 'Прогноз вітру, температури, опадів і хмар (через NOMADS)', en: 'Forecast of wind, temperature, precipitation and cloud (via NOMADS)' }, url: 'https://www.nco.ncep.noaa.gov/pmb/products/gfs/' },
      { name: 'RainViewer', what: { uk: 'Радар опадів', en: 'Precipitation radar' }, url: 'https://www.rainviewer.com/api.html' },
      { name: 'Open-Meteo', what: { uk: 'Прогноз у точці й для «Мого міста»; пошук міст (GeoNames)', en: 'Forecast at a point and for My city; town search (GeoNames)' }, url: 'https://open-meteo.com/' },
      { name: 'NOAA Storm Prediction Center', what: { uk: 'Ймовірність торнадо (США)', en: 'Tornado probability (US)' }, url: 'https://www.spc.noaa.gov/' },
    ],
  },
  {
    id: 'ukraine',
    items: [
      { name: 'DeepState', what: { uk: 'Карта фронту та її історія', en: 'Front-line map and its history' }, url: 'https://deepstatemap.live/' },
      {
        name: 'Sentinel-2 cloudless (EOX)',
        what: {
          uk: 'Безхмарні знімки нафтопереробних заводів із супутника, 10 м (s2cloudless 2023, CC BY-NC-SA 4.0; містить змінені дані Copernicus Sentinel)',
          en: 'Cloud-free pictures of the refineries from space, 10 m (s2cloudless 2023, CC BY-NC-SA 4.0; contains modified Copernicus Sentinel data)',
        },
        url: 'https://s2maps.eu',
      },
      {
        name: 'World Bank: Global Economic Prospects; Bank of Russia; FRED (U.S. EIA)',
        what: {
          uk: 'Економіка Росії: прогноз ВВП, курс рубля й ключова ставка, ціна нафти Brent',
          en: 'Russia’s economy: the GDP forecast, the rouble and the key rate, the Brent oil price',
        },
        url: 'https://www.worldbank.org/en/publication/global-economic-prospects',
      },
      {
        name: 'Massive Missile Attacks on Ukraine (Петро Іванюк, Kaggle)',
        what: {
          uk: 'Звіти Повітряних сил ЗСУ про кожну атаку: скільки ракет і дронів запущено й збито, звідки, скільки влучань (CC BY-NC-SA 4.0)',
          en: 'Ukrainian Air Force reports of every attack: missiles and drones launched and shot down, where from, how many hits (CC BY-NC-SA 4.0)',
        },
        url: 'https://www.kaggle.com/datasets/piterfm/massive-missile-attacks-on-ukraine',
      },
      { name: 'SaveEcoBot', what: { uk: 'Якість повітря й радіаційний фон зі станцій в Україні', en: 'Air quality and background radiation from stations in Ukraine' }, url: 'https://www.saveecobot.com/' },
      { name: 'Sensor.Community', what: { uk: 'Відкриті громадські датчики пилу й лічильники радіації по всьому світу (ODbL)', en: 'Open citizen dust sensors and radiation counters worldwide (ODbL)' }, url: 'https://sensor.community/' },
      { name: 'BfS ODL-Info', what: { uk: 'Радіаційний фон на ~1700 станціях Німеччини (dl-de/by-2-0)', en: 'Background radiation at ~1700 stations in Germany (dl-de/by-2-0)' }, url: 'https://odlinfo.bfs.de/' },
      { name: 'STUK (Finnish Meteorological Institute open data)', what: { uk: 'Радіаційний фон на станціях Фінляндії (CC BY 4.0)', en: 'Background radiation at stations in Finland (CC BY 4.0)' }, url: 'https://en.ilmatieteenlaitos.fi/open-data' },
      { name: 'Safecast', what: { uk: 'Волонтерські лічильники радіації: Японія, США та інші країни (CC0)', en: "Volunteers' radiation counters: Japan, the US and other countries (CC0)" }, url: 'https://safecast.org/' },
      { name: 'ERA5 (Copernicus, через Open-Meteo)', what: { uk: 'Вітер минулих днів для сцен «Дим і вітер»', en: 'Wind of past days for the Smoke and wind scenes' }, url: 'https://open-meteo.com/en/docs/historical-weather-api' },
      { name: 'OpenStreetMap (Overpass API)', what: { uk: 'Промзони й заводи для порівняння міст', en: 'Industrial areas and factories for comparing cities' }, url: 'https://overpass-api.de/' },
      { name: 'World Air Quality Index (WAQI)', what: { uk: 'Якість повітря з офіційних станцій світу, щогодини', en: 'Air quality from official stations worldwide, hourly' }, url: 'https://waqi.info/' },
      { name: 'Copernicus CAMS (Open-Meteo)', what: { uk: 'Модель якості повітря: прогноз на 3 дні, шари AQI, PM2.5 і пилу (CC BY 4.0)', en: 'Air quality model: 3-day forecast, AQI, PM2.5 and dust layers (CC BY 4.0)' }, url: 'https://open-meteo.com/en/docs/air-quality-api' },
      { name: 'Мінрозвитку України', what: { uk: 'Перелік окупованих громад (наказ № 376)', en: 'List of occupied communities (Order No. 376)' }, url: 'https://zakon.rada.gov.ua/laws/show/z0380-25' },
      { name: 'NASA Earth Observatory', what: { uk: 'Знімки Landsat Каховського водосховища до і після', en: 'Landsat images of the Kakhovka reservoir before and after' }, url: 'https://science.nasa.gov/earth/earth-observatory/canals-in-ukraine-are-drying-up-151622/' },
      { name: 'CEOBS', what: { uk: 'Аналіз шкоди довкіллю: Каховка, Азовсталь', en: 'Environmental damage analysis: Kakhovka, Azovstal' }, url: 'https://ceobs.org/' },
      { name: 'UNEP', what: { uk: 'Оцінка наслідків руйнування Каховської греблі', en: 'Assessment of the Kakhovka dam breach' }, url: 'https://www.unep.org/resources/report/rapid-environmental-assessment-kakhovka-dam-breach-ukraine-2023' },
      { name: 'МАГАТЕ (через World Nuclear Association)', what: { uk: 'Чорнобиль і Запорізька АЕС', en: 'Chornobyl and the Zaporizhzhia plant' }, url: 'https://world-nuclear.org/information-library/country-profiles/countries-t-z/ukraine-russia-war-and-nuclear-energy' },
      { name: 'Держекоінспекція, Держлісагентство, ДСНС', what: { uk: 'Збитки довкіллю, ліси, заміновані території', en: 'Environmental damage, forests, mined land' }, url: 'https://me.gov.ua/' },
      { name: 'Initiative on GHG Accounting of War', what: { uk: 'Викиди парникових газів через війну', en: 'Greenhouse gas emissions caused by the war' }, url: 'https://en.ecoaction.org.ua/' },
    ],
  },
  {
    id: 'maps',
    items: [
      { name: 'OpenStreetMap', what: { uk: 'Основа 2D-карти, © учасники OpenStreetMap (ODbL)', en: 'Base of the 2D map, © OpenStreetMap contributors (ODbL)' }, url: 'https://www.openstreetmap.org/copyright' },
      { name: 'Natural Earth', what: { uk: 'Кордони, столиці, моря, річки й міста з населенням', en: 'Borders, capitals, seas, rivers and cities with their population' }, url: 'https://www.naturalearthdata.com/' },
      { name: 'Wikimedia Commons', what: { uk: 'Фото подій і розділу про війну (автори й ліцензії — біля кожного фото)', en: 'Photos of events and of the war section (authors and licences by each photo)' }, url: 'https://commons.wikimedia.org/' },
      { name: 'YouTube', what: { uk: 'Відео МАГАТЕ, ЄБРР, EPRS, AP, UATV (вантажаться лише після натискання, без cookie)', en: 'Videos by the IAEA, EBRD, EPRS, AP, UATV (load only when played, without cookies)' }, url: 'https://www.youtube.com/' },
      { name: 'ISRIC SoilGrids 2.0', what: { uk: 'Ґрунти світу для дослідження ділянки: гумус, кислотність, склад, азот (CC BY 4.0) і тип ґрунту', en: 'The world’s soils for the area report: humus, acidity, texture, nitrogen (CC BY 4.0) and the soil type' }, url: 'https://soilgrids.org' },
      { name: 'JRC Global Surface Water', what: { uk: 'Де бувала вода з 1984 по 2021 рік (30 м): повені й заплави в дослідженні ділянки', en: 'Where water was seen from 1984 to 2021 (30 m): floods and floodplains in the area report' }, url: 'https://global-surface-water.appspot.com/' },
      { name: 'Copernicus DEM (через Open-Meteo)', what: { uk: 'Висоти ділянки, схили, висота над річками й картинка висоти', en: 'Heights of the area, slopes, the height over rivers and the height picture' }, url: 'https://open-meteo.com/en/docs/elevation-api' },
      { name: 'Esri World Imagery', what: { uk: 'Детальні знімки ділянки при сильному наближенні (Esri, Maxar, Earthstar Geographics)', en: 'Detailed pictures of the area close up (Esri, Maxar, Earthstar Geographics)' }, url: 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9' },
      { name: 'Overpass API, Photon', what: { uk: 'Села, річки, дамби, дороги й заповідники з OpenStreetMap для дослідження ділянки', en: 'Villages, rivers, dams, roads and reserves from OpenStreetMap for the area report' }, url: 'https://overpass-api.de/' },
      { name: 'EFFIS (Copernicus)', what: { uk: 'Вигорілі площі з датами, площею й типом землі для пожеж ділянки', en: 'Burnt areas with dates, size and land cover for the area’s fires' }, url: 'https://forest-fire.emergency.copernicus.eu/' },
      { name: 'Open-Meteo Historical (ERA5)', what: { uk: 'Щоденна погода 2021–2025 для чотирьох пір року ділянки й порівнянь', en: 'Daily weather 2021–2025 for the area’s four seasons and comparisons' }, url: 'https://open-meteo.com/en/docs/historical-weather-api' },
      { name: 'AWS Terrain Tiles', what: { uk: 'Плитки рельєфу для повзунка «вода +N м» на знімку ділянки', en: 'Terrain tiles for the "water +N m" slider on the area picture' }, url: 'https://registry.opendata.aws/terrain-tiles/' },
      { name: 'OSRM, Valhalla', what: { uk: 'Дорога й час до найближчого населеного пункту', en: 'The road and time to the nearest settlement' }, url: 'https://project-osrm.org/' },
      { name: 'ISRIC профілі ґрунтів (Wikimedia Commons)', what: { uk: 'Фото ґрунтових профілів у розділі «Що це?»', en: 'Soil profile photos in the “What is this?” panels' }, url: 'https://www.isric.org/' },
      { name: 'Google Gemini + Google Search', what: { uk: 'Відповіді на запитання про ділянку — лише з вашим ключем, на основі даних звіту. Для новин про пожежі Gemini шукає в Google з вашим ключем; відповідь — підсумок ШІ, перевірте за посиланнями', en: 'Answers to questions about an area — only with your own key, from the report’s data. For fire news Gemini searches Google with your key; the answer is an AI summary — check it against the links' }, url: 'https://ai.google.dev/' },
      { name: 'OpenStreetMap Nominatim', what: { uk: 'Назви районів і міст за координатами', en: 'District and town names from coordinates' }, url: 'https://nominatim.org/' },
      { name: 'IANA tz database', what: { uk: 'Часові пояси для місцевого часу під курсором', en: 'Time zones for the local time under the pointer' }, url: 'https://www.iana.org/time-zones' },
    ],
  },
];

/** A "Sources" button and the dialog it opens: every data source, and who made the site. */
export function SourcesButton({ lang }: { lang: 'uk' | 'en' }) {
  const t = useLiveText().sources;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  // The outlets whose photos the refinery cards show (with their permission), listed by name.
  const refineries = useLoaded(loadAllRefineries, open);
  const credits = [...(refineries?.ru.photoCredits ?? []), ...(refineries?.ua?.photoCredits ?? [])]
    .filter((c, i, all) => all.findIndex((x) => x.work === c.work) === i)
    .sort((a, b) => a.work.localeCompare(b.work));
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <>
      <button type="button" className="pill-btn" onClick={() => setOpen(true)}>
        <Icon name="sources" size={18} />
        <span>{t.open}</span>
      </button>
      <dialog
        ref={ref}
        className="sources"
        aria-labelledby="sources-title"
        onClose={() => setOpen(false)}
        onClick={(e) => {
          if (e.target === e.currentTarget) setOpen(false);
        }}
      >
        <div className="sources__inner">
          <header className="sources__head">
            <h2 id="sources-title">{t.title}</h2>
            <button type="button" className="icon-btn icon-btn--bare" aria-label="×" onClick={() => setOpen(false)}>
              <Icon name="close" size={18} />
            </button>
          </header>
          <p className="note">{t.intro}</p>
          <p className="sources__made">
            <span className="sources__mark" aria-hidden="true">
              ✳
            </span>
            {t.made}
          </p>
          {GROUPS.map((g) => (
            <section key={g.id} className="sources__group">
              <h3>{t.groups[g.id]}</h3>
              <ul>
                {g.items.map((i) => (
                  <li key={i.name}>
                    <a href={i.url} target="_blank" rel="noreferrer">
                      {i.name} ↗
                    </a>
                    <span>{i.what[lang]}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {credits.length > 0 && (
            <section className="sources__group">
              <h3>{t.groups.press}</h3>
              <p className="note">{t.pressNote}</p>
              <ul>
                {credits.map((c) => (
                  <li key={c.work}>
                    <a href={c.url} target="_blank" rel="noreferrer">
                      {c.work} ↗
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="note">{t.disclaimer}</p>
        </div>
      </dialog>
    </>
  );
}
