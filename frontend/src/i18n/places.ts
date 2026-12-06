// Words for cities: the city card, the Cities layer and the comparison of two places.

import type { MetricId } from '../data/placeStats';
import { popText } from '../components/globe/cities';
import { useI18n } from './I18n';

type Row = { label: string; unit: string; help: string };

/** 1 число, 2 числа, 5 чисел. */
const numbersUk = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'число' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'числа' : 'чисел');

const uk = {
  layer: 'Міста',
  layerNote: 'Великі міста світу (від 100 тис. людей) і міста України. Що ближче наблизите, то більше міст. Клацніть місто — відкриється картка, і його можна порівняти з іншим.',
  card: {
    kind: 'Місто',
    capital: 'Столиця',
    pop: 'Населення',
    area: 'Площа міста',
    density: 'Людей на 1 км²',
    now: 'Тут зараз',
    air: (aqi: number, km: number) => `Повітря: AQI ${aqi} (станція за ${km} км)`,
    rad: (v: string, km: number) => `Радіація: ${v} мкЗв/год (станція за ${km} км)`,
    fires: (n: number) => (n ? `Пожеж за 48 год у 30 км: ${n}` : 'Пожеж за 48 год у 30 км немає'),
    compareA: 'Порівняти: місце A',
    compareB: 'Порівняти: місце B',
    compareHint: 'Оберіть два міста — і в аналізі з’явиться таблиця «Місця поруч»: люди, промисловість, зелень, пожежі й повітря зараз, клімат. Як місто змінюється з роками, показує вкладка «Результат».',
    weather: 'Погода тут',
    myCity: 'Зробити моїм містом',
    close: 'Закрити',
    sourceGhsl: (name: string) =>
      `Міський центр «${name}» за GHSL (Єврокомісія): люди — модельна оцінка на 2025 рік, площа — суцільна територія з клітинок 1 км², де живе щонайменше 1500 людей на км². Густота — люди ÷ ця площа.`,
    sourceNe: (prewar: boolean) => `Natural Earth: оцінка населення агломерації (рік не вказано${prewar ? ', до повномасштабної війни' : ''}) і площа забудови. У GHSL цього міста немає.`,
  },
  compare: {
    tab: 'Місця поруч',
    title: (n: number) => `Поруч: ${n} ${numbersUk(n)} про місце`,
    intro:
      'Це знімки й кліматичні норми, а не тренди: як місце змінюється з роками, показує вкладка «Результат». Кожне число — з відкритого джерела; під ним написано, де його виміряно: у колі навколо міста (радіус у заголовку), у центральній точці, на найближчій станції чи в межах міста.',
    onlyPoints: 'Ця таблиця — для міст і точок на мапі. Для країн і великих областей порівнюйте одну змінну за раз на вкладці «Результат»: там рахується вся країна чи область.',
    notPointB: (name: string, country: boolean) =>
      `B — ${country ? 'країна' : 'область'} «${name}», тож у цій таблиці її немає: таблиця — для міст і точок. ${country ? 'Країни' : 'Області'} порівнюйте по одній змінній на вкладці «Результат».`,
    pickB: 'Додайте друге місто (B), щоб порівняти.',
    colours: 'Зеленим і червоним позначено, де краще чи гірше для людей, лише коли різниця більша за 10% і за точність числа. Знімки «зараз» (пожежі, повітря, радіація) не позначаємо: за годину все може змінитися.',
    loading: 'рахую…',
    someFailed: 'Деякі джерела зараз не відповіли — їхні рядки позначено.',
    retry: 'Спробувати ще',
    none: 'немає даних',
    more: 'більше',
    better: 'краще',
    worse: 'гірше',
    groups: { people: 'Люди', industry: 'Промисловість', nature: 'Природа', now: 'Зараз', climate: 'Клімат' },
    rows: {
      pop: {
        label: 'Населення',
        unit: 'осіб',
        help: 'Люди міського центру, у якому лежить місце: GHS Urban Centre Database 2025 (Єврокомісія), модельна оцінка на 2025 рік. Natural Earth — лише коли в GHSL цього міста немає (рік у джерелі не вказано).',
      },
      area: { label: 'Площа міста', unit: 'км²', help: 'Площа того самого міського центру GHSL: суцільна територія з клітинок 1 км², де живе щонайменше 1500 людей на км². Якщо в GHSL цього міста немає — площа забудови Natural Earth.' },
      density: { label: 'Густота населення', unit: 'осіб/км²', help: 'Люди ÷ площа того самого міського центру (GHSL), тож три рядки узгоджені. Поза містом — середнє в колі до 25 км за NASA SEDAC GPWv4 (2020).' },
      industry: {
        label: 'Промзони',
        unit: 'на 100 км²',
        help: 'Ділянки промислової забудови (landuse=industrial), позначені волонтерами OpenStreetMap, на 100 км² кола: кола міст різного розміру, тож голі лічби порівнювати не можна. Залежить і від того, наскільки детально місто нанесено на мапу.',
      },
      works: { label: 'Заводи й фабрики', unit: 'на 100 км²', help: 'Підприємства, позначені в OpenStreetMap як завод (man_made=works), на 100 км² кола.' },
      green: { label: 'Зелень', unit: '% площі', help: 'Частка кола, де рослинність густа (NDVI ≥ 0,5) у липні, NASA MODIS.' },
      ndvi: { label: 'Індекс рослинності', unit: 'NDVI', help: 'Середній NDVI у липні в колі: 0 — бетон і вода, 0,8 — густий ліс. NASA MODIS.' },
      heat: { label: 'Нагрів поверхні влітку', unit: '°C', help: 'Температура самої поверхні (дахів, асфальту, полів) удень у липні, середнє в колі, NASA MODIS. Чим більше бетону й менше зелені, тим вища.' },
      fires: { label: 'Пожежі поруч', unit: 'осередків', help: 'Пожежі за останні 48 годин у радіусі 30 км, NASA FIRMS. Це знімок моменту, тож кращим чи гіршим не позначаємо.' },
      aqi: { label: 'Якість повітря', unit: 'AQI', help: 'Індекс найближчої станції в межах 25 км зараз: до 50 — чисте, понад 150 — брудне. Це знімок моменту, тож кращим чи гіршим не позначаємо.' },
      rad: { label: 'Радіаційний фон', unit: 'мкЗв/год', help: 'Найближча станція в межах 30 км, останній вимір. Кращим чи гіршим не позначаємо.' },
      temp: { label: 'Середня температура року', unit: '°C', help: 'NASA POWER, середнє за 2001–2025 роки в центральній точці (одна клітинка моделі MERRA-2, близько 50 км).' },
      rain: { label: 'Опади за рік', unit: 'мм', help: 'NASA POWER, середнє за 2001–2025 роки в центральній точці (одна клітинка моделі MERRA-2, близько 50 км).' },
      elev: { label: 'Висота над морем', unit: 'м', help: 'Open-Meteo, модель рельєфу Copernicus, у центральній точці.' },
    } satisfies Record<MetricId, Row>,
    sources: 'Джерела: GHSL (Єврокомісія), Natural Earth, NASA SEDAC, MODIS і POWER, OpenStreetMap (Overpass), NASA FIRMS, станції повітря й радіації, Open-Meteo.',
    radius: (km: number) => `радіус ${km} км`,
  },
};

type PlacesText = typeof uk;

const en: PlacesText = {
  layer: 'Cities',
  layerNote: 'Big cities of the world (100 000 people and more) and the cities of Ukraine. The closer you zoom, the more cities. Click a city to open its card and compare it with another.',
  card: {
    kind: 'City',
    capital: 'Capital',
    pop: 'Population',
    area: 'City area',
    density: 'People per km²',
    now: 'Here now',
    air: (aqi: number, km: number) => `Air: AQI ${aqi} (station ${km} km away)`,
    rad: (v: string, km: number) => `Radiation: ${v} µSv/h (station ${km} km away)`,
    fires: (n: number) => (n ? `Fires in 48 h within 30 km: ${n}` : 'No fires in 48 h within 30 km'),
    compareA: 'Compare: place A',
    compareB: 'Compare: place B',
    compareHint: 'Pick two cities and the analysis shows them in "Places side by side": people, industry, green, fires and air now, climate. How a city changes over the years is on the Result tab.',
    weather: 'Weather here',
    myCity: 'Make it my city',
    close: 'Close',
    sourceGhsl: (name: string) =>
      `Urban centre "${name}" from GHSL (European Commission): people are a model estimate for 2025, the area is the contiguous land of 1 km² cells with at least 1,500 people per km². Density is people ÷ that area.`,
    sourceNe: (prewar: boolean) => `Natural Earth: estimate for the urban area (year not given${prewar ? ', before the full-scale war' : ''}) and its built-up area. GHSL does not hold this city.`,
  },
  compare: {
    tab: 'Places side by side',
    title: (n: number) => `Side by side: ${n} numbers about the place`,
    intro:
      'These are snapshots and climate normals, not trends: how a place changes over the years is on the Result tab. Every number comes from an open source; under it, where it was measured: in the circle around the city (radius in the header), at the centre point, at the nearest station, or over the city.',
    onlyPoints: 'This table is for cities and points on the map. For countries and large areas, compare one variable at a time on the Result tab: it uses the whole country or area.',
    notPointB: (name: string, country: boolean) =>
      `B, ${name}, is a ${country ? 'country' : 'large area'} and is not in this table: it is for cities and points. Compare ${country ? 'countries' : 'areas'} one variable at a time on the Result tab.`,
    pickB: 'Add a second city (B) to compare.',
    colours: 'Green and red mark better or worse for people only where the difference is over 10% and over the precision shown. Snapshots of "now" (fires, air, radiation) are never marked: an hour later it may turn round.',
    loading: 'working…',
    someFailed: 'Some sources did not answer just now; their rows are marked.',
    retry: 'Try again',
    none: 'no data',
    more: 'more',
    better: 'better',
    worse: 'worse',
    groups: { people: 'People', industry: 'Industry', nature: 'Nature', now: 'Now', climate: 'Climate' },
    rows: {
      pop: {
        label: 'Population',
        unit: 'people',
        help: 'People of the urban centre the place lies in: GHS Urban Centre Database 2025 (European Commission), a model estimate for 2025. Natural Earth only when GHSL does not hold the city (the source gives no year).',
      },
      area: { label: 'City area', unit: 'km²', help: 'Area of the same GHSL urban centre: the contiguous land of 1 km² cells with at least 1,500 people per km². When GHSL does not hold the city, the Natural Earth built-up area.' },
      density: { label: 'Population density', unit: 'people/km²', help: 'People ÷ area of the same urban centre (GHSL), so the three rows agree. Outside a city, the mean over a circle of up to 25 km from NASA SEDAC GPWv4 (2020).' },
      industry: {
        label: 'Industrial areas',
        unit: 'per 100 km²',
        help: 'Industrial land (landuse=industrial) mapped by OpenStreetMap volunteers, per 100 km² of the circle: the cities\' circles differ in size, so bare counts would not compare. It also depends on how fully the city is mapped.',
      },
      works: { label: 'Factories and plants', unit: 'per 100 km²', help: 'Works mapped in OpenStreetMap (man_made=works), per 100 km² of the circle.' },
      green: { label: 'Green', unit: '% of area', help: 'Share of the circle with dense plants (NDVI ≥ 0.5) in July, NASA MODIS.' },
      ndvi: { label: 'Vegetation index', unit: 'NDVI', help: 'Mean NDVI in July over the circle: 0 is concrete and water, 0.8 dense forest. NASA MODIS.' },
      heat: { label: 'Summer surface heat', unit: '°C', help: 'Temperature of the surface itself (roofs, asphalt, fields) by day in July, mean over the circle, NASA MODIS. More concrete and less green make it higher.' },
      fires: { label: 'Fires nearby', unit: 'hotspots', help: 'Fires of the last 48 hours within 30 km, NASA FIRMS. A snapshot of the moment, so never marked better or worse.' },
      aqi: { label: 'Air quality', unit: 'AQI', help: 'Index of the nearest station within 25 km now: up to 50 clean, over 150 unhealthy. A snapshot of the moment, so never marked better or worse.' },
      rad: { label: 'Background radiation', unit: 'µSv/h', help: 'The nearest station within 30 km, its latest reading. Never marked better or worse.' },
      temp: { label: 'Mean yearly temperature', unit: '°C', help: 'NASA POWER, the 2001–2025 mean at the centre point (one MERRA-2 model cell, about 50 km).' },
      rain: { label: 'Rain and snow a year', unit: 'mm', help: 'NASA POWER, the 2001–2025 mean at the centre point (one MERRA-2 model cell, about 50 km).' },
      elev: { label: 'Height above sea level', unit: 'm', help: 'Open-Meteo, Copernicus elevation model, at the centre point.' },
    },
    sources: 'Sources: GHSL (European Commission), Natural Earth, NASA SEDAC, MODIS and POWER, OpenStreetMap (Overpass), NASA FIRMS, air and radiation stations, Open-Meteo.',
    radius: (km: number) => `radius ${km} km`,
  },
};

export function usePlacesText(): PlacesText {
  return useI18n().lang === 'uk' ? uk : en;
}

/** A population in short words: 1,4 млн / 1.4 m, 320 тис. / 320 k. */
export const popShort = (pop: number, lang: 'uk' | 'en') => popText(pop, lang) || String(pop);
