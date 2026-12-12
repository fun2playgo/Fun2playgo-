import React from 'react';
import { X } from 'lucide-react';
import { GraphicsQuality, SimSettings, TimeOfDay } from '../sim/types';

interface SettingsModalProps {
  open: boolean;
  settings: SimSettings;
  onChange: (next: SimSettings) => void;
  onClose: () => void;
}

const QUALITY_OPTIONS: { id: GraphicsQuality; label: string; desc: string }[] = [
  { id: 'low', label: 'Low', desc: 'Entry Android · Best FPS' },
  { id: 'medium', label: 'Medium', desc: 'Balanced' },
  { id: 'high', label: 'High', desc: 'Full shadows & detail' },
  { id: 'adaptive', label: 'Adaptive', desc: 'Auto-scales to FPS' },
];

const TIME_OPTIONS: { id: TimeOfDay; label: string; desc: string }[] = [
  { id: 'morning', label: 'Morning', desc: 'Crisp haze' },
  { id: 'midday', label: 'Midday', desc: 'Clear sun' },
  { id: 'golden', label: 'Golden Hr', desc: 'Warm sunset' },
  { id: 'dusk', label: 'Dusk', desc: 'City lights' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onChange,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 p-3">
      <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto border border-slate-700/80 bg-[#0d1422] p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
            Simulator Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 items-center justify-center border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-4 text-sm">
          {/* Graphics Quality Presets */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-slate-200">Graphics Quality</span>
              <span className="font-mono-tabular text-xs text-amber-400 uppercase">
                {settings.graphicsQuality}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => onChange({ ...settings, graphicsQuality: q.id })}
                  className={`min-h-[48px] border px-2.5 py-2 text-left transition-colors ${
                    settings.graphicsQuality === q.id
                      ? 'border-amber-400 bg-amber-500/15 text-white'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-semibold">{q.label}</div>
                  <div className="text-[10px] text-slate-400">{q.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Time of Day Atmospheric Lighting */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-slate-200">Sky &amp; Atmospheric Lighting</span>
              <span className="font-mono-tabular text-xs text-sky-300 uppercase">
                {settings.timeOfDay}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TIME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChange({ ...settings, timeOfDay: t.id })}
                  className={`min-h-[46px] border px-2.5 py-1.5 text-left transition-colors ${
                    settings.timeOfDay === t.id
                      ? 'border-sky-400 bg-sky-500/15 text-white'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="text-xs font-semibold">{t.label}</div>
                  <div className="text-[10px] text-slate-400">{t.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Spawn Preset */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="font-medium text-slate-200">Initial Flight Position</span>
              <span className="font-mono-tabular text-xs text-slate-400">VIDP Delhi</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...settings, spawnPreset: 'runway28' })}
                className={`min-h-[48px] border px-3 py-2 text-left transition-colors ${
                  settings.spawnPreset === 'runway28'
                    ? 'border-amber-400 bg-amber-500/15 text-white'
                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="text-xs font-semibold">Runway 28 Takeoff</div>
                <div className="text-[11px] text-slate-400">Ready at threshold</div>
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...settings, spawnPreset: 'approach28' })}
                className={`min-h-[48px] border px-3 py-2 text-left transition-colors ${
                  settings.spawnPreset === 'approach28'
                    ? 'border-amber-400 bg-amber-500/15 text-white'
                    : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="text-xs font-semibold">Final Approach</div>
                <div className="text-[11px] text-slate-400">3 NM · 3° Glideslope</div>
              </button>
            </div>
          </div>

          {/* Control Sensitivity */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="sensitivity-range" className="font-medium text-slate-200">
                Flight Stick Sensitivity
              </label>
              <span className="font-mono-tabular text-xs text-amber-400">
                {settings.sensitivity.toFixed(2)}x
              </span>
            </div>
            <input
              id="sensitivity-range"
              type="range"
              min={0.5}
              max={1.5}
              step={0.05}
              value={settings.sensitivity}
              onChange={(e) =>
                onChange({ ...settings, sensitivity: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-400"
            />
          </div>

          {/* Wind & Turbulence */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="wind-range" className="font-medium text-slate-200">
                  Surface Wind
                </label>
                <span className="font-mono-tabular text-xs text-sky-400">
                  {settings.windKnots} KTS
                </span>
              </div>
              <input
                id="wind-range"
                type="range"
                min={0}
                max={20}
                step={1}
                value={settings.windKnots}
                onChange={(e) =>
                  onChange({ ...settings, windKnots: parseInt(e.target.value, 10) })
                }
                className="w-full accent-sky-400"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="turb-range" className="font-medium text-slate-200">
                  Turbulence
                </label>
                <span className="font-mono-tabular text-xs text-sky-400">
                  {Math.round(settings.turbulence * 100)}%
                </span>
              </div>
              <input
                id="turb-range"
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={settings.turbulence}
                onChange={(e) =>
                  onChange({ ...settings, turbulence: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-400"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => onChange({ ...settings, invertPitch: !settings.invertPitch })}
              className="flex min-h-[44px] items-center justify-between border border-slate-700 bg-slate-900/70 px-3 py-2 text-left hover:border-slate-500"
            >
              <span className="text-xs sm:text-sm">Invert Pitch</span>
              <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                {settings.invertPitch ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onChange({ ...settings, showHudPfd: !settings.showHudPfd })}
              className="flex min-h-[44px] items-center justify-between border border-slate-700 bg-slate-900/70 px-3 py-2 text-left hover:border-slate-500"
            >
              <span className="text-xs sm:text-sm">HUD Attitude</span>
              <span className="font-mono-tabular text-xs font-semibold text-amber-400">
                {settings.showHudPfd ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChange({
                  ...settings,
                  useGoogleSatellite: !settings.useGoogleSatellite,
                })
              }
              className="flex min-h-[44px] items-center justify-between border border-slate-700 bg-slate-900/70 px-3 py-2 text-left hover:border-slate-500"
            >
              <span className="text-xs sm:text-sm">Google Sat Ground</span>
              <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                {settings.useGoogleSatellite ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>

          {/* Audio */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-slate-200">Engine & Cockpit Audio</span>
              <button
                type="button"
                onClick={() =>
                  onChange({ ...settings, soundEnabled: !settings.soundEnabled })
                }
                className="min-h-[36px] px-2 font-mono-tabular text-xs font-semibold text-amber-400 underline"
              >
                {settings.soundEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.soundVolume}
              disabled={!settings.soundEnabled}
              onChange={(e) =>
                onChange({ ...settings, soundVolume: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-400 disabled:opacity-40"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] bg-amber-500 px-6 py-2 font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
