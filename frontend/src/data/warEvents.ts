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
  injured?: number;
  injuredMin?: boolean;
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
};

export type WarRoute = {
  sources: WarSource[];
  stops: { name: Text; lat: number; lon: number }[];
  legs: ('bus' | 'plane')[];
  /** Points a leg goes through, [lat, lon] (a flight around a closed sky), or null for a straight leg. */
  via?: ([number, number][] | null)[];
};

export type WarEvents = { source: string; built: string; events: WarEvent[] };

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

export const loadWarEvents = loader<WarEvents>('data/ukraine/war-events.json');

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

export type WarLaunch = { name: Text; lat: number; lon: number; weapons: string[] };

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
