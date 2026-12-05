import { describe, expect, it } from 'vitest';
import { liveSize } from './area';

describe('liveSize', () => {
  it('measures the frame like the summary after release', () => {
    const s = liveSize({ s: 46.2, w: 32.2, n: 47.2, e: 33.2 });
    expect(s.width).toBeCloseTo(76.4, 0);
    expect(s.height).toBeCloseTo(111.3, 1);
    expect(s.over).toBe(false);
  });
  it('is over the limit when either side is longer than 150 km', () => {
    expect(liveSize({ s: 46, w: 32, n: 48, e: 33 }).over).toBe(true);
    expect(liveSize({ s: 46.2, w: 32, n: 47.2, e: 34.5 }).over).toBe(true);
  });
  it('is not over the limit at exactly 150 km', () => {
    const deg = 150 / 111.32;
    expect(liveSize({ s: 0, w: 0, n: deg, e: 1 }).over).toBe(false);
  });
});
