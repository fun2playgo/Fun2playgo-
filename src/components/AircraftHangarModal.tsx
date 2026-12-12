import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Palette,
  Plane,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AIRCRAFT_LIST, getAircraftSpec } from '../sim/aircraftCatalog';
import {
  buildCustomLiveryDefinition,
  getDefaultLiveryId,
  getLiveriesForAircraft,
  resolveLivery,
} from '../sim/liveryCatalog';
import {
  AircraftId,
  CustomLiveryConfig,
  LiveryDefinition,
  LiveryEmblem,
  LiveryPattern,
} from '../sim/types';

export type HangarTab = 'aircraft' | 'liveries' | 'custom';

interface AircraftHangarProps {
  initialTab: HangarTab;
  selectedAircraftId: AircraftId;
  selectedLiveryId: string;
  customLivery: CustomLiveryConfig;
  autoRotate: boolean;
  onSelectAircraft: (aircraftId: AircraftId) => void;
  onSelectLivery: (liveryId: string) => void;
  onUpdateCustomLivery: (custom: CustomLiveryConfig, applyNow: boolean) => void;
  onToggleAutoRotate: (enabled: boolean) => void;
  onZoom: (factor: number) => void;
  onResetCamera: () => void;
  onBack: () => void;
  onFlyNow: () => void;
}

const REGIONS = [
  'All',
  'India',
  'Middle East',
  'Asia-Pacific',
  'Europe',
  'Americas',
  'House',
] as const;

const PATTERNS: { id: LiveryPattern; label: string }[] = [
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'cheatline', label: 'Cheatline' },
  { id: 'wave', label: 'Wave' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'two-tone', label: 'Two-Tone' },
  { id: 'ribbons', label: 'Ribbons' },
];

const EMBLEMS: { id: LiveryEmblem; label: string }[] = [
  { id: 'wings', label: 'Wings' },
  { id: 'sunburst', label: 'Sunburst' },
  { id: 'crest', label: 'Crest' },
  { id: 'compass', label: 'Compass' },
  { id: 'tulip', label: 'Tulip' },
  { id: 'star', label: 'Star' },
];

const LiveryThumbnail: React.FC<{ livery: LiveryDefinition }> = ({ livery }) => (
  <svg
    viewBox="0 0 88 38"
    className="h-9 w-20 shrink-0 border border-slate-700/80 bg-[#0d1526]"
    aria-hidden="true"
  >
    {/* Tail fin */}
    <path d="M56 26 L68 5 L78 5 L72 26 Z" fill={livery.tailColor} />
    <path d="M62 24 L74 8 L77 10 L66 26 Z" fill={livery.accentColor} />
    {/* Fuselage tube */}
    <path
      d="M12 22 Q16 17 28 17 L68 17 L72 24 L20 24 Q14 24 12 22 Z"
      fill={livery.fuselageColor}
    />
    {/* Belly stripe */}
    <path d="M16 24 L71 24 L69 27 L20 27 Z" fill={livery.bellyColor} />
    {/* Fuselage accent line */}
    <rect x="24" y="20.5" width="38" height="1.8" fill={livery.accentColor} />
    {/* Wing stub & nacelle */}
    <ellipse cx="44" cy="27.5" rx="4.5" ry="2.6" fill={livery.engineColor} />
  </svg>
);

export const AircraftHangarModal: React.FC<AircraftHangarProps> = ({
  initialTab,
  selectedAircraftId,
  selectedLiveryId,
  customLivery,
  autoRotate,
  onSelectAircraft,
  onSelectLivery,
  onUpdateCustomLivery,
  onToggleAutoRotate,
  onZoom,
  onResetCamera,
  onBack,
  onFlyNow,
}) => {
  const [tab, setTab] = useState<HangarTab>(initialTab);
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState<(typeof REGIONS)[number]>('All');
  const [appliedToast, setAppliedToast] = useState<string | null>(null);

  const activeSpec = getAircraftSpec(selectedAircraftId);
  const activeLivery = resolveLivery(
    selectedAircraftId,
    selectedLiveryId,
    customLivery
  );

  const allLiveriesForAircraft = useMemo(
    () => getLiveriesForAircraft(selectedAircraftId),
    [selectedAircraftId]
  );

  const filteredLiveries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allLiveriesForAircraft.filter((l) => {
      const regionMatch = regionFilter === 'All' || l.region === regionFilter;
      const queryMatch =
        !q ||
        l.airlineName.toLowerCase().includes(q) ||
        l.shortCode.toLowerCase().includes(q) ||
        l.region.toLowerCase().includes(q);
      return regionMatch && queryMatch;
    });
  }, [allLiveriesForAircraft, regionFilter, search]);

  const customPreviewDef = useMemo(
    () => buildCustomLiveryDefinition(selectedAircraftId, customLivery),
    [customLivery, selectedAircraftId]
  );

  const triggerAppliedFeedback = (name: string) => {
    setAppliedToast(`Applied ${name}`);
    window.setTimeout(() => setAppliedToast(null), 1800);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4 lg:flex-row lg:items-stretch lg:gap-4">
      {/* LEFT / CENTER VIEWPORT CONTROLS: Unobstructed 3D Preview area */}
      <div className="flex flex-1 flex-col justify-between">
        {/* Top-Left Title & Back Navigation */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 self-start border border-slate-700/80 bg-[#090e1a]/92 px-3 py-2">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-[38px] items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div className="px-1.5">
            <div className="font-display text-base font-bold tracking-wide text-white sm:text-lg">
              {activeSpec.name}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300">
              <span>{activeLivery.airlineName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular text-sky-300">
                {activeSpec.engineCount}x {activeSpec.engineModel}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom-Left 360 Preview & Zoom Controls */}
        <div className="pointer-events-auto hidden sm:flex items-center gap-1.5 self-start border border-slate-700/80 bg-[#090e1a]/92 p-1.5">
          <button
            type="button"
            onClick={() => onToggleAutoRotate(!autoRotate)}
            className={`flex min-h-[38px] items-center gap-1.5 border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              autoRotate
                ? 'border-amber-400/80 bg-amber-500/20 text-amber-300'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
            }`}
            title="Toggle 360° turntable rotation"
          >
            <RotateCw className="h-3.5 w-3.5" />
            <span>360° Orbit</span>
          </button>

          <button
            type="button"
            onClick={() => onZoom(0.82)}
            className="flex h-[38px] w-[38px] items-center justify-center border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            aria-label="Zoom in"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => onZoom(1.22)}
            className="flex h-[38px] w-[38px] items-center justify-center border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            aria-label="Zoom out"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onResetCamera}
            className="flex min-h-[38px] items-center gap-1 border border-slate-700 bg-slate-900 px-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800 whitespace-nowrap shrink-0"
            title="Reset camera angle"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset View</span>
          </button>

          <span className="hidden xl:inline px-2 text-[11px] text-slate-400">
            Drag to rotate · Scroll/Pinch to zoom
          </span>
        </div>
      </div>

      {/* RIGHT HANGAR DRAWER: Compact Fleet, Specs, 125+ Liveries & Custom Builder */}
      <aside className="pointer-events-auto flex max-h-[56dvh] w-full flex-col border border-slate-700/85 bg-[#090e1a]/94 shadow-2xl sm:max-h-[60dvh] lg:max-h-none lg:w-[430px]">
        {/* Tabs Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab('aircraft')}
              className={`flex min-h-[36px] items-center gap-1.5 px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'aircraft'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Plane className="h-3.5 w-3.5" />
              <span>Aircraft (5)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('liveries')}
              className={`flex min-h-[36px] items-center gap-1.5 px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'liveries'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>Liveries (125)</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('custom')}
              className={`flex min-h-[36px] items-center gap-1.5 px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === 'custom'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Custom</span>
            </button>
          </div>

          {appliedToast && (
            <span className="font-mono-tabular text-[11px] font-semibold text-emerald-400">
              {appliedToast}
            </span>
          )}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-3">
          {tab === 'aircraft' && (
            <div className="space-y-3">
              {/* 5 Aircraft Selector List */}
              <div className="space-y-1.5">
                {AIRCRAFT_LIST.map((ac) => {
                  const selected = ac.id === selectedAircraftId;
                  return (
                    <button
                      key={ac.id}
                      type="button"
                      onClick={() => onSelectAircraft(ac.id)}
                      className={`w-full border p-2.5 text-left transition-colors ${
                        selected
                          ? 'border-amber-400 bg-amber-500/12 text-white'
                          : 'border-slate-800 bg-slate-900/75 text-slate-200 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-display text-base font-bold leading-tight">
                            {ac.name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            <span>{ac.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{ac.passengerCapacity} pax</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {ac.engineCount}x{' '}
                              {ac.engineType === 'turboprop' ? 'Turboprop' : 'Turbofan'}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono-tabular text-xs font-bold text-sky-300">
                          {ac.icaoType}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Aircraft Technical Specifications */}
              <div className="border border-slate-800 bg-[#0d1424] p-3">
                <div className="text-xs font-semibold text-amber-400">
                  Aircraft Specifications · {activeSpec.icaoType}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {activeSpec.description}
                </p>

                <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono-tabular text-[11px]">
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">Wingspan</span>
                    <span className="text-slate-100">{activeSpec.wingspanM} m</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">Length</span>
                    <span className="text-slate-100">{activeSpec.lengthM} m</span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">Cruise / Vmo</span>
                    <span className="text-slate-100">
                      {activeSpec.cruiseKts} / {activeSpec.vMaxKts} kt
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">Vrot / Vref</span>
                    <span className="text-slate-100">
                      {activeSpec.vRotateKts} / {activeSpec.vRefKts} kt
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">MTOW</span>
                    <span className="text-slate-100">
                      {(activeSpec.mtowKg / 1000).toFixed(1)} t
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-slate-800/80 py-1">
                    <span className="text-slate-400">Fuel Cap</span>
                    <span className="text-slate-100">
                      {(activeSpec.fuelCapacityKg / 1000).toFixed(1)} t
                    </span>
                  </div>
                  <div className="col-span-2 flex justify-between py-1">
                    <span className="text-slate-400">Powerplant</span>
                    <span className="text-sky-300">{activeSpec.engineModel}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'liveries' && (
            <div className="space-y-2.5">
              {/* Search & Default Reset */}
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={`Search ${activeSpec.icaoType} airlines...`}
                    className="min-h-[38px] w-full border border-slate-700 bg-slate-900 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const defId = getDefaultLiveryId(selectedAircraftId);
                    onSelectLivery(defId);
                    triggerAppliedFeedback('Factory Default');
                  }}
                  className="min-h-[38px] border border-slate-700 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  Default
                </button>
              </div>

              {/* Region Filter Bar */}
              <div className="flex flex-wrap gap-1">
                {REGIONS.map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => setRegionFilter(reg)}
                    className={`px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      regionFilter === reg
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>

              <div className="text-[11px] text-slate-400">
                Showing {filteredLiveries.length} of {allLiveriesForAircraft.length} schemes
                for {activeSpec.name} (125 total across 5 aircraft)
              </div>

              {/* Livery Cards */}
              <div className="space-y-1.5">
                {filteredLiveries.map((livery) => {
                  const isActive = activeLivery.id === livery.id;
                  return (
                    <div
                      key={livery.id}
                      className={`flex items-center justify-between gap-2 border p-2 transition-colors ${
                        isActive
                          ? 'border-amber-400 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectLivery(livery.id)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <LiveryThumbnail livery={livery} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-semibold text-white">
                            {livery.airlineName}
                          </div>
                          <div className="truncate text-[10px] text-slate-400">
                            {livery.region} · {livery.shortCode} · {livery.tagline}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectLivery(livery.id);
                          triggerAppliedFeedback(livery.airlineName);
                        }}
                        className={`flex min-h-[34px] items-center gap-1 px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                          isActive
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/60'
                            : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        }`}
                      >
                        {isActive && <Check className="h-3 w-3" />}
                        <span>{isActive ? 'Applied' : 'Apply Livery'}</span>
                      </button>
                    </div>
                  );
                })}

                {filteredLiveries.length === 0 && (
                  <div className="border border-slate-800 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
                    No liveries match your filter. Try clearing the search box.
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'custom' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border border-slate-800 bg-[#0d1424] p-2.5">
                <div className="flex items-center gap-2.5">
                  <LiveryThumbnail livery={customPreviewDef} />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {customPreviewDef.airlineName}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Live Paint Architecture · {activeSpec.icaoType}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateCustomLivery(customLivery, true);
                    triggerAppliedFeedback(customPreviewDef.airlineName);
                  }}
                  className="min-h-[36px] bg-amber-500 px-3 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0"
                >
                  Apply Livery
                </button>
              </div>

              <div>
                <label
                  htmlFor="custom-airline-name"
                  className="mb-1 block text-xs font-medium text-slate-300"
                >
                  Airline Title
                </label>
                <input
                  id="custom-airline-name"
                  type="text"
                  maxLength={22}
                  value={customLivery.airlineName}
                  onChange={(e) =>
                    onUpdateCustomLivery(
                      { ...customLivery, airlineName: e.target.value },
                      true
                    )
                  }
                  className="min-h-[38px] w-full border border-slate-700 bg-slate-900 px-3 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    ['fuselageColor', 'Fuselage Skin'],
                    ['bellyColor', 'Belly Trim'],
                    ['tailColor', 'Tail Fin'],
                    ['accentColor', 'Accent Stripe'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between border border-slate-800 bg-slate-900/75 px-2.5 py-2 text-xs text-slate-200"
                  >
                    <span>{label}</span>
                    <input
                      type="color"
                      value={customLivery[key]}
                      onChange={(e) =>
                        onUpdateCustomLivery(
                          { ...customLivery, [key]: e.target.value },
                          true
                        )
                      }
                      className="h-6 w-8 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                ))}
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-slate-300">
                  Fuselage Pattern
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {PATTERNS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onUpdateCustomLivery({ ...customLivery, pattern: p.id }, true)
                      }
                      className={`min-h-[34px] border text-[11px] font-semibold ${
                        customLivery.pattern === p.id
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-xs font-medium text-slate-300">
                  Tail Emblem
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {EMBLEMS.map((em) => (
                    <button
                      key={em.id}
                      type="button"
                      onClick={() =>
                        onUpdateCustomLivery({ ...customLivery, emblem: em.id }, true)
                      }
                      className={`min-h-[34px] border text-[11px] font-semibold ${
                        customLivery.emblem === em.id
                          ? 'border-sky-400 bg-sky-500/15 text-white'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {em.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer Actions */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-800 bg-[#070b14] p-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[42px] border border-slate-700 bg-slate-900 px-4 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            Save &amp; Back
          </button>

          <button
            type="button"
            onClick={onFlyNow}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-2 bg-amber-500 px-5 font-display text-base font-bold tracking-wide text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>Fly {activeSpec.icaoType}</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
