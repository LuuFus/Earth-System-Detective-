import { describe, expect, it } from 'vitest';
import { fixTolls, type WarEvent } from './warEvents';

const event = (id: string, over: Partial<WarEvent> = {}): WarEvent => ({
  id,
  kind: 'strike',
  date: '2024-09-03',
  lat: 49.6,
  lon: 34.6,
  place: 'x',
  title: { uk: 'x', en: 'x' },
  weapons: [],
  text: {},
  wiki: { en: 'https://en.wikipedia.org/' },
  ...over,
});

describe('fixTolls', () => {
  it('does not count the missing among the dead in Poltava', () => {
    const [e] = fixTolls([event('september-2024-poltava-strike', { deaths: 75 })]);
    expect(e.deaths).toBe(59);
    expect(e.deathsMin).toBe(true);
    expect(e.tollNote?.en).toContain('16');
  });

  it('shows the Mariupol theatre as a range of estimates, not "at least 600"', () => {
    const [e] = fixTolls([event('mariupol-theatre-airstrike', { deaths: 600, deathsMin: true })]);
    expect([e.deaths, e.deathsMin, e.deathsMax]).toEqual([12, false, 600]);
  });

  it('leaves other events as they are', () => {
    const before = event('kramatorsk-railway-station-attack', { deaths: 63 });
    expect(fixTolls([before])[0]).toBe(before);
  });
});
