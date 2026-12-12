import React, { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import { GestureHandling, Map3D, MapMode } from '@vis.gl/react-google-maps/3d';
import { Globe, Maximize2, Minimize2, X } from 'lucide-react';
import { DELHI_AIRPORT } from '../sim/types';
import { worldMetersToLatLng } from '../sim/googleMapsTerrain';

interface GoogleMaps3DPanelProps {
  open: boolean;
  worldX: number;
  worldZ: number;
  altitudeFt: number;
  headingDeg: number;
  onClose: () => void;
}

const API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? '';

export const GoogleMaps3DPanel: React.FC<GoogleMaps3DPanelProps> = ({
  open,
  worldX,
  worldZ,
  altitudeFt,
  headingDeg,
  onClose,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [mapMode, setMapMode] = useState<typeof MapMode.SATELLITE | typeof MapMode.HYBRID>(
    MapMode.HYBRID
  );
  const [loadFailed, setLoadFailed] = useState(false);

  const [syncedPose, setSyncedPose] = useState(() => {
    const pos = worldMetersToLatLng(worldX, worldZ);
    return {
      lat: pos.lat,
      lng: pos.lng,
      altitudeM: Math.max(245, altitudeFt * 0.3048),
      heading: headingDeg,
    };
  });

  // Throttle Map3D camera target updates to ~2.2 Hz using primitive coordinates
  const roundedX = Math.round(worldX / 4) * 4;
  const roundedZ = Math.round(worldZ / 4) * 4;
  const roundedAlt = Math.round(altitudeFt / 10) * 10;
  const roundedHdg = Math.round(headingDeg);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      const nextPos = worldMetersToLatLng(roundedX, roundedZ);
      setSyncedPose({
        lat: nextPos.lat,
        lng: nextPos.lng,
        altitudeM: Math.max(DELHI_AIRPORT.elevationFt * 0.3048 + 8, roundedAlt * 0.3048),
        heading: roundedHdg,
      });
    }, 450);
    return () => window.clearTimeout(id);
  }, [open, roundedX, roundedZ, roundedAlt, roundedHdg]);

  if (!open) return null;

  const hasValidKey = Boolean(API_KEY && API_KEY !== 'MY_GOOGLE_MAPS_API_KEY');

  return (
    <div
      className={`pointer-events-auto border border-slate-600/90 bg-[#090e1a] shadow-2xl transition-all ${
        expanded
          ? 'h-[48dvh] w-[52vw] min-w-[300px] max-w-[680px]'
          : 'h-[138px] w-[230px] sm:h-[168px] sm:w-[290px]'
      } flex flex-col overflow-hidden`}
    >
      {/* Compact Header Bar */}
      <div className="flex items-center justify-between gap-1.5 border-b border-slate-700/80 bg-[#0d1424] px-2 py-1 text-[10px]">
        <div className="flex items-center gap-1.5 truncate font-semibold text-sky-300">
          <Globe className="h-3 w-3 shrink-0 text-amber-400" />
          <span className="truncate">Google 3D World · VIDP</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() =>
              setMapMode((m) => (m === MapMode.HYBRID ? MapMode.SATELLITE : MapMode.HYBRID))
            }
            className="border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-tabular text-[9px] text-slate-200 hover:bg-slate-800"
            title="Toggle Google 3D Labels"
          >
            {mapMode === MapMode.HYBRID ? 'HYB' : 'SAT'}
          </button>
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex h-5 w-5 items-center justify-center border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
            aria-label={expanded ? 'Minimize 3D map' : 'Expand 3D map'}
          >
            {expanded ? (
              <Minimize2 className="h-3 w-3" />
            ) : (
              <Maximize2 className="h-3 w-3" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex h-5 w-5 items-center justify-center border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
            aria-label="Close 3D map"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Map Viewport with explicit non-zero size */}
      <div className="relative h-full w-full flex-1 bg-[#0b1322]">
        {!hasValidKey || loadFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center p-3 text-center text-[11px] text-slate-300">
            <span className="font-semibold text-amber-300">
              {loadFailed ? 'Google 3D Tiles Unavailable' : 'Google Maps Key Missing'}
            </span>
            <span className="mt-1 font-mono-tabular text-[10px] text-slate-400">
              {syncedPose.lat.toFixed(4)}°N, {syncedPose.lng.toFixed(4)}°E · HDG{' '}
              {String(syncedPose.heading).padStart(3, '0')}°
            </span>
          </div>
        ) : (
          <APIProvider apiKey={API_KEY} libraries={['maps3d']}>
            <div className="h-full w-full">
              <Map3D
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                mode={mapMode}
                gestureHandling={GestureHandling.COOPERATIVE}
                center={{
                  lat: syncedPose.lat,
                  lng: syncedPose.lng,
                  altitude: syncedPose.altitudeM,
                }}
                range={Math.max(420, Math.min(2400, syncedPose.altitudeM * 1.4))}
                heading={syncedPose.heading}
                tilt={62}
                roll={0}
                defaultLabelsDisabled={mapMode === MapMode.SATELLITE}
                style={{ width: '100%', height: '100%', display: 'block' }}
                onError={() => setLoadFailed(true)}
              />
            </div>
          </APIProvider>
        )}

        {/* Live Aircraft Center Crosshair Overlay */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-2.5 w-2.5 rotate-45 border border-amber-400 bg-amber-400/50" />
        </div>
      </div>
    </div>
  );
};
