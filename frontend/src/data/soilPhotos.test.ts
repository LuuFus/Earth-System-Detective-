import { describe, expect, it } from 'vitest';
import { WRB_GROUPS } from './areaVerdict';
import { soilPhotos } from './soilPhotos';
import { SOIL_TRAITS } from '../i18n/areaExplain';
import type { Text } from './variables';

const filled = (t: Text) => t.uk.trim() !== '' && t.en.trim() !== '';

describe('SOIL_TRAITS', () => {
  it('knows the 32 soil groups of the fertility table', () => {
    expect(WRB_GROUPS).toHaveLength(32);
    expect(WRB_GROUPS).toContain('Kastanozems');
  });

  it('says what every group is good and bad for and where it is, in both languages', () => {
    for (const g of WRB_GROUPS) {
      const t = SOIL_TRAITS[g];
      expect(t, g).toBeDefined();
      expect(t.plus.length, g).toBeGreaterThanOrEqual(1);
      expect(t.minus.length, g).toBeGreaterThanOrEqual(1);
      for (const x of [...t.plus, ...t.minus, t.where]) expect(filled(x), `${g}: ${x.uk} / ${x.en}`).toBe(true);
    }
  });

  it('describes no group the table does not have', () => {
    expect(Object.keys(SOIL_TRAITS).filter((g) => !WRB_GROUPS.includes(g))).toEqual([]);
  });
});

describe('soilPhotos', () => {
  it('credits every photo with its author and a free licence', () => {
    for (const [g, p] of Object.entries(soilPhotos)) {
      expect(WRB_GROUPS, g).toContain(g);
      expect(p, g).toBeDefined();
      expect(p!.file.trim(), g).not.toBe('');
      expect(p!.author.trim(), g).not.toBe('');
      expect(p!.license.trim(), g).not.toBe('');
      expect(p!.license, g).toMatch(/CC|Public domain|PD/i);
      expect(filled(p!.caption), g).toBe(true);
    }
  });

  it('shows the soils of the Ukrainian steppe', () => {
    for (const g of ['Chernozems', 'Kastanozems']) expect(soilPhotos[g], g).toBeDefined();
  });
});
