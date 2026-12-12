import React, { useState } from 'react';
import {
  Award,
  BookOpen,
  Compass,
  Keyboard,
  MapPin,
  Palette,
  Plane,
  Play,
  Settings,
  X,
} from 'lucide-react';
import { getAircraftSpec } from '../sim/aircraftCatalog';
import { resolveLivery } from '../sim/liveryCatalog';
import {
  AircraftId,
  CustomLiveryConfig,
  DELHI_AIRPORT,
  SpawnPreset,
} from '../sim/types';

interface HomeScreenProps {
  spawnPreset: SpawnPreset;
  selectedAircraftId: AircraftId;
  selectedLiveryId: string;
  customLivery: CustomLiveryConfig;
  onSelectSpawn: (preset: SpawnPreset) => void;
  onFlyNow: () => void;
  onOpenAircraftSelect: () => void;
  onOpenLiveries: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
}

interface RoadmapItem {
  id: string;
  label: string;
  phase: string;
  summary: string;
  icon: React.ReactNode;
}

const ROADMAP_ITEMS: RoadmapItem[] = [
  {
    id: 'airports',
    label: 'Airports',
    phase: 'Phase 3',
    summary:
      'Active airport: Indira Gandhi International Airport (VIDP), Delhi. Mumbai, Bengaluru, Guwahati, Dubai, London, Singapore, and Doha arrive in Phase 3.',
    icon: <MapPin className="h-4 w-4" />,
  },
  {
    id: 'school',
    label: 'Flight School',
    phase: 'Phase 5',
    summary:
      'Guided training missions arrive in Phase 5. You can practice takeoffs and landings right now using Runway 28 or Final Approach presets.',
    icon: <BookOpen className="h-4 w-4" />,
  },
  {
    id: 'career',
    label: 'Career',
    phase: 'Phase 5',
    summary:
      'Commercial pilot career progression and scheduled routes are scheduled for Phase 5.',
    icon: <Award className="h-4 w-4" />,
  },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  spawnPreset,
  selectedAircraftId,
  selectedLiveryId,
  customLivery,
  onSelectSpawn,
  onFlyNow,
  onOpenAircraftSelect,
  onOpenLiveries,
  onOpenSettings,
  onOpenControls,
}) => {
  const [selectedInfo, setSelectedInfo] = useState<RoadmapItem | null>(null);
  const activeSpec = getAircraftSpec(selectedAircraftId);
  const activeLivery = resolveLivery(
    selectedAircraftId,
    selectedLiveryId,
    customLivery
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5 lg:p-7">
      {/* Top Bar: Compact on mobile landscape so 3D aircraft remains center stage */}
      <header className="pointer-events-auto flex items-start justify-between gap-3">
        <div className="border border-slate-700/70 bg-[#090e1a]/88 px-3.5 py-2 sm:px-5 sm:py-3">
          <h1 className="font-display text-lg font-bold tracking-wide text-white sm:text-2xl lg:text-3xl">
            Fun2PlayGo Flight Simulator
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300 sm:text-xs">
            <span className="font-semibold text-amber-300">{activeSpec.name}</span>
            <span aria-hidden="true">·</span>
            <span>{activeLivery.airlineName}</span>
            <span aria-hidden="true">·</span>
            <span>
              {DELHI_AIRPORT.icao} {DELHI_AIRPORT.city}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenControls}
            className="hidden sm:flex min-h-[44px] items-center gap-2 border border-slate-700/80 bg-[#090e1a]/88 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800/95 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
          >
            <Keyboard className="h-4 w-4 text-sky-400" />
            <span>PC Controls</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex min-h-[44px] items-center gap-2 border border-slate-700/80 bg-[#090e1a]/88 px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800/95 sm:px-4 sm:text-sm whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4 text-amber-400" />
            <span>Settings</span>
          </button>
        </div>
      </header>

      {/* Bottom Dock: Compact landscape-friendly bar with live Fleet & Livery launchers */}
      <footer className="pointer-events-auto flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 border border-slate-700/75 bg-[#090e1a]/92 p-2.5 sm:p-3.5">
          <div className="flex items-center gap-1 border border-slate-800 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => onSelectSpawn('runway28')}
              className={`min-h-[38px] px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                spawnPreset === 'runway28'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Takeoff RWY 28
            </button>
            <button
              type="button"
              onClick={() => onSelectSpawn('approach28')}
              className={`min-h-[38px] px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                spawnPreset === 'approach28'
                  ? 'bg-slate-700 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              3nm Approach
            </button>
          </div>

          <button
            type="button"
            onClick={onFlyNow}
            className="flex min-h-[44px] items-center justify-center gap-2 bg-amber-500 px-5 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-400 sm:px-7 sm:text-lg whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-slate-950 sm:h-5 sm:w-5" />
            <span>Fly Now</span>
          </button>
        </div>

        <nav
          aria-label="Simulator modules"
          className="flex flex-wrap items-center gap-1 border border-slate-700/75 bg-[#090e1a]/92 p-1.5"
        >
          <button
            type="button"
            onClick={onOpenAircraftSelect}
            className="flex min-h-[40px] items-center gap-1.5 border border-sky-500/40 bg-sky-500/10 px-3 text-xs font-semibold text-sky-200 transition-colors hover:border-sky-400 hover:bg-sky-500/20 whitespace-nowrap shrink-0"
          >
            <Plane className="h-4 w-4 text-sky-400" />
            <span>Aircraft</span>
          </button>

          <button
            type="button"
            onClick={onOpenLiveries}
            className="flex min-h-[40px] items-center gap-1.5 border border-amber-500/40 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 transition-colors hover:border-amber-400 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
          >
            <Palette className="h-4 w-4 text-amber-400" />
            <span>Liveries</span>
          </button>

          {ROADMAP_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedInfo(item)}
              className="hidden sm:flex min-h-[40px] items-center gap-1.5 border border-transparent px-2.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-700 hover:bg-slate-800/80 hover:text-white whitespace-nowrap shrink-0"
            >
              {item.icon}
              <span>{item.label}</span>
              <span className="font-mono-tabular text-[10px] text-slate-500">
                {item.phase}
              </span>
            </button>
          ))}
        </nav>
      </footer>

      {selectedInfo && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/75 p-4">
          <div className="w-full max-w-md border border-slate-700 bg-[#0d1422] p-5 text-slate-100 shadow-2xl">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400">
                <Compass className="h-5 w-5" />
                <span className="font-mono-tabular text-xs font-semibold">
                  {selectedInfo.phase} Roadmap
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedInfo(null)}
                className="flex h-10 w-10 items-center justify-center border border-slate-700 text-slate-300 hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <h3 className="font-display text-2xl font-semibold text-white">
              {selectedInfo.label}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              {selectedInfo.summary}
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedInfo(null)}
                className="min-h-[40px] border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedInfo(null);
                  onFlyNow();
                }}
                className="min-h-[40px] bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Fly Now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
