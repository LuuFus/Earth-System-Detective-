import { describe, expect, it } from 'vitest';
import { pickReference, REF_M, riverLabelPos } from './heightRefs';

describe('pickReference', () => {
  it('takes the 9-storey block for low ground', () => {
    expect(pickReference(120)).toBe('house9');
    expect(pickReference(150)).toBe('house9');
    expect(pickReference(151)).toBe('motherland');
  });
  it('takes the monument for hills', () => {
    expect(pickReference(400)).toBe('motherland');
    expect(pickReference(600)).toBe('motherland');
    expect(pickReference(601)).toBe('hoverla');
  });
  it('takes Hoverla for mountains', () => {
    expect(pickReference(1500)).toBe('hoverla');
  });
  it('has the heights of the references', () => {
    expect(REF_M).toEqual({ house9: 30, motherland: 102, hoverla: 2061 });
  });
});

describe('riverLabelPos', () => {
  const BOTTOM = 150;
  const TOP = 24;
  // Same mapping as the picture: lowest of min, 0 and the river sits on BOTTOM.
  const yOf = (river: number, hi = 100) => {
    const lo = Math.min(0, river);
    const y = (m: number) => BOTTOM - ((m - lo) / (hi - lo)) * (BOTTOM - TOP);
    return { riverY: y(river), seaY: y(0) };
  };
  it.each([0, -2, 0.5])('keeps the label inside the drawing for a river at %f m', (river) => {
    const { riverY, seaY } = yOf(river);
    const pos = riverLabelPos(riverY, seaY);
    expect(pos.y).toBeLessThanOrEqual(BOTTOM);
    expect(pos.y).toBeGreaterThan(0);
    expect(pos.x).toBe(180);
  });
  it('puts the label on the left when the river is far from the sea line', () => {
    const { riverY, seaY } = yOf(45);
    expect(riverLabelPos(riverY, seaY).x).toBe(4);
  });
});
