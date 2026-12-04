import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkedRiverKm, floodPaint, gswClass, lowestAround, paintFailure, recolorGsw, terrariumHeight, tileLatLon, tilePixelAt, tilePixels } from './floodZone';

/** A height as a Terrarium pixel (the inverse of terrariumHeight). */
const terrarium = (h: number): [number, number, number, number] => {
  const v = h + 32768;
  const r = Math.floor(v / 256);
  const g = Math.floor(v - r * 256);
  return [r, g, Math.round((v - r * 256 - g) * 256), 255];
};

describe('gswClass', () => {
  it('reads no pixel as no water', () => {
    expect(gswClass(0, 255)).toBe('none');
  });
  it('calls 75% of the time and more always water', () => {
    expect(gswClass(255, 200)).toBe('always');
  });
  it('calls anything less but seen sometimes', () => {
    expect(gswClass(255, 30)).toBe('sometimes');
  });
  it('calls a pixel seen 0% of the time no water', () => {
    expect(gswClass(255, 0)).toBe('none');
  });
});

describe('recolorGsw', () => {
  it('paints the two classes in their colours and clears the rest', () => {
    const px = new Uint8ClampedArray([0, 0, 200, 255, 0, 0, 30, 255, 9, 9, 255, 0]);
    recolorGsw(px);
    expect([...px]).toEqual([31, 78, 156, 204, 94, 200, 242, 179, 0, 0, 0, 0]);
  });
});

describe('terrariumHeight', () => {
  it('decodes Terrarium pixels to metres', () => {
    expect(terrariumHeight(128, 0, 0)).toBe(0);
    expect(terrariumHeight(128, 100, 128)).toBe(100.5);
  });
});

describe('tileLatLon and tilePixelAt', () => {
  it('gives the middle of a pixel', () => {
    expect(tileLatLon(0, 0, 0, 0, 0, 1)).toEqual({ lat: 0, lon: 0 });
    const nw = tileLatLon(1, 0, 0, 0, 0, 1);
    expect(nw.lon).toBeCloseTo(-90, 9);
    expect(nw.lat).toBeCloseTo(66.513, 3);
  });
  it('finds the tile and pixel a point falls in, and back', () => {
    const at = tilePixelAt(46.75, 32.6, 12);
    expect(at).toEqual({ z: 12, x: 2418, y: 1444, px: expect.any(Number), py: expect.any(Number) });
    const back = tileLatLon(12, at.x, at.y, at.px, at.py);
    expect(Math.abs(back.lat - 46.75)).toBeLessThan(0.001);
    expect(Math.abs(back.lon - 32.6)).toBeLessThan(0.001);
  });
});

describe('lowestAround', () => {
  it('takes the lowest of the pixel and its neighbours, within the tile', () => {
    // A 3 x 3 tile: the river (95 m) one pixel off the point, a bank of 100 m elsewhere.
    const px = new Uint8ClampedArray([100, 100, 100, 100, 100, 95, 100, 100, 100].flatMap(terrarium));
    expect(lowestAround(px, 3, 1, 1)).toBe(95);
    expect(lowestAround(px, 3, 0, 0)).toBe(100);
  });
});

describe('floodPaint', () => {
  // A 2 x 2 tile near Kherson, the bed point in its middle (within 10 km of every pixel).
  const tile = { z: 14, x: 9675, y: 5779 };
  const mid = tileLatLon(tile.z, tile.x, tile.y, 0, 0, 1);
  const dem = new Uint8ClampedArray([99, 101, 103, 120].flatMap(terrarium));

  it('paints the pixels lower than the river risen by `rise`', () => {
    const out = new Uint8ClampedArray(16);
    floodPaint(dem, tile, [{ ...mid, h: 100 }], 2, out);
    expect([...out]).toEqual([40, 110, 255, 140, 40, 110, 255, 140, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
  it('paints nothing without a bed', () => {
    const out = new Uint8ClampedArray(16).fill(7);
    floodPaint(dem, tile, [], 2, out);
    expect([...out]).toEqual(new Array(16).fill(0));
  });
  it('paints nothing more than 10 km from the bed', () => {
    const out = new Uint8ClampedArray(16);
    floodPaint(dem, tile, [{ lat: mid.lat + 0.2, lon: mid.lon, h: 100 }], 2, out);
    expect([...out]).toEqual(new Array(16).fill(0));
  });
  it('measures each pixel against the nearest bed point (the river falls along its way)', () => {
    const near = { ...mid, h: 90 };
    const far = { lat: mid.lat + 0.05, lon: mid.lon, h: 200 };
    const out = new Uint8ClampedArray(16);
    floodPaint(dem, tile, [far, near], 10, out);
    expect([...out]).toEqual([40, 110, 255, 140, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('checkedRiverKm', () => {
  it('is the narrower side of the search: east and west, where a degree of longitude is shorter', () => {
    expect(checkedRiverKm(46.7)).toBeCloseTo(7.63, 2);
    expect(checkedRiverKm(-46.7)).toBeCloseTo(7.63, 2);
    expect(checkedRiverKm(60)).toBeCloseTo(5.57, 2);
  });
  it('is the north-south padding on the equator', () => {
    expect(checkedRiverKm(0)).toBeCloseTo(11.13, 2);
  });
  it('follows the padding', () => {
    expect(checkedRiverKm(46.7, 0.2)).toBeCloseTo(15.27, 2);
  });
});

describe('paintFailure', () => {
  it('names the painted layer whose tiles failed', () => {
    expect(paintFailure({ sourceId: 'zone', error: new Error('HTTP 500') })).toBe('zone');
    expect(paintFailure({ sourceId: 'flood', error: new Error('Failed to fetch') })).toBe('flood');
  });
  it('leaves other sources and source-less errors to the console', () => {
    expect(paintFailure({ sourceId: 's2', error: new Error('HTTP 500') })).toBeNull();
    expect(paintFailure({ error: new Error('style') })).toBeNull();
  });
  it('does not count a tile the map cancelled itself', () => {
    expect(paintFailure({ sourceId: 'flood', error: new DOMException('aborted', 'AbortError') })).toBeNull();
  });
});

describe('tilePixels', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('reads a missing tile (404) as no tile, to be drawn clear', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await expect(tilePixels('https://example.test/1/2/3.png')).resolves.toBeNull();
  });
  it('fails on any other bad answer, so the map can say the picture is not complete', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 503 }));
    await expect(tilePixels('https://example.test/1/2/3.png')).rejects.toThrow('503');
  });
});
