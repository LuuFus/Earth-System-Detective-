// Filled pictograms for the marks of the war and of fire: one drawing for the globe, the 2D map
// (drawn into its sprite) and the legends, so a mark reads the same everywhere. A 20-unit box, white
// on the mark's colour; small enough to stay legible at 14 px, where line icons turn to scribbles.

export type Glyph = { d: string; rule?: 'evenodd' | 'nonzero' };

type Pt = [number, number];
/** A polygon given along its own axis (x towards the nose), turned to `angle` and set at (cx, cy). */
function shape(points: Pt[], cx: number, cy: number, angle: number): string {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return `M${points.map(([x, y]) => `${(cx + x * c - y * s).toFixed(2)} ${(cy + x * s + y * c).toFixed(2)}`).join(' ')}Z`;
}
/** A missile: pointed nose, body, swept tail fins. */
function missile(cx: number, cy: number, length: number, width: number, angle: number): string {
  const [l, w] = [length / 2, width / 2];
  const nose = width * 1.05;
  const fin = width * 1.35;
  const span = width * 0.8;
  // Nose, body, then each fin swept back from the body to the tail.
  return shape([[l, 0], [l - nose, w], [-l + fin, w], [-l - 0.4, w + span], [-l + 0.6, w], [-l + 0.6, -w], [-l - 0.4, -w - span], [-l + fin, -w], [l - nose, -w]], cx, cy, angle);
}
/** A Shahed-type drone from above: a delta wing with a notched tail. */
function delta(cx: number, cy: number, size: number, angle: number): string {
  return shape([[size, 0], [-size * 0.72, size * 0.92], [-size * 0.38, 0], [-size * 0.72, -size * 0.92]], cx, cy, angle);
}
// Coming down to the left, as on the warning maps.
const DOWN = (3 * Math.PI) / 4;

export const GLYPHS: Record<string, Glyph> = {
  // A massive attack: a missile and a Shahed-type drone flying in together.
  barrage: { d: missile(8.6, 8.6, 15.5, 2.9, DOWN) + delta(14.6, 14.4, 4.2, DOWN) },
  // A strike: a burst.
  blast: { d: 'M10 1.6l1.9 5 4.6-2.6-2.1 4.7 5 1.3-5 1.6 2.1 4.6-4.6-2.4L10 18.4l-1.9-4.6-4.6 2.4 2.1-4.6-5-1.6 5-1.3-2.1-4.7 4.6 2.6Z' },
  // The dead of the occupation: a candle.
  memorial: { d: 'M7.9 9.2h4.2v7.6H7.9ZM10 1.8c1.7 1.7 1.8 3.5 0 5.6-1.8-2.1-1.7-3.9 0-5.6ZM5.2 17.4h9.6v1.4H5.2Z' },
  // A refinery: a tank, a distillation column and its flare.
  refinery: { d: 'M2 16.6h16v1.6H2ZM12.4 6.6h3.2v9.2h-3.2ZM3.2 11.4c0-1.1 1.5-1.8 3.3-1.8s3.3.7 3.3 1.8v4.4H3.2ZM14 1.4c1.5 1.4 1.6 2.9 0 4.6-1.6-1.7-1.5-3.2 0-4.6Z' },
  // A fire: a flame with its bright heart cut out.
  flame: {
    d: 'M10 18.6c3.4 0 5.6-2.4 5.6-5.6 0-3.8-2.9-5.8-3.8-9.5-1.9 1.6-2.7 3.6-2.6 5.6-1.1-.7-1.8-1.8-2-3.1-1.4 1.6-2.8 3.7-2.8 7 0 3.2 2.2 5.6 5.6 5.6Zm0-1.6c-1.5 0-2.5-1.1-2.5-2.5 0-1.5 1.2-2.4 1.8-3.9 1 .8 3.2 2.1 3.2 3.9 0 1.4-1 2.5-2.5 2.5Z',
    rule: 'evenodd',
  },
  // A strike that set something on fire: a flame under its smoke.
  smoke: {
    d: 'M5.4 8.2a2.5 2.5 0 0 1 .2-5 3.4 3.4 0 0 1 6.3-.9 2.7 2.7 0 0 1 3.4 3.2 1.9 1.9 0 0 1-.6 3.7H5.6ZM10 18.8c2.6 0 4.3-1.8 4.3-4.3 0-2.6-2-3.9-2.7-6.2-1.4 1.2-2 2.6-2 4.1-.8-.5-1.3-1.3-1.5-2.2-1.1 1.2-2.1 2.8-2.1 4.3 0 2.5 1.7 4.3 4 4.3Z',
  },
};

// ---------- weapons, each drawn as what it is ----------

const UP = -Math.PI / 2;
/** A small aircraft from above (Liutyi, FP-1, Orion): fuselage, straight wings, a tail. */
function plane(cx: number, cy: number, size: number): string {
  const k = size / 8;
  const body = shape([[8 * k, 0], [5.5 * k, 0.9 * k], [-6.5 * k, 0.8 * k], [-6.5 * k, -0.8 * k], [5.5 * k, -0.9 * k]], cx, cy, UP);
  const wings = shape([[2 * k, 8 * k], [3.4 * k, 8 * k], [3.4 * k, -8 * k], [2 * k, -8 * k]], cx, cy, UP);
  const tail = shape([[-4.6 * k, 3.4 * k], [-3.6 * k, 3.4 * k], [-3.6 * k, -3.4 * k], [-4.6 * k, -3.4 * k]], cx, cy, UP);
  return body + wings + tail;
}
/** A cruise missile from above: a long body with short wings at its middle. */
function cruise(cx: number, cy: number, length: number, angle: number): string {
  const w = length * 0.13;
  const wings = shape([[length * 0.06, w * 0.5], [-length * 0.1, w * 2.4], [-length * 0.16, w * 2.4], [-length * 0.06, w * 0.5], [-length * 0.06, -w * 0.5], [-length * 0.16, -w * 2.4], [-length * 0.1, -w * 2.4], [length * 0.06, -w * 0.5]], cx, cy, angle);
  return missile(cx, cy, length, w, angle) + wings;
}
/** A quadcopter (FPV): four rotors on an X. */
const QUAD =
  'M9 8.6 5.6 5.2 6.6 4.2 10 7.6 13.4 4.2 14.4 5.2 11 8.6 11 11.4 14.4 14.8 13.4 15.8 10 12.4 6.6 15.8 5.6 14.8 9 11.4Z' +
  'M5 2a3 3 0 1 1 0 6 3 3 0 1 1 0-6Zm10 0a3 3 0 1 1 0 6 3 3 0 1 1 0-6ZM5 12a3 3 0 1 1 0 6 3 3 0 1 1 0-6Zm10 0a3 3 0 1 1 0 6 3 3 0 1 1 0-6Z';

Object.assign(GLYPHS, {
  // Shahed-type drones (Geran-2, -3, -4, Gerbera): a delta wing, nose up.
  'w-delta': { d: delta(10, 10.4, 8.2, UP) },
  'w-plane': { d: plane(10, 10, 8.4) },
  'w-fpv': { d: QUAD },
  'w-cruise': { d: cruise(10, 10, 17, -Math.PI / 4) },
  // A ballistic missile standing up: nose, body and big tail fins.
  'w-ballistic': { d: missile(10, 10, 17.5, 3.4, UP) },
  // A bomb falling: a teardrop body nose down, its tail fins in a box.
  'w-bomb': { d: 'M10 18.6c1.9 0 3.2-1.6 3.2-4.4V9.2c0-1.6-1.4-3-3.2-3s-3.2 1.4-3.2 3v5c0 2.8 1.3 4.4 3.2 4.4ZM7.2 1.4h5.6v3.6H7.2Zm1.6 3.6h2.4v1.6H8.8Z' },
  // An artillery shell: a pointed nose and a band.
  'w-shell': { d: 'M10 1.6c1.9 1.8 2.9 4.2 2.9 7v8.4H7.1V8.6c0-2.8 1-5.2 2.9-7ZM6.6 17.8h6.8v1.4H6.6Z' },
  // Cluster rockets (Uragan, Smerch): three in a salvo.
  'w-cluster': { d: missile(5, 11, 13, 2.4, UP) + missile(10, 9, 13, 2.4, UP) + missile(15, 11, 13, 2.4, UP) },
});

/** Each weapon's look: what kind of thing it is. */
const WEAPON_GLYPH: Record<string, string> = {
  shahed: 'w-delta',
  geran3: 'w-delta',
  geran4: 'w-delta',
  gerbera: 'w-delta',
  liutyi: 'w-plane',
  fp1: 'w-plane',
  orion: 'w-plane',
  molniya: 'w-plane',
  lancet: 'w-plane',
  fpv: 'w-fpv',
  kh101: 'w-cruise',
  kalibr: 'w-cruise',
  iskanderk: 'w-cruise',
  kh59: 'w-cruise',
  kh22: 'w-cruise',
  oniks: 'w-cruise',
  zircon: 'w-cruise',
  neptune: 'w-cruise',
  flamingo: 'w-cruise',
  banderol: 'w-cruise',
  geran5: 'w-cruise',
  iskander: 'w-ballistic',
  kn23: 'w-ballistic',
  kinzhal: 'w-ballistic',
  s300: 'w-ballistic',
  tochka: 'w-ballistic',
  oreshnik: 'w-ballistic',
  kab: 'w-bomb',
  bomb: 'w-bomb',
  umpb: 'w-bomb',
  artillery: 'w-shell',
  cluster: 'w-cluster',
};
export const weaponGlyph = (id: string) => WEAPON_GLYPH[id] ?? 'w-cruise';

export const hasGlyph = (name: string) => name in GLYPHS;

/** A glyph as an SVG string (for marks made outside React, such as the globe's). */
export function glyphSvg(name: string, size: number): string {
  const g = GLYPHS[name];
  return `<svg viewBox="0 0 20 20" width="${size}" height="${size}" focusable="false" aria-hidden="true"><path d="${g.d}" fill="currentColor" fill-rule="${g.rule ?? 'nonzero'}"/></svg>`;
}

/** The round badge of a kind: its colour, a white ring and the glyph, as in the map's legend. */
export function GlyphBadge({ name, color, size = 22 }: { name: string; color: string; size?: number }) {
  const g = GLYPHS[name];
  return (
    <span className="glyph-badge" style={{ ['--hint' as string]: color, width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 20 20" width={Math.round(size * 0.62)} height={Math.round(size * 0.62)} focusable="false">
        <path d={g.d} fill="currentColor" fillRule={g.rule ?? 'nonzero'} />
      </svg>
    </span>
  );
}

/**
 * The badge drawn into a canvas `size` px wide: a disc of `color` with a white ring and a soft shadow,
 * the glyph in white. `ring` overrides the ring's colour (Ukraine's own refineries ring in orange).
 */
export function drawGlyphBadge(name: string, color: string, size: number, ring = '#ffffff'): ImageData {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const r = size / 2 - size * 0.09;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = size * 0.08;
  ctx.shadowOffsetY = size * 0.03;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = size * 0.055;
  ctx.strokeStyle = ring;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, r, 0, Math.PI * 2);
  ctx.stroke();
  const g = GLYPHS[name];
  const k = (r * 1.22) / 20;
  ctx.translate(size / 2 - 10 * k, size / 2 - 10 * k);
  ctx.scale(k, k);
  ctx.fillStyle = '#ffffff';
  ctx.fill(new Path2D(g.d), g.rule ?? 'nonzero');
  return ctx.getImageData(0, 0, size, size);
}
