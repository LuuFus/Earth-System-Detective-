// Two cities (or points) side by side: a fixed set of numbers about people, industry, nature, what
// is happening now and the climate. Snapshots and climate normals, not trends: the Result tab has
// those, for countries too. Each number loads on its own and shows as soon as it arrives, with
// where it was measured (the circle, the centre point, a station, the city).

import { useEffect, useState } from 'react';
import type { Region } from '../../analysis/series';
import type { LiveManifest } from '../../data/live';
import { better, measure, METRICS, type Measure, type MetricDef, type MetricId, type PlaceInput } from '../../data/placeStats';
import { useI18n } from '../../i18n/I18n';
import { regionName } from '../../i18n/format';
import { usePlacesText } from '../../i18n/places';

type Props = { regionA: Region | null; regionB: Region | null; manifest: LiveManifest | null };

const input = (r: Region | null): PlaceInput | null => (r?.kind === 'point' ? { lat: r.lat, lon: r.lon, radiusKm: r.radiusKm, city: r.city } : null);
const keyOf = (p: PlaceInput | null) => (p ? `${p.lat.toFixed(3)},${p.lon.toFixed(3)},${p.radiusKm}` : '');

const BROKEN: Measure = { value: NaN, note: { uk: 'не вдалося отримати', en: 'could not be fetched' }, failed: true };

/** Results of every metric for one place, filled in as they arrive; `retry` asks again for the ones whose source failed. */
function useMeasures(place: PlaceInput | null, manifest: LiveManifest | null) {
  const [out, setOut] = useState<{ key: string; values: Partial<Record<MetricId, Measure>> }>({ key: '', values: {} });
  const key = keyOf(place);
  const hasManifest = !!manifest;
  const run = (ids: MetricId[], keep: boolean) => {
    if (!place) return () => undefined;
    let cancelled = false;
    setOut((o) => ({ key, values: keep && o.key === key ? Object.fromEntries(Object.entries(o.values).filter(([id]) => !ids.includes(id as MetricId))) : {} }));
    for (const id of ids) {
      void measure(id, place, manifest)
        .catch(() => BROKEN)
        .then((v) => !cancelled && setOut((o) => (o.key === key ? { key, values: { ...o.values, [id]: v } } : o)));
    }
    return () => {
      cancelled = true;
    };
  };
  useEffect(
    () => run(METRICS.map((m) => m.id), false),
    // The place is identified by its key; the manifest only matters once it arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, hasManifest],
  );
  const values = out.key === key ? out.values : {};
  const failed = (Object.keys(values) as MetricId[]).filter((id) => values[id]?.failed);
  return { values, failed, retry: () => void run(failed, true) };
}

export function PlaceCompare({ regionA, regionB, manifest }: Props) {
  const { lang } = useI18n();
  const t = usePlacesText().compare;
  const a = input(regionA);
  const b = input(regionB);
  const ma = useMeasures(a, manifest);
  const mb = useMeasures(b, manifest);
  const va = ma.values;
  const vb = mb.values;
  const anyFailed = ma.failed.length + mb.failed.length > 0;
  // A country or a large area: this table is for cities and points; the Result tab takes the whole country.
  if (!a) return <p className="note">{t.onlyPoints}</p>;
  const name = (r: Region | null, slot: string) => (r?.kind === 'point' && r.name ? r.name[lang] : slot);
  const nf = (digits: number) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: digits, minimumFractionDigits: digits });

  const cell = (m: MetricDef, v: Measure | undefined) => {
    if (v === undefined) return <span className="place-cmp__wait">{t.loading}</span>;
    if (v === null) return <span className="place-cmp__none">{t.none}</span>;
    if (!Number.isFinite(v.value)) return <span className="place-cmp__none">{v.note?.[lang] ?? t.none}</span>;
    return (
      <>
        <strong>{nf(m.id === 'pop' ? 0 : m.digits).format(v.value)}</strong>
        {v.note && <small>{v.note[lang]}</small>}
        {v.why && <small className="place-cmp__why">{v.why[lang]}</small>}
      </>
    );
  };

  /**
   * Which side is better (for people), or null: when it does not matter, is not known, is a
   * snapshot of the moment, or the two differ by no more than 10% or the precision shown.
   */
  const verdict = (m: MetricDef, x: Measure | undefined, y: Measure | undefined): 'a' | 'b' | null => better(m, x?.value, y?.value);

  const groups = [...new Set(METRICS.map((m) => m.group))];
  const title = t.title(METRICS.length);
  return (
    <section className="place-cmp" aria-label={title}>
      <h3 className="place-cmp__title">{title}</h3>
      <p className="note">{t.intro}</p>
      {!regionB && <p className="note">{t.pickB}</p>}
      {regionB && !b && <p className="note">{t.notPointB(regionName(regionB, lang), regionB.kind === 'country')}</p>}
      {b && <p className="note">{t.colours}</p>}
      <table className="place-cmp__table">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">
              <span className="place-cmp__slot place-cmp__slot--a">A</span> {name(regionA, 'A')}
              <small>{t.radius(a.radiusKm)}</small>
            </th>
            {b && (
              <th scope="col">
                <span className="place-cmp__slot place-cmp__slot--b">B</span> {name(regionB, 'B')}
                <small>{t.radius(b.radiusKm)}</small>
              </th>
            )}
          </tr>
        </thead>
        {groups.map((g) => (
          <tbody key={g}>
            <tr className="place-cmp__group">
              <th scope="rowgroup" colSpan={b ? 3 : 2}>
                {t.groups[g]}
              </th>
            </tr>
            {METRICS.filter((m) => m.group === g).map((m) => {
              const row = t.rows[m.id];
              const x = va[m.id];
              const y = vb[m.id];
              const win = b ? verdict(m, x, y) : null;
              const max = Math.max(Number.isFinite(x?.value) ? x!.value : 0, Number.isFinite(y?.value) ? y!.value : 0);
              const bar = (v: Measure | undefined) => (v && max > 0 && Number.isFinite(v.value) && v.value >= 0 ? <span className="place-cmp__bar" style={{ width: `${Math.max(3, (100 * v.value) / max)}%` }} /> : null);
              return (
                <tr key={m.id}>
                  <th scope="row" className="place-cmp__row" title={row.help}>
                    {row.label}
                    <small>{row.unit}</small>
                  </th>
                  <td className={win === 'a' ? 'place-cmp__win' : win === 'b' ? 'place-cmp__lose' : undefined}>
                    {cell(m, x)}
                    {b && bar(x)}
                  </td>
                  {b && (
                    <td className={win === 'b' ? 'place-cmp__win' : win === 'a' ? 'place-cmp__lose' : undefined}>
                      {cell(m, y)}
                      {bar(y)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      <details className="place-cmp__help">
        <summary>{lang === 'uk' ? 'Що означає кожен рядок' : 'What each row means'}</summary>
        <dl>
          {METRICS.map((m) => (
            <div key={m.id}>
              <dt>{t.rows[m.id].label}</dt>
              <dd>{t.rows[m.id].help}</dd>
            </div>
          ))}
        </dl>
      </details>
      {anyFailed && (
        <p className="note">
          {t.someFailed}{' '}
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              ma.retry();
              mb.retry();
            }}
          >
            {t.retry}
          </button>
        </p>
      )}
      <p className="legend__src">{t.sources}</p>
    </section>
  );
}
