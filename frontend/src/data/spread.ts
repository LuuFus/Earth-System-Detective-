// Marks that stand on the same place (several strikes on Kyiv given the city's own coordinates)
// would hide each other however close one comes. Each group of marks within a few kilometres is
// laid out around its middle on a sunflower spiral, the first one in the middle, so up close every
// mark can be seen and clicked; far out they are grouped anyway.

/** Within this many degrees of latitude marks count as one place. */
const SAME = 0.05;
/** The spiral's step: about 3 km between neighbours. */
const STEP = 0.03;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function spreadPoints<T extends { lat: number; lon: number }>(list: T[]): { lat: number; lon: number }[] {
  const out = list.map((p) => ({ lat: p.lat, lon: p.lon }));
  const groups = new Map<string, number[]>();
  list.forEach((p, i) => {
    const key = `${Math.round(p.lat / SAME)}|${Math.round(p.lon / SAME)}`;
    const g = groups.get(key);
    if (g) g.push(i);
    else groups.set(key, [i]);
  });
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const lat0 = g.reduce((a, i) => a + list[i].lat, 0) / g.length;
    const lon0 = g.reduce((a, i) => a + list[i].lon, 0) / g.length;
    const k = 1 / Math.cos((lat0 * Math.PI) / 180);
    g.forEach((i, n) => {
      const r = STEP * Math.sqrt(n);
      out[i] = { lat: lat0 + r * Math.sin(n * GOLDEN), lon: lon0 + r * Math.cos(n * GOLDEN) * k };
    });
  }
  return out;
}
