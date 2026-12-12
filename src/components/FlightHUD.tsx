import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Gamepad2,
  Globe,
  Home,
  Keyboard,
  Mouse,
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
import { GoogleMaps3DPanel } from './GoogleMaps3DPanel';

interface FlightHUDProps {
  flightRunId: number;
  telemetry: FlightTelemetry;
  cameraMode: CameraMode;
  paused: boolean;
  modalOpen: boolean;
  settings: SimSettings;
  googleMosaicActive: boolean;
  onControlsChange: (next: FlightControlsInput) => void;
  onCameraChange: (mode: CameraMode) => void;
  onTogglePause: () => void;
  onResetFlight: () => void;
  onToggleSound: () => void;
  onOpenSettings: () => void;
  onOpenControls: () => void;
  onUserGesture: () => void;
  onExitHome: () => void;
}

const CAMERA_LABELS: { mode: CameraMode; label: string; keyHint: string }[] = [
  { mode: 'cockpit', label: 'Cockpit', keyHint: '1' },
  { mode: 'chase', label: 'Chase', keyHint: '2' },
  { mode: 'external', label: 'External', keyHint: '3' },
  { mode: 'wing', label: 'Wing', keyHint: '4' },
  { mode: 'landing', label: 'Landing', keyHint: '5' },
  { mode: 'free', label: 'Free', keyHint: '6' },
];

const FLAP_LABELS = ['0', '1+F', '2', '3', 'FULL'];

function detectTouchPrimary(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia?.('(pointer: coarse)').matches) return true;
  return navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 820;
}

function applyDeadzone(val: number, deadzone = 0.04): number {
  if (Math.abs(val) <= deadzone) return 0;
  const sign = Math.sign(val);
  return sign * ((Math.abs(val) - deadzone) / (1 - deadzone));
}

export const FlightHUD: React.FC<FlightHUDProps> = ({
  flightRunId,
  telemetry,
  cameraMode,
  paused,
  modalOpen,
  settings,
  googleMosaicActive,
  onControlsChange,
  onCameraChange,
  onTogglePause,
  onResetFlight,
  onToggleSound,
  onOpenSettings,
  onOpenControls,
  onUserGesture,
  onExitHome,
}) => {
  const [showTouchControls, setShowTouchControls] = useState<boolean>(() =>
    detectTouchPrimary()
  );
  const [mouseYoke, setMouseYoke] = useState(false);
  const [showMap3D, setShowMap3D] = useState(false);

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
  const [mouseYokeAxis, setMouseYokeAxis] = useState({ x: 0, y: 0 });
  const [liveAxis, setLiveAxis] = useState({ pitch: 0, roll: 0, yaw: 0 });

  const keyState = useRef<Set<string>>(new Set());
  const kbAxisRef = useRef({ pitch: 0, roll: 0, yaw: 0 });
  const mouseYokeRef = useRef({ x: 0, y: 0 });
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
    mouseYoke,
    paused,
    modalOpen,
    crashed: telemetry.crashed,
    cameraMode,
  });

  useEffect(() => {
    stateRef.current.throttle = throttle;
    stateRef.current.flaps = flaps;
    stateRef.current.gearDown = gearDown;
    stateRef.current.brakes = brakes;
    stateRef.current.yaw = yaw;
    stateRef.current.stickX = stickPos.x;
    stateRef.current.stickY = stickPos.y;
    stateRef.current.mouseYoke = mouseYoke;
    stateRef.current.paused = paused;
    stateRef.current.modalOpen = modalOpen;
    stateRef.current.crashed = telemetry.crashed;
    stateRef.current.cameraMode = cameraMode;
  }, [
    throttle,
    flaps,
    gearDown,
    brakes,
    yaw,
    stickPos,
    mouseYoke,
    paused,
    modalOpen,
    telemetry.crashed,
    cameraMode,
  ]);

  // Clear active keys & disable mouse yoke when switching to orbit cameras, pausing, or crashing
  useEffect(() => {
    if (paused || modalOpen || telemetry.crashed) {
      keyState.current.clear();
      kbAxisRef.current = { pitch: 0, roll: 0, yaw: 0 };
      setBrakes(false);
    }
  }, [paused, modalOpen, telemetry.crashed]);

  useEffect(() => {
    if (cameraMode === 'external' || cameraMode === 'free') {
      setMouseYoke(false);
    }
  }, [cameraMode]);

  useEffect(() => {
    setThrottle(settings.spawnPreset === 'approach28' ? 0.52 : 0);
    setFlaps(settings.spawnPreset === 'approach28' ? 3 : 1);
    setGearDown(true);
    setBrakes(false);
    setYaw(0);
    setStickPos({ x: 0, y: 0 });
    kbAxisRef.current = { pitch: 0, roll: 0, yaw: 0 };
  }, [settings.spawnPreset, flightRunId]);

  const cycleCamera = () => {
    const idx = CAMERA_LABELS.findIndex((c) => c.mode === cameraMode);
    const next = CAMERA_LABELS[(idx + 1) % CAMERA_LABELS.length].mode;
    onCameraChange(next);
  };

  // Mouse yoke & scroll-wheel throttle for PC play
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (
        !stateRef.current.mouseYoke ||
        stateRef.current.paused ||
        stateRef.current.modalOpen ||
        stateRef.current.crashed
      ) {
        return;
      }
      const nx = Math.max(-1, Math.min(1, (e.clientX / window.innerWidth - 0.5) * 2.2));
      const ny = Math.max(-1, Math.min(1, (e.clientY / window.innerHeight - 0.5) * 2.2));
      const dx = applyDeadzone(nx, 0.04);
      const dy = applyDeadzone(ny, 0.04);
      mouseYokeRef.current = { x: dx, y: dy };
      setMouseYokeAxis({ x: dx, y: dy });
    };

    const handleWheel = (e: WheelEvent) => {
      if (
        stateRef.current.paused ||
        stateRef.current.modalOpen ||
        stateRef.current.crashed
      ) {
        return;
      }
      // In External/Free camera, OrbitControls uses wheel to zoom the camera
      const cam = stateRef.current.cameraMode;
      if (cam === 'external' || cam === 'free') return;

      e.preventDefault();
      onUserGesture();
      const delta = -Math.sign(e.deltaY) * 0.04;
      setThrottle((prev) => Math.max(0, Math.min(1, Number((prev + delta).toFixed(2)))));
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('wheel', handleWheel);
    };
  }, [onUserGesture]);

  // Keyboard controls loop & discrete bindings
  useEffect(() => {
    const isFlightNavKey = (code: string) =>
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'PageUp' ||
      code === 'PageDown';

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inTextInput =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          (target.tagName === 'INPUT' &&
            (target as HTMLInputElement).type !== 'range'));
      if (inTextInput) return;

      // Unlock Web Audio on first keyboard input
      onUserGesture();

      // Always allow Escape/P to pause/unpause when no settings/controls modal blocks,
      // and K/? to toggle controls sheet
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.code === 'KeyK' || (e.code === 'Slash' && e.shiftKey)) {
          e.preventDefault();
          onOpenControls();
          return;
        }
        if (e.code === 'KeyP' || e.code === 'Escape') {
          if (!stateRef.current.modalOpen && !stateRef.current.crashed) {
            e.preventDefault();
            onTogglePause();
          }
          return;
        }
        if (e.code === 'KeyR' && !stateRef.current.modalOpen) {
          e.preventDefault();
          onResetFlight();
          return;
        }
      }

      if (stateRef.current.paused || stateRef.current.modalOpen || stateRef.current.crashed) {
        return;
      }

      // Allow browser shortcuts like Ctrl+R / Ctrl+W / Cmd+R
      if (e.metaKey || e.altKey) return;
      if (e.ctrlKey && e.code !== 'ControlLeft' && e.code !== 'ControlRight') {
        return;
      }

      // Prevent browser scrolling or triggering focused HUD buttons via Space / Arrows
      if (isFlightNavKey(e.code)) {
        e.preventDefault();
        if (target && target.tagName === 'BUTTON') {
          target.blur();
        }
      }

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
      } else if (e.code === 'KeyZ') {
        setThrottle(1.0);
      } else if (e.code === 'KeyX' || e.code === 'Backspace') {
        setThrottle(0.0);
      } else if (e.code === 'KeyC') {
        const idx = CAMERA_LABELS.findIndex((c) => c.mode === cameraMode);
        onCameraChange(CAMERA_LABELS[(idx + 1) % CAMERA_LABELS.length].mode);
      } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
        onCameraChange('cockpit');
      } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
        onCameraChange('chase');
      } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
        onCameraChange('external');
      } else if (e.code === 'Digit4' || e.code === 'Numpad4') {
        onCameraChange('wing');
      } else if (e.code === 'Digit5' || e.code === 'Numpad5') {
        onCameraChange('landing');
      } else if (e.code === 'Digit6' || e.code === 'Numpad6') {
        onCameraChange('free');
      } else if (e.code === 'KeyH') {
        setShowTouchControls((prev) => !prev);
      } else if (e.code === 'KeyY') {
        if (
          stateRef.current.cameraMode !== 'external' &&
          stateRef.current.cameraMode !== 'free'
        ) {
          mouseYokeRef.current = { x: 0, y: 0 };
          setMouseYokeAxis({ x: 0, y: 0 });
          setMouseYoke((prev) => !prev);
        }
      } else if (e.code === 'KeyN') {
        setShowMap3D((prev) => !prev);
      } else if (e.code === 'KeyM') {
        onToggleSound();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      keyState.current.delete(e.code);
    };

    const handleWindowBlur = () => {
      keyState.current.clear();
      kbAxisRef.current = { pitch: 0, roll: 0, yaw: 0 };
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);

    let rafId = 0;
    let lastT = performance.now();
    let lastUiSyncT = 0;

    const pumpInputs = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;

      if (stateRef.current.paused || stateRef.current.crashed || stateRef.current.modalOpen) {
        rafId = requestAnimationFrame(pumpInputs);
        return;
      }

      const keys = keyState.current;

      let nextThr = stateRef.current.throttle;
      if (
        keys.has('ShiftLeft') ||
        keys.has('ShiftRight') ||
        keys.has('Equal') ||
        keys.has('PageUp') ||
        keys.has('NumpadAdd')
      ) {
        nextThr = Math.min(1, nextThr + 0.5 * dt);
        setThrottle(nextThr);
      }
      if (
        keys.has('ControlLeft') ||
        keys.has('ControlRight') ||
        keys.has('Minus') ||
        keys.has('PageDown') ||
        keys.has('NumpadSubtract')
      ) {
        nextThr = Math.max(0, nextThr - 0.5 * dt);
        setThrottle(nextThr);
      }

      let targetPitch = 0;
      let targetRoll = 0;
      let targetYaw = 0;
      if (keys.has('KeyS') || keys.has('ArrowDown')) targetPitch += 1;
      if (keys.has('KeyW') || keys.has('ArrowUp')) targetPitch -= 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) targetRoll -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) targetRoll += 1;
      if (keys.has('KeyQ')) targetYaw -= 1;
      if (keys.has('KeyE')) targetYaw += 1;

      targetPitch = Math.max(-1, Math.min(1, targetPitch));
      targetRoll = Math.max(-1, Math.min(1, targetRoll));
      targetYaw = Math.max(-1, Math.min(1, targetYaw));

      // Smooth analog ramping for keyboard flight surfaces
      const kb = kbAxisRef.current;
      const pitchAlpha = Math.min(1, (targetPitch !== 0 ? 7.5 : 10.5) * dt);
      const rollAlpha = Math.min(1, (targetRoll !== 0 ? 8.5 : 11.5) * dt);
      const yawAlpha = Math.min(1, (targetYaw !== 0 ? 8.5 : 12.0) * dt);

      kb.pitch += (targetPitch - kb.pitch) * pitchAlpha;
      kb.roll += (targetRoll - kb.roll) * rollAlpha;
      kb.yaw += (targetYaw - kb.yaw) * yawAlpha;

      if (Math.abs(kb.pitch) < 0.005 && targetPitch === 0) kb.pitch = 0;
      if (Math.abs(kb.roll) < 0.005 && targetRoll === 0) kb.roll = 0;
      if (Math.abs(kb.yaw) < 0.005 && targetYaw === 0) kb.yaw = 0;

      const kbBrakes = keys.has('KeyB') || keys.has('Space');
      const sens = settings.sensitivity;
      const inv = settings.invertPitch ? -1 : 1;

      const yokePitch = stateRef.current.mouseYoke ? mouseYokeRef.current.y : 0;
      const yokeRoll = stateRef.current.mouseYoke ? mouseYokeRef.current.x : 0;

      const rawPitch =
        Math.abs(kb.pitch) > 0.01
          ? kb.pitch
          : Math.abs(stateRef.current.stickY) > 0.01
            ? stateRef.current.stickY
            : yokePitch;
      const rawRoll =
        Math.abs(kb.roll) > 0.01
          ? kb.roll
          : Math.abs(stateRef.current.stickX) > 0.01
            ? stateRef.current.stickX
            : yokeRoll;
      const rawYaw =
        Math.abs(kb.yaw) > 0.01 ? kb.yaw : stateRef.current.yaw;

      const outPitch = Math.max(-1, Math.min(1, rawPitch * sens * inv));
      const outRoll = Math.max(-1, Math.min(1, rawRoll * sens));
      const outYaw = Math.max(-1, Math.min(1, rawYaw));

      onControlsChange({
        pitch: outPitch,
        roll: outRoll,
        yaw: outYaw,
        throttle: nextThr,
        brakes: stateRef.current.brakes || kbBrakes,
        flaps: stateRef.current.flaps,
        gearDown: stateRef.current.gearDown,
      });

      if (now - lastUiSyncT > 50) {
        lastUiSyncT = now;
        setLiveAxis((prev) =>
          Math.abs(prev.pitch - outPitch) > 0.015 ||
          Math.abs(prev.roll - outRoll) > 0.015 ||
          Math.abs(prev.yaw - outYaw) > 0.015
            ? { pitch: outPitch, roll: outRoll, yaw: outYaw }
            : prev
        );
      }

      rafId = requestAnimationFrame(pumpInputs);
    };

    rafId = requestAnimationFrame(pumpInputs);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [
    cameraMode,
    onCameraChange,
    onControlsChange,
    onOpenControls,
    onResetFlight,
    onTogglePause,
    onToggleSound,
    onUserGesture,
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
    onUserGesture();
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
  const canUseMouseYoke = cameraMode !== 'external' && cameraMode !== 'free';

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-1.5 sm:p-3">
      {/* MOUSE YOKE CENTER RETICLE (when active in flight) */}
      {mouseYoke && canUseMouseYoke && !paused && !telemetry.crashed && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-28 w-28 rounded-full border border-sky-400/35">
            <div className="absolute inset-x-0 top-1/2 h-px bg-sky-400/20" />
            <div className="absolute inset-y-0 left-1/2 w-px bg-sky-400/20" />
            <div
              className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-400 bg-amber-400/45"
              style={{
                transform: `translate(calc(-50% + ${mouseYokeAxis.x * 46}px), calc(-50% + ${mouseYokeAxis.y * 46}px))`,
              }}
            />
          </div>
        </div>
      )}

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

        {/* Top-Right Compact Utility Actions */}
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
                title={`${cam.label} view (${cam.keyHint})`}
              >
                <span className="mr-1 opacity-60">{cam.keyHint}</span>
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMap3D((v) => !v)}
            className={`flex h-9 items-center gap-1 border px-2 text-[11px] font-semibold transition-colors ${
              showMap3D
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-slate-700/80 bg-[#090e1a]/90 text-slate-300 hover:bg-slate-800'
            }`}
            title="Toggle Live Google Maps 3D World View (N)"
          >
            <Globe className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden xl:inline">3D Map</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (canUseMouseYoke) {
                mouseYokeRef.current = { x: 0, y: 0 };
                setMouseYokeAxis({ x: 0, y: 0 });
                setMouseYoke((v) => !v);
              }
            }}
            disabled={!canUseMouseYoke}
            className={`hidden md:flex h-9 items-center gap-1.5 border px-2.5 text-[11px] font-semibold transition-colors ${
              mouseYoke && canUseMouseYoke
                ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                : 'border-slate-700/80 bg-[#090e1a]/90 text-slate-300 hover:bg-slate-800 disabled:opacity-40'
            }`}
            title={
              canUseMouseYoke
                ? 'Toggle Mouse Yoke steering (Y)'
                : 'Mouse Yoke disabled in External/Free orbit view'
            }
          >
            <Mouse className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Yoke</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTouchControls((v) => !v)}
            className={`hidden sm:flex h-9 w-9 items-center justify-center border transition-colors ${
              showTouchControls
                ? 'border-sky-400/70 bg-sky-500/15 text-sky-300'
                : 'border-slate-700/80 bg-[#090e1a]/90 text-slate-300 hover:bg-slate-800'
            }`}
            title="Toggle on-screen touch joystick (H)"
          >
            <Gamepad2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onOpenControls}
            className="hidden sm:flex h-9 items-center gap-1 border border-slate-700/80 bg-[#090e1a]/90 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
            title="Keyboard & Mouse Controls (K)"
          >
            <Keyboard className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden xl:inline">Keys</span>
          </button>

          <button
            type="button"
            onClick={onToggleSound}
            className="flex h-9 w-9 items-center justify-center border border-slate-700/80 bg-[#090e1a]/90 text-slate-200 hover:bg-slate-800"
            title="Toggle sound (M)"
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
            title="Pause (P / Esc)"
          >
            {paused ? (
              <Play className="h-4 w-4 text-amber-400" />
            ) : (
              <Pause className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Live Synced Google Maps 3D World View & Center Warnings */}
      <div className="relative flex flex-col items-center gap-1.5">
        {showMap3D && !telemetry.crashed && (
          <div className="self-start">
            <GoogleMaps3DPanel
              open={showMap3D}
              worldX={telemetry.x}
              worldZ={telemetry.z}
              altitudeFt={telemetry.altitudeFt}
              headingDeg={telemetry.headingDeg}
              onClose={() => setShowMap3D(false)}
            />
          </div>
        )}
        {googleMosaicActive && (
          <div className="pointer-events-none self-end bg-[#090e1a]/75 px-1.5 py-0.5 text-[9px] text-slate-300">
            Satellite imagery © Google
          </div>
        )}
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

      {/* BOTTOM CONTROLS: Touch Virtual Controls OR Sleek PC Keyboard/Mouse Dock */}
      {!telemetry.crashed && showTouchControls && (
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
                  transform: `translate(calc(-50% + ${(stickPos.x || liveAxis.roll) * 38}px), calc(-50% + ${(stickPos.y || liveAxis.pitch) * 38}px))`,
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
                onPointerUp={(e) => {
                  setYaw(0);
                  e.currentTarget.blur();
                }}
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

              {/* Camera Cycle Button (mobile thumb zone) */}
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
                  onPointerUp={(e) => e.currentTarget.blur()}
                  aria-label="Engine throttle"
                  className="h-24 w-24 -rotate-90 cursor-pointer accent-amber-400"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DESKTOP / PC COMPACT FLIGHT BAR (when virtual touch stick is hidden) */}
      {!telemetry.crashed && !showTouchControls && (
        <div className="flex items-end justify-between gap-2">
          {/* PC Yoke & Rudder Live Deflection Indicator */}
          <div className="pointer-events-auto flex items-center gap-2.5 border border-slate-700/80 bg-[#090e1a]/90 px-3 py-2">
            <div className="relative h-12 w-12 border border-slate-700 bg-slate-900">
              <div className="absolute inset-x-0 top-1/2 h-px bg-slate-700" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-slate-700" />
              <div
                className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400"
                style={{
                  transform: `translate(calc(-50% + ${liveAxis.roll * 18}px), calc(-50% + ${liveAxis.pitch * 18}px))`,
                }}
              />
            </div>
            <div className="font-mono-tabular text-[10px] leading-relaxed text-slate-300">
              <div>
                <span className="text-slate-400">YOKE </span>
                <span className="text-amber-300">WASD / ARROWS</span>
              </div>
              <div>
                <span className="text-slate-400">RUD </span>
                <span className="text-sky-300">Q / E</span>
                <span className="ml-2 text-slate-400">
                  ({liveAxis.yaw >= 0 ? '+' : ''}
                  {Math.round(liveAxis.yaw * 100)}%)
                </span>
              </div>
              <div>
                <span className="text-slate-400">THR </span>
                <span className="text-amber-400">SHIFT / CTRL</span>
                <span className="ml-1.5 text-slate-500">· Z/X</span>
              </div>
            </div>
          </div>

          {/* Center Mini PFD */}
          {settings.showHudPfd && cameraMode !== 'cockpit' && (
            <div className="hidden items-center gap-2.5 border border-slate-700/80 bg-[#090e1a]/90 px-2.5 py-1.5 md:flex">
              <svg width="56" height="56" viewBox="0 0 72 72" className="border border-slate-700">
                <defs>
                  <clipPath id="pfdPcClip">
                    <rect x="0" y="0" width="72" height="72" />
                  </clipPath>
                </defs>
                <g clipPath="url(#pfdPcClip)">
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

          {/* Right PC Throttle & Systems Strip */}
          <div className="pointer-events-auto flex items-center gap-2 border border-slate-700/80 bg-[#090e1a]/90 px-3 py-2">
            {/* Horizontal Throttle Bar + Presets */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between font-mono-tabular text-[10px]">
                <span className="text-slate-400">THROTTLE</span>
                <span className="font-semibold text-amber-400">
                  {Math.round(throttle * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={throttle}
                onChange={(e) => setThrottle(parseFloat(e.target.value))}
                onPointerUp={(e) => e.currentTarget.blur()}
                aria-label="Engine throttle"
                className="h-4 w-28 cursor-pointer accent-amber-400"
              />
            </div>

            <button
              type="button"
              onClick={() => setFlaps((f) => ((f + 1) % 5) as FlapSetting)}
              className="min-h-[40px] border border-slate-700 bg-slate-900 px-2.5 font-mono-tabular text-[11px] font-semibold text-sky-300 hover:bg-slate-800"
              title="Extend Flaps (F) / Retract (V)"
            >
              FLAP {FLAP_LABELS[flaps]} <span className="text-slate-500">[F/V]</span>
            </button>

            <button
              type="button"
              onClick={() => setGearDown((g) => !g)}
              className={`min-h-[40px] border px-2.5 font-mono-tabular text-[11px] font-bold transition-colors ${
                gearDown
                  ? 'border-emerald-500/80 bg-emerald-500/20 text-emerald-300'
                  : 'border-slate-600 bg-slate-800 text-slate-300'
              }`}
              title="Toggle Landing Gear (G)"
            >
              GEAR {gearDown ? 'DN' : 'UP'} <span className="opacity-60">[G]</span>
            </button>

            <button
              type="button"
              onPointerDown={() => setBrakes(true)}
              onPointerUp={() => setBrakes(false)}
              onPointerLeave={() => setBrakes(false)}
              className={`min-h-[40px] border px-2.5 font-mono-tabular text-[11px] font-bold transition-colors ${
                brakes || telemetry.brakesActive
                  ? 'border-red-500 bg-red-500/30 text-red-200'
                  : 'border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
              title="Hold Wheel Brakes (Space / B)"
            >
              BRAKE <span className="opacity-60">[SPC]</span>
            </button>

            <button
              type="button"
              onClick={onOpenControls}
              className="hidden sm:flex min-h-[40px] items-center gap-1 border border-slate-700 bg-slate-900 px-2.5 font-mono-tabular text-[11px] font-semibold text-amber-300 hover:bg-slate-800"
              title="Open PC Keyboard & Mouse Controls (K)"
            >
              <Keyboard className="h-3.5 w-3.5" />
              <span>[K]</span>
            </button>
          </div>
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
                <span>Restart Flight (R)</span>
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
              {telemetry.aircraftName} · VIDP Delhi · {telemetry.flightState}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="min-h-[44px] bg-amber-500 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Resume Flight (P)
              </button>
              <button
                type="button"
                onClick={onResetFlight}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Restart Flight (R)
              </button>
              <button
                type="button"
                onClick={onOpenControls}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                PC Keyboard &amp; Mouse Controls (K)
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[44px] border border-slate-700 bg-slate-900 text-sm font-medium text-slate-200 hover:bg-slate-800"
              >
                Graphics &amp; Settings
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
