// Russian strikes on Ukraine and the crimes of the occupation, built by
// data-pipeline/build_war_events.py from the Wikipedia article of each event (its infobox, lead
// photo and first paragraph, in Ukrainian where the Ukrainian article exists), plus the big waves of
// missiles and drones from the timeline of "Russian strikes against Ukrainian infrastructure".
// The weapons come from data-pipeline/build_weapons.py: each weapon's article and a 3D model.

import type { Text } from './variables';

export type WarKind = 'mass' | 'strike' | 'crime';

export type WarSource = { title: string; url: string; work: string };
export type WarPhoto = { src: string; page: string; author: string; license: string };

export type WarEvent = {
  id: string;
  kind: WarKind;
  /** YYYY-MM-DD, or YYYY-MM when only the month is known. */
  date: string;
  month?: boolean;
  lat: number;
  lon: number;
  /** An attack across the country: the mark stands near the middle of Ukraine. */
  wide?: boolean;
  place: string;
  title: { uk: string; en: string };
  deaths?: number;
  deathsMin?: boolean;
  /** The highest estimate, when the sources give a range ("53–62"). */
  deathsMax?: number;
  injured?: number;
  injuredMin?: boolean;
  injuredMax?: number;
  /** Who counted and when, where the count needs it (two counts that differ, a range of estimates). */
  tollNote?: Text;
  /** A campaign over many months: its total is not shown on the week it began. */
  campaign?: boolean;
  missiles?: number;
  drones?: number;
  weapons: string[];
  text: Partial<Text>;
  /** The Ukrainian title and text are a translation (no Ukrainian article). */
  translated?: boolean;
  /** Told only in Ukrainian Wikipedia: the English text is a translation of its lead. */
  ukOnly?: boolean;
  sources?: WarSource[];
  photo?: WarPhoto;
  wiki: { en: string; uk?: string };
  /** A route the event is about (an evacuation), stop by stop, with how each leg was travelled. */
  route?: WarRoute;
  /** An attack across the country: the town hit hardest, where its mark stands. */
  mainPlace?: Text;
  /** What the Air Force reported (backend/war/build_air_force.py). */
  af?: AirForceReport;
  /** What the account says happened to the power grid, and the regions it names. */
  energy?: Partial<Record<'uk' | 'en', string[]>> & { regions?: Text[] };
};

/** [launched, shot down, lost to electronic warfare]. */
export type AfCount = [number, number, number];
export type AirForceReport = {
  /** "YYYY-MM-DD HH:MM", or the day alone in the early reports. */
  from: string;
  to: string;
  drones: AfCount;
  missiles: AfCount;
  /** Places with hits, and places where debris fell. */
  hits?: number;
  debris?: number;
  /** Each model (or models reported together): the site's weapons, or its own names. */
  lines: { model: string; w: string[]; names?: Text[]; drone?: boolean; launched: number; destroyed: number; lost?: number }[];
  sources: string[];
};

export type WarRoute = {
  sources: WarSource[];
  stops: { name: Text; lat: number; lon: number }[];
  legs: ('bus' | 'plane')[];
  /** Points a leg goes through, [lat, lon] (a flight around a closed sky), or null for a straight leg. */
  via?: ([number, number][] | null)[];
};

export type WarEvents = { source: string; built: string; events: WarEvent[]; afSource?: { title: string; author: string; url: string; license: string } };

export type Weapon = {
  id: string;
  side: 'ru' | 'ua';
  name: Text;
  range?: string;
  warhead?: string;
  speed?: string;
  text: Partial<Text>;
  wiki: { en: string; uk?: string };
  model?: { uid: string; name: string; author: string; license: string; url: string };
  /** What it is made of, from the GUR War&Sanctions portal (where its own 3D model is). */
  parts?: { url: Text } & Record<'uk' | 'en', WeaponParts>;
};

export type WeaponParts = { title: string; modules: string[]; total: number; countries: [string, number][]; makers: string[] };

export type Weapons = { source: string; built: string; weapons: Weapon[] };

function loader<T>(path: string) {
  let cache: Promise<T> | null = null;
  return (): Promise<T> => {
    if (!cache) {
      cache = fetch(`${import.meta.env.BASE_URL}${path}`).then((r) => {
        if (!r.ok) throw new Error(`${path} ${r.status}`);
        return r.json() as Promise<T>;
      });
      cache.catch(() => (cache = null));
    }
    return cache;
  };
}

/**
 * Counts read from an infobox that say more, or less, than the article and its sources do:
 * corrected here so a rebuild of the data cannot bring them back.
 */
const TOLL_FIXES: Record<string, Partial<WarEvent>> = {
  // The infobox adds the 16 missing to the 59 dead.
  'september-2024-poltava-strike': {
    deaths: 59,
    deathsMin: true,
    tollNote: { uk: 'Ще 16 людей вважали зниклими безвісти.', en: 'A further 16 people were listed as missing.' },
  },
  // 600 is the highest estimate (AP), not a lower bound.
  'mariupol-theatre-airstrike': {
    deaths: 12,
    deathsMin: false,
    deathsMax: 600,
    tollNote: {
      uk: 'Оцінки дуже різняться: від щонайменше 12 (Amnesty International) до 600 (Associated Press).',
      en: 'Estimates vary widely: from at least 12 (Amnesty International) to 600 (Associated Press).',
    },
  },
  'olenivka-prison-massacre': { deaths: 53, deathsMax: 62, injured: 75, injuredMax: 130 },
  'bucha-massacre': {
    tollNote: {
      uk: '458 — стільки тіл знайшла влада України в Бучанській громаді (серпень 2022). ООН задокументувала вбивства щонайменше 73 цивільних у самій Бучі.',
      en: '458 is the number of bodies Ukrainian authorities recovered in the Bucha community (August 2022). The UN documented the killing of at least 73 civilians in Bucha itself.',
    },
  },
  'human-safari-terror-campaign': {
    deathsMin: true,
    injuredMin: true,
    campaign: true,
    tollNote: {
      uk: 'Сумарно за всю кампанію з травня 2024 року, за звітом ООН (жовтень 2025), а не за один тиждень.',
      en: 'The total for the whole campaign since May 2024, from a UN report (October 2025), not for one week.',
    },
  },
  'destruction-of-the-kakhovka-dam': {
    deathsMin: true,
    tollNote: {
      uk: 'Джерела рахують по-різному: 59 — у статті Вікіпедії, 31 — у звіті CEOBS (за інші території й дати).',
      en: 'Sources count differently: 59 in the Wikipedia article, 31 in the CEOBS report (other areas and dates).',
    },
  },
};

/** The events with the corrected counts. */
export function fixTolls(events: WarEvent[]): WarEvent[] {
  return events.map((e) => (TOLL_FIXES[e.id] ? { ...e, ...TOLL_FIXES[e.id] } : e));
}

const loadRawWarEvents = loader<WarEvents>('data/ukraine/war-events.json');
let fixedEvents: Promise<WarEvents> | null = null;
export const loadWarEvents = (): Promise<WarEvents> => {
  fixedEvents ??= loadRawWarEvents().then((d) => ({ ...d, events: fixTolls(d.events) }));
  fixedEvents.catch(() => (fixedEvents = null));
  return fixedEvents;
};

export type WarSection = { title: string; text: string };
/** The long account of one event (data-pipeline/build_war_details.py), loaded when it is opened. */
export type WarDetail = {
  id: string;
  sections: { uk: WarSection[]; en: WarSection[] };
  /** The Ukrainian account is a translation of the English article. */
  translated?: boolean;
  photos: { src: string; page: string; author: string; license: string; caption?: string }[];
  targets: { name: Text; lat: number; lon: number }[];
  /** Where the account says the missiles and drones were launched from (approximate), with what was launched there. */
  launches?: WarLaunch[];
  sources: WarSource[];
};

/** A launch site: named by the account, by the Air Force (`src: 'af'`), or the weapon's usual one (`approx`). */
export type WarLaunch = { name: Text; lat: number; lon: number; weapons: string[]; src?: 'af'; approx?: boolean };

const details = new Map<string, Promise<WarDetail>>();
export function loadWarDetail(id: string): Promise<WarDetail> {
  let p = details.get(id);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}data/ukraine/war-details/${encodeURIComponent(id)}.json`).then((r) => {
      if (!r.ok) throw new Error(`war detail ${r.status}`);
      return r.json() as Promise<WarDetail>;
    });
    p.catch(() => details.delete(id));
    details.set(id, p);
  }
  return p;
}
export const loadWeapons = loader<Weapons>('data/ukraine/weapons.json');

/** Drones and missiles launched and shot down each month (backend/war/build_air_force.py). */
export type AirForceMonths = {
  source: { title: string; author: string; url: string; license: string };
  built: string;
  /** The last day the reports cover. */
  last: string;
  /** [YYYY-MM, drones launched, drones shot down, missiles launched, missiles shot down]. */
  months: [string, number, number, number, number][];
};
export const loadAirForce = loader<AirForceMonths>('data/ukraine/air-force.json');

/** The look of each kind: its mark's colour and icon. */
export const WAR_KINDS: Record<WarKind, { color: string; icon: string }> = {
  mass: { color: '#ff2d55', icon: 'barrage' },
  strike: { color: '#ff7a45', icon: 'blast' },
  crime: { color: '#a48cff', icon: 'memorial' },
};

/** The marker id of a war event among the globe's event marks. */
export const WAR_MARK = 'war:';

/** The weapons Ukraine strikes Russian refineries with (the campaign's, as its article names them). */
export const CAMPAIGN_WEAPONS = ['liutyi', 'fp1', 'neptune', 'flamingo'];

/** The title in the page's language: the Ukrainian article's, else the English one. */
export function warTitle(e: WarEvent, lang: 'uk' | 'en', wave: (date: string) => string): string {
  if (lang === 'uk' && e.title.uk) return e.title.uk;
  return e.title.en || wave(e.date);
}

/** Events up to a day (YYYY-MM-DD), newest first: for the occupation timeline. */
export function eventsUpTo(list: WarEvent[], day: string): WarEvent[] {
  return list.filter((e) => e.date <= day);
}
