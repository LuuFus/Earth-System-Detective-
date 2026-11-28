// The occupation story of a place, for any page that names it: the history (1.7 MB) is loaded
// only once a place in or near Ukraine asks for it.

import { useEffect, useMemo, useState } from 'react';
import { loadOccHistory, type OccHistory } from '../data/frontHistory';
import { nearUkraine, occupationAt, type Occupation } from '../data/occupation';

let shared: OccHistory | null = null;

export function useOccHistory(wanted: boolean): OccHistory | null {
  const [history, setHistory] = useState<OccHistory | null>(shared);
  useEffect(() => {
    if (!wanted || shared) return;
    let cancelled = false;
    loadOccHistory()
      .then((h) => {
        shared = h;
        if (!cancelled) setHistory(h);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [wanted]);
  return history ?? shared;
}

/** The occupation of a place, or null while unknown or far from Ukraine. */
export function useOccupation(place: { lat: number; lon: number } | null): { occupation: Occupation; history: OccHistory } | null {
  const near = !!place && nearUkraine(null, place.lat, place.lon);
  const history = useOccHistory(near);
  const lat = place?.lat;
  const lon = place?.lon;
  // About 10 ms over all the weeks: once per place, not on every render.
  return useMemo(
    () => (lat !== undefined && lon !== undefined && near && history ? { occupation: occupationAt(history.frames, lat, lon), history } : null),
    [lat, lon, near, history],
  );
}
