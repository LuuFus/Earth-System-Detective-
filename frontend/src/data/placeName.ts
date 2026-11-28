// A name for a point picked on the globe, so the analysis says "Сімферополь (за 12 км), Україна"
// instead of coordinates: the nearest city of the site's list (Natural Earth) and the country the
// point is in (Natural Earth borders from Ukraine's point of view: Crimea is Ukraine).

import { nearestCity, type WorldCity } from './cities';
import { countryAt, countryName } from './geo';
import { formatPoint } from '../i18n/format';
import type { Text } from './variables';

/** How far a city may be and still name a point. */
const CITY_KM = 60;
/** Closer than this the point is the city itself. */
const IN_CITY_KM = 3;

export function nameFor(city: { city: WorldCity; km: number } | null, country: string | null, lat: number, lon: number): Text {
  const make = (lang: 'uk' | 'en') => {
    const parts: string[] = [];
    if (city) {
      const km = Math.round(city.km);
      parts.push(city.km < IN_CITY_KM ? city.city[lang] : lang === 'uk' ? `${city.city.uk} (за ${km} км)` : `${city.city.en} (${km} km away)`);
    }
    if (country) parts.push(countryName(country, lang));
    // Neither a city nor a country near (open sea): the coordinates, as before.
    if (!parts.length || !city) parts.push(formatPoint(lat, lon, lang));
    return parts.join(', ');
  };
  return { uk: make('uk'), en: make('en') };
}

export async function pointName(cities: WorldCity[] | null, lat: number, lon: number): Promise<Text> {
  const c = await countryAt(lat, lon).catch(() => null);
  const near = cities ? nearestCity(cities, lat, lon, CITY_KM) : null;
  return nameFor(near, c?.code ?? null, lat, lon);
}
