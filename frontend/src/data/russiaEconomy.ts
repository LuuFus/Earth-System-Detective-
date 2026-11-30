// Russia's economy under sanctions and strikes on its refineries (built by
// backend/war/build_russia_economy.py): World Bank series, the Bank of Russia's key rate, and the
// Wikipedia account of the fuel crisis and the sanctions.

import type { Text } from './variables';

export type EconomySeries = {
  id: string;
  title: Text;
  unit: string;
  /** signed: bars up and down from zero; bars: bars from zero; step: a rate that holds until it changes. */
  kind: 'signed' | 'bars' | 'step';
  /** [year, value] for yearly series, [YYYY-MM-DD, value] for a step series. */
  points: [number | string, number][];
  source: { title: string; url: string };
};

/** A monthly series: [YYYY-MM, value]. */
export type MonthlySeries = { id: 'rub' | 'brent'; title: Text; unit: string; points: [string, number][]; source: { title: string; url: string } };

export type EconomyPhoto = { src: string; page: string; author: string; license: string; caption?: string };

export type RussiaEconomy = {
  built: string;
  series: EconomySeries[];
  /** The rouble and oil, a value a month. */
  monthly?: MonthlySeries[];
  /** Ukraine's strikes on Russian refineries each month: [YYYY-MM, strikes]. */
  strikes?: [string, number][];
  /** The World Bank's forecast of GDP growth for the years after the last measured one. */
  forecast?: { gdp?: [number, number][]; published?: string; source?: { title: string; url: string } };
  photos?: EconomyPhoto[];
  text: Record<'uk' | 'en', { title: string; url: string; text: string }[]>;
};

let promise: Promise<RussiaEconomy> | null = null;
export function loadRussiaEconomy(): Promise<RussiaEconomy> {
  if (!promise) {
    promise = fetch(`${import.meta.env.BASE_URL}data/ukraine/russia-economy.json`).then((r) => {
      if (!r.ok) throw new Error(`russia-economy ${r.status}`);
      return r.json() as Promise<RussiaEconomy>;
    });
    promise.catch(() => (promise = null));
  }
  return promise;
}
