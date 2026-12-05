import { describe, expect, it, vi } from 'vitest';
import { createWants } from './tileWants';

describe('createWants', () => {
  it('cancels a load that no close-up wants any more', () => {
    const w = createWants();
    const cancel = vi.fn();
    w.want('a');
    w.loading('a', cancel);
    w.unwant('a');
    expect(cancel).toHaveBeenCalledOnce();
  });
  it('keeps a load another close-up still wants', () => {
    const w = createWants();
    const cancel = vi.fn();
    w.want('a');
    w.want('a');
    w.loading('a', cancel);
    w.unwant('a');
    expect(cancel).not.toHaveBeenCalled();
    w.unwant('a');
    expect(cancel).toHaveBeenCalledOnce();
  });
  it('never cancels a load something else asked for (the global map, a composite)', () => {
    const w = createWants();
    const cancel = vi.fn();
    w.want('a');
    w.loading('a', cancel);
    w.pin('a');
    w.unwant('a');
    expect(cancel).not.toHaveBeenCalled();
  });
  it('does nothing for a load that already finished', () => {
    const w = createWants();
    const cancel = vi.fn();
    w.want('a');
    w.loading('a', cancel);
    w.done('a');
    w.unwant('a');
    expect(cancel).not.toHaveBeenCalled();
  });
  it('forgets a pin once its load finished, so a later close-up load can be cancelled', () => {
    const w = createWants();
    const first = vi.fn();
    w.loading('a', first);
    w.pin('a');
    w.done('a');
    const second = vi.fn();
    w.want('a');
    w.loading('a', second);
    w.unwant('a');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
  it('ignores an unwant with no want', () => {
    const w = createWants();
    const cancel = vi.fn();
    w.loading('a', cancel);
    w.unwant('a');
    expect(cancel).not.toHaveBeenCalled();
  });
});
