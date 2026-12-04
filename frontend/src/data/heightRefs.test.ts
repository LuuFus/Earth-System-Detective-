import { describe, expect, it } from 'vitest';
import { pickReference, REF_M } from './heightRefs';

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
