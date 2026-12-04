// A small diagram of what the area's height above the sea means: the sea line at 0 m, the area's ground
// as a column rising from the sea (the area's own lowest–highest range marked on it), the river's level
// with the +3 m and +8 m bands (only when the level is known), and a reference object of known height
// standing on the sea line at the same scale. Nothing is guessed: with no river level there is no river
// line and no bands.

import { pickReference, REF_M } from '../../data/heightRefs';
import { useI18n } from '../../i18n/I18n';
import { useAreaText } from '../../i18n/area';

export type HeightPictureProps = {
  /** Lowest and highest ground of the area, metres above the sea (negative: below it). */
  min: number;
  max: number;
  /** The river's level near the area, or null when unknown. */
  river: number | null;
  /** True while the river level is still being loaded (then "unknown" is not said). */
  riverPending?: boolean;
  /** Optional extra water rise above the river, metres. */
  rise?: number;
};

const W = 360;
const TOP = 24;
const BOTTOM = 150;
const BANDS = [3, 8];

export function HeightPicture({ min, max, river, riverPending = false, rise }: HeightPictureProps) {
  const t = useAreaText().heightPic;
  const { lang } = useI18n();
  // A real minus sign, so a negative number is not mistaken for a range dash.
  const nf = (n: number) => new Intl.NumberFormat(lang === 'uk' ? 'uk-UA' : 'en-GB', { maximumFractionDigits: 0 }).format(n).replace(/^[-\u2212]/, '\u2212');

  const ref = pickReference(max);
  const refH = REF_M[ref];
  const riseM = river !== null && rise !== undefined && rise > 0 ? rise : 0;
  const lo = Math.min(min, 0, river ?? 0);
  const hi = Math.max(max, refH, river === null ? 0 : river + Math.max(...BANDS, riseM), 1);
  const y = (m: number) => BOTTOM - ((m - lo) / (hi - lo)) * (BOTTOM - TOP);
  const y0 = y(0);
  const baseY = y(Math.min(min, 0));
  const maxY = y(max);
  const minY = Math.min(y(min), baseY);
  const rangeTop = Math.min(maxY, minY - 2);
  const range = t.range(nf(min), nf(max), min < 0);
  const refLabel = t.refs[ref];
  const riverY = river === null ? 0 : y(river);
  // The river label goes beside the ground when it would sit on the sea label.
  const riverNearSea = river !== null && Math.abs(riverY - y0) < 13;

  return (
    <figure className="area-height-pic">
      <svg viewBox={`0 0 ${W} ${BOTTOM + 8}`} role="img" aria-label={t.aria(range, river === null ? null : nf(river), refLabel)} preserveAspectRatio="xMidYMid meet">
        <rect className="area-height-pic__sea" x="0" y={y0} width={W} height={Math.max(BOTTOM + 8 - y0, 0)} />
        {river !== null &&
          BANDS.map((b) => (
            <rect key={b} className={`area-height-pic__band area-height-pic__band--${b}`} x="0" y={y(river + b)} width={W} height={Math.max(riverY - y(river + b), 0)} />
          ))}
        <line className="area-height-pic__line" x1="0" x2={W} y1={y0} y2={y0} />
        <text className="area-height-pic__txt" x="4" y={y0 - 4}>
          {t.sea}
        </text>
        {river !== null && (
          <>
            <line className="area-height-pic__river" x1="0" x2={W} y1={riverY} y2={riverY} />
            <text className="area-height-pic__txt" x={riverNearSea ? 170 : 4} y={riverNearSea ? riverY + 11 : riverY - 3}>
              {t.river(nf(river))}
            </text>
            {BANDS.filter((b) => riverY - y(river + b) >= 9).map((b) => (
              <text key={b} className="area-height-pic__txt area-height-pic__txt--dim" x={W - 4} y={y(river + b) + 10} textAnchor="end">
                {t.band(String(b))}
              </text>
            ))}
            {riseM > 0 && (
              <>
                <line className="area-height-pic__rise" x1="0" x2={W} y1={y(river + riseM)} y2={y(river + riseM)} />
                <text className="area-height-pic__txt" x={W - 4} y={y(river + riseM) - 3} textAnchor="end">
                  {t.rise(nf(riseM))}
                </text>
              </>
            )}
          </>
        )}
        <rect className="area-height-pic__land" x="96" y={maxY} width="64" height={Math.max(baseY - maxY, 2)} />
        <rect className="area-height-pic__ground" x="96" y={rangeTop} width="64" height={minY - rangeTop} />
        <text className="area-height-pic__txt" x="128" y={Math.max(rangeTop - 5, 11)} textAnchor="middle">
          {t.ground(range)}
        </text>
        <rect className="area-height-pic__ref" x="250" y={y(refH)} width="40" height={Math.max(y0 - y(refH), 2)} />
        <text className="area-height-pic__txt" x="270" y={Math.max(y(refH) - 5, 11)} textAnchor="middle">
          {refLabel}
        </text>
      </svg>
      {river === null && <figcaption className="note">{riverPending ? t.riverPending : t.riverUnknown}</figcaption>}
    </figure>
  );
}
