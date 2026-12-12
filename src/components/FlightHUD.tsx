import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Eye,
  EyeOff,
  Home,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraMode,
  FlapSetting,
  FlightControlsInput,
  FlightTelemetry,
  SimSettings,
} from '../sim/types';

interface FlightHUDProps {
  telemetry: FlightTelemetry;
  cameraMode: CameraMode;
  paused: boolean;
  settings: SimSettings;
  onControlsChange: (next: FlightControlsInput) => void;
  onCameraChange: (mode: CameraMode) => void;
  onTogglePause: () => void;
  onResetFlight: () => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onExitHome: () => void;
}

const CAMERA_LABELS: { mode: CameraMode; label: string }[] = [
  { mode: 'cockpit', label: 'Cockpit' },
  { mode: 'chase', label: 'Chase' },
  { mode: 'external', label: 'External' },
  { mode: 'wing', label: 'Wing' },
  { mode: 'landing', label: 'Landing' },
  { mode: 'free', label: 'Free' },
];

const FLAP_LABELS = ['0', '1+F', '2', '3', 'FULL'];

export const FlightHUD: React.FC<FlightHUDProps> = ({
  telemetry,
  cameraMode,
  paused,
  settings,
  onControlsChange,
  onCameraChange,
  onTogglePause,
  onResetFlight,
  onToggleSound,
  onOpenSettings,
  onExitHome,
}) => {
  const [hideControls, setHideControls] = useState(false);

  const [throttle, setThrottle] = useState(() =>
    settings.spawnPreset === 'approach28' ? 0.52 : 0
  );
  const [flaps, setFlaps] = useState<FlapSetting>(() =>
    settings.spawnPreset === 'approach28' ? 3 : 1
  );
  const [gearDown, setGearDown] = useState(true);
  const [brakes, setBrakes] = useState(false);
  const [yaw, setYaw] = useState(0);
  const [stickPos, setStickPos] = useState({ x: 0, y: 0 });

  const keyState = useRef<Set<string>>(new Set());
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);

  const stateRef = useRef({
    throttle,
    flaps,
    gearDown,
    brakes,
    yaw,
    stickX: 0,
    stickY: 0,
  });

  useEffect(() => {
    stateRef.current.throttle = throttle;
    stateRef.current.flaps = flaps;
    stateRef.current.gearDown = gearDown;
    stateRef.current.brakes = brakes;
    stateRef.current.yaw = yaw;
    stateRef.current.stickX = stickPos.x;
    stateRef.current.stickY = stickPos.y;
  }, [throttle, flaps, gearDown, brakes, yaw, stickPos]);

  useEffect(() => {
    setThrottle(settings.spawnPreset === 'approach28' ? 0.52 : 0);
    setFlaps(settings.spawnPreset === 'approach28' ? 3 : 1);
    setGearDown(true);
    setBrakes(false);
    setYaw(0);
    setStickPos({ x: 0, y: 0 });
  }, [settings.spawnPreset]);

  const cycleCamera = () => {
    const idx = CAMERA_LABELS.findIndex((c) => c.mode === cameraMode);
    const next = CAMERA_LABELS[(idx + 1) % CAMERA_LABELS.length].mode;
    onCameraChange(next);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) {
        keyState.current.add(e.code);
        return;
      }
      keyState.current.add(e.code);

      if (e.code === 'KeyG') {
        setGearDown((prev) => !prev);
      } else if (e.code === 'KeyF') {
        setFlaps((prev) => Math.min(4, prev + 1) as FlapSetting);
      } else if (e.code === 'KeyV') {
        setFlaps((prev) => Math.max(0, prev - 1) as FlapSetting);
      } else if (e.code === 'KeyC') {
        const idx = CAMERA_LABELS.findIndex((c) => c.mode === cameraMode);
        onCameraChange(CAMERA_LABELS[(idx + 1) % CAMERA_LABELS.length].mode);
      } else if (e.code === 'KeyH') {
        setHideControls((prev) => !prev);
      } else if (e.code === 'KeyP' || e.code === 'Escape') {
        onTogglePause();
      } else if (e.code === 'KeyR') {
        onResetFlight();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keyState.current.delete(e.code);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    let rafId = 0;
    let lastT = performance.now();

    const pumpInputs = (now: number) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const keys = keyState.current;

      let nextThr = stateRef.current.throttle;
      if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Equal')) {
        nextThr = Math.min(1, nextThr + 0.48 * dt);
        setThrottle(nextThr);
      }
      if (keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('Minus')) {
        nextThr = Math.max(0, nextThr - 0.48 * dt);
        setThrottle(nextThr);
      }

      let kbPitch = 0;
      let kbRoll = 0;
      let kbYaw = 0;
      if (keys.has('KeyS') || keys.has('ArrowDown')) kbPitch += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) kbPitch -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) kbRoll -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) kbRoll += 1;
      if (keys.has('KeyQ')) kbYaw -= 1;
      if (keys.has('KeyE')) kbYaw += 1;

      const kbBrakes = keys.has('KeyB') || keys.has('Space');
      const sens = settings.sensitivity;
      const inv = settings.invertPitch ? -1 : 1;

      const rawPitch = Math.abs(kbPitch) > 0.01 ? kbPitch : stateRef.current.stickY;
      const rawRoll = Math.abs(kbRoll) > 0.01 ? kbRoll : stateRef.current.stickX;
      const rawYaw = Math.abs(kbYaw) > 0.01 ? kbYaw : stateRef.current.yaw;

      onControlsChange({
        pitch: Math.max(-1, Math.min(1, rawPitch * sens * inv)),
        roll: Math.max(-1, Math.min(1, rawRoll * sens)),
        yaw: Math.max(-1, Math.min(1, rawYaw)),
        throttle: nextThr,
        brakes: stateRef.current.brakes || kbBrakes,
        flaps: stateRef.current.flaps,
        gearDown: stateRef.current.gearDown,
      });

      rafId = requestAnimationFrame(pumpInputs);
    };

    rafId = requestAnimationFrame(pumpInputs);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    cameraMode,
    onCameraChange,
    onControlsChange,
    onResetFlight,
    onTogglePause,
    settings.invertPitch,
    settings.sensitivity,
  ]);

  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const el = stickRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.4;
    let dx = (clientX - cx) / maxR;
    let dy = (clientY - cy) / maxR;
    const mag = Math.hypot(dx, dy);
    if (mag > 1) {
      dx /= mag;
      dy /= mag;
    }
    setStickPos({ x: dx, y: dy });
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    setStickPos({ x: 0, y: 0 });
  };

  const currentCamLabel =
    CAMERA_LABELS.find((c) => c.mode === cameraMode)?.label ?? 'Cam';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-1.5 sm:p-3">
      {/* TOP BAR: Compact single-row real-time telemetry + utility buttons */}
      <div className="pointer-events-auto flex items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border border-slate-700/80 bg-[#090e1a]/90 px-2.5 py-1.5 text-[11px] sm:text-xs">
          <span>
            <span className="text-slate-400">IAS </span>
            <strong className="font-mono-tabular text-emerald-400">
              {telemetry.airspeedKts}
            </strong>
          </span>
          <span>
            <span className="text-slate-400">ALT </span>
            <strong className="font-mono-tabular text-sky-300">
              {telemetry.altitudeFt}
            </strong>
          </span>
          <span>
            <span className="text-slate-400">V/S </span>
            <strong className="font-mono-tabular text-slate-100">
              {telemetry.verticalSpeedFpm >= 0 ? '+' : ''}
              {telemetry.verticalSpeedFpm}
            </strong>
          </span>
          <span>
            <span className="text-slate-400">HDG </span>
            <strong className="font-mono-tabular text-amber-300">
              {String(Math.round(telemetry.headingDeg)).padStart(3, '0')}°
            </strong>
          </span>
          <span className="hidden md:inline">
            <span className="text-slate-400">THR </span>
            <strong className="font-mono-tabular text-amber-400">
              {telemetry.throttlePercent}%
            </strong>
          </span>
          <span className="hidden md:inline">
            <span className="text-slate-400">FLAP </span>
            <strong className="font-mono-tabular text-sky-300">
              {FLAP_LABELS[telemetry.flaps]}
            </strong>
          </span>
          <span className="hidden lg:inline">
            <span className="text-slate-400">GEAR </span>
            <strong className="font-mono-tabular text-emerald-300">
              {telemetry.gearDown ? 'DN' : 'UP'}
            </strong>
          </span>
          <span>
            <span className="text-slate-400">STATE </span>
            <strong
              className={`font-mono-tabular ${
                telemetry.crashed || telemetry.stallWarning
                  ? 'text-red-400'
                  : 'text-emerald-300'
              }`}
            >
              {telemetry.flightState} · {telemetry.integrityPct}%
            </strong>
          </span>
        </div>

        {/* Top-Right Compact Utility Actions (Camera pills on desktop, compact cycle + Pause on mobile) */}
        <div className="flex items-center gap-1 shrink-0">
          <div className="hidden lg:flex items-center border border-slate-700/80 bg-[#090e1a]/90 p-0.5">
            <Camera className="mx-1.5 h-3.5 w-3.5 text-amber-400" />
            {CAMERA_LABELS.map((cam) => (
              <button
                key={cam.mode}
                type="button"
                onClick={() => onCameraChange(cam.mode)}
                className={`px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  cameraMode === cam.mode
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHideControls((v) => !v)}
            className="hidden sm:flex h-9 w-9 items-center justify-center border border-slate-700/80 bg-[#090e1a]/90 text-slate-200 hover:bg-slate-800"
            title="Toggle touch controls (H)"
          >
            {hideControls ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            className="flex h-9 w-9 items-center justify-center border border-slate-700/80 bg-[#090e1a]/90 text-slate-200 hover:bg-slate-800"
            title="Toggle sound"
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-400" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden sm:flex h-9 w-9 items-center justify-center border border-slate-700/80 bg-[#090e1a]/90 text-slate-200 hover:bg-slate-800"
            title="Settings"
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            className="flex h-9 min-w-[40px] items-center justify-center border border-slate-700/80 bg-[#090e1a]/90 px-2 text-slate-200 hover:bg-slate-800"
            title="Pause (P)"
          >
            {paused ? (
              <Play className="h-4 w-4 text-amber-400" />
            ) : (
              <Pause className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Center Warnings & Touchdown Feedback */}
      <div className="flex flex-col items-center gap-1.5">
        {!telemetry.crashed && (telemetry.stallWarning || telemetry.overspeedWarning) && (
          <div className="border border-red-500 bg-red-950/90 px-3 py-1 font-mono-tabular text-[11px] font-bold tracking-wider text-red-200">
            {telemetry.stallWarning
              ? 'STALL WARNING · PITCH DOWN / ADD THRUST'
              : 'OVERSPEED · REDUCE THRUST'}
          </div>
        )}

        {!telemetry.crashed &&
          telemetry.onGround &&
          telemetry.lastTouchdownFpm !== null &&
          telemetry.airspeedKts > 20 && (
            <div className="border border-emerald-500/80 bg-[#090e1a]/90 px-3 py-1 font-mono-tabular text-[11px] text-emerald-300">
              TOUCHDOWN -{telemetry.lastTouchdownFpm} FPM · {telemetry.lastTouchdownRating}
            </div>
          )}
      </div>

      {/* BOTTOM LANDSCAPE CONTROLS (Hidden when crashed or toggled off) */}
      {!telemetry.crashed && !hideControls ? (
        <div className="flex items-end justify-between gap-2">
          {/* LEFT SIDE: Virtual Joystick + Rudder Controls */}
          <div className="pointer-events-auto flex flex-col items-center gap-1.5 border border-slate-700/75 bg-[#090e1a]/88 p-2">
            <div
              ref={stickRef}
              onPointerDown={handleStickDown}
              onPointerMove={handleStickMove}
              onPointerUp={handleStickUp}
              onPointerCancel={handleStickUp}
              className="relative h-28 w-28 cursor-grab border border-slate-600/80 bg-slate-900/90 active:cursor-grabbing sm:h-32 sm:w-32"
            >
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-slate-700" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-700" />
              <span className="pointer-events-none absolute left-1 top-0.5 font-mono-tabular text-[9px] text-slate-500">
                STICK
              </span>
              <div
                className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-400 bg-amber-500/30"
                style={{
                  transform: `translate(calc(-50% + ${stickPos.x * 38}px), calc(-50% + ${stickPos.y * 38}px))`,
                }}
              />
            </div>

            <div className="flex w-full items-center gap-1.5">
              <span className="font-mono-tabular text-[10px] text-slate-400">RUD</span>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={yaw}
                onChange={(e) => setYaw(parseFloat(e.target.value))}
                onPointerUp={() => setYaw(0)}
                onTouchEnd={() => setYaw(0)}
                className="h-6 w-20 accent-sky-400 sm:w-24"
                aria-label="Rudder steering"
              />
            </div>
          </div>

          {/* CENTER MINI PFD (shown on larger landscape screens in external view) */}
          <div className="hidden flex-col items-center gap-1 md:flex">
            {settings.showHudPfd && cameraMode !== 'cockpit' && (
              <div className="flex items-center gap-2.5 border border-slate-700/80 bg-[#090e1a]/90 px-2.5 py-1.5">
                <svg width="62" height="62" viewBox="0 0 72 72" className="border border-slate-700">
                  <defs>
                    <clipPath id="pfdMiniClip">
                      <rect x="0" y="0" width="72" height="72" />
                    </clipPath>
                  </defs>
                  <g clipPath="url(#pfdMiniClip)">
                    <g
                      transform={`translate(36, 36) rotate(${-telemetry.rollDeg}) translate(0, ${telemetry.pitchDeg * 1.4})`}
                    >
                      <rect x="-80" y="-120" width="160" height="120" fill="#0284c7" />
                      <rect x="-80" y="0" width="160" height="120" fill="#78481c" />
                      <line x1="-60" y1="0" x2="60" y2="0" stroke="#ffffff" strokeWidth="1.5" />
                    </g>
                  </g>
                  <path
                    d="M22 36 L31 36 L31 40 M50 36 L41 36 L41 40"
                    stroke="#facc15"
                    strokeWidth="2"
                    fill="none"
                  />
                </svg>
                <div className="font-mono-tabular text-[10px] leading-snug text-slate-300">
                  <div>AGL {telemetry.aglFt} FT</div>
                  <div>AOA {telemetry.aoaDeg.toFixed(1)}°</div>
                  <div>RWY {telemetry.distanceToRunwayNm} NM</div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT SIDE: Flaps, Gear, Brakes, Camera Switch & Throttle Slider */}
          <div className="pointer-events-auto flex items-end gap-2 border border-slate-700/75 bg-[#090e1a]/88 p-2">
            <div className="grid grid-cols-2 gap-1.5">
              {/* Flaps */}
              <div className="col-span-2 flex items-center justify-between gap-1 border border-slate-700 bg-slate-900/90 px-1.5 py-1">
                <span className="font-mono-tabular text-[10px] text-slate-400">
                  FLAP <strong className="text-sky-400">{FLAP_LABELS[flaps]}</strong>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFlaps((f) => Math.max(0, f - 1) as FlapSetting)}
                    className="h-9 w-9 border border-slate-700 bg-slate-800 font-mono-tabular text-xs font-bold text-white active:bg-slate-700"
                    aria-label="Retract flaps"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlaps((f) => Math.min(4, f + 1) as FlapSetting)}
                    className="h-9 w-9 border border-slate-700 bg-slate-800 font-mono-tabular text-xs font-bold text-white active:bg-slate-700"
                    aria-label="Extend flaps"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Landing Gear */}
              <button
                type="button"
                onClick={() => setGearDown((g) => !g)}
                className={`min-h-[44px] min-w-[68px] border px-2 font-mono-tabular text-[11px] font-bold transition-colors ${
                  gearDown
                    ? 'border-emerald-500/80 bg-emerald-500/20 text-emerald-300'
                    : 'border-slate-600 bg-slate-800 text-slate-300'
                }`}
              >
                GEAR {gearDown ? 'DN' : 'UP'}
              </button>

              {/* Brakes */}
              <button
                type="button"
                onPointerDown={() => setBrakes(true)}
                onPointerUp={() => setBrakes(false)}
                onPointerLeave={() => setBrakes(false)}
                className={`min-h-[44px] min-w-[64px] border px-2 font-mono-tabular text-[11px] font-bold transition-colors ${
                  brakes || telemetry.brakesActive
                    ? 'border-red-500 bg-red-500/30 text-red-200'
                    : 'border-slate-600 bg-slate-800 text-slate-200'
                }`}
              >
                BRAKES
              </button>

              {/* Camera Cycle Button (always accessible on mobile thumb zone) */}
              <button
                type="button"
                onClick={cycleCamera}
                className="col-span-2 flex min-h-[40px] items-center justify-center gap-1.5 border border-slate-600 bg-slate-800 px-2 font-mono-tabular text-[11px] font-semibold text-amber-300 active:bg-slate-700 lg:hidden"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>CAM: {currentCamLabel.toUpperCase()}</span>
              </button>
            </div>

            {/* Vertical Throttle Slider */}
            <div className="flex flex-col items-center gap-1">
              <span className="font-mono-tabular text-[10px] font-semibold text-amber-400">
                THR {Math.round(throttle * 100)}%
              </span>
              <div className="relative flex h-32 w-11 items-center justify-center border border-slate-700 bg-slate-900">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={throttle}
                  onChange={(e) => setThrottle(parseFloat(e.target.value))}
                  aria-label="Engine throttle"
                  className="h-24 w-24 -rotate-90 cursor-pointer accent-amber-400"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex justify-center">
          {!telemetry.crashed && (
            <div className="pointer-events-auto border border-slate-800 bg-[#090e1a]/82 px-3 py-1 font-mono-tabular text-[11px] text-slate-300">
              Controls Hidden · Press H or Eye icon to restore
            </div>
          )}
        </div>
      )}

      {/* CRASHED SCREEN OVERLAY */}
      {telemetry.crashed && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#090609]/72 p-4">
          <div className="w-full max-w-md border border-red-500/70 bg-[#110b10] p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center border border-red-500/60 bg-red-500/15 text-red-400">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 className="font-display text-3xl font-bold tracking-wider text-red-400">
              AIRCRAFT CRASHED
            </h2>
            <p className="mt-1 text-sm font-medium text-slate-200">
              {telemetry.crashLabel ?? 'Critical Impact Detected'}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-2 border border-slate-800 bg-[#0a0d16] p-3 font-mono-tabular text-xs">
              <div>
                <div className="text-slate-400">IAS</div>
                <div className="font-semibold text-white">{telemetry.airspeedKts} KT</div>
              </div>
              <div>
                <div className="text-slate-400">V/S</div>
                <div className="font-semibold text-red-300">
                  {telemetry.verticalSpeedFpm} FPM
                </div>
              </div>
              <div>
                <div className="text-slate-400">DAMAGE</div>
                <div className="font-semibold text-red-400">100%</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={onResetFlight}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 bg-amber-500 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Restart Flight</span>
              </button>
              <button
                type="button"
                onClick={onExitHome}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-2 border border-slate-700 bg-slate-900 font-medium text-slate-200 hover:bg-slate-800"
              >
                <Home className="h-4 w-4" />
                <span>Return to Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {paused && !telemetry.crashed && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#060911]/75 p-4">
          <div className="w-full max-w-sm border border-slate-700 bg-[#0d1422] p-5 text-center shadow-2xl">
            <h2 className="font-display text-2xl font-bold text-white">
              Simulation Paused
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Airbus A320-200 · VIDP Delhi · {telemetry.flightState}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="min-h-[44px] bg-amber-500 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Resume Flight
              </button>
              <button
                type="button"
                onClick={onResetFlight}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Restart Flight
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Graphics & Settings
              </button>
              <button
                type="button"
                onClick={onExitHome}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Return to Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
