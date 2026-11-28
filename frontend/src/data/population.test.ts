import { describe, expect, it } from 'vitest';
import { centreAt, countryNear, peopleIn, whyText } from './population';

const years = [2015, 2020, 2025, 2030];
// A big city with a small town inside its reach, and a village far away.
const data = {
  source: '',
  years,
  rows: [
    [50.45, 30.52, 'Kyiv', 'UKR', 410, 2768.8, 2835.2, 2575.2, 2595.9],
    [50.51, 30.79, 'Brovary', 'UKR', 22, 130.8, 134.6, 118.9, 117.5],
    [57.98, 56.11, 'Kondratovo', 'RUS', 7, 95.9, 92.1, 86.5, 81.9],
  ] as [number, number, string, string, number, ...number[]][],
};

describe('the city a place lies in', () => {
  it('is the biggest centre whose area reaches the place', () => {
    const c = centreAt(data, 50.46, 30.6)!;
    expect(c.name).toBe('Kyiv');
    expect(peopleIn(c, 2025)).toBe(2575.2);
  });

  it('is none in open country, though the country is known from the nearest centre', () => {
    expect(centreAt(data, 49.5, 32.5)).toBeNull();
    expect(countryNear(data, 58.01, 56.25)).toBe('RUS');
  });
});

describe('why the number moved', () => {
  const steps = { '2020': { births: 11.7, deaths: 12.6, migration: 2.6 }, '2025': { births: 9.1, deaths: 13.7, migration: 1.7 } };

  it('names more deaths than births, from the country figures', () => {
    const t = whyText(steps, 'RUS', -9.8, 'uk')!;
    expect(t).toContain('помирає більше людей, ніж народжується');
    // The city lost much more than its country did: people moved away from it.
    expect(t).toContain('переїжджають до інших міст');
  });

  it('names the war for Ukraine and the people who left', () => {
    const t = whyText({ '2025': { births: 6.3, deaths: 14.5, migration: -23.3 } }, 'UKR', -7, 'en')!;
    expect(t).toContain('full-scale war');
    expect(t).toContain('leave the country');
  });

  it('says nothing without the country figures', () => {
    expect(whyText(undefined, 'XXX', 0, 'uk')).toBeNull();
  });
});
