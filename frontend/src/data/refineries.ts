// Russian oil refineries hit by Ukrainian strikes, built by data-pipeline/build_refineries.py:
// the dates and their sources from the table of Wikipedia's "Deep strike campaign" (each date with
// its own references), the places from the plants' articles or moved onto their flares, and for
// 2022-2025 whether NASA FIRMS saw the plant burn a day either side of a strike.

import type { Text } from './variables';

export type Source = { title: string; url: string; work: string };

export type Strike = {
  /** YYYY-MM-DD, or YYYY-MM when only the month is known. */
  date: string;
  month?: boolean;
  sources: Source[];
  /** What the satellites saw: a fire (with its day, pixels and power), nothing (null), or not checked (absent). */
  seen?: { date: string; pixels: number; mw: number } | null;
  /** The days the plant burned after the strike (more fire than its usual flares), when seen; with the clearest satellite of each day. */
  fire?: { date: string; pixels: number; mw: number; sat?: SatName; cloud?: number }[];
  /** With no fire seen: the strike's day and the next, with the clearest satellite of each. */
  satDays?: { date: string; sat: SatName; cloud: number }[];
  /** The clearest satellite of the day before the strike. */
  satBefore?: SatName;
  /** The lead photos of the news reports the strike cites, credited to their outlets. */
  photos?: NewsPhoto[];
  /** The nearest clear 30 m pictures of the plant before and after (NASA HLS: Sentinel-2 S30 or Landsat L30). */
  views?: { before: { date: string; sat: 'S30' | 'L30' }; after: { date: string; sat: 'S30' | 'L30' } };
  /** The article's sentence about the strike (Ukrainian plants). */
  text?: Partial<Text>;
};

/** NASA's daily imagers: VIIRS on three satellites, MODIS on two. */
export type SatName = 'NOAA20' | 'NOAA21' | 'SNPP' | 'Terra' | 'Aqua';
export type NewsPhoto = { src: string; page: string; work: string; title?: string };
export type PlantPhoto = { src: string; page: string; author: string; license: string; caption?: string };

export type Refinery = {
  id: string;
  country: string;
  name: Text;
  region: string;
  operator: string;
  capacityMtpa: number | null;
  lat: number;
  lon: number;
  /** A rough place no flares confirmed. */
  approx?: boolean;
  wiki: string;
  strikes: Strike[];
  /** Ukrainian plants: the region and owner in Ukrainian, the Ukrainian article, a short account. */
  regionUk?: string;
  operatorUk?: string;
  wikiUk?: string;
  about?: Partial<Text>;
  /** The plant's photo from its Wikipedia article (Wikimedia Commons), when it has one. */
  photo?: PlantPhoto;
};

export type Refineries = { source: string; url: string; firmsUntil: string; built: string; refineries: Refinery[]; photoCredits?: { work: string; url: string }[] };

let cache: Promise<Refineries> | null = null;

let uaCache: Promise<Refineries> | null = null;

/** Ukrainian refineries struck by Russia (data-pipeline/build_ua_refineries.py). */
export function loadUaRefineries(): Promise<Refineries> {
  if (!uaCache) {
    uaCache = fetch(`${import.meta.env.BASE_URL}data/ukraine/refineries-ua.json`).then((r) => {
      if (!r.ok) throw new Error(`refineries-ua ${r.status}`);
      return r.json() as Promise<Refineries>;
    });
    uaCache.catch(() => (uaCache = null));
  }
  return uaCache;
}

/** Both sides: Russian plants struck by Ukraine and Ukrainian plants struck by Russia. */
export const loadAllRefineries = () => Promise.all([loadRefineries(), loadUaRefineries().catch(() => null)]).then(([ru, ua]) => ({ ru, ua }));

export function loadRefineries(): Promise<Refineries> {
  if (!cache) {
    cache = fetch(`${import.meta.env.BASE_URL}data/ukraine/refineries.json`).then((r) => {
      if (!r.ok) throw new Error(`refineries ${r.status}`);
      return r.json() as Promise<Refineries>;
    });
    cache.catch(() => (cache = null));
  }
  return cache;
}

// The table gives regions and owners in English; in Ukrainian they are written the Ukrainian way.
const REGIONS_UK: Record<string, string> = {
  Bashkortostan: 'Башкортостан',
  'Komi Republic': 'Республіка Комі',
  'Krasnodar Krai': 'Краснодарський край',
  'Leningrad Oblast': 'Ленінградська область',
  Moscow: 'Москва',
  'Nizhny Novgorod Oblast': 'Нижньогородська область',
  'Omsk Oblast': 'Омська область',
  'Perm Krai': 'Пермський край',
  'Rostov Oblast': 'Ростовська область',
  'Ryazan Oblast': 'Рязанська область',
  'Samara Oblast': 'Самарська область',
  'Saratov Oblast': 'Саратовська область',
  Tatarstan: 'Татарстан',
  'Tyumen Oblast': 'Тюменська область',
  'Volgograd Oblast': 'Волгоградська область',
  'Yaroslavl Oblast': 'Ярославська область',
};
const OWNERS_UK: Record<string, string> = {
  Bashneft: 'Башнефть',
  Gazprom: 'Газпром',
  'Gazprom Neft': 'Газпром нефть',
  INPZ: 'ІНПЗ',
  Lukoil: 'Лукойл',
  'Lukoil (NORSI)': 'Лукойл (НОРСІ)',
  'RI-Invest': 'РІ-Інвест',
  Rosneft: 'Роснефть',
  SAFMAR: 'САФМАР',
  Slavneft: 'Славнефть',
  'Slavyansk ECO': 'Славянськ ЕКО',
  Surgutneftegas: 'Сургутнефтегаз',
  Tatneft: 'Татнефть',
  'Yug Rusi': 'Юг Русі',
};

export const regionText = (r: Refinery, lang: 'uk' | 'en') => (lang === 'uk' ? (r.regionUk ?? REGIONS_UK[r.region] ?? r.region) : r.region);
export const ownerText = (r: Refinery, lang: 'uk' | 'en') => (lang === 'uk' ? (r.operatorUk ?? OWNERS_UK[r.operator] ?? r.operator) : r.operator);

/** The newest strike first. */
export const strikesNewestFirst = (r: Refinery) => [...r.strikes].sort((a, b) => b.date.localeCompare(a.date));

/** The marker id of a refinery among the globe's event marks. */
export const REFINERY_MARK = 'ref:';
export const REFINERY_COLOR = '#7c8aa0';
/** Ukrainian plants struck by Russia. */
export const REFINERY_UA_COLOR = '#e0a800';
export const refineryColor = (r: Refinery) => (r.country === 'UA' ? REFINERY_UA_COLOR : REFINERY_COLOR);
