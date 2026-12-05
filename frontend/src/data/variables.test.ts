import { describe, expect, it } from 'vitest';
import { imageryDate, variableById } from './variables';

describe('imageryDate', () => {
  const ndvi = variableById.ndvi.imagery!;
  const snow = variableById.snow.imagery!;
  const humidity = variableById.humidity.imagery!;
  const landcover = variableById.landcover.imagery!;

  it('keeps a month the layer has', () => {
    expect(imageryDate(ndvi, 2024, 7)).toBe('2024-07-01');
  });

  it('shows the nearest month instead of one the product skipped (earlier first on a tie)', () => {
    expect(imageryDate(ndvi, 2025, 4)).toBe('2025-03-01');
    expect(imageryDate(humidity, 2025, 5)).toBe('2025-04-01');
    expect(imageryDate(humidity, 2025, 6)).toBe('2025-07-01');
    expect(imageryDate(snow, 2022, 10)).toBe('2022-09-01');
  });

  it('clamps to the first and last dates the layer has', () => {
    expect(imageryDate(humidity, 2002, 7)).toBe('2002-09-01');
    expect(imageryDate(variableById.seaice.imagery!, 2026)).toBe('2025-09-01');
  });

  it('asks a yearly layer for its one picture of the year, whatever month is picked', () => {
    expect(imageryDate(landcover, 2020, 7)).toBe('2020-01-01');
  });
});
