import React from 'react';
import { Keyboard, Mouse, X } from 'lucide-react';

interface ControlsModalProps {
  open: boolean;
  onClose: () => void;
}

interface KeyBindingGroup {
  title: string;
  items: { keys: string; action: string }[];
}

const KEY_GROUPS: KeyBindingGroup[] = [
  {
    title: 'Primary Flight Controls',
    items: [
      { keys: 'W / ↑', action: 'Pitch Nose Down' },
      { keys: 'S / ↓', action: 'Pitch Nose Up (Pull Back)' },
      { keys: 'A / ←', action: 'Roll Left' },
      { keys: 'D / →', action: 'Roll Right' },
      { keys: 'Q / E', action: 'Rudder Yaw Left / Right (Nosewheel on ground)' },
    ],
  },
  {
    title: 'Throttle & Systems',
    items: [
      { keys: 'Shift / + / PgUp', action: 'Increase Engine Thrust' },
      { keys: 'Ctrl / - / PgDn', action: 'Decrease Engine Thrust' },
      { keys: 'Z / X', action: 'Full TO/GA Thrust (100%) / Idle (0%)' },
      { keys: 'F / V', action: 'Extend / Retract Flaps (0 to FULL)' },
      { keys: 'G', action: 'Toggle Landing Gear (Up / Down)' },
      { keys: 'Space / B', action: 'Hold Wheel Brakes' },
    ],
  },
  {
    title: 'Camera, Mouse & Session',
    items: [
      { keys: 'Y', action: 'Toggle Mouse Yoke Steering (Wheel = Throttle)' },
      { keys: 'N', action: 'Toggle Live Google Maps 3D World View' },
      { keys: 'C  or  1 – 6', action: 'Cycle or Select Camera (Cockpit / Chase / Ext / Wing / Ldg / Free)' },
      { keys: 'Mouse Drag / Scroll', action: 'Orbit & Zoom Aircraft (External, Free & Home views)' },
      { keys: 'H', action: 'Toggle On-Screen Touch Joystick & Sliders' },
      { keys: 'M', action: 'Mute / Unmute Cockpit & Engine Audio' },
      { keys: 'P / Esc', action: 'Pause / Resume Simulation' },
      { keys: 'R', action: 'Restart Flight' },
      { keys: 'K / ?', action: 'Open / Close This Controls Guide' },
    ],
  },
];

export const ControlsModal: React.FC<ControlsModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060911]/85 p-3">
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto border border-slate-700/80 bg-[#0d1422] p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-2xl font-semibold tracking-wide text-white">
              PC Keyboard &amp; Mouse Controls
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center border border-slate-700 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
            aria-label="Close controls guide"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-start gap-2.5 border border-sky-500/30 bg-sky-950/35 px-3 py-2.5 text-xs text-slate-200">
          <Mouse className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
          <p className="leading-relaxed">
            Fly immediately using <strong>WASD</strong> or <strong>Arrow keys</strong>, or press{' '}
            <kbd className="border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-mono-tabular text-[11px] text-amber-300">
              Y
            </kbd>{' '}
            in flight for smooth <strong>Mouse Yoke</strong> steering. Press{' '}
            <kbd className="border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-mono-tabular text-[11px] text-amber-300">
              H
            </kbd>{' '}
            at any time to show or hide the on-screen virtual joystick.
          </p>
        </div>

        <div className="space-y-4">
          {KEY_GROUPS.map((group) => (
            <div key={group.title} className="border border-slate-800 bg-[#090e1a] p-3">
              <h3 className="mb-2 font-display text-sm font-semibold uppercase tracking-wider text-amber-400">
                {group.title}
              </h3>
              <div className="divide-y divide-slate-800/80">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 py-1.5 text-xs"
                  >
                    <span className="text-slate-300">{item.action}</span>
                    <kbd className="shrink-0 border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono-tabular text-[11px] font-semibold text-sky-300">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] bg-amber-500 px-6 py-2 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
