// The chosen area from space on a flat map: a cloud-free Sentinel-2 mosaic (EOX s2cloudless, 10 m)
// and, close up, Esri World Imagery (to about 0.5 m), with the area's outline. On request, the flood
// zone: where water was seen from 1984 to 2021 (JRC Global Surface Water) in two blues with a legend;
// and, when a river is near, a slider that paints the land the river would cover if it rose by N
// metres. A pin the user can drag to their own spot (distances are measured from it) and the nearby
// places named with their distance from it.

import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../data/area';
import type { LatLon, Route } from '../data/areaPlaces';
import { paintFailure, type Bed } from '../data/floodZone';
import { dropFloodBed, keepFloodBed, registerAreaProtocols } from './map/areaProtocols';

type MapPlace = { name: string; lat: number; lon: number; km: number };
type Props = {
  box: Box;
  /** The flood zone's button and its legend: water nearly always, water at times, the source, and what to say when its tiles did not load. */
  zoneText: { button: string; always: string; sometimes: string; source: string; failed: string };
  /** The river bed with its heights (from the tiles the slider paints with) when a river is within 10 km; null: no slider. */
  floodBed: Bed[] | null;
  /** The slider's label for N metres. */
  riseLabel: (m: number) => string;
  /** Under the slider, how rough it is; without one, why there is none. */
  floodNote: string;
  /** Under the slider when the height tiles did not load (the painted water is then not all of it). */
  riseFailed: string;
  fitLabel: string;
  attribution: string;
  label: string;
  /** Where distances are measured from, and what to do when the user drags it elsewhere. */
  pin: LatLon;
  onPin: (p: LatLon) => void;
  /** Places to name on the map, with their distance from the pin in km. */
  places: MapPlace[];
  pinLabel: string;
  resetLabel: string;
  /** The text under a place's dot, e.g. "Name · 3,2 км". */
  placeLabel: (name: string, km: number) => string;
  /** Whether the pin was moved off the middle of the area (then "back to the middle" shows). */
  moved: boolean;
  onReset: () => void;
  /** The way from the pin to the nearest settlement, and that settlement's borders (rings), when found. */
  route: Route | null;
  outline: LatLon[][] | null;
  /** Burnt areas to outline with their year, a legend label to switch them, and a request to fit the map to some points (`tick` makes a repeat count). */
  burns: { id: string; year: number; rings: LatLon[][] }[];
  burnsLabel: string;
  focus: { tick: number; points: LatLon[] } | null;
};

// The maps whose first load has happened. isStyleLoaded() is false whenever tiles are loading, and
// "load" never comes again, so an update made then and left waiting for "load" would never be made.
const loadedMaps = new WeakSet<MlMap>();
const whenLoaded = (m: MlMap, apply: () => void) => (loadedMaps.has(m) ? apply() : m.once('load', apply));

const boxOutline = (b: Box) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates: [[b.w, b.s], [b.e, b.s], [b.e, b.n], [b.w, b.n], [b.w, b.s]] },
});

export function AreaMap({ box, zoneText, floodBed, riseLabel, floodNote, riseFailed, fitLabel, attribution, label, pin, onPin, places, pinLabel, resetLabel, placeLabel, moved, onReset, route, outline, burns, burnsLabel, focus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const [zone, setZone] = useState(false);
  // The slider moves `draft` at once (its label follows); the map is painted for `rise` once it rests.
  const [draft, setDraft] = useState(0);
  const [rise, setRise] = useState(0);
  // What each painted layer shows now: the area for the zone (a new area is a new map), and the area
  // and the rise for the "+N m" water (a new rise is new tiles; the bed changes only with the area).
  // A failure is kept with what was shown, so new tiles start clean.
  const shown = { zone: [box.s, box.w, box.n, box.e].join(','), flood: `${[box.s, box.w, box.n, box.e].join(',')}|${rise}` };
  const [failed, setFailed] = useState<{ zone: string | null; flood: string | null }>({ zone: null, flood: null });
  // The newest values for the long-lived map and marker handlers.
  const latest = useRef({ pin, onPin, shown });
  latest.current = { pin, onPin, shown };
  const [showBurns, setShowBurns] = useState(true);
  const bounds: [[number, number], [number, number]] = [
    [box.w, box.s],
    [box.e, box.n],
  ];

  useEffect(() => {
    if (!host.current) return;
    registerAreaProtocols();
    const m = new maplibregl.Map({
      container: host.current,
      bounds,
      fitBoundsOptions: { padding: 40 },
      maxZoom: 19,
      attributionControl: { compact: true, customAttribution: attribution },
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          places: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          s2: { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 15 },
          esri: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19 },
          // Both painted by areaProtocols: GSW in the zone's two blues, and the "+N m" water (its tiles are set once there is a bed).
          zone: { type: 'raster', tiles: ['gswzone://{z}/{x}/{y}'], tileSize: 256, maxzoom: 13 },
          flood: { type: 'raster', tiles: ['flood://{z}/{x}/{y}?k=&rise=0'], tileSize: 256, maxzoom: 14 },
          route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          burns: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          town: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          area: { type: 'geojson', data: boxOutline(box) },
        },
        layers: [
          { id: 's2', type: 'raster', source: 's2' },
          // Esri takes over as the view comes close, where Sentinel-2's 10 m pixels would show.
          { id: 'esri', type: 'raster', source: 'esri', minzoom: 13, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } },
          // The "+N m" water under the zone: where water already stood, the zone's own blue shows.
          { id: 'flood', type: 'raster', source: 'flood', layout: { visibility: 'none' } },
          { id: 'zone', type: 'raster', source: 'zone', layout: { visibility: 'none' } },
          { id: 'area-halo', type: 'line', source: 'area', paint: { 'line-color': '#03060f', 'line-width': 5, 'line-opacity': 0.6 } },
          { id: 'area', type: 'line', source: 'area', paint: { 'line-color': '#ffd23f', 'line-width': 2.5 } },
          // Burnt areas (EFFIS) in orange, each with its year.
          { id: 'burns-halo', type: 'line', source: 'burns', paint: { 'line-color': '#03060f', 'line-width': 4.5, 'line-opacity': 0.6 } },
          { id: 'burns', type: 'line', source: 'burns', paint: { 'line-color': '#ff7a2f', 'line-width': 2.5 } },
          {
            id: 'burns-year',
            type: 'symbol',
            source: 'burns',
            layout: { 'text-field': ['get', 'year'], 'text-font': ['Noto Sans Bold'], 'text-size': 13, 'text-optional': true },
            paint: { 'text-color': '#ff7a2f', 'text-halo-color': '#03060f', 'text-halo-width': 1.6 },
          },
          { id: 'town-fill', type: 'fill', source: 'town', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.14 } },
          { id: 'town-line', type: 'line', source: 'town', paint: { 'line-color': '#ffffff', 'line-width': 2 } },
          // A road route is solid; a straight line (no route found) is dashed.
          { id: 'route-halo', type: 'line', source: 'route', paint: { 'line-color': '#03060f', 'line-width': 5, 'line-opacity': 0.6 } },
          { id: 'route', type: 'line', source: 'route', filter: ['!', ['get', 'straight']], paint: { 'line-color': '#ffd23f', 'line-width': 3 } },
          { id: 'route-straight', type: 'line', source: 'route', filter: ['get', 'straight'], paint: { 'line-color': '#ffd23f', 'line-width': 3, 'line-dasharray': [2, 2] } },
          { id: 'places-dot', type: 'circle', source: 'places', paint: { 'circle-radius': 4, 'circle-color': '#ffffff', 'circle-stroke-color': '#03060f', 'circle-stroke-width': 1.5 } },
          {
            id: 'places-label',
            type: 'symbol',
            source: 'places',
            layout: { 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-anchor': 'top', 'text-offset': [0, 0.7], 'text-optional': true },
            paint: { 'text-color': '#ffffff', 'text-halo-color': '#03060f', 'text-halo-width': 1.6 },
          },
        ],
      },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.current = m;
    m.once('load', () => {
      loadedMaps.add(m);
    });
    // A painted layer whose tiles failed says so (a blank zone or no blue water would read as "no
    // water"). Every error still goes to the console, as MapLibre does when nobody listens.
    m.on('error', (e) => {
      console.error(e.error);
      const which = paintFailure(e);
      if (which) setFailed((f) => ({ ...f, [which]: latest.current.shown[which] }));
    });
    // The pin: drag it and the distances follow it.
    const pinMarker = new maplibregl.Marker({ draggable: true, color: '#ff5a36' }).setLngLat([latest.current.pin.lon, latest.current.pin.lat]).addTo(m);
    pinMarker.getElement().setAttribute('title', pinLabel);
    pinMarker.getElement().setAttribute('aria-label', pinLabel);
    pinMarker.on('dragend', () => {
      const { lat, lng } = pinMarker.getLngLat();
      latest.current.onPin({ lat, lon: lng });
    });
    marker.current = pinMarker;
    return () => {
      m.remove();
      map.current = null;
      marker.current = null;
    };
    // The map is made once per area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.s, box.w, box.n, box.e]);

  // The pin follows its state (when it is sent back to the middle, or a new area opens).
  useEffect(() => {
    marker.current?.setLngLat([pin.lon, pin.lat]);
  }, [pin.lat, pin.lon, box.s, box.w, box.n, box.e]);

  // Place names with their distance from the pin.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      const src = m.getSource('places') as maplibregl.GeoJSONSource | undefined;
      src?.setData({
        type: 'FeatureCollection',
        features: places.map((p) => ({ type: 'Feature', properties: { label: placeLabel(p.name, p.km) }, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } })),
      });
    };
    whenLoaded(m, apply);
  }, [places, placeLabel, box.s, box.w, box.n, box.e]);

  // The route and the settlement's borders (both arrive after the map, and change when the pin moves).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      (m.getSource('route') as maplibregl.GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: route ? [{ type: 'Feature', properties: { straight: route.source === 'straight' }, geometry: { type: 'LineString', coordinates: route.line.map((p) => [p.lon, p.lat]) } }] : [],
      });
      (m.getSource('town') as maplibregl.GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: (outline ?? []).map((ring) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring.map((p) => [p.lon, p.lat])] } })),
      });
    };
    whenLoaded(m, apply);
  }, [route, outline, box.s, box.w, box.n, box.e]);

  // The burnt areas, and whether they show.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => {
      (m.getSource('burns') as maplibregl.GeoJSONSource | undefined)?.setData({
        type: 'FeatureCollection',
        features: burns.flatMap((b) =>
          b.rings.map((ring) => ({ type: 'Feature' as const, properties: { year: String(b.year) }, geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]].map((p) => [p.lon, p.lat])] } })),
        ),
      });
      for (const id of ['burns-halo', 'burns', 'burns-year']) m.setLayoutProperty(id, 'visibility', showBurns ? 'visible' : 'none');
    };
    whenLoaded(m, apply);
  }, [burns, showBurns, box.s, box.w, box.n, box.e]);

  // "Show on the picture": fit the map to a burn (or a fire's place).
  useEffect(() => {
    const m = map.current;
    if (!m || !focus || !focus.points.length) return;
    const b = new maplibregl.LngLatBounds();
    for (const p of focus.points) b.extend([p.lon, p.lat]);
    m.fitBounds(b, { padding: 60, maxZoom: 15 });
    // Only a new request (its tick) moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.tick]);

  // The flood zone, on or off.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    whenLoaded(m, () => m.setLayoutProperty('zone', 'visibility', zone ? 'visible' : 'none'));
  }, [zone, box.s, box.w, box.n, box.e]);

  // The slider is read 300 ms after it stops, so dragging it does not fetch the tiles at every step.
  useEffect(() => {
    const id = window.setTimeout(() => setRise(draft), 300);
    return () => window.clearTimeout(id);
  }, [draft]);

  // The "+N m" water: the bed is kept under a new key, and the key and the rise go into the tiles' URL.
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const key = floodBed?.length && rise > 0 ? keepFloodBed(floodBed) : null;
    whenLoaded(m, () => {
      if (key) (m.getSource('flood') as maplibregl.RasterTileSource | undefined)?.setTiles([`flood://{z}/{x}/{y}?k=${key}&rise=${rise}`]);
      m.setLayoutProperty('flood', 'visibility', key ? 'visible' : 'none');
    });
    return () => {
      if (key) dropFloodBed(key);
    };
  }, [floodBed, rise, box.s, box.w, box.n, box.e]);

  return (
    <div className="area-map">
      {/* The map and what lies on it; the slider sits under it. */}
      <div className="area-map__view">
        <div ref={host} className="area-map__map" role="img" aria-label={label} />
        <div className="area-map__tools">
          <div className="area-map__buttons">
            <button type="button" className="chip-btn" aria-pressed={zone} onClick={() => setZone((z) => !z)}>
              {zoneText.button}
            </button>
            <button type="button" className="chip-btn" aria-pressed={showBurns} onClick={() => setShowBurns((v) => !v)}>
              {burnsLabel}
            </button>
            <button type="button" className="chip-btn" onClick={() => map.current?.fitBounds(bounds, { padding: 40 })}>
              {fitLabel}
            </button>
            {moved && (
              <button type="button" className="chip-btn" onClick={onReset}>
                {resetLabel}
              </button>
            )}
          </div>
          {/* Under the buttons: the bottom of the map is the attribution's, open until the map is first moved. */}
          {zone && (
            <ul className="area-map__legend">
              <li>
                <i className="area-map__swatch area-map__swatch--always" aria-hidden="true" />
                {zoneText.always}
              </li>
              <li>
                <i className="area-map__swatch area-map__swatch--sometimes" aria-hidden="true" />
                {zoneText.sometimes}
              </li>
              <li className="area-map__legend-source">{zoneText.source}</li>
              {failed.zone === shown.zone && <li className="area-map__legend-warn">{zoneText.failed}</li>}
            </ul>
          )}
        </div>
      </div>
      <div className="area-map__flood">
        {floodBed?.length ? (
          <label className="area-map__rise">
            <span>
              <i className="area-map__swatch area-map__swatch--flood" aria-hidden="true" />
              {riseLabel(draft)}
            </span>
            <input type="range" min={0} max={10} step={1} value={draft} onChange={(e) => setDraft(Number(e.target.value))} />
          </label>
        ) : null}
        <p className="note">{floodNote}</p>
        {floodBed?.length && rise > 0 && failed.flood === shown.flood ? <p className="note note--warn">{riseFailed}</p> : null}
      </div>
    </div>
  );
}
