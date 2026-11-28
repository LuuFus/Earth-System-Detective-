import { describe, expect, it } from 'vitest';
import { insideRings, occupationAt } from './occupation';

// A square from (30, 45) to (32, 47), as flat [lon, lat, ...].
const square = (w: number, s: number, e: number, n: number) => new Float32Array([w, s, e, s, e, n, w, n, w, s]);

describe('occupation through the weeks', () => {
  const frames = [
    { date: '2022-02-23', pre: true, rings: [square(30, 45, 32, 47)] },
    { date: '2022-03-07', pre: false, rings: [square(30, 45, 34, 47)] },
    { date: '2022-11-14', pre: false, rings: [square(30, 45, 33, 47)] },
  ];

  it('a place held before the full-scale invasion is occupied since 2014', () => {
    expect(occupationAt(frames, 46, 31)).toEqual({ kind: 'occupied', since: '2022-02-23', pre: true });
  });

  it('a place taken in 2022 is occupied since the week it was first shown', () => {
    expect(occupationAt(frames, 46, 32.5)).toEqual({ kind: 'occupied', since: '2022-03-07', pre: false });
  });

  it('a place taken and freed is liberated, with the week it was free again', () => {
    expect(occupationAt(frames, 46, 33.5)).toEqual({ kind: 'liberated', since: '2022-03-07', on: '2022-11-14' });
  });

  it('a place never occupied is free', () => {
    expect(occupationAt(frames, 50, 30)).toEqual({ kind: 'free' });
  });

  it('holes count: a ring inside a ring is outside', () => {
    expect(insideRings([square(0, 0, 10, 10), square(4, 4, 6, 6)], 5, 5)).toBe(false);
    expect(insideRings([square(0, 0, 10, 10), square(4, 4, 6, 6)], 2, 2)).toBe(true);
  });
});
