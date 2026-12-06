import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { soilType } from './soil';

// The test runs without a DOM: soilType only needs window's timers.
vi.stubGlobal('window', globalThis);

const answer = (body: unknown, ok = true) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body })));

describe('soilType', () => {
  afterEach(() => vi.unstubAllGlobals());
  // unstubAllGlobals also drops the window stub: put it back before each test.
  beforeEach(() => vi.stubGlobal('window', globalThis));

  it('keeps the probability and the runners-up', async () => {
    answer({ wrb_class_name: 'Cambisols', wrb_class_probability: [['Cambisols', 24], ['Luvisols', 19], ['Gleysols', 10]] });
    expect(await soilType(48.15, 24.82)).toEqual({ name: 'Cambisols', probability: 24, others: [['Luvisols', 19], ['Gleysols', 10]] });
  });

  it('tells "no soil here" (ISRIC answered with no class) from "no answer"', async () => {
    answer({ wrb_class_name: null });
    expect(await soilType(50.45, 30.55)).toEqual({ name: null, probability: 0, others: [] });
    answer({}, false);
    expect(await soilType(50.45, 30.55)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('down'))));
    expect(await soilType(50.45, 30.55)).toBeNull();
  });
});
