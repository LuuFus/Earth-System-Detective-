// A small diagram of what the area's height above the sea means: the sea line at 0 m, the area's ground
// from its lowest to its highest point, the river's level with the +3 m and +8 m bands (only when the
// level is known), and a reference object of known height at the same scale. Nothing is guessed:
// with no river level there is no river line and no bands.

import { pickReference, REF_M } from '../../data/heightRefs';
import { useI18n } from '../../i18n/I18n';
import { useAreaText } from '../../i18n/area';

export type HeightPictureProps = {
  /** Lowest and highest ground of the area, metres above the sea (negative: below it). */
  min: number;
  max: number;
  /** The river's level near the area, or null when unknown. */
  river: number | null;
  /** Optional extra water rise above the river, metres. */
  rise?: number;
};

const W = 360;
const TOP = 24;
const BOTTOM = 150;
const BANDS = [3, 8];

export function HeightPicture({ min, max, river, rise }: HeightPictureProps) {
  const t = useAreaText().heightPic;
  const { lang } = useI18n();
  const nf = (n: number) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 0 }).format(n);

  const ref = pickReference(max);
  const refH = REF_M[ref];
  const hasRise = river !== null && rise !== undefined && rise > 0;
  const lo = Math.min(min, 0);
  const hi = Math.max(max, refH, river ?? 0, 1);
  const y = (m: number) => BOTTOM - ((m - lo) / (hi - lo)) * (BOTTOM - TOP);
  const y0 = y(0);
  const ground = { top: y(max), bottom: y(min) };
  const groundH = Math.max(ground.bottom - ground.top, 2);
  const range = `${nf(min)}–${nf(max)}`;
  const refLabel = t.refs[ref];

  return (
    <figure className="area-height-pic">
      <svg viewBox={`0 0 ${W} ${BOTTOM + 8}`} role="img" aria-label={t.aria(range, river === null ? null : nf(river), refLabel)} preserveAspectRatio="xMidYMid meet">
        <rect className="area-height-pic__sea" x="0" y={y0} width={W} height={Math.max(BOTTOM + 8 - y0, 0)} />
        {river !== null &&
          BANDS.map((b) => (
            <rect key={b} className={`area-height-pic__band area-height-pic__band--${b}`} x="0" y={y(river + b)} width={W} height={Math.max(y(river) - y(river + b), 0)} />
          ))}
        <line className="area-height-pic__line" x1="0" x2={W} y1={y0} y2={y0} />
        <text className="area-height-pic__txt" x="4" y={y0 + 12}>
          {t.sea}
        </text>
        {river !== null && (
          <>
            <line className="area-height-pic__river" x1="0" x2={W} y1={y(river)} y2={y(river)} />
            <text className="area-height-pic__txt" x="4" y={y(river) - 3}>
              {t.river(nf(river))}
            </text>
            {BANDS.filter((b) => y(river) - y(river + b) >= 9).map((b) => (
              <text key={b} className="area-height-pic__txt area-height-pic__txt--dim" x={W - 4} y={y(river + b) + 10} textAnchor="end">
                {t.band(String(b))}
              </text>
            ))}
            {hasRise && (
              <>
                <line className="area-height-pic__rise" x1="0" x2={W} y1={y(river + rise)} y2={y(river + rise)} />
                <text className="area-height-pic__txt" x={W - 4} y={y(river + rise) - 3} textAnchor="end">
                  {t.rise(nf(rise))}
                </text>
              </>
            )}
          </>
        )}
        <rect className="area-height-pic__ground" x="96" y={ground.top} width="64" height={groundH} />
        <text className="area-height-pic__txt" x="128" y={Math.max(ground.top - 5, 11)} textAnchor="middle">
          {t.ground(range)}
        </text>
        <rect className="area-height-pic__ref" x="250" y={y(refH)} width="40" height={y0 - y(refH)} />
        <text className="area-height-pic__txt" x="270" y={Math.max(y(refH) - 5, 11)} textAnchor="middle">
          {refLabel}
        </text>
      </svg>
      {river === null && <figcaption className="note">{t.riverUnknown}</figcaption>}
    </figure>
  );
}
