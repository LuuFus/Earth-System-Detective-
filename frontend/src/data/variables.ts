// The variables a user can put on the globe. Every map is a NASA product (GISTEMP numbers or
// GIBS imagery); every number in the analysis comes from GISTEMP, NASA POWER or NASA Ozone Watch.

export type Text = { uk: string; en: string };

export type MatrixSet = '250m' | '500m' | '1km' | '2km';

/** A NASA GIBS map: drawn as tiles (WMTS) or, for vector-tile layers, as WMS images per tile. */
export type Imagery = {
  layer: string;
  matrixSet: MatrixSet;
  format: 'image/png' | 'image/jpeg';
  time: 'monthly' | 'daily';
  /** First and last dates the layer has, YYYY-MM-DD. */
  first: string;
  last: string;
  /** Month (1-12) and day used when the timeline moves year by year. */
  month: number;
  day?: number;
  via?: 'wmts' | 'wms' | 'mvt';
  /** Point detections (fires): drawn in one colour with a legend of our own. */
  points?: boolean;
  /**
   * Vector-tile point layers (`via: 'mvt'`): every satellite's layer of the day is drawn together,
   * each from the first day it has data. `layer` is the oldest, used for the thumbnail.
   */
  satellites?: { layer: string; first: string; last?: string; name: string; matrix?: '500m' | '1km' }[];
  /**
   * Daily swath imagery with black gaps between orbits: the gaps are filled from another
   * satellite's image of the same day, the first entry whose `first` date has been reached.
   */
  gapFill?: { layer: string; first: string; name: Text }[];
  /**
   * Coarse data (MERRA-2 0.5°, AIRS and OMI 1°): GIBS level with about one data cell a pixel. The
   * globe stretches that level smoothly instead of drawing the cells as big squares up close.
   */
  native?: number;
  /** Data only over land: the layer is cut along the coastline (Natural Earth). */
  landOnly?: boolean;
  /** Daily swaths with gaps between orbits and under clouds: filled from up to this many days before and after. */
  fillDays?: number;
  /** One picture with no dates (population, a reference map): no timeline. */
  static?: boolean;
  /** One picture a year (land cover): dated by the year alone. */
  yearly?: boolean;
  /** Months in which the map is almost empty (snow in summer): turning the layer on then shows `month` instead. */
  emptyMonths?: number[];
  /**
   * Months the product skips (YYYY-MM, checked against GIBS): a request for one of them shows the
   * nearest month that exists instead of an empty globe, and the date shown says which.
   */
  gaps?: string[];
};

/** Where the numbers for the chart come from. */
export type SeriesSource =
  | { kind: 'gistemp' }
  | { kind: 'power'; parameter: 'T2M' | 'PRECTOTCORR' | 'GWETROOT' | 'RH2M' | 'TS'; aggregate: 'mean' | 'total' | 'percent' }
  | { kind: 'ozonehole' }
  /**
   * A monthly grid built by backend (public/data/<file>.json + .bin), shown divided by `unit`.
   * `sum`: counts, added up over the cells and the months; `mean`: averaged over the area.
   */
  | {
      kind: 'grid';
      file: string;
      unit: number;
      combine: 'mean' | 'sum';
      coverage: Text;
      /**
       * Numbers for anywhere else: when a region lies outside the grid, both regions use this
       * NASA POWER parameter instead, so the comparison stays like for like.
       */
      fallback?: { source: { kind: 'power'; parameter: 'TS'; aggregate: 'mean' }; note: Text };
    };

export type Variable = {
  id: VariableId;
  group: 'temp' | 'water' | 'air' | 'land' | 'people';
  name: Text;
  definition: Text;
  unit: Text;
  /** Unit of the trend, per decade. */
  trendUnit: Text;
  source: Text;
  sourceUrl: string;
  imagery?: Imagery;
  series?: SeriesSource;
  /** First and last full years of the numeric series. */
  years?: [number, number];
  /** Numbers for this variable arrive with the Earthdata pipelines. */
  pendingNumbers?: boolean;
  /** Plain words for a rise and a fall, for the one-sentence answer above the chart. */
  change?: { up: Text; down: Text };
  /** What one yearly value means, in everyday words: "how much rain fell in the year". */
  plain?: Text;
  /** Words for "more" and "less" of it that go before "than": "warmer" and "colder". */
  more?: { up: Text; down: Text };
  /** Values have a true zero (counts, millimetres): a change in percent makes sense. */
  ratio?: boolean;
  /** Values can never be below `min` or above `max` (counts, shares). */
  bounds?: { min?: number; max?: number };
  /** Said above the analysis when the numbers do not depend on the place chosen. */
  seriesNote?: Text;
  /**
   * Values are departures from each place's own normal (GISTEMP: 1951-1980), not temperatures:
   * two places are compared by how far each moved from its own normal, never as "warmer than".
   */
  anomaly?: boolean;
  /** The step the stored values have (GISTEMP keeps 0.1 °C): a smaller difference is not measured. */
  step?: number;
  /**
   * The quantity has a known turning point, so a straight line through every year must not be
   * carried on ("+10 years" is not offered); the words say why.
   */
  noExtrapolate?: Text;
  /** The period the analysis opens with when this variable is picked (the years that tell its story). */
  defaultPeriod?: [number, number];
  /** Below this yearly mean the series is unreliable (desert rain): a caution, and no "+10 years". */
  dry?: { below: number; note: Text };
};

const WARMER = { up: { uk: 'тепліше', en: 'warmer' }, down: { uk: 'холодніше', en: 'colder' } };
const MORE = { up: { uk: 'більше', en: 'more' }, down: { uk: 'менше', en: 'less' } };
const WETTER = { up: { uk: 'вологіше', en: 'wetter' }, down: { uk: 'сухіше', en: 'drier' } };

export type VariableId =
  | 'gistemp'
  | 't2m'
  | 'precip'
  | 'soil'
  | 'humidity'
  | 'lst'
  | 'ndvi'
  | 'no2'
  | 'ozone'
  | 'nightlights'
  | 'fires'
  | 'truecolor'
  | 'sst'
  | 'snow'
  | 'seaice'
  | 'imerg'
  | 'vapor'
  | 'aerosol'
  | 'dust'
  | 'co'
  | 'wind10'
  | 'landcover'
  | 'population';

/** A day so many days before today (UTC), YYYY-MM-DD. */
export function daysAgo(days: number, now = Date.now()): string {
  return new Date(now - days * 86_400_000).toISOString().slice(0, 10);
}

const POWER_URL = 'https://power.larc.nasa.gov/';
const POWER_YEARS: [number, number] = [1981, 2025];

export const variables: Variable[] = [
  {
    id: 'gistemp',
    change: { up: { uk: 'стало тепліше', en: 'it got warmer' }, down: { uk: 'стало холодніше', en: 'it got colder' } },
    group: 'temp',
    name: { uk: 'Аномалія температури', en: 'Temperature anomaly' },
    definition: {
      uk: 'Наскільки рік був теплішим чи холоднішим за середнє 1951-1980 років. Поєднує метеостанції на суші й вимірювання температури моря. Плюс означає тепліше за норму.',
      en: 'How much warmer or colder a year was than the 1951-1980 average. Combines weather stations on land with sea surface measurements. Positive means warmer than normal.',
    },
    unit: { uk: '°C', en: '°C' },
    trendUnit: { uk: '°C за 10 років', en: '°C per decade' },
    plain: {
      uk: 'на скільки градусів рік був теплішим (плюс) чи холоднішим (мінус), ніж у середньому в 1951–1980 роках',
      en: 'how many degrees warmer (plus) or colder (minus) a year was than the 1951-1980 average',
    },
    more: WARMER,
    anomaly: true,
    // public/data/gistemp/meta.json: "scale": 0.1.
    step: 0.1,
    source: { uk: 'NASA GISS, GISTEMP v4', en: 'NASA GISS, GISTEMP v4' },
    sourceUrl: 'https://data.giss.nasa.gov/gistemp/',
    series: { kind: 'gistemp' },
    years: [1880, 2025],
  },
  {
    id: 't2m',
    change: { up: { uk: 'стало тепліше', en: 'it got warmer' }, down: { uk: 'стало холодніше', en: 'it got colder' } },
    group: 'temp',
    name: { uk: 'Температура повітря', en: 'Air temperature' },
    definition: {
      uk: 'Температура повітря на висоті 2 метри над землею, як на звичайному термометрі. Модель MERRA-2 відтворює її для всієї Землі із супутникових і наземних вимірювань.',
      en: 'Air temperature 2 metres above the ground, as an ordinary thermometer reads it. The MERRA-2 model rebuilds it for the whole Earth from satellite and ground measurements.',
    },
    unit: { uk: '°C', en: '°C' },
    trendUnit: { uk: '°C за 10 років', en: '°C per decade' },
    plain: { uk: 'середня температура повітря за рік (день і ніч, зима й літо разом)', en: 'the mean air temperature of the year (day and night, winter and summer together)' },
    more: WARMER,
    source: { uk: 'NASA POWER і GMAO MERRA-2', en: 'NASA POWER and GMAO MERRA-2' },
    sourceUrl: POWER_URL,
    imagery: {
      layer: 'MERRA2_2m_Air_Temperature_Monthly',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '1980-01-01',
      last: '2026-08-01',
      month: 7,
      native: 0,
    },
    series: { kind: 'power', parameter: 'T2M', aggregate: 'mean' },
    years: POWER_YEARS,
  },
  {
    id: 'precip',
    change: { up: { uk: 'опадів стало більше', en: 'precipitation rose' }, down: { uk: 'опадів стало менше', en: 'precipitation fell' } },
    group: 'water',
    name: { uk: 'Опади', en: 'Precipitation' },
    definition: {
      uk: 'Скільки води випало дощем і снігом. MERRA-2 уточнює модель за вимірюваннями опадів, тому ряд можна порівнювати рік до року. Карта показує, скільки в середньому випадало за добу в обраному місяці, а графік — суму за рік.',
      en: 'How much water fell as rain and snow. MERRA-2 corrects the model against measured rainfall, so years can be compared with each other. The map shows the mean per day in the chosen month, the chart the total for the year.',
    },
    unit: { uk: 'мм', en: 'mm' },
    trendUnit: { uk: 'мм за 10 років', en: 'mm per decade' },
    plain: { uk: 'скільки дощу й снігу випало за рік (1 мм — це 1 літр води на квадратний метр)', en: 'how much rain and snow fell in the year (1 mm is 1 litre of water on a square metre)' },
    more: MORE,
    ratio: true,
    bounds: { min: 0 },
    // Cairo, 1996-2025: NASA POWER jumps from about 28 mm a year (1996-2015) to about 151
    // (2016-2024); ERA5 at the same point gives 12 mm for 2016 and about 35 a year for 2016-2025.
    dry: {
      below: 150,
      note: {
        uk: 'Тут дуже сухо: у середньому менше 150 мм опадів на рік. Над пустелями ряд опадів MERRA-2 (NASA POWER) буває зі стрибками, яких немає в інших джерелах: у Каїрі з 2016 року він показує в кілька разів більше, ніж реаналіз ERA5. Тож «зміна» тут може бути стрибком у самих даних. Перш ніж робити висновок, порівняйте з іншим джерелом (ERA5, GPCP, метеостанції). Лінію на 10 років уперед тут не продовжуємо.',
        en: 'This place is very dry: less than 150 mm of rain and snow a year on average. Over deserts the MERRA-2 rain series (NASA POWER) can jump where other sources do not: at Cairo it shows several times more than the ERA5 reanalysis from 2016 on. So a "change" here may be a jump in the data itself. Compare with another source (ERA5, GPCP, weather stations) before drawing a conclusion. The line is not carried on 10 years ahead here.',
      },
    },
    source: { uk: 'NASA POWER і GMAO MERRA-2', en: 'NASA POWER and GMAO MERRA-2' },
    sourceUrl: POWER_URL,
    imagery: {
      layer: 'MERRA2_Precipitation_Bias_Corrected_Monthly',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '1980-01-01',
      last: '2026-08-01',
      month: 7,
      native: 0,
    },
    series: { kind: 'power', parameter: 'PRECTOTCORR', aggregate: 'total' },
    years: POWER_YEARS,
  },
  {
    id: 'soil',
    change: { up: { uk: 'ґрунт став вологішим', en: 'the soil got wetter' }, down: { uk: 'ґрунт став сухішим', en: 'the soil got drier' } },
    group: 'water',
    name: { uk: 'Волога ґрунту', en: 'Soil moisture' },
    definition: {
      uk: 'Наскільки вологий ґрунт у шарі, де ростуть корені рослин. Показує посухи краще, ніж самі опади. Карта й графік рахують по-різному: карта показує, яку частку об’єму ґрунту займає вода (навіть дуже мокрий ґрунт має лише близько 45%), а графік — наскільки ґрунт насичений водою (0% зовсім сухий, 100% повний води). Тому для того самого місця карта дає менше число, ніж графік.',
      en: 'How wet the soil is in the layer where plant roots grow. Shows droughts better than rainfall alone. The map and the chart count it differently: the map shows what share of the soil volume is water (even very wet soil holds only about 45%), the chart how saturated the soil is (0% bone dry, 100% full of water). So for the same place the map gives a smaller number than the chart.',
    },
    unit: { uk: '%', en: '%' },
    trendUnit: { uk: 'відсоткових пунктів за 10 років', en: 'percentage points per decade' },
    plain: { uk: 'наскільки вологий ґрунт під корінням рослин у середньому за рік: 0% — сухий, 100% — повний води', en: 'how wet the soil around plant roots is on average over the year: 0% dry, 100% full of water' },
    more: WETTER,
    bounds: { min: 0, max: 100 },
    source: { uk: 'NASA POWER і GMAO MERRA-2', en: 'NASA POWER and GMAO MERRA-2' },
    sourceUrl: POWER_URL,
    imagery: {
      layer: 'MERRA2_Soil_Water_Root_Zone_Monthly',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '1980-01-01',
      last: '2026-08-01',
      month: 7,
      native: 0,
      landOnly: true,
    },
    series: { kind: 'power', parameter: 'GWETROOT', aggregate: 'percent' },
    years: POWER_YEARS,
  },
  {
    id: 'humidity',
    change: { up: { uk: 'повітря стало вологішим', en: 'the air got more humid' }, down: { uk: 'повітря стало сухішим', en: 'the air got drier' } },
    group: 'water',
    name: { uk: 'Вологість повітря', en: 'Humidity' },
    definition: {
      uk: 'Відносна вологість біля землі: скільки водяної пари в повітрі порівняно з максимумом, який воно може втримати за цієї температури. Карта показує денні вимірювання супутника, а графік — середнє за всю добу, тож на карті число зазвичай трохи менше.',
      en: 'Relative humidity near the ground: how much water vapour the air holds compared with the most it could hold at that temperature. The map shows the satellite’s daytime measurements, the chart the mean over the whole day, so the map usually reads a little lower.',
    },
    unit: { uk: '%', en: '%' },
    trendUnit: { uk: 'відсоткових пунктів за 10 років', en: 'percentage points per decade' },
    plain: { uk: 'середня вологість повітря за рік: 100% — повітря більше не може втримати пари (туман)', en: 'the mean humidity of the year: 100% means the air can hold no more vapour (fog)' },
    more: WETTER,
    bounds: { min: 0, max: 100 },
    source: { uk: 'NASA POWER (числа), AIRS на Aqua (карта)', en: 'NASA POWER (numbers), AIRS on Aqua (map)' },
    sourceUrl: POWER_URL,
    imagery: {
      layer: 'AIRS_L3_Surface_Relative_Humidity_Monthly_Day',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '2002-09-01',
      last: '2026-09-01',
      month: 7,
      native: 0,
      gaps: ['2025-05', '2025-06'],
    },
    series: { kind: 'power', parameter: 'RH2M', aggregate: 'mean' },
    years: POWER_YEARS,
  },
  {
    id: 'lst',
    change: { up: { uk: 'поверхня стала гарячішою', en: 'the surface got hotter' }, down: { uk: 'поверхня стала холоднішою', en: 'the surface got cooler' } },
    group: 'temp',
    name: { uk: 'Температура поверхні суші', en: 'Land surface temperature' },
    definition: {
      uk: 'Наскільки нагріта сама поверхня (ґрунт, асфальт, листя) вдень, за вимірюваннями приладу MODIS із супутника Terra. Влітку вона буває значно гарячішою за повітря.',
      en: 'How hot the surface itself (soil, asphalt, leaves) is by day, measured by MODIS on the Terra satellite. In summer it is often much hotter than the air.',
    },
    unit: { uk: '°C', en: '°C' },
    trendUnit: { uk: '°C за 10 років', en: '°C per decade' },
    plain: { uk: 'наскільки нагріта земля (ґрунт, дахи, асфальт, листя) вдень, у середньому за рік', en: 'how hot the ground (soil, roofs, asphalt, leaves) gets by day, on average over the year' },
    more: WARMER,
    source: { uk: 'MODIS, супутник Terra', en: 'MODIS on Terra' },
    sourceUrl: 'https://lpdaac.usgs.gov/products/mod11c3v061/',
    imagery: {
      layer: 'MODIS_Terra_L3_Land_Surface_Temp_Monthly_Day',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '2000-03-01',
      last: '2026-10-01',
      month: 7,
    },
    series: {
      kind: 'grid',
      file: 'lst/ukraine',
      unit: 1,
      combine: 'mean',
      coverage: { uk: 'Числа поки є лише над Україною та сусідніми районами (44-53° пн. ш., 22-41° сх. д.), і місце має вміщатися туди цілком: для країни, що виходить за цю рамку, число описувало б лише її частину. Оберіть місце в Україні або змінну з NASA POWER (температура, опади, волога).', en: 'Numbers cover Ukraine and its neighbourhood only for now (44-53° N, 22-41° E), and the place has to fit inside whole: for a country reaching beyond it, the number would describe only part of it. Pick a place in Ukraine or a NASA POWER variable (temperature, rain, moisture).' },
      fallback: {
        source: { kind: 'power', parameter: 'TS', aggregate: 'mean' },
        note: {
          uk: 'Точні числа MODIS у нас є лише над Україною, тому тут обидва регіони пораховано однаково за температурою поверхні Землі з моделі MERRA-2 (NASA POWER). Це середнє за добу (день і ніч разом), тож вона нижча за денну температуру MODIS на карті.',
          en: 'We have exact MODIS numbers over Ukraine only, so here both regions are computed the same way from the Earth skin temperature of the MERRA-2 model (NASA POWER). It is a day-and-night mean, so it is lower than the daytime MODIS temperature on the map.',
        },
      },
    },
    years: [2001, 2025],
  },
  {
    id: 'ndvi',
    change: { up: { uk: 'рослинність стала густішою', en: 'vegetation got denser' }, down: { uk: 'рослинність стала рідшою', en: 'vegetation got sparser' } },
    group: 'land',
    name: { uk: 'Рослинність (NDVI)', en: 'Vegetation (NDVI)' },
    definition: {
      uk: 'Індекс зелені: здорові рослини відбивають багато ближнього інфрачервоного світла й поглинають червоне. Від 0 (пісок, сніг) до 1 (густий ліс).',
      en: 'A greenness index: healthy plants reflect a lot of near-infrared light and absorb red. From 0 (sand, snow) to 1 (dense forest).',
    },
    unit: { uk: 'NDVI', en: 'NDVI' },
    trendUnit: { uk: 'NDVI за 10 років', en: 'NDVI per decade' },
    plain: { uk: 'наскільки зелена земля в середньому за рік: близько 0 — голий ґрунт чи сніг, 0,5 і більше — густа зелень', en: 'how green the land is on average over the year: near 0 bare soil or snow, 0.5 and more dense greenery' },
    more: { up: { uk: 'зеленіше', en: 'greener' }, down: { uk: 'менш зелено', en: 'less green' } },
    bounds: { min: -1, max: 1 },
    source: { uk: 'MODIS, супутник Terra', en: 'MODIS on Terra' },
    sourceUrl: 'https://lpdaac.usgs.gov/products/mod13c2v061/',
    imagery: {
      layer: 'MODIS_Terra_L3_NDVI_Monthly',
      matrixSet: '1km',
      format: 'image/png',
      time: 'monthly',
      first: '2000-03-01',
      last: '2026-10-01',
      month: 7,
      gaps: ['2025-04'],
    },
    series: { kind: 'grid', file: 'ndvi/ukraine', unit: 1, combine: 'mean', coverage: { uk: 'Числа поки є лише над Україною та сусідніми районами (44-53° пн. ш., 22-41° сх. д.), і місце має вміщатися туди цілком: для країни, що виходить за цю рамку, число описувало б лише її частину. Оберіть місце в Україні або змінну з NASA POWER (температура, опади, волога).', en: 'Numbers cover Ukraine and its neighbourhood only for now (44-53° N, 22-41° E), and the place has to fit inside whole: for a country reaching beyond it, the number would describe only part of it. Pick a place in Ukraine or a NASA POWER variable (temperature, rain, moisture).' } },
    years: [2001, 2025],
  },
  {
    id: 'no2',
    change: { up: { uk: 'NO₂ у повітрі стало більше', en: 'NO₂ in the air rose' }, down: { uk: 'NO₂ у повітрі стало менше', en: 'NO₂ in the air fell' } },
    group: 'air',
    name: { uk: 'Діоксид азоту (NO₂)', en: 'Nitrogen dioxide (NO₂)' },
    definition: {
      uk: 'Газ, що утворюється, коли спалюють паливо: у двигунах авто, на електростанціях і заводах. Прилад OMI на супутнику Aura бачить його в нижній частині атмосфери.',
      en: 'A gas made when fuel burns in car engines, power plants and factories. OMI on the Aura satellite sees it in the lower atmosphere.',
    },
    unit: { uk: '10¹⁵ молекул/см²', en: '10¹⁵ molecules/cm²' },
    trendUnit: { uk: '10¹⁵ молекул/см² за 10 років', en: '10¹⁵ molecules/cm² per decade' },
    plain: { uk: 'скільки вихлопного газу NO₂ (від авто, ТЕС, заводів) у повітрі в середньому за рік; що більше, то брудніше повітря', en: 'how much NO₂ exhaust gas (from cars, power plants, factories) is in the air on average over the year; more means dirtier air' },
    more: MORE,
    ratio: true,
    bounds: { min: 0 },
    source: { uk: 'OMI, супутник Aura (OMNO2d)', en: 'OMI on Aura (OMNO2d)' },
    sourceUrl: 'https://disc.gsfc.nasa.gov/datasets/OMNO2d_003/summary',
    series: {
      kind: 'grid',
      file: 'no2/ukraine',
      unit: 1e15,
      combine: 'mean',
      coverage: { uk: 'Числа NO₂ поки є лише над Україною та сусідніми районами (44-53° пн. ш., 22-41° сх. д.), і місце має вміщатися туди цілком: для країни, що виходить за цю рамку, число описувало б лише її частину.', en: 'NO₂ numbers cover Ukraine and its neighbourhood only for now (44-53° N, 22-41° E), and the place has to fit inside whole: for a country reaching beyond it, the number would describe only part of it.' },
    },
    years: [2005, 2025],
    imagery: {
      layer: 'OMI_Nitrogen_Dioxide_Tropo_Column',
      matrixSet: '2km',
      format: 'image/png',
      time: 'daily',
      first: '2004-10-01',
      last: '2026-11-05',
      month: 7,
      day: 15,
      native: 1,
      fillDays: 3,
    },
  },
  {
    id: 'ozone',
    change: { up: { uk: 'озонова діра стала більшою', en: 'the ozone hole grew' }, down: { uk: 'озонова діра стала меншою', en: 'the ozone hole shrank' } },
    group: 'air',
    name: { uk: 'Озоновий шар', en: 'Ozone layer' },
    definition: {
      uk: 'Скільки озону над головою, у одиницях Добсона. Озон у стратосфері затримує ультрафіолет. Озонова діра над Антарктидою — область, де його менше 220 одиниць.',
      en: 'How much ozone is overhead, in Dobson units. Stratospheric ozone blocks ultraviolet light. The Antarctic ozone hole is where it falls below 220 units.',
    },
    unit: { uk: 'млн км²', en: 'million km²' },
    trendUnit: { uk: 'млн км² за 10 років', en: 'million km² per decade' },
    plain: { uk: 'площа озонової діри над Антарктидою у вересні–жовтні (для порівняння: Україна — 0,6 млн км²)', en: 'the area of the Antarctic ozone hole in September-October (for scale: Ukraine is 0.6 million km²)' },
    more: MORE,
    ratio: true,
    bounds: { min: 0 },
    seriesNote: {
      uk: 'Це числа про озонову діру над Антарктидою: вони однакові для будь-якого місця, яке ви оберете. Над Україною озонової діри немає.',
      en: 'These numbers are about the ozone hole over Antarctica: they are the same for any place you pick. There is no ozone hole over Ukraine.',
    },
    // The hole grew until about 2000 and has not grown since (this series, 2000-2025: −1.35 million
    // km² per decade, p = 0.11); WMO/UNEP Scientific Assessment of Ozone Depletion 2022, executive
    // summary (https://csl.noaa.gov/assessments/ozone/2022/executivesummary/): Antarctic ozone back
    // to 1980 values around 2066. So the analysis opens on the recovery years, and no line is carried on.
    defaultPeriod: [2000, 2025],
    noExtrapolate: {
      uk: 'Озонова діра росла приблизно до 2000 року, а відтоді більше не росте: озоноруйнівні речовини заборонив Монреальський протокол. За оцінкою ВМО і ЮНЕП 2022 року, над Антарктидою озоновий шар повернеться до рівня 1980 року приблизно в 2066 році. Пряма лінія через усі роки цього повороту не бачить, тож продовжувати її вперед не можна.',
      en: 'The ozone hole grew until about 2000 and has not grown since: the Montreal Protocol banned the substances that destroy ozone. The WMO/UNEP 2022 assessment expects the Antarctic ozone layer back at 1980 values around 2066. A straight line through all the years cannot see that turn, so it must not be carried on.',
    },
    source: { uk: 'NASA Ozone Watch (TOMS, OMI, OMPS)', en: 'NASA Ozone Watch (TOMS, OMI, OMPS)' },
    sourceUrl: 'https://ozonewatch.gsfc.nasa.gov/',
    imagery: {
      layer: 'OMI_Ozone_TOMS_Total_Column',
      matrixSet: '2km',
      format: 'image/png',
      time: 'daily',
      first: '2004-10-01',
      last: '2026-11-05',
      month: 10,
      day: 1,
      native: 0,
      fillDays: 3,
    },
    series: { kind: 'ozonehole' },
    years: [1979, 2025],
  },
  {
    id: 'nightlights',
    group: 'people',
    name: { uk: 'Нічні вогні', en: 'Night lights' },
    definition: {
      uk: 'Світло міст, доріг і заводів уночі на знімку однієї ночі з приладу VIIRS (нічний канал). Коли світла зникає, це часто означає знеструмлення або спустіння міст. Це звичайний знімок, а не виміряна яскравість: хмари, місячне світло й полярне сяйво теж змінюють картину, тож дві ночі варто порівнювати обережно.',
      en: 'Light from cities, roads and factories in one night’s image from the VIIRS night band. When the light disappears it often means power cuts or emptied towns. It is a plain image, not a measured brightness: clouds, moonlight and aurora change it too, so compare two nights with care.',
    },
    unit: { uk: 'яскравість знімка', en: 'image brightness' },
    trendUnit: { uk: 'за 10 років', en: 'per decade' },
    source: { uk: 'VIIRS Day/Night Band, супутник Suomi NPP (знімок за ніч)', en: 'VIIRS Day/Night Band on Suomi NPP (one night’s image)' },
    sourceUrl: 'https://www.earthdata.nasa.gov/data/instruments/viirs',
    imagery: {
      layer: 'VIIRS_SNPP_DayNightBand',
      matrixSet: '1km',
      format: 'image/png',
      time: 'daily',
      first: '2012-03-01',
      last: '2026-11-02',
      month: 11,
      day: 25,
    },
    pendingNumbers: true,
  },
  {
    id: 'fires',
    change: { up: { uk: 'пожеж стало більше', en: 'fires became more frequent' }, down: { uk: 'пожеж стало менше', en: 'fires became less frequent' } },
    group: 'land',
    name: { uk: 'Пожежі', en: 'Fires' },
    definition: {
      uk: 'Точки, де прилад VIIRS за добу зафіксував незвично гарячу поверхню: лісові, степові й польові пожежі, зокрема спричинені обстрілами, а також газові факели. Карта малює точки п’яти супутників, а числа на графіку рахують лише один (VIIRS на Suomi NPP), щоб роки можна було чесно порівнювати; тому на карті точок більше. У числах факели й заводи не враховано, а 2012 рік неповний: архів починається 20 січня.',
      en: 'Places where VIIRS detected an unusually hot surface in a day: forest, grass and field fires, including those started by shelling, and gas flares. The map draws the points of five satellites, while the chart counts one only (VIIRS on Suomi NPP) so years compare fairly; that is why the map shows more points. Flares and plants are left out of the numbers, and 2012 is incomplete: the archive starts on 20 January.',
    },
    unit: { uk: 'точок вогню', en: 'fire points' },
    trendUnit: { uk: 'точок вогню за 10 років', en: 'fire points per decade' },
    plain: {
      uk: 'скільки разів за рік супутник побачив вогонь (одна точка — ділянка 375×375 м, що горіла під час прольоту; велика пожежа дає багато точок)',
      en: 'how many times in the year the satellite saw fire (one point is a 375×375 m patch burning as it passed over; a big fire gives many points)',
    },
    more: MORE,
    ratio: true,
    bounds: { min: 0 },
    source: { uk: 'NASA FIRMS, VIIRS', en: 'NASA FIRMS, VIIRS' },
    sourceUrl: 'https://firms.modaps.eosdis.nasa.gov/',
    imagery: {
      layer: 'VIIRS_SNPP_Thermal_Anomalies_375m_All',
      matrixSet: '500m',
      format: 'image/png',
      time: 'daily',
      first: '2012-01-20',
      // Near real time: yesterday is complete.
      last: daysAgo(1),
      month: 8,
      day: 1,
      via: 'mvt',
      points: true,
      // VIIRS (375 m) on three satellites, and MODIS (1 km) on Terra and Aqua, whose morning and
      // night passes see fires VIIRS misses: together they are what the live 48-hour layer shows.
      // Suomi NPP has sent no fires since 2 November 2026 (GIBS has no tiles after it).
      satellites: [
        { layer: 'VIIRS_SNPP_Thermal_Anomalies_375m_All', first: '2012-01-20', last: '2026-11-02', name: 'Suomi NPP' },
        { layer: 'VIIRS_NOAA20_Thermal_Anomalies_375m_All', first: '2020-01-01', name: 'NOAA-20' },
        { layer: 'VIIRS_NOAA21_Thermal_Anomalies_375m_All', first: '2024-01-17', name: 'NOAA-21' },
        { layer: 'MODIS_Terra_Thermal_Anomalies_All', first: '2012-01-20', name: 'Terra (MODIS)', matrix: '1km' },
        { layer: 'MODIS_Aqua_Thermal_Anomalies_All', first: '2012-01-20', name: 'Aqua (MODIS)', matrix: '1km' },
      ],
    },
    series: { kind: 'grid', file: 'fires/ukraine', unit: 1, combine: 'sum', coverage: { uk: 'Пожежі пораховано лише в межах України (архів NASA FIRMS по країнах).', en: 'Fires are counted inside Ukraine only (NASA FIRMS country archive).' } },
    years: [2012, 2025],
  },
  {
    id: 'truecolor',
    group: 'land',
    name: { uk: 'Знімок у справжніх кольорах', en: 'True-colour image' },
    definition: {
      uk: 'Фото Землі з космосу таким, яким його побачила б людина: прилад MODIS знімає всю планету щодня.',
      en: 'A photo of Earth from space as a person would see it: MODIS images the whole planet every day.',
    },
    unit: { uk: '', en: '' },
    trendUnit: { uk: '', en: '' },
    source: { uk: 'MODIS, супутник Terra', en: 'MODIS on Terra' },
    sourceUrl: 'https://worldview.earthdata.nasa.gov/',
    imagery: {
      layer: 'MODIS_Terra_CorrectedReflectance_TrueColor',
      matrixSet: '250m',
      format: 'image/jpeg',
      time: 'daily',
      first: '2000-02-24',
      last: '2026-11-09',
      month: 8,
      day: 20,
      // Terra flies in the morning with fewer cumulus clouds; its orbit gaps near the equator are
      // filled from VIIRS (wide swath, no gaps) or, before 2016, from MODIS on Aqua.
      gapFill: [
        { layer: 'VIIRS_SNPP_CorrectedReflectance_TrueColor', first: '2016-01-01', name: { uk: 'VIIRS (Suomi NPP)', en: 'VIIRS (Suomi NPP)' } },
        { layer: 'MODIS_Aqua_CorrectedReflectance_TrueColor', first: '2002-07-04', name: { uk: 'MODIS (Aqua)', en: 'MODIS (Aqua)' } },
      ],
    },
  },
];


const MERRA2_URL = 'https://gmao.gsfc.nasa.gov/reanalysis/MERRA-2/';
const MONTHLY_MERRA = (layer: string): Imagery => ({ layer, matrixSet: '2km', format: 'image/png', time: 'monthly', first: '1980-01-01', last: '2026-08-01', month: 7, native: 0 });
const PER_DECADE = { uk: 'за 10 років', en: 'per decade' };

/** Map-only layers from NASA GIBS: each shows a picture of the Earth for the chosen date. */
const mapLayers: Variable[] = [
  {
    id: 'sst',
    group: 'temp',
    name: { uk: 'Температура моря', en: 'Sea surface temperature' },
    definition: {
      uk: 'Температура верхнього шару океану за щоденним аналізом MUR, що зводить вимірювання кількох супутників і буїв. Тепла вода живить урагани й шкодить коралам.',
      en: 'Temperature of the top of the ocean from the daily MUR analysis, which blends several satellites and buoys. Warm water feeds hurricanes and harms corals.',
    },
    unit: { uk: '°C', en: '°C' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA JPL, GHRSST MUR', en: 'NASA JPL, GHRSST MUR' },
    sourceUrl: 'https://podaac.jpl.nasa.gov/MEaSUREs-MUR',
    imagery: { layer: 'GHRSST_L4_MUR_Sea_Surface_Temperature', matrixSet: '1km', format: 'image/png', time: 'daily', first: '2002-06-01', last: '2026-11-18', month: 8, day: 15 },
  },
  {
    id: 'snow',
    group: 'water',
    name: { uk: 'Сніговий покрив', en: 'Snow cover' },
    definition: {
      uk: 'Яка частка землі була під снігом у середньому за місяць, за приладом MODIS на супутнику Terra. Показує, як змінюються зими: оберіть зимовий місяць, улітку снігу майже немає.',
      en: 'How much of the ground was under snow on average over the month, from MODIS on the Terra satellite. Shows how winters are changing: pick a winter month, there is almost no snow in summer.',
    },
    unit: { uk: '%', en: '%' },
    trendUnit: PER_DECADE,
    source: { uk: 'MODIS Terra, NSIDC', en: 'MODIS Terra, NSIDC' },
    sourceUrl: 'https://nsidc.org/data/mod10cm',
    imagery: {
      layer: 'MODIS_Terra_L3_Snow_Cover_Monthly_Average_Pct',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '2000-03-01',
      last: '2026-10-01',
      month: 1,
      gaps: ['2000-08', '2002-03', '2016-02', '2022-10'],
      emptyMonths: [5, 6, 7, 8, 9],
    },
  },
  {
    id: 'seaice',
    group: 'water',
    name: { uk: 'Морський лід', en: 'Sea ice' },
    definition: {
      uk: 'Яку частку моря вкриває лід, за мікрохвильовим приладом AMSR2. Узимку лід наростає, улітку тане; у вересні Арктика має найменше льоду.',
      en: 'The share of the sea covered by ice, from the AMSR2 microwave instrument. Ice grows in winter and melts in summer; the Arctic has least ice in September.',
    },
    unit: { uk: '%', en: '%' },
    trendUnit: PER_DECADE,
    source: { uk: 'AMSR2 на GCOM-W1, NSIDC', en: 'AMSR2 on GCOM-W1, NSIDC' },
    sourceUrl: 'https://nsidc.org/data/au_si12',
    imagery: { layer: 'AMSRU2_Sea_Ice_Concentration_12km', matrixSet: '2km', format: 'image/png', time: 'daily', first: '2012-07-02', last: '2025-09-01', month: 9, day: 1 },
  },
  {
    id: 'imerg',
    group: 'water',
    name: { uk: 'Сила дощу за день (GPM)', en: 'Rain rate on a day (GPM)' },
    definition: {
      uk: 'Наскільки сильно йшли дощ і сніг того дня, за місією GPM: супутники з радарами й мікрохвильовими приладами бачать опади навіть над океаном. Це сила дощу в міліметрах за годину, а не сума за добу; слабкіше 0,1 мм/год на карті не показано.',
      en: 'How hard rain and snow fell that day, from the GPM mission: satellites with radar and microwave instruments see rain even over the ocean. It is a rain rate in millimetres an hour, not a daily total; below 0.1 mm/h is not shown.',
    },
    unit: { uk: 'мм/год', en: 'mm/h' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA GPM IMERG', en: 'NASA GPM IMERG' },
    sourceUrl: 'https://gpm.nasa.gov/data/imerg',
    imagery: { layer: 'IMERG_Precipitation_Rate', matrixSet: '2km', format: 'image/png', time: 'daily', first: '2000-06-01', last: '2026-11-18', month: 7, day: 15 },
  },
  {
    id: 'vapor',
    group: 'water',
    name: { uk: 'Водяна пара', en: 'Water vapour' },
    definition: {
      uk: 'Скільки води у вигляді пари в стовпі повітря над місцем, якби її всю сконденсувати. Тепле повітря тримає більше пари, звідси сильніші зливи.',
      en: 'How much water vapour the column of air holds, as millimetres of water if it all condensed. Warmer air holds more vapour, hence heavier downpours.',
    },
    unit: { uk: 'мм', en: 'mm' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA GMAO MERRA-2', en: 'NASA GMAO MERRA-2' },
    sourceUrl: MERRA2_URL,
    imagery: MONTHLY_MERRA('MERRA2_Total_Precipitable_Water_Vapor_Monthly'),
  },
  {
    id: 'aerosol',
    group: 'air',
    name: { uk: 'Аерозолі: дим і пил', en: 'Aerosols: smoke and dust' },
    definition: {
      uk: 'Наскільки повітря каламутне від дрібних частинок: диму пожеж, пилу пустель, морської солі, вихлопів. Що більше число, то менше сонця доходить до землі.',
      en: 'How hazy the air is with fine particles: wildfire smoke, desert dust, sea salt, exhaust. The higher the number, the less sunlight reaches the ground.',
    },
    unit: { uk: 'оптична товщина', en: 'optical depth' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA GMAO MERRA-2', en: 'NASA GMAO MERRA-2' },
    sourceUrl: MERRA2_URL,
    imagery: MONTHLY_MERRA('MERRA2_Total_Aerosol_Optical_Thickness_550nm_Scattering_Monthly'),
  },
  {
    id: 'dust',
    group: 'air',
    name: { uk: 'Пил біля землі (PM2.5)', en: 'Dust near the ground (PM2.5)' },
    definition: {
      uk: 'Скільки дрібного мінерального пилу в повітрі, яким ми дихаємо. Найбільше його над Сахарою, Аравією й пустелями Азії; вітер несе його на тисячі кілометрів.',
      en: 'How much fine mineral dust is in the air we breathe. Most is over the Sahara, Arabia and the deserts of Asia; wind carries it thousands of kilometres.',
    },
    unit: { uk: 'мкг/м³', en: 'µg/m³' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA GMAO MERRA-2', en: 'NASA GMAO MERRA-2' },
    sourceUrl: MERRA2_URL,
    imagery: MONTHLY_MERRA('MERRA2_Dust_Surface_Mass_Concentration_PM25_Monthly'),
  },
  {
    id: 'co',
    group: 'air',
    name: { uk: 'Чадний газ (CO)', en: 'Carbon monoxide (CO)' },
    definition: {
      uk: 'Чадний газ на висоті близько 5 км (рівень 500 гПа), а не біля землі, за приладом AIRS. Його дають пожежі й спалювання палива; шлейфи видно за тисячі кілометрів від джерела.',
      en: 'Carbon monoxide at about 5 km up (the 500 hPa level), not at the ground, from the AIRS instrument. Fires and burning fuel produce it; plumes show thousands of kilometres from the source.',
    },
    unit: { uk: 'ppbv', en: 'ppbv' },
    trendUnit: PER_DECADE,
    source: { uk: 'AIRS на супутнику Aqua', en: 'AIRS on Aqua' },
    sourceUrl: 'https://airs.jpl.nasa.gov/',
    imagery: {
      layer: 'AIRS_L3_Carbon_Monoxide_500hPa_Volume_Mixing_Ratio_Monthly_Day',
      matrixSet: '2km',
      format: 'image/png',
      time: 'monthly',
      first: '2002-09-01',
      last: '2026-09-01',
      month: 8,
      native: 0,
      gaps: ['2025-05', '2025-06'],
    },
  },
  {
    id: 'wind10',
    group: 'air',
    name: { uk: 'Вітер біля землі (за місяць)', en: 'Surface wind (monthly)' },
    definition: {
      uk: 'Середня за місяць швидкість вітру на висоті 10 метрів. Вітер зараз і прогноз — у розділі «Погода».',
      en: 'Monthly mean wind speed 10 metres above the ground. Wind now and the forecast are in the Weather tool.',
    },
    unit: { uk: 'м/с', en: 'm/s' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA GMAO MERRA-2', en: 'NASA GMAO MERRA-2' },
    sourceUrl: MERRA2_URL,
    imagery: MONTHLY_MERRA('MERRA2_Surface_Wind_Speed_Monthly'),
  },
  {
    id: 'landcover',
    group: 'land',
    name: { uk: 'Типи земель', en: 'Land cover' },
    definition: {
      uk: 'Що вкриває землю: ліси, луки, поля, міста, пустелі, лід, за річною класифікацією MODIS (клітинки по 500 м). Добре показує загальну картину; зміна класу в одній клітинці між сусідніми роками часто є похибкою класифікації, тож зміни видно лише на великих площах і за багато років.',
      en: 'What covers the land: forest, grassland, cropland, cities, desert, ice, from the yearly MODIS classification (500 m cells). Good for the general pattern; a class change in one cell between neighbouring years is often classification error, so changes show only over large areas and many years.',
    },
    unit: { uk: 'клас', en: 'class' },
    trendUnit: PER_DECADE,
    source: { uk: 'MODIS (MCD12Q1), LP DAAC', en: 'MODIS (MCD12Q1), LP DAAC' },
    sourceUrl: 'https://lpdaac.usgs.gov/products/mcd12q1v061/',
    imagery: {
      layer: 'MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual',
      matrixSet: '500m',
      format: 'image/png',
      time: 'monthly',
      first: '2001-01-01',
      last: '2024-01-01',
      month: 1,
      yearly: true,
    },
  },
  {
    id: 'population',
    group: 'people',
    name: { uk: 'Густота населення', en: 'Population density' },
    definition: {
      uk: 'Скільки людей живе на квадратному кілометрі, оцінка на 2020 рік за переписами всіх країн (SEDAC, NASA).',
      en: 'How many people live on a square kilometre, estimated for 2020 from the censuses of every country (SEDAC, NASA).',
    },
    unit: { uk: 'осіб/км²', en: 'people/km²' },
    trendUnit: PER_DECADE,
    source: { uk: 'NASA SEDAC, GPWv4', en: 'NASA SEDAC, GPWv4' },
    sourceUrl: 'https://sedac.ciesin.columbia.edu/data/collection/gpw-v4',
    imagery: { layer: 'GPW_Population_Density_2020', matrixSet: '1km', format: 'image/png', time: 'monthly', first: '2020-01-01', last: '2020-01-01', month: 1, static: true },
  },
];
variables.push(...mapLayers);

export const variableById = Object.fromEntries(variables.map((v) => [v.id, v])) as Record<VariableId, Variable>;

export const groups: { id: Variable['group']; name: Text }[] = [
  { id: 'temp', name: { uk: 'Температура', en: 'Temperature' } },
  { id: 'water', name: { uk: 'Вода й волога', en: 'Water and moisture' } },
  { id: 'air', name: { uk: 'Повітря', en: 'Air' } },
  { id: 'land', name: { uk: 'Земля', en: 'Land' } },
  { id: 'people', name: { uk: 'Люди', en: 'People' } },
];

/** The date shown for a variable in a given year (and month for monthly layers). */
export function imageryDate(img: Imagery, year: number, month = img.month, day?: number): string {
  const mm = String(img.yearly ? 1 : month).padStart(2, '0');
  const dd = String(img.time === 'daily' ? (day ?? img.day ?? 15) : 1).padStart(2, '0');
  const date = `${year}-${mm}-${dd}`;
  if (date < img.first) return img.first;
  if (date > img.last) return img.last;
  if (img.time === 'monthly' && img.gaps?.includes(date.slice(0, 7))) return nearestMonth(img, year, month);
  return date;
}

/** The month nearest to a skipped one that the layer has (earlier first on a tie), YYYY-MM-01. */
function nearestMonth(img: Imagery, year: number, month: number): string {
  for (let k = 1; k <= 12; k++) {
    for (const step of [-k, k]) {
      const m0 = year * 12 + (month - 1) + step;
      const date = `${Math.floor(m0 / 12)}-${String((m0 % 12) + 1).padStart(2, '0')}-01`;
      if (date >= img.first && date <= img.last && !img.gaps?.includes(date.slice(0, 7))) return date;
    }
  }
  return img.first;
}

/** The dates within `days` of `date` (nearest first, before then after), inside the layer's range. */
export function nearbyDates(img: Imagery, date: string, days: number): string[] {
  const t = Date.parse(`${date}T00:00:00Z`);
  const out: string[] = [];
  for (let k = 1; k <= days; k++) {
    for (const sign of [-1, 1]) {
      const d = new Date(t + sign * k * 86_400_000).toISOString().slice(0, 10);
      if (d >= img.first && d <= img.last) out.push(d);
    }
  }
  return out;
}

export function imageryYears(img: Imagery): [number, number] {
  return [Number(img.first.slice(0, 4)), Number(img.last.slice(0, 4))];
}
