'use client';

import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { NHS_COLORS } from '@/lib/constants/colors';
import { createAreaMatcher, pickBoundaryFile, type BoundaryIndex } from '@/lib/utils/boundaries';

interface AreaValue {
  code: string;
  name: string;
  value: number | null;
}

interface ChoroplethMapProps {
  data: AreaValue[];
  levelId: number;
  selectedAreaCode?: string;
  baselineValue?: number | null;
  baselineName?: string;
  lowerIsBetter?: boolean;
  formatValue?: (v: number) => string;
  height?: number;
}

// Boundary files per level and vintage, shared across map instances
let boundaryIndexPromise: Promise<BoundaryIndex> | null = null;
function loadBoundaryIndex(): Promise<BoundaryIndex> {
  if (!boundaryIndexPromise) {
    boundaryIndexPromise = fetch('/geo/index.json').then((res) => {
      if (!res.ok) throw new Error('Failed to load boundary index');
      return res.json();
    });
    // Allow a retry on the next mount
    boundaryIndexPromise.catch(() => {
      boundaryIndexPromise = null;
    });
  }
  return boundaryIndexPromise;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// England bounding box — tighter to fill the map container
const ENGLAND_BOUNDS = L.latLngBounds(
  L.latLng(49.9, -5.8),  // Southwest
  L.latLng(55.8, 1.8)    // Northeast
);

// Diverging colour scale relative to baseline, polarity-aware
function getColor(value: number | null, min: number, max: number, baselineValue: number | null, lowerIsBetter = false): string {
  if (value === null) return NHS_COLORS.midGrey;

  if (baselineValue !== null) {
    const diff = value - baselineValue;
    const maxAbsDiff = Math.max(Math.abs(min - baselineValue), Math.abs(max - baselineValue)) || 1;
    const ratio = Math.max(-1, Math.min(1, diff / maxAbsDiff));
    // For lowerIsBetter, above baseline = worse (red), below = better (green)
    const isGood = lowerIsBetter ? ratio < 0 : ratio > 0;
    const t = Math.abs(ratio);

    if (isGood) {
      // Better: white → green
      const r = Math.round(255 - t * (255 - 0));
      const g = Math.round(255 - t * (255 - 127));
      const b = Math.round(255 - t * (255 - 59));
      return `rgb(${r},${g},${b})`;
    } else if (t > 0) {
      // Worse: white → red
      const r = Math.round(255 - t * (255 - 218));
      const g = Math.round(255 - t * (255 - 41));
      const b = Math.round(255 - t * (255 - 28));
      return `rgb(${r},${g},${b})`;
    }
    return 'rgb(255,255,255)';
  }

  // Fallback: sequential blue scale
  const range = max - min || 1;
  const t = (value - min) / range;
  const r = Math.round(232 - t * (232 - 0));
  const g = Math.round(237 - t * (237 - 94));
  const b = Math.round(238 - t * (238 - 184));
  return `rgb(${r},${g},${b})`;
}

export function ChoroplethMap({
  data,
  levelId,
  selectedAreaCode,
  baselineValue,
  baselineName = 'England',
  lowerIsBetter = false,
  formatValue = (v) => v.toFixed(1),
  height = 500,
}: ChoroplethMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const geojsonLayerRef = useRef<L.GeoJSON | null>(null);
  const legendRef = useRef<L.Control | null>(null);
  const [boundaryIndex, setBoundaryIndex] = useState<BoundaryIndex | null>(null);
  const [geojson, setGeojson] = useState<GeoJSON.FeatureCollection | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Finds a feature's data by code, or by name where the API kept an old code
  const matchArea = useMemo(() => createAreaMatcher(data), [data]);

  // Pick the boundary vintage that matches this period's areas
  const vintages = boundaryIndex?.[levelId];
  const boundaryFile = useMemo(() => pickBoundaryFile(vintages, data), [vintages, data]);
  const isUnavailable = boundaryIndex !== null && !boundaryFile;

  // Layer handlers are bound once per boundary file; read current props via a ref
  const latestRef = useRef({ matchArea, formatValue, selectedAreaCode });
  useEffect(() => {
    latestRef.current = { matchArea, formatValue, selectedAreaCode };
  }, [matchArea, formatValue, selectedAreaCode]);

  // Compute min/max for colour scale
  const { min, max, hasNoData } = useMemo(() => {
    const values = data.map((d) => d.value).filter((v): v is number => v !== null);
    return {
      min: values.length ? Math.min(...values) : 0,
      max: values.length ? Math.max(...values) : 100,
      hasNoData: data.some((d) => d.value === null),
    };
  }, [data]);

  useEffect(() => {
    let cancelled = false;
    loadBoundaryIndex()
      .then((index) => {
        if (!cancelled) setBoundaryIndex(index);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch boundary GeoJSON. Missing files are handled in render, not here.
  useEffect(() => {
    if (!boundaryFile) return;

    let cancelled = false;

    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset fetch status when the file changes
    setLoading(true);
    setError(null);

    fetch(boundaryFile)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load ${boundaryFile}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        setGeojson(data);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [boundaryFile]);

  // Style callback for GeoJSON features
  const getStyle = useCallback(
    (feature: GeoJSON.Feature | undefined) => {
      if (!feature) return {};
      const areaData = matchArea(feature.properties?.code, feature.properties?.name);
      const isSelected = areaData != null && areaData.code === selectedAreaCode;

      return {
        fillColor: getColor(areaData?.value ?? null, min, max, baselineValue ?? null, lowerIsBetter),
        weight: isSelected ? 3 : 1,
        opacity: 1,
        color: isSelected ? NHS_COLORS.darkBlue : '#fff',
        fillOpacity: 0.8,
      };
    },
    [matchArea, min, max, baselineValue, selectedAreaCode, lowerIsBetter]
  );

  // Initialize map
  useEffect(() => {
    if (!mapRef.current || !geojson || typeof window === 'undefined') return;

    const initMap = () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }

      const map = L.map(mapRef.current!, {
        zoomControl: true,
        attributionControl: false,
        scrollWheelZoom: false,
        maxBounds: ENGLAND_BOUNDS.pad(0.3),
        minZoom: 5,
      });

      mapInstanceRef.current = map;

      const layer = L.geoJSON(geojson, {
        style: (feature) => getStyle(feature),
        onEachFeature: (feature, layer) => {
          const code = feature.properties?.code;
          const areaName = feature.properties?.name;

          layer.bindTooltip(() => {
            const { matchArea, formatValue } = latestRef.current;
            const areaData = matchArea(code, areaName);
            const value = areaData?.value;
            // Prefer the API name: boundary names can predate a rename
            const name = escapeHtml(areaData?.name ?? areaName ?? '');
            return `<strong>${name}</strong><br/>${value != null ? formatValue(value) : 'No data'}`;
          }, {
            sticky: true,
            className: 'choropleth-tooltip',
          });

          layer.on('mouseover', (e) => {
            const target = e.target as L.Path;
            target.setStyle({ weight: 3, color: NHS_COLORS.darkBlue });
            target.bringToFront();
          });
          layer.on('mouseout', (e) => {
            const target = e.target as L.Path;
            const { matchArea, selectedAreaCode } = latestRef.current;
            const isSelected = matchArea(code, areaName)?.code === selectedAreaCode;
            target.setStyle({
              weight: isSelected ? 3 : 1,
              color: isSelected ? NHS_COLORS.darkBlue : NHS_COLORS.white,
            });
          });
        },
      }).addTo(map);

      geojsonLayerRef.current = layer;

      // Fit to data bounds then zoom in one level for a tighter view
      const layerBounds = layer.getBounds();
      if (layerBounds.isValid()) {
        map.fitBounds(layerBounds, { padding: [10, 10] });
        const fitZoom = map.getBoundsZoom(layerBounds, false, L.point(10, 10));
        map.setZoom(fitZoom + 1, { animate: false });
      } else {
        map.fitBounds(ENGLAND_BOUNDS);
      }
    };

    initMap();
    setMapReady(true);

    return () => {
      setMapReady(false);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geojson]);

  // Update styles when data/selection changes
  useEffect(() => {
    if (!geojsonLayerRef.current) return;
    geojsonLayerRef.current.setStyle((feature) => getStyle(feature));
  }, [getStyle]);

  // Update legend when baseline changes
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (legendRef.current) {
      legendRef.current.remove();
    }

    const legend = new L.Control({ position: 'bottomright' });
    legend.onAdd = () => {
      const div = L.DomUtil.create('div', 'choropleth-legend');
      const baseLabel = baselineValue != null ? formatValue(baselineValue) : '—';
      const noDataRow = hasNoData
        ? `<div style="display:flex;align-items:center;gap:6px;margin-top:2px">
            <span style="display:inline-block;width:14px;height:14px;background:${NHS_COLORS.midGrey};border-radius:2px"></span> No data
          </div>`
        : '';
      if (baselineValue == null) {
        div.innerHTML = `
          <div style="background:white;padding:8px 10px;border-radius:6px;font-size:12px">
            <strong>Recorded value</strong>
            <div style="height:10px;margin:4px 0;background:linear-gradient(to right,#e8edee,#005eb8)"></div>
            <div style="display:flex;justify-content:space-between;gap:24px">
              <span>${escapeHtml(formatValue(min))}</span><span>${escapeHtml(formatValue(max))}</span>
            </div>
            ${noDataRow}
          </div>`;
        return div;
      }
      div.innerHTML = `
        <div style="background:white;padding:8px 10px;border-radius:6px;box-shadow:0 1px 4px rgba(0,0,0,0.15);font-size:11px;line-height:1.6">
          <div style="font-weight:600;margin-bottom:4px">vs ${escapeHtml(baselineName)} (${escapeHtml(baseLabel)})</div>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="display:inline-block;width:14px;height:14px;background:${NHS_COLORS.green};border-radius:2px"></span> Better
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="display:inline-block;width:14px;height:14px;background:#fff;border:1px solid #ccc;border-radius:2px"></span> Same value
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <span style="display:inline-block;width:14px;height:14px;background:${NHS_COLORS.red};border-radius:2px"></span> Worse
          </div>
          ${noDataRow}
        </div>
      `;
      return div;
    };
    legend.addTo(map);
    legendRef.current = legend;
  // geojson: a new boundary file rebuilds the map, and batching can leave mapReady unchanged
  }, [mapReady, geojson, baselineValue, baselineName, formatValue, hasNoData, min, max]);

  if (isUnavailable) {
    return (
      <div className="flex items-center justify-center text-sm text-gray-500" style={{ height }}>
        Map view not available for this geography level
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center text-sm text-red-500" style={{ height }}>
        {error}
      </div>
    );
  }

  return (
    <div
      className="relative isolate"
      role="region"
      aria-label={`Interactive map of indicator values by area compared with ${baselineName}`}
    >
      {loading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80">
          <span className="text-sm text-gray-400">Loading map...</span>
        </div>
      )}
      <div
        ref={mapRef}
        style={{
          height: typeof height === 'number' ? `min(${height}px, 70dvh)` : height,
          width: '100%',
          borderRadius: 8,
          background: '#dfe6e8',
        }}
      />
    </div>
  );
}
