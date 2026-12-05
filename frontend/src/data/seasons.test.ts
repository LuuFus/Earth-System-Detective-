import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Osm } from './area';
import { countryExact } from './geo';
import { enSeasons, ukSeasons } from '../i18n/area';
import { archiveHeights, awayFromWater, bigWaterNear, climateCached, climateYear, dailyAt, farPoint, fromPower, heightGap, nearestInHeight, parseDaily, seaByProbe, seasonDiff, type Daily } from './seasons';

vi.mock('./geo', () => ({ countryExact: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());
import { distanceKm } from './nearby';

/** Two years (2021 and 2022, 365 days each): -2 °C by day in winter, 25 in summer, rain only every 3rd summer day. */
const synthetic = (): Daily => {
  const d: Daily = { time: [], tmax: [], tmin: [], precip: [], snow: [], elevation: 120 };
  let summerDay = 0;
  for (const year of [2021, 2022]) {
    for (let i = 0; i < 365; i++) {
      const date = new Date(Date.UTC(year, 0, 1 + i));
      const m = date.getUTCMonth();
      const summer = m >= 5 && m <= 7;
      const winter = m === 11 || m <= 1;
      if (summer) summerDay++;
      d.time.push(date.toISOString().slice(0, 10));
      d.tmax.push(summer ? 25 : winter ? -2 : 10);
      d.tmin.push(summer ? 15 : winter ? -8 : 3);
      d.precip.push(summer && summerDay % 3 === 0 ? 2 : winter ? 0 : 0.2);
      d.snow.push(0);
    }
  }
  return d;
};

describe('parseDaily', () => {
  it('gives null for an answer without daily data', () => {
    expect(parseDaily({})).toBeNull();
    expect(parseDaily(null)).toBeNull();
  });

  it('reads the arrays and turns a null into NaN, not zero', () => {
    const d = parseDaily({
      daily: { time: ['2021-01-01', '2021-01-02'], temperature_2m_max: [1, null], temperature_2m_min: [-1, -2], precipitation_sum: [null, 3], snowfall_sum: [0, 1] },
    });
    expect(d?.time).toHaveLength(2);
    expect(d?.tmax[0]).toBe(1);
    expect(d?.tmax[1]).toBeNaN();
    expect(d?.precip[0]).toBeNaN();
  });

  it('keeps the height the archive gave, and NaN (not 0) when it gave none', () => {
    const daily = { time: ['2021-01-01'], temperature_2m_max: [1], temperature_2m_min: [-1], precipitation_sum: [0], snowfall_sum: [0] };
    expect(parseDaily({ elevation: 169.0, daily })?.elevation).toBe(169);
    expect(parseDaily({ daily })?.elevation).toBeNaN();
    expect(parseDaily({ elevation: null, daily })?.elevation).toBeNaN();
    expect(climateYear(parseDaily({ elevation: 42, daily })!, false).elevation).toBe(42);
  });
});

describe('climateYear', () => {
  const c = climateYear(synthetic(), false);

  it('means the day and night temperatures of a season', () => {
    expect(c.seasons.summer.day).toBe(25);
    expect(c.seasons.summer.night).toBe(15);
    expect(c.seasons.winter.day).toBe(-2);
    expect(c.years).toBe(2);
  });

  it('counts rainy days (1 mm or more) per season per year', () => {
    expect(c.seasons.summer.rainyDays).toBeCloseTo(92 / 3, 0);
    expect(c.seasons.winter.rainyDays).toBe(0);
  });

  it('finds the longest dry run of a winter, December to February as one', () => {
    expect(Math.abs(c.seasons.winter.dryRun - 90)).toBeLessThanOrEqual(1);
  });

  it('names the driest month in winter and the wettest in summer', () => {
    expect([11, 0, 1]).toContain(c.driest);
    expect([5, 6, 7]).toContain(c.wettest);
    expect(c.months).toHaveLength(12);
    expect(c.months[6].day).toBe(25);
  });

  it('mirrors the seasons in the southern hemisphere', () => {
    expect(climateYear(synthetic(), true).seasons.winter.day).toBe(25);
  });

  it('finds the frost dates, and null when there is no frost', () => {
    expect(c.lastFrost).toBe('02-28');
    expect(c.firstFrost).toBe('12-01');
    const warm = synthetic();
    warm.tmin = warm.tmin.map(() => 5);
    const w = climateYear(warm, false);
    expect(w.lastFrost).toBeNull();
    expect(w.firstFrost).toBeNull();
  });

  it('gives NaN for a season without data, not 0', () => {
    const d = synthetic();
    const cut: Daily = { time: [], tmax: [], tmin: [], precip: [], snow: [], elevation: d.elevation };
    d.time.forEach((t, i) => {
      if (t.slice(5, 7) >= '06' && t.slice(5, 7) <= '08') return;
      cut.time.push(t);
      cut.tmax.push(d.tmax[i]);
      cut.tmin.push(d.tmin[i]);
      cut.precip.push(d.precip[i]);
      cut.snow.push(d.snow[i]);
    });
    expect(climateYear(cut, false).seasons.summer.day).toBeNaN();
  });
});

describe('fromPower', () => {
  const base = {
    rain: 600,
    rainMonths: [50, 40, 40, 40, 50, 60, 70, 60, 50, 40, 50, 50],
    temp: 8,
    tempMonths: [-3, -2, 3, 9, 15, 18, 20, 19, 14, 8, 2, -2],
    dayMonths: [0, 1, 8, 15, 21, 24, 26, 25, 20, 13, 5, 0],
    nightMonths: [-6, -5, -2, 3, 9, 12, 14, 13, 8, 3, -1, -5],
    hottest: 30, coldest: -15, recordHot: 38, recordCold: -30, frostDays: 100, sun: 3, wind: 3, humidity: 70, growingMonths: 7,
  };

  it('builds seasons from the monthly highs and lows and leaves what it cannot know as NaN', () => {
    const c = fromPower(base);
    expect(c.seasons.summer.day).toBeCloseTo(25, 5);
    expect(c.seasons.summer.night).toBeCloseTo(13, 5);
    expect(c.seasons.summer.rain).toBe(190);
    expect(c.seasons.summer.rainyDays).toBeNaN();
    expect(c.seasons.winter.dryRun).toBeNaN();
    expect(c.wettest).toBe(6);
    expect(c.driest).toBe(1);
  });

  it('gives NaN for day and night, not the mean, when NASA gave no highs and lows', () => {
    const c = fromPower({ ...base, dayMonths: Array(12).fill(NaN), nightMonths: Array(12).fill(NaN) });
    expect(c.seasons.summer.day).toBeNaN();
    expect(c.seasons.summer.night).toBeNaN();
    expect(c.months[6].day).toBeNaN();
  });
});

describe('seasonDiff', () => {
  it('subtracts the second climate from the first', () => {
    const a = climateYear(synthetic(), false);
    const warmer = synthetic();
    warmer.tmax = warmer.tmax.map((t) => t + 3);
    const diff = seasonDiff(climateYear(warmer, false), a);
    expect(diff.summer.day).toBeCloseTo(3, 5);
    expect(diff.summer.rain).toBe(0);
    expect(seasonDiff(a, climateYear(warmer, false)).summer.day).toBeCloseTo(-3, 5);
  });
});

describe('water and far points', () => {
  const osm = (o: Partial<Osm>) => o as Osm;
  const c = { lat: 46, lon: 33 };

  it('puts the first far point straight away from the water, 50 km off', () => {
    const pts = awayFromWater(c, { lat: 45.9, lon: 33 });
    expect(pts).toHaveLength(5);
    expect(pts[0].lat).toBeGreaterThan(c.lat);
    expect(distanceKm(c.lat, c.lon, pts[0].lat, pts[0].lon)).toBeCloseTo(50, 0);
    expect(distanceKm(c.lat, c.lon, pts[3].lat, pts[3].lon)).toBeCloseTo(50, 0);
  });

  it('finds no big water for a small lake and no coast', () => {
    expect(bigWaterNear(osm({ coast: [], lakes: [{ name: 'Pond', km2: 5, lat: 46, lon: 33 }] }), c)).toBeNull();
  });

  it('finds the sea when the coast is within 10 km', () => {
    const w = bigWaterNear(osm({ coast: [[{ lat: 45.95, lon: 33 }, { lat: 45.95, lon: 33.1 }]], lakes: [] }), c);
    expect(w?.kind).toBe('sea');
  });

  it('finds a lake whose edge is near even if its centre is farther than 10 km', () => {
    const w = bigWaterNear(osm({ coast: [], lakes: [{ name: 'Big', km2: 400, lat: 46.15, lon: 33 }] }), c);
    expect(w?.kind).toBe('lake');
    expect(w?.name).toBe('Big');
  });
});

/** The archive's JSON for a Daily. */
const asJson = (d: Daily) => ({
  elevation: Number.isFinite(d.elevation) ? d.elevation : undefined,
  daily: { time: d.time, temperature_2m_max: d.tmax, temperature_2m_min: d.tmin, precipitation_sum: d.precip, snowfall_sum: d.snow },
});
const okFetch = (body: unknown) => vi.fn(async () => ({ ok: true, json: async () => body }));
const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const here = { lat: 50.45, lon: 30.52 };

describe('wettest and driest', () => {
  it('are NaN when no month has a rain value', () => {
    const d = synthetic();
    d.precip = d.precip.map(() => NaN);
    const c = climateYear(d, false);
    expect(c.wettest).toBeNaN();
    expect(c.driest).toBeNaN();
  });
});

describe('fromPower in the southern hemisphere', () => {
  it('takes the seasons half a year later', () => {
    const c = fromPower(
      {
        rain: 0, rainMonths: Array(12).fill(0), temp: 0, tempMonths: Array(12).fill(0),
        dayMonths: [30, 30, 30, 20, 20, 10, 10, 10, 20, 20, 30, 30], nightMonths: Array(12).fill(0),
        hottest: 0, coldest: 0, recordHot: 0, recordCold: 0, frostDays: 0, sun: 0, wind: 0, humidity: 0, growingMonths: 0,
      },
      true,
    );
    expect(c.seasons.winter.day).toBe(10);
    expect(c.seasons.summer.day).toBe(30);
  });
});

describe('dailyAt', () => {
  it('gives null when the request fails or answers an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await dailyAt(here)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    expect(await dailyAt(here)).toBeNull();
  });
});

describe('climateCached', () => {
  it('fetches, keeps the answer, and the next call reads it without fetching', async () => {
    const store = memoryStorage();
    const fetchMock = okFetch(asJson(synthetic()));
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('fetch', fetchMock);
    const first = await climateCached(here);
    expect(first?.seasons.summer.day).toBe(25);
    expect([...store.m.keys()][0]).toMatch(/^esd-climate:50\.45,30\.52:2025-12-31$/);
    const second = await climateCached(here);
    expect(second?.seasons.summer.day).toBe(25);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('still fetches when storage throws on read and on write', async () => {
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    vi.stubGlobal('localStorage', broken);
    vi.stubGlobal('fetch', okFetch(asJson(synthetic())));
    expect((await climateCached(here))?.seasons.summer.day).toBe(25);
  });

  it('gives null when the fetch fails', async () => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await climateCached(here)).toBeNull();
  });

  it('brings NaN back as NaN after a round trip through storage, and keeps a null frost date', async () => {
    const store = memoryStorage();
    vi.stubGlobal('localStorage', store);
    const d = synthetic();
    d.time.forEach((t, i) => {
      if (t.slice(5, 7) >= '06' && t.slice(5, 7) <= '08') d.tmax[i] = NaN; // no summer highs
    });
    d.tmin = d.tmin.map(() => 5); // no frost
    vi.stubGlobal('fetch', okFetch(asJson(d)));
    await climateCached(here);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('must not fetch'); }));
    const again = await climateCached(here);
    expect(again?.seasons.summer.day).toBeNaN();
    expect(again?.seasons.winter.day).toBe(-2);
    expect(again?.lastFrost).toBeNull();
    expect(again?.elevation).toBe(120);
  });
});

describe('farPoint', () => {
  it('skips the points that are not on land and takes the first one that is', async () => {
    const water = { lat: 45.9, lon: 33 };
    const c = { lat: 46, lon: 33 };
    const candidates = awayFromWater(c, water);
    const exact = vi.mocked(countryExact);
    exact.mockReset();
    exact.mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce({} as never);
    expect(await farPoint(c, water)).toEqual(candidates[2]);
  });

  it('gives null when every point is water', async () => {
    vi.mocked(countryExact).mockReset();
    vi.mocked(countryExact).mockResolvedValue(null);
    expect(await farPoint({ lat: 46, lon: 33 }, { lat: 45.9, lon: 33 })).toBeNull();
  });

  /** Open-Meteo's archive answer for several places: a list in the order asked, each with its height. */
  const archiveList = (heights: (number | null)[]) =>
    heights.map((elevation, i) => ({ latitude: 46 + i / 100, longitude: 33, generationtime_ms: 0.03, utc_offset_seconds: 7200, timezone: 'Europe/Kyiv', timezone_abbreviation: 'GMT+2', elevation, ...(i ? { location_id: i } : {}), daily_units: { time: 'iso8601', temperature_2m_max: '°C' }, daily: { time: ['2025-12-31'], temperature_2m_max: [0.6] } }));

  it('takes the point on land nearest the area in height, not the first one', async () => {
    // A coast at 20 m: straight inland is a 480 m plateau, 30° left is 60 m, 30° right is 200 m.
    const water = { lat: 45.9, lon: 33 };
    const c = { lat: 46, lon: 33 };
    const candidates = awayFromWater(c, water);
    vi.mocked(countryExact).mockReset();
    vi.mocked(countryExact).mockImplementation(async (lat) => (lat > 46.3 ? ({} as never) : null));
    const land: { lat: number; lon: number }[] = [];
    for (const p of candidates) if (p.lat > 46.3) land.push(p);
    expect(land).toHaveLength(3);
    const fetchMock = okFetch(archiveList([20, 480, 60, 200]));
    vi.stubGlobal('fetch', fetchMock);
    expect(await farPoint(c, water)).toEqual(land[1]);
    // One short request for the area and every point on land, in that order.
    const url = new URL(String((fetchMock.mock.calls[0] as unknown[])[0]));
    expect(url.origin + url.pathname).toBe('https://archive-api.open-meteo.com/v1/archive');
    expect(url.searchParams.get('latitude')).toBe([c, ...land].map((p) => p.lat.toFixed(3)).join(','));
    expect(url.searchParams.get('start_date')).toBe(url.searchParams.get('end_date'));
  });

  it('falls back to the first point on land when the heights cannot be read', async () => {
    const water = { lat: 45.9, lon: 33 };
    const c = { lat: 46, lon: 33 };
    const candidates = awayFromWater(c, water);
    vi.mocked(countryExact).mockReset();
    vi.mocked(countryExact).mockResolvedValue({} as never);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await farPoint(c, water)).toEqual(candidates[0]);
    vi.stubGlobal('fetch', okFetch(archiveList([20, 480])));
    // A list of the wrong length is not trusted either.
    expect(await farPoint(c, water)).toEqual(candidates[0]);
  });
});

describe('archiveHeights', () => {
  it('reads one height per point, NaN where the archive gave none, and null when it failed', async () => {
    vi.stubGlobal('fetch', okFetch([{ elevation: 169 }, { elevation: null }]));
    const h = await archiveHeights([here, { lat: 46, lon: 33 }]);
    expect(h![0]).toBe(169);
    expect(h![1]).toBeNaN();
    // One place comes back as an object, not a list.
    vi.stubGlobal('fetch', okFetch({ elevation: 12 }));
    expect(await archiveHeights([here])).toEqual([12]);
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    expect(await archiveHeights([here])).toBeNull();
  });
});

describe('nearestInHeight', () => {
  const pts = [{ lat: 1, lon: 1 }, { lat: 2, lon: 2 }, { lat: 3, lon: 3 }];
  it('picks the smallest height difference, the earlier on a tie, and skips unknown heights', () => {
    expect(nearestInHeight(pts, [300, 120, 140], 100)).toBe(pts[1]);
    expect(nearestInHeight(pts, [80, 120, 140], 100)).toBe(pts[0]);
    expect(nearestInHeight(pts, [NaN, 500, 90], 100)).toBe(pts[2]);
  });
  it('keeps the first when the heights are not known', () => {
    expect(nearestInHeight(pts, null, 100)).toBe(pts[0]);
    expect(nearestInHeight(pts, [300, 120, 140], NaN)).toBe(pts[0]);
    expect(nearestInHeight(pts, [NaN, NaN, NaN], 100)).toBe(pts[0]);
    expect(nearestInHeight([], [], 100)).toBeNull();
  });
});

describe('heightGap and its words', () => {
  const at = (elevation: number) => ({ ...climateYear(synthetic(), false), elevation });
  const nf = (n: number) => String(n);

  it('is said from 50 m up or down, rounded to 10 m; never for less or when a height is unknown', () => {
    expect(heightGap(at(20), at(140))).toBe(120);
    expect(heightGap(at(200), at(140))).toBe(-60);
    expect(heightGap(at(100), at(150))).toBe(50);
    expect(heightGap(at(100), at(149))).toBeNull();
    expect(heightGap(at(NaN), at(500))).toBeNull();
    expect(heightGap(at(500), at(NaN))).toBeNull();
  });

  it('puts the height into the water comparison, higher or lower, without dropping the comparison', () => {
    expect(ukSeasons.heightPart(120, nf)).toBe('та точка на 120 м вище — частина різниці від висоти');
    expect(ukSeasons.heightPart(-60, nf)).toBe('та точка на 60 м нижче — частина різниці від висоти');
    expect(enSeasons.heightPart(120, nf)).toBe('that point is 120 m higher — part of the difference comes from height');
    expect(enSeasons.heightPart(-60, nf)).toBe('that point is 60 m lower — part of the difference comes from height');
    const line = ukSeasons.vsWater('море', '50', 'вночі на 2° тепліше', ukSeasons.heightPart(120, nf));
    expect(line).toBe('Біля води (море) порівняно з місцем за 50 км від середини ділянки, далі від води: вночі на 2° тепліше; та точка на 120 м вище — частина різниці від висоти');
    expect(enSeasons.vsWater('the sea', '50', '2° warmer by night', null)).toBe('Near the sea, compared with a place 50 km from the middle of the area, away from the water: 2° warmer by night');
  });
});

describe('seaByProbe', () => {
  const c = { lat: 46.5, lon: 30.7 };
  it('finds water to the south only', async () => {
    const sea = await seaByProbe(c, async (p) => p.lat >= c.lat - 0.04);
    expect(sea?.kind).toBe('sea');
    expect(sea!.at.lat).toBeLessThan(c.lat);
    expect(Math.abs(sea!.at.lon - c.lon)).toBeLessThan(0.05);
  });
  it('is null when only one probe is water', async () => {
    let n = 0;
    expect(await seaByProbe(c, async () => ++n !== 3)).toBeNull();
  });
  it('is null when everything is land', async () => {
    expect(await seaByProbe(c, async () => true)).toBeNull();
  });
});
