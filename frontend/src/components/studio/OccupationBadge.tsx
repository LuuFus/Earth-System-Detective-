// A line under a place's name when it is (or was) occupied: since 2014, since 2022, or liberated
// and when. For Ukraine as a whole, the share occupied now. From the DeepState weekly map.

import { whenText } from '../../data/hints';
import { inEarlyNorth, occupiedShare } from '../../data/occupation';
import { useOccHistory, useOccupation } from '../../hooks/useOccupation';
import { useI18n } from '../../i18n/I18n';
import { useStudio } from '../../i18n/useStudio';

export function OccupationBadge({ lat, lon, country }: { lat: number; lon: number; country?: string }) {
  const { lang } = useI18n();
  const t = useStudio().occupation;
  const whole = country === 'UA';
  const place = useOccupation(whole || country ? null : { lat, lon });
  const history = useOccHistory(whole);
  if (whole && history) {
    const last = history.frames[history.frames.length - 1];
    const pct = Math.round(occupiedShare(history) * 100);
    return <p className="occ-badge occ-badge--part">{t.country(pct, whenText({ from: last.date }, lang))}</p>;
  }
  if (!place) return null;
  const o = place.occupation;
  // Occupied in February–March 2022 before the weekly map begins: say the map cannot tell.
  if (o.kind === 'free') return inEarlyNorth(lat, lon) ? <p className="occ-badge occ-badge--free">{t.earlyGap}</p> : null;
  // The weekly map starts in April 2022: a place taken before then shows only the year.
  const firstWeek = place.history.frames.find((f) => !f.pre)?.date;
  const since = (date: string, pre: boolean) => (pre ? t.since2014 : date === firstWeek ? t.since2022 : t.sinceDate(whenText({ from: date }, lang)));
  if (o.kind === 'occupied') return <p className="occ-badge">{t.occupied(since(o.since, o.pre))}</p>;
  const wasPre = place.history.frames[0]?.pre && place.history.frames[0].date === o.since;
  return <p className="occ-badge occ-badge--free">{t.liberated(whenText({ from: o.on }, lang), since(o.since, !!wasPre))}</p>;
}
