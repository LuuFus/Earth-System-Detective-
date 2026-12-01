// The chosen area from space on a flat map: a cloud-free Sentinel-2 mosaic (EOX s2cloudless, 10 m)
// and, close up, Esri World Imagery (to about 0.5 m), with the area's outline and, on request, where
// water was seen from 1984 to 2021 (JRC Global Surface Water).

import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import type { Box } from '../data/area';

type Props = { box: Box; waterLabel: string; fitLabel: string; attribution: string; label: string };

const outline = (b: Box) => ({
  type: 'Feature' as const,
  properties: {},
  geometry: { type: 'LineString' as const, coordinates: [[b.w, b.s], [b.e, b.s], [b.e, b.n], [b.w, b.n], [b.w, b.s]] },
});

export function AreaMap({ box, waterLabel, fitLabel, attribution, label }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [water, setWater] = useState(false);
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
        sources: {
          s2: { type: 'raster', tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2023_3857/default/g/{z}/{y}/{x}.jpg'], tileSize: 256, maxzoom: 15 },
          esri: { type: 'raster', tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'], tileSize: 256, maxzoom: 19 },
          gsw: { type: 'raster', tiles: ['https://storage.googleapis.com/global-surface-water/tiles2021/occurrence/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 13 },
          area: { type: 'geojson', data: outline(box) },
        },
        layers: [
          { id: 's2', type: 'raster', source: 's2' },
          // Esri takes over as the view comes close, where Sentinel-2's 10 m pixels would show.
          { id: 'esri', type: 'raster', source: 'esri', minzoom: 13, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.5, 1] } },
          { id: 'gsw', type: 'raster', source: 'gsw', layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.8 } },
          { id: 'area-halo', type: 'line', source: 'area', paint: { 'line-color': '#03060f', 'line-width': 5, 'line-opacity': 0.6 } },
          { id: 'area', type: 'line', source: 'area', paint: { 'line-color': '#ffd23f', 'line-width': 2.5 } },
        ],
      },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
    };
    // The map is made once per area.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.s, box.w, box.n, box.e]);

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
        <button type="button" className="chip-btn" onClick={() => map.current?.fitBounds(bounds, { padding: 40 })}>
          {fitLabel}
        </button>
      </div>
    </div>
  );
}
