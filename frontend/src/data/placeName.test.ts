import { describe, expect, it } from 'vitest';
import { nameFor } from './placeName';

const city = { id: 0, uk: 'Сімферополь', en: 'Simferopol', lat: 44.95, lon: 34.1, code: 'UA', pop: 340_000, areaKm2: 100, rank: 5, capital: false };

describe('a name for a picked point', () => {
  it('the city itself when it is right there', () => {
    expect(nameFor({ city, km: 1.2 }, 'UA', 44.95, 34.1).en).toBe('Simferopol, Ukraine');
  });

  it('the nearest city with how far it is, and the country of the point', () => {
    expect(nameFor({ city, km: 12.4 }, 'UA', 44.9, 34.2).uk).toBe('Сімферополь (за 12 км), Україна');
  });

  it('coordinates when there is no city near', () => {
    expect(nameFor(null, null, 44, 33).en).toMatch(/44.0° N, 33.0° E/);
  });
});
