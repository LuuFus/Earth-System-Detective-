import { describe, expect, it } from 'vitest';
import { distanceToRings, explain, landClass, persistDays, seasonAt, strikeNear, type FireFacts } from './fireCause';

const at = Date.parse('2026-11-30T08:00:00Z');

/** A fire with nothing known around it; each test adds what it is about. */
function facts(over: Partial<FireFacts> = {}): FireFacts {
  return {
    spot: { lat: 23.2, lon: 79.9, at, frp: 8, night: false, high: false, low: false },
    around: [{ km: 0, frp: 8, night: false, at }],
    hours: 48,
    land: null,
    persist: { sampled: 8, hot: 0 },
    volcanoKm: null,
    refinery: null,
    frontKm: null,
    borderKm: null,
    strike: null,
    town: null,
    country: null,
    weather: null,
    ...over,
  };
}

/** Many small daytime fires within 30 km. */
const fields = Array.from({ length: 40 }, (_, i) => ({ km: i * 0.7, frp: 3 + (i % 5), night: false, at }));

describe('explain', () => {
  it('reads many small daytime fires on fields as crop burning', () => {
    const e = explain(facts({ land: { main: 'crop', share: 0.9, second: null }, around: fields }));
    expect(e.cause).toBe('agri');
    expect(e.confidence).toBe('high');
    expect(e.evidence.map((x) => x.k)).toEqual(expect.arrayContaining(['land', 'scattered', 'dayOnly', 'notPersist']));
    expect(e.unknowns).toContain('ignition');
  });

  it('adds the rice stubble season in Punjab in November', () => {
    const e = explain(facts({ spot: { lat: 30.9, lon: 75.8, at, frp: 5, night: false, high: false, low: false }, land: { main: 'crop', share: 0.95, second: null }, around: fields }));
    expect(e.evidence).toContainEqual({ k: 'season', season: 'riceStubble' });
  });

  it('calls heat on most earlier days a flare', () => {
    const e = explain(facts({ land: { main: 'barren', share: 0.9, second: null }, persist: { sampled: 8, hot: 8 } }));
    expect(e.cause).toBe('flare');
    expect(e.confidence).toBe('high');
  });

  it('calls a fire on bare desert a flare or plant even when the earlier days missed it', () => {
    const e = explain(facts({ land: { main: 'barren', share: 0.92, second: null }, spot: { lat: 30.36, lon: 47.35, at, frp: 48, night: false, high: false, low: false } }));
    expect(e.cause).toBe('flare');
    expect(e.confidence).toBe('medium');
  });

  it('puts a volcano before everything else', () => {
    const e = explain(facts({ volcanoKm: 3, land: { main: 'forest', share: 1, second: null } }));
    expect(e.cause).toBe('volcano');
    expect(e.unknowns).not.toContain('ignition');
  });

  it('reads a refinery fire right after a strike as the strike', () => {
    const e = explain(facts({ refinery: { name: 'Tuapse', km: 1.2, struck: '2026-11-29' } }));
    expect(e.cause).toBe('strike');
    expect(e.evidence.map((x) => x.k)).toContain('refineryStruck');
  });

  it('reads a fire near the front in Ukraine as shelling', () => {
    const e = explain(facts({ country: 'UA', frontKm: 6, land: { main: 'crop', share: 0.8, second: null }, around: fields }));
    expect(e.cause).toBe('war');
    expect(e.confidence).toBe('high');
  });

  it('counts the border with Russia like the front', () => {
    const e = explain(facts({ country: 'UA', frontKm: 120, borderKm: 4, land: { main: 'grass', share: 0.7, second: null } }));
    expect(e.cause).toBe('war');
    expect(e.evidence).toContainEqual({ k: 'border', km: 4 });
  });

  it('reads a strong forest fire burning day and night as a forest fire', () => {
    const around = [
      { km: 0, frp: 60, night: false, at },
      { km: 0.8, frp: 45, night: true, at },
      { km: 1.5, frp: 30, night: true, at },
    ];
    const e = explain(facts({ land: { main: 'forest', share: 0.85, second: null }, around, spot: { lat: 60, lon: 100, at: Date.parse('2026-07-10T05:00:00Z'), frp: 60, night: false, high: true, low: false } }));
    expect(e.cause).toBe('forest');
    expect(e.confidence).toBe('high');
    expect(e.evidence).toContainEqual({ k: 'season', season: 'boreal' });
  });

  it('says so when nothing points anywhere', () => {
    const e = explain(facts({ land: null }));
    expect(e.cause).toBe('unknown');
    expect(e.confidence).toBe('none');
  });

  it('never calls a low-confidence point certain', () => {
    const e = explain(facts({ spot: { lat: 23.2, lon: 79.9, at, frp: 3, night: false, high: false, low: true }, land: { main: 'crop', share: 0.9, second: null }, around: fields }));
    expect(e.confidence).toBe('medium');
    expect(e.evidence[0]).toEqual({ k: 'lowConfidence' });
  });

  it('notes that an archive day is only one day of passes', () => {
    expect(explain(facts({ hours: 24 })).unknowns).toContain('oneDay');
  });
});

describe('helpers', () => {
  it('groups the IGBP classes', () => {
    expect(landClass('Evergreen Needleleaf Forests')).toBe('forest');
    expect(landClass('Cropland/Natural Vegetation Mosaics')).toBe('cropmix');
    expect(landClass('Croplands')).toBe('crop');
    expect(landClass('Urban and Built-up Lands')).toBe('urban');
    expect(landClass('Woody Savannas')).toBe('savanna');
    expect(landClass('Water Bodies')).toBe('water');
  });

  it('finds the season only for its land and months', () => {
    expect(seasonAt(30.9, 75.8, 11, 'crop')).toBe('riceStubble');
    expect(seasonAt(30.9, 75.8, 11, 'forest')).toBeNull();
    expect(seasonAt(30.9, 75.8, 8, 'crop')).toBeNull();
    expect(seasonAt(49, 32, 8, 'crop')).toBe('ukraineStubble');
  });

  it('measures the distance to rings, 0 inside', () => {
    const square = [[30, 48, 31, 48, 31, 49, 30, 49]];
    expect(distanceToRings(square, 48.5, 30.5)).toBe(0);
    expect(distanceToRings(square, 48.5, 31.5)).toBeCloseTo(0.5 * 111.32 * Math.cos((48.5 * Math.PI) / 180), 0);
  });

  it('checks eight earlier days, the newest three days back', () => {
    const days = persistDays(at);
    expect(days).toHaveLength(8);
    expect(days[0]).toBe('2026-11-27');
  });

  it('finds a strike within two days and 20 km, not a crime or a country-wide attack', () => {
    const events = [
      { date: '2026-11-29', lat: 50.0, lon: 36.25, kind: 'strike' },
      { date: '2026-11-29', lat: 50.0, lon: 36.25, kind: 'crime' },
      { date: '2026-11-20', lat: 50.0, lon: 36.25, kind: 'strike' },
      { date: '2026-11-30', lat: 50.0, lon: 36.25, kind: 'mass', wide: true },
    ];
    const hit = strikeNear(events, 50.05, 36.3, at);
    expect(hit?.date).toBe('2026-11-29');
    expect(hit?.kind).toBe('strike');
    expect(strikeNear(events, 51, 36.3, at)).toBeNull();
  });
});

describe('towns', () => {
  it('lets the land decide on the fields at the edge of a town', () => {
    const e = explain(facts({ land: { main: 'crop', share: 0.53, second: 'urban' }, town: { name: 'Jabalpur', km: 7, inside: true }, around: fields }));
    expect(e.cause).toBe('agri');
    expect(e.evidence).toContainEqual({ k: 'town', name: 'Jabalpur', km: 7 });
  });

  it('calls a fire on built-up land a town fire', () => {
    const e = explain(facts({ land: { main: 'urban', share: 0.8, second: null }, town: { name: 'Delhi', km: 3, inside: true } }));
    expect(e.cause).toBe('urban');
    expect(e.confidence).toBe('medium');
  });
});
