// The chosen area from space on a flat map: a cloud-free Sentinel-2 mosaic (EOX s2cloudless, 10 m)
// and, close up, Esri World Imagery (to about 0.5 m), with the area's outline and, on request, where
// water was seen from 1984 to 2021 (JRC Global Surface Water). A pin the user can drag to their own
// spot (distances are measured from it) and the nearby places named with their distance from it.

import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../data/area';
import type { LatLon, Route } from '../data/areaPlaces';

type MapPlace = { name: string; lat: number; lon: number; km: number };
type Props = {
  box: Box;
  waterLabel: string;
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

const boxOutline = (b: Box) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates: [[b.w, b.s], [b.e, b.s], [b.e, b.n], [b.w, b.n], [b.w, b.s]] },
});

export function AreaMap({ box, waterLabel, fitLabel, attribution, label, pin, onPin, places, pinLabel, resetLabel, placeLabel, moved, onReset, route, outline, burns, burnsLabel, focus }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  // The newest values for the long-lived map and marker handlers.
  const latest = useRef({ pin, onPin });
  latest.current = { pin, onPin };
  const [water, setWater] = useState(false);
  const [showBurns, setShowBurns] = useState(true);
  const bounds: [[number, number], [number, number]] = [
    [box.w, box.s],
    [box.e, box.n],
  ];

  useEffect(() => {
    if (!host.current) return;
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
          gsw: { type: 'raster', tiles: ['https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13 },
          route: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          burns: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          town: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          area: { type: 'geojson', data: boxOutline(box) },
        },
        layers: [
          { id: 's2', type: 'raster', source: 's2' },
          // Esri takes over as the view comes close, where Sentinel-2's 10 m pixels would show.
          { id: 'esri', type: 'raster', source: 'esri', minzoom: 13, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } },
          { id: 'gsw', type: 'raster', source: 'gsw', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.8 } },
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
    if (m.isStyleLoaded()) apply();
    else m.once('load', apply);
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
    if (m.isStyleLoaded()) apply();
    else m.once('load', apply);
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
    if (m.isStyleLoaded()) apply();
    else m.once('load', apply);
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

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const apply = () => m.setLayoutProperty('gsw', 'visibility', water ? 'visible' : 'none');
    if (m.isStyleLoaded()) apply();
    else m.once('load', apply);
  }, [water]);

  return (
    <div className="area-map">
      <div ref={host} className="area-map__map" role="img" aria-label={label} />
      <div className="area-map__tools">
        <button type="button" className="chip-btn" aria-pressed={water} onClick={() => setWater((w) => !w)}>
          {waterLabel}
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
    </div>
  );
}
