// The parts of an event's full page: a photo slider (each photo with its author and licence) and a
// small map of Ukraine with the places the account names: what was hit.

import { useMemo, useState } from 'react';
import { loadCities } from '../../data/cities';
import { loadCountries } from '../../data/geo';
import { useLoaded } from '../../hooks/useLoaded';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';
import type { WarLaunch, WarRoute } from '../../data/warEvents';
import { Icon } from './Icon';

export type SlidePhoto = {
  src: string;
  page: string;
  author: string;
  license: string;
  caption?: string;
};

export function PhotoSlider({ photos }: { photos: SlidePhoto[] }) {
  const t = useStudio().war;
  const [i, setI] = useState(0);
  const n = photos.length;
  const go = (d: number) => setI((k) => (k + d + n) % n);
  if (!n) return null;
  const p = photos[Math.min(i, n - 1)];
  return (
    <figure
      className="slider"
      tabIndex={0}
      aria-roledescription="carousel"
      aria-label={t.photos(n)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === 'ArrowRight') go(1);
      }}
    >
      <div className="slider__frame">
        <img src={p.src} alt={p.caption ?? ''} loading="lazy" />
        {n > 1 && (
          <>
            <button type="button" className="slider__btn slider__btn--prev" aria-label={t.prev} onClick={() => go(-1)}>
              <Icon name="back" size={20} />
            </button>
            <button type="button" className="slider__btn slider__btn--next" aria-label={t.next} onClick={() => go(1)}>
              <Icon name="back" size={20} />
            </button>
            <span className="slider__count">
              {i + 1} / {n}
            </span>
          </>
        )}
      </div>
      <figcaption>
        {p.caption && <span>{p.caption} </span>}
        <a href={p.page} target="_blank" rel="noreferrer">
          {t.photo(p.author, p.license)}
        </a>
      </figcaption>
    </figure>
  );
}

export type Target = {
  name: { uk: string; en: string };
  lat: number;
  lon: number;
};

/** Where a neighbour's name goes on a map around Ukraine, [lat, lon]. */
const NEIGHBOUR_LABEL: Record<string, [number, number]> = {
  RU: [49.6, 41.6],
  BY: [53.1, 27.6],
  MD: [47.3, 28.4],
  RO: [46.0, 24.8],
  PL: [51.6, 20.4],
  SK: [48.75, 19.6],
  HU: [47.2, 19.4],
  BG: [42.8, 25.2],
  TR: [39.6, 33.0],
  GE: [42.1, 43.6],
};

/** The weapons that fly as drones (orange arrows); the rest are missiles (red). */
const DRONES = new Set(['shahed', 'geran3', 'geran4', 'geran5', 'gerbera', 'lancet', 'molniya', 'orion', 'fpv']);
const launchKind = (weapons: string[]): 'drone' | 'missile' | 'both' => {
  const d = weapons.filter((w) => DRONES.has(w)).length;
  return d === 0 ? 'missile' : d === weapons.length ? 'drone' : 'both';
};

/** Launch sites this close are drawn where they are; farther ones (Olenya, Vologda) at the map's edge, towards them. */
const NEAR_LAUNCH: [number, number, number, number] = [41.5, 19.5, 56.5, 50.5];
const UKRAINE_MIDDLE = { lat: 48.8, lon: 31.3 };

/**
 * Ukraine's outline with the event's place, the places its account names, where the missiles were
 * launched from, its route if any, and the big towns around for bearings. Nothing (not even its
 * title) when there is nothing to show.
 */
export function TargetMap({
  title,
  main,
  targets,
  wide,
  route,
  launches = [],
  compact,
}: {
  title: string;
  main: { lat: number; lon: number; mainPlace?: { uk: string; en: string } };
  targets: Target[];
  wide?: boolean;
  route?: WarRoute;
  launches?: WarLaunch[];
  /** In the small card: a smaller heading and a shorter note. */
  compact?: boolean;
}) {
  const { lang } = useI18n();
  const t = useStudio().war;
  const countries = useLoaded(loadCountries);
  const cities = useLoaded(loadCities);
  const ua = countries?.get('UA');
  const hardest = wide && main.mainPlace ? main.mainPlace : null;
  const W = 640;
  const H = 420;
  // One mark a name (a town and its station are both "Kramatorsk"), none on the event's own place
  // or on a stop of the route.
  const near = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, d = 0.05) => Math.abs(a.lat - b.lat) < d && Math.abs(a.lon - b.lon) < d;
  // On a route the numbered stops tell the story; the other places of the account would crowd it.
  const shown = route ? [] : targets.filter((p, i) => targets.findIndex((q) => q.name[lang] === p.name[lang]) === i && !near(p, main, 0.01));
  // The view: around the places when they are close together (one town, one region), else all of
  // Ukraine (and the route's stops abroad). A simple equirectangular view squeezed by the middle latitude.
  const nearLaunches = launches.filter((l) => l.lat >= NEAR_LAUNCH[0] && l.lon >= NEAR_LAUNCH[1] && l.lat <= NEAR_LAUNCH[2] && l.lon <= NEAR_LAUNCH[3]);
  const box = useMemo((): [number, number, number, number] => {
    const viaPts = (route?.via ?? []).flatMap((v) => (v ?? []).map(([lat, lon]) => ({ lat, lon })));
    const pts = [...(wide && !hardest ? [] : [main]), ...shown, ...(route?.stops ?? []), ...viaPts, ...nearLaunches];
    // All of Ukraine, and the launch sites around it.
    const full: [number, number, number, number] = [
      Math.min(44.0, ...nearLaunches.map((l) => l.lat - 0.6)),
      Math.min(22.0, ...nearLaunches.map((l) => l.lon - 1)),
      Math.max(52.6, ...nearLaunches.map((l) => l.lat + 0.6)),
      Math.max(40.4, ...nearLaunches.map((l) => l.lon + 1)),
    ];
    if (!pts.length) return full;
    const lats = pts.map((p) => p.lat);
    const lons = pts.map((p) => p.lon);
    const [s0, n0, w0, e0] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
    if (!route && (e0 - w0 > 8 || n0 - s0 > 5)) return full;
    const cy = (s0 + n0) / 2;
    const cx = (w0 + e0) / 2;
    // One place alone gets a region around it, with its towns for bearings.
    const dy = Math.max((n0 - s0) * (route ? 0.68 : 0.8), 1.7);
    const dx = Math.max((e0 - w0) * (route ? 0.75 : 0.8), 2.6);
    return [cy - dy, cx - dx, cy + dy, cx + dx];
    // Recomputed when the places change, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [main.lat, main.lon, wide, shown.length, route, nearLaunches.length]);
  const [s, w, n, e] = box;
  const k = Math.cos(((s + n) / 2 / 180) * Math.PI);
  const sc = Math.min(W / ((e - w) * k), H / (n - s));
  const ox = (W - (e - w) * k * sc) / 2;
  const oy = (H - (n - s) * sc) / 2;
  const x = (lon: number) => ox + (lon - w) * k * sc;
  const y = (lat: number) => oy + (n - lat) * sc;
  // What the picture shows, wider than the box on its long side.
  const [vs, vw, vn, ve] = [s - oy / sc, w - ox / (k * sc), n + oy / sc, e + ox / (k * sc)];
  const outline = useMemo(() => {
    if (!ua) return '';
    return ua.rings
      .map((r) => {
        let d = '';
        for (let i = 0; i < r.length; i += 2) d += `${i ? 'L' : 'M'}${x(r[i]).toFixed(1)},${y(r[i + 1]).toFixed(1)}`;
        return `${d}Z`;
      })
      .join('');
    // The projection follows the box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ua, s, w, n, e]);
  // The neighbours, faint, so that a stop abroad (Anapa, Gomel) stands in its country, named.
  const neighbours = useMemo(() => {
    if (!countries) return [];
    const out: {
      code: string;
      d: string;
      name: string;
      at: [number, number] | null;
    }[] = [];
    for (const c of countries.values()) {
      if (c.code === 'UA' || !c.box || c.box[0] > vn || c.box[2] < vs || c.box[1] > ve || c.box[3] < vw) continue;
      let d = '';
      for (const r of c.rings) {
        let rs = '';
        let inView = false;
        for (let i = 0; i < r.length; i += 2) {
          if (r[i] >= vw - 1 && r[i] <= ve + 1 && r[i + 1] >= vs - 1 && r[i + 1] <= vn + 1) inView = true;
          rs += `${i ? 'L' : 'M'}${x(r[i]).toFixed(1)},${y(r[i + 1]).toFixed(1)}`;
        }
        if (inView) d += `${rs}Z`;
      }
      if (!d) continue;
      // The name at a point well inside the country near Ukraine (Russia's own label is in Siberia).
      const [la, lo] = NEIGHBOUR_LABEL[c.code] ?? c.label;
      const at: [number, number] | null = la > vs + 0.4 && la < vn - 0.4 && lo > vw + 1.2 && lo < ve - 1.2 ? [x(lo), y(la)] : null;
      out.push({ code: c.code, d, name: c[lang], at });
    }
    return out;
    // The projection follows the box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countries, lang, s, w, n, e]);
  // The town of the event's place (within 30 km), named by the mark; and the biggest towns in view
  // as faint references when the account names few places.
  const mainTown = useMemo(() => {
    if (hardest) return hardest[lang];
    if (!cities || wide || route) return null;
    let best: { name: string; d: number } | null = null;
    for (const c of cities) {
      const d = Math.hypot(c.lat - main.lat, (c.lon - main.lon) * Math.cos((main.lat * Math.PI) / 180)) * 111;
      if (d < 30 && (!best || d < best.d)) best = { name: c[lang], d };
    }
    // A village or the outskirts: the town with how far it is, so it does not read as the town itself.
    if (!best) return null;
    return best.d > 4 ? `${best.name} · ${Math.round(best.d)} ${lang === 'uk' ? 'км' : 'km'}` : best.name;
    // The town hit hardest is named as it is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities, wide, route, main.lat, main.lon, lang, hardest]);
  const refs = useMemo(() => {
    if (!cities || route || shown.length >= 5) return [];
    const marks = [...(wide ? [] : [main]), ...shown];
    const out: { name: string; lat: number; lon: number }[] = [];
    for (const c of cities) {
      if (c.code !== 'UA' || c.lat < vs + 0.25 || c.lat > vn - 0.25 || c.lon < vw + 0.4 || c.lon > ve - 0.4) continue;
      if (marks.some((p) => Math.abs(p.lat - c.lat) < 0.2 && Math.abs(p.lon - c.lon) < 0.3)) continue;
      out.push({ name: c[lang], lat: c.lat, lon: c.lon });
      if (out.length >= 6) break;
    }
    return out;
    // The view and the places decide; recomputed with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities, route, shown.length, wide, main.lat, main.lon, lang, s, w, n, e]);
  if (!shown.length && wide && !route && !launches.length) return null;
  // Every dot is an obstacle; a name tries six places around its dot and is left off when none is
  // free (the dot stays, its name in a tooltip). Route stops are placed first, then the most named places.
  type Box = [number, number, number, number];
  const taken: Box[] = [
    ...(wide && !hardest ? [] : [[x(main.lon) - 12, y(main.lat) - 12, x(main.lon) + 12, y(main.lat) + 12] as Box]),
    ...shown.map((p) => [x(p.lon) - 6, y(p.lat) - 6, x(p.lon) + 6, y(p.lat) + 6] as Box),
    ...(route?.stops ?? []).map((p) => [x(p.lon) - 10, y(p.lat) - 10, x(p.lon) + 10, y(p.lat) + 10] as Box),
    ...refs.map((p) => [x(p.lon) - 3, y(p.lat) - 3, x(p.lon) + 3, y(p.lat) + 3] as Box),
  ];
  const place = (name: string, px: number, py: number, gap: number) => {
    const lw = name.length * 7.4 + 4;
    const tries: [number, number][] = [
      [gap, 4],
      [gap, 18],
      [gap, -10],
      [-lw - gap, 4],
      [-lw / 2, -gap - 4],
      [-lw / 2, gap + 14],
    ];
    for (const [dx, dy] of tries) {
      const bx = px + dx;
      const by = py + dy;
      const rect: Box = [bx, by - 12, bx + lw, by + 3];
      if (rect[0] >= 0 && rect[2] <= W && rect[1] >= 0 && rect[3] <= H && !taken.some((q) => rect[0] < q[2] && rect[2] > q[0] && rect[1] < q[3] && rect[3] > q[1])) {
        taken.push(rect);
        return { x: bx, y: by };
      }
    }
    return null;
  };
  // Arrows from where the missiles and drones were launched towards the place hit (for a wave, the
  // place of the account nearest to the site): a sketch of directions, not of tracks. A site off the
  // map starts at its edge.
  const aimFor = (l: WarLaunch) => {
    if (!wide) return main;
    if (!shown.length) return UKRAINE_MIDDLE;
    return shown.reduce((a, p) => (Math.hypot(p.lat - l.lat, p.lon - l.lon) < Math.hypot(a.lat - l.lat, a.lon - l.lon) ? p : a), shown[0]);
  };
  // Each site towards the place nearest to it; the town hit hardest also from the two sites
  // nearest to it, so its own arrows are there even when other targets lie closer to the border.
  const flightsTo: { l: WarLaunch; aimAt: { lat: number; lon: number }; key: string }[] = launches.map((l) => ({ l, aimAt: aimFor(l), key: l.name.en }));
  if (hardest) {
    const toMain = (l: WarLaunch) => Math.hypot(l.lat - main.lat, (l.lon - main.lon) * 0.66);
    for (const l of [...launches].sort((a, b) => toMain(a) - toMain(b)).slice(0, 2)) {
      if (!flightsTo.some((f) => f.l === l && near(f.aimAt, main, 0.05))) flightsTo.push({ l, aimAt: main, key: `${l.name.en}→main` });
    }
  }
  const arrows = flightsTo.map(({ l, aimAt, key }) => {
    const [ax, ay] = [x(aimAt.lon), y(aimAt.lat)];
    let [sx, sy] = [x(l.lon), y(l.lat)];
    const m = 16;
    let far = false;
    if (sx < m || sx > W - m || sy < m || sy > H - m) {
      // Where the line from the aim towards the site leaves the picture.
      let t = 1;
      if (sx < m) t = Math.min(t, (ax - m) / (ax - sx));
      if (sx > W - m) t = Math.min(t, (W - m - ax) / (sx - ax));
      if (sy < m) t = Math.min(t, (ay - m) / (ay - sy));
      if (sy > H - m) t = Math.min(t, (H - m - ay) / (sy - ay));
      [sx, sy] = [ax + (sx - ax) * t, ay + (sy - ay) * t];
      far = true;
    }
    const len = Math.hypot(ax - sx, ay - sy) || 1;
    const stop = Math.min(18, len / 3);
    const [ex, ey] = [ax - ((ax - sx) / len) * stop, ay - ((ay - sy) / len) * stop];
    // A gentle bow to one side, as a flight path rather than a ruler line.
    const bow = Math.min(40, len * 0.12);
    const [cx, cy] = [(sx + ex) / 2 - ((ey - sy) / len) * bow, (sy + ey) / 2 + ((ex - sx) / len) * bow];
    return { l, key, sx, sy, d: `M${sx.toFixed(1)},${sy.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`, far, kind: launchKind(l.weapons) };
  });
  const approx = arrows.some((a) => a.l.approx);
  const sourced = arrows.some((a) => !a.l.approx);
  const kinds = new Set(arrows.map((a) => a.kind));
  for (const a of arrows) taken.push([a.sx - 7, a.sy - 7, a.sx + 7, a.sy + 7]);
  const stopLabels = (route?.stops ?? []).map((p, i) => place(`${i + 1}. ${p.name[lang]}`, x(p.lon), y(p.lat), 12));
  const mainLabel = mainTown ? place(mainTown, x(main.lon), y(main.lat), 14) : null;
  const launchLabels = arrows.map((a, i) => (arrows.findIndex((b) => b.l === a.l) === i ? place(a.l.name[lang], a.sx, a.sy, 9) : null));
  const labels = shown.map((p) => place(p.name[lang], x(p.lon), y(p.lat), 8));
  const refLabels = refs.map((p) => place(p.name, x(p.lon), y(p.lat), 5));
  const leg = (a: { lat: number; lon: number }, b: { lat: number; lon: number }, mode: 'bus' | 'plane', via?: [number, number][] | null) => {
    const [x1, y1, x2, y2] = [x(a.lon), y(a.lat), x(b.lon), y(b.lat)];
    if (via?.length) {
      // A smooth way through the given points (Catmull-Rom as cubic Béziers).
      const p = [[x1, y1], ...via.map(([lat, lon]) => [x(lon), y(lat)]), [x2, y2]];
      let d = `M${p[0][0].toFixed(1)},${p[0][1].toFixed(1)}`;
      for (let i = 0; i < p.length - 1; i++) {
        const [p0, p1, p2, p3] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
        const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
      }
      return d;
    }
    if (mode === 'bus') return `M${x1.toFixed(1)},${y1.toFixed(1)}L${x2.toFixed(1)},${y2.toFixed(1)}`;
    // A flight: an arc bowed to the right of its way.
    const mx = (x1 + x2) / 2 + (y2 - y1) * 0.35;
    const my = (y1 + y2) / 2 - (x2 - x1) * 0.35;
    return `M${x1.toFixed(1)},${y1.toFixed(1)}Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
  };
  return (
    <section>
      {compact ? <h3>{title}</h3> : <h2>{title}</h2>}
      <figure className={`target-map${compact ? ' target-map--compact' : ''}`}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t.mapLabel}>
          {neighbours.map((c) => (
            <path key={c.code} d={c.d} className="target-map__neighbour" fillRule="evenodd" />
          ))}
          <path d={outline} className="target-map__land" fillRule="evenodd" />
          {neighbours.map(
            (c) =>
              c.at && (
                <text key={`${c.code}-name`} x={c.at[0]} y={c.at[1]} className="target-map__country" textAnchor="middle">
                  {c.name}
                </text>
              ),
          )}
          <defs>
            {(['drone', 'missile', 'both'] as const).map((k) => (
              <marker key={k} id={`target-map-head-${k}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0,0L10,5L0,10z" className={`target-map__head target-map__head--${k}`} />
              </marker>
            ))}
          </defs>
          {arrows.map((a) => (
            <g key={a.key} className={`target-map__launch target-map__launch--${a.kind}${a.far ? ' target-map__launch--far' : ''}${a.l.approx ? ' target-map__launch--approx' : ''}`}>
              <path d={a.d} markerEnd={`url(#target-map-head-${a.kind})`} />
              <rect x={a.sx - 5} y={a.sy - 5} width={10} height={10} transform={`rotate(45 ${a.sx} ${a.sy})`}>
                <title>{a.l.name[lang]}</title>
              </rect>
            </g>
          ))}
          {arrows.map(
            (a, i) =>
              launchLabels[i] && (
                <text key={`${a.key}-name`} className="target-map__launch-name" x={launchLabels[i]!.x} y={launchLabels[i]!.y}>
                  {a.l.name[lang]}
                </text>
              ),
          )}
          {refs.map((p, i) => (
            <g key={`ref-${p.name}`} className="target-map__ref">
              <circle cx={x(p.lon)} cy={y(p.lat)} r={2.5} />
              {refLabels[i] && (
                <text x={refLabels[i]!.x} y={refLabels[i]!.y}>
                  {p.name}
                </text>
              )}
            </g>
          ))}
          {route?.legs.map((mode, i) => (
            <path key={i} d={leg(route.stops[i], route.stops[i + 1], mode, route.via?.[i])} className={`target-map__leg target-map__leg--${mode}`} />
          ))}
          {shown.map((p, i) => (
            <g key={`${p.name.en}-${i}`} className="target-map__place">
              <circle cx={x(p.lon)} cy={y(p.lat)} r={5}>
                <title>{p.name[lang]}</title>
              </circle>
              {labels[i] && (
                <text x={labels[i]!.x} y={labels[i]!.y}>
                  {p.name[lang]}
                </text>
              )}
            </g>
          ))}
          {(!wide || hardest) && !route && (
            <g className="target-map__main">
              <circle cx={x(main.lon)} cy={y(main.lat)} r={11} />
              <circle cx={x(main.lon)} cy={y(main.lat)} r={4} />
              {mainLabel && (
                <text className="target-map__main-name" x={mainLabel.x} y={mainLabel.y}>
                  {mainTown}
                </text>
              )}
            </g>
          )}
          {route?.stops.map((p, i) => (
            <g key={`stop-${i}`} className="target-map__stop">
              <circle cx={x(p.lon)} cy={y(p.lat)} r={9} />
              <text className="target-map__stop-n" x={x(p.lon)} y={y(p.lat) + 4} textAnchor="middle">
                {i + 1}
              </text>
              {stopLabels[i] && (
                <text x={stopLabels[i]!.x} y={stopLabels[i]!.y}>
                  {p.name[lang]}
                </text>
              )}
            </g>
          ))}
        </svg>
        <figcaption className="legend__src">
          {route ? (
            <>
              {t.routeNote} {route.sources[0]?.work}:{' '}
              {route.sources.map((src, i) => (
                <span key={src.url}>
                  {i > 0 && ', '}
                  <a href={src.url} target="_blank" rel="noreferrer" title={src.title}>
                    {src.title}
                  </a>
                </span>
              ))}
            </>
          ) : (
            <>
              {arrows.length > 0 && (
                <span className="target-map__key">
                  {(['drone', 'missile', 'both'] as const)
                    .filter((k) => kinds.has(k))
                    .map((k) => (
                      <span key={k} className={`target-map__swatch target-map__swatch--${k}`}>
                        {t.launchKinds[k]}
                      </span>
                    ))}
                </span>
              )}
              {!compact && (shown.length ? t.mapNote : t.mapOnly)}
              {sourced && ` ${compact ? t.launchSourced + '.' : t.launchNote}`}
              {approx && ` ${t.launchApprox}`}
            </>
          )}
        </figcaption>
      </figure>
    </section>
  );
}
