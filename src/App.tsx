import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { AircraftHangarModal, HangarTab } from './components/AircraftHangarModal';
import { ControlsModal } from './components/ControlsModal';
import { FlightHUD } from './components/FlightHUD';
import { HomeScreen } from './components/HomeScreen';
import { SettingsModal } from './components/SettingsModal';
import { getAircraftSpec } from './sim/aircraftCatalog';
import { FlightSimulatorEngine } from './sim/FlightSimulatorEngine';
import {
  DEFAULT_CUSTOM_LIVERY,
  resolveLivery,
} from './sim/liveryCatalog';
import {
  AircraftId,
  CameraMode,
  CustomLiveryConfig,
  DELHI_AIRPORT,
  FlightControlsInput,
  FlightTelemetry,
  SimScreen,
  SimSettings,
  SpawnPreset,
} from './sim/types';

const SETTINGS_STORAGE_KEY = 'f2pg_flightsim_settings_v2';

const DEFAULT_SETTINGS: SimSettings = {
  sensitivity: 1.0,
  invertPitch: false,
  soundEnabled: true,
  soundVolume: 0.65,
  windKnots: 6,
  turbulence: 0.15,
  showHudPfd: true,
  spawnPreset: 'runway28',
  graphicsQuality: 'adaptive',
  timeOfDay: 'midday',
  useGoogleSatellite: true,
  selectedAircraftId: 'a320',
  selectedLiveryId: 'a320__default',
  customLivery: DEFAULT_CUSTOM_LIVERY,
  preferredCameraMode: 'chase',
};

const INITIAL_TELEMETRY: FlightTelemetry = {
  aircraftId: 'a320',
  aircraftName: 'Airbus A320-200',
  icaoType: 'A320',
  engineType: 'turbofan',
  x: 0,
  y: 3.15,
  z: 1765,
  pitchDeg: 0,
  rollDeg: 0,
  headingDeg: DELHI_AIRPORT.runwayHeadingDeg,
  airspeedKts: 0,
  groundSpeedKts: 0,
  verticalSpeedFpm: 0,
  altitudeFt: DELHI_AIRPORT.elevationFt,
  aglFt: 0,
  mach: 0,
  aoaDeg: 0,
  gForce: 1.0,
  throttlePercent: 0,
  n1Percent: 21,
  egtCelsius: 410,
  fuelFlowKgHr: 780,
  fuelRemainingKg: 14200,
  flaps: 1,
  flapsAngleDeg: 10,
  gearDown: true,
  gearPosition: 1,
  brakesActive: false,
  onGround: true,
  onRunway: true,
  flightState: 'PARKED',
  integrityPct: 100,
  crashed: false,
  crashReason: null,
  crashLabel: null,
  stallWarning: false,
  overspeedWarning: false,
  distanceToRunwayNm: 0,
  glideslopeDeviationDeg: 0,
  lastTouchdownFpm: null,
  lastTouchdownRating: null,
};

function loadSavedSettings(): SimSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SimSettings>;
    const merged: SimSettings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      customLivery: {
        ...DEFAULT_CUSTOM_LIVERY,
        ...(parsed.customLivery ?? {}),
      },
    };
    // Ensure valid spec & livery id on restore
    const spec = getAircraftSpec(merged.selectedAircraftId);
    const livery = resolveLivery(spec.id, merged.selectedLiveryId, merged.customLivery);
    merged.selectedAircraftId = spec.id;
    merged.selectedLiveryId = livery.id;
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

async function requestLandscapeAndFullscreen(): Promise<void> {
  try {
    if (navigator.maxTouchPoints > 0 && document.documentElement.requestFullscreen) {
      await document.documentElement.requestFullscreen();
    }
  } catch {
    // Fullscreen may be restricted by iframe or browser policy
  }
  try {
    const orientation = screen.orientation as ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
    };
    if (orientation?.lock) {
      await orientation.lock('landscape');
    }
  } catch {
    // Orientation lock is unavailable on desktop or iOS Safari; rotate overlay handles fallback
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FlightSimulatorEngine | null>(null);

  const [settings, setSettings] = useState<SimSettings>(() => loadSavedSettings());
  const [screen, setScreen] = useState<SimScreen>('home');
  const [hangarTab, setHangarTab] = useState<HangarTab>('aircraft');
  const [hangarAutoRotate, setHangarAutoRotate] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>(
    () => loadSavedSettings().preferredCameraMode
  );
  const [paused, setPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [flightRunId, setFlightRunId] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [telemetry, setTelemetry] = useState<FlightTelemetry>(INITIAL_TELEMETRY);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissPortraitNotice, setDismissPortraitNotice] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [googleMosaicActive, setGoogleMosaicActive] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const checkOrientation = () => {
      const isTouch = navigator.maxTouchPoints > 0;
      const portrait = window.innerHeight > window.innerWidth && window.innerWidth < 768;
      setIsPortraitMobile(isTouch && portrait);
      if (!portrait) setDismissPortraitNotice(false);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new FlightSimulatorEngine(
      container,
      settings,
      (nextTelemetry) => setTelemetry(nextTelemetry),
      (lost) => setContextLost(lost),
      (mosaicActive) => setGoogleMosaicActive(mosaicActive)
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSettingsChange = useCallback((next: SimSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    engineRef.current?.updateSettings(next);
  }, []);

  const handleSelectSpawn = useCallback(
    (spawnPreset: SpawnPreset) => {
      handleSettingsChange({ ...settings, spawnPreset });
    },
    [handleSettingsChange, settings]
  );

  const handleSelectAircraft = useCallback(
    (aircraftId: AircraftId) => {
      const matchedLivery = resolveLivery(
        aircraftId,
        settings.selectedLiveryId,
        settings.customLivery
      );
      handleSettingsChange({
        ...settings,
        selectedAircraftId: aircraftId,
        selectedLiveryId: matchedLivery.id,
      });
    },
    [handleSettingsChange, settings]
  );

  const handleSelectLivery = useCallback(
    (liveryId: string) => {
      handleSettingsChange({
        ...settings,
        selectedLiveryId: liveryId,
      });
    },
    [handleSettingsChange, settings]
  );

  const handleUpdateCustomLivery = useCallback(
    (customLivery: CustomLiveryConfig, applyNow: boolean) => {
      handleSettingsChange({
        ...settings,
        customLivery,
        selectedLiveryId: applyNow
          ? `${settings.selectedAircraftId}__custom`
          : settings.selectedLiveryId,
      });
    },
    [handleSettingsChange, settings]
  );

  const handleOpenHangar = useCallback((initialTab: HangarTab) => {
    setHangarTab(initialTab);
    setScreen('hangar');
    engineRef.current?.setScreenMode('hangar');
  }, []);

  const handleFlyNow = useCallback(() => {
    engineRef.current?.initAudioOnGesture();
    void requestLandscapeAndFullscreen();
    const initialCam: CameraMode =
      settings.spawnPreset === 'approach28'
        ? 'cockpit'
        : settings.preferredCameraMode ?? 'chase';
    setCameraMode(initialCam);
    setPaused(false);
    setFlightRunId((id) => id + 1);
    setScreen('flight');
    engineRef.current?.startFlight(settings.spawnPreset);
  }, [settings.preferredCameraMode, settings.spawnPreset]);

  const handleExitHome = useCallback(() => {
    setPaused(false);
    setScreen('home');
    engineRef.current?.setScreenMode('home');
  }, []);

  const handleCameraChange = useCallback(
    (mode: CameraMode) => {
      setCameraMode(mode);
      engineRef.current?.setCameraMode(mode);
      // Persist preferred camera mode
      handleSettingsChange({ ...settings, preferredCameraMode: mode });
    },
    [handleSettingsChange, settings]
  );

  const handleControlsChange = useCallback((input: FlightControlsInput) => {
    engineRef.current?.setControlsInput(input);
  }, []);

  const handleTogglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const handleResetFlight = useCallback(() => {
    engineRef.current?.initAudioOnGesture();
    setPaused(false);
    setFlightRunId((id) => id + 1);
    const initialCam: CameraMode =
      settings.spawnPreset === 'approach28'
        ? 'cockpit'
        : settings.preferredCameraMode ?? 'chase';
    setCameraMode(initialCam);
    engineRef.current?.startFlight(settings.spawnPreset);
  }, [settings.preferredCameraMode, settings.spawnPreset]);

  const handleToggleSound = useCallback(() => {
    engineRef.current?.initAudioOnGesture();
    handleSettingsChange({ ...settings, soundEnabled: !settings.soundEnabled });
  }, [handleSettingsChange, settings]);

  const handleUserGesture = useCallback(() => {
    engineRef.current?.initAudioOnGesture();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (controlsOpen) {
          e.preventDefault();
          setControlsOpen(false);
          return;
        }
        if (settingsOpen) {
          e.preventDefault();
          setSettingsOpen(false);
          return;
        }
        if (screen === 'hangar') {
          e.preventDefault();
          handleExitHome();
          return;
        }
      }
      if (screen === 'home' && !settingsOpen && !controlsOpen) {
        if (e.code === 'KeyK' || (e.code === 'Slash' && e.shiftKey)) {
          e.preventDefault();
          setControlsOpen(true);
        } else if (e.code === 'Enter') {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag !== 'BUTTON') {
            e.preventDefault();
            handleFlyNow();
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controlsOpen, handleExitHome, handleFlyNow, screen, settingsOpen]);

  return (
    <main className="relative h-[100dvh] w-[100vw] overflow-hidden bg-[#090d14]">
      {quotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      <div
        ref={mountRef}
        className="fixed inset-0 h-full w-full"
        aria-label="3D Flight Simulator Viewport"
      />

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090d14]/95 p-6 text-center">
          <div className="max-w-md border border-slate-700 bg-[#0d1422] p-6">
            <h2 className="font-display text-2xl font-bold text-white">
              Graphics Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              WebGL rendering was paused by the browser. Reload or wait for restoration to resume flying.
            </p>
          </div>
        </div>
      )}

      {screen === 'home' && (
        <HomeScreen
          spawnPreset={settings.spawnPreset}
          selectedAircraftId={settings.selectedAircraftId}
          selectedLiveryId={settings.selectedLiveryId}
          customLivery={settings.customLivery}
          onSelectSpawn={handleSelectSpawn}
          onFlyNow={handleFlyNow}
          onOpenAircraftSelect={() => handleOpenHangar('aircraft')}
          onOpenLiveries={() => handleOpenHangar('liveries')}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenControls={() => setControlsOpen(true)}
        />
      )}

      {screen === 'hangar' && (
        <AircraftHangarModal
          initialTab={hangarTab}
          selectedAircraftId={settings.selectedAircraftId}
          selectedLiveryId={settings.selectedLiveryId}
          customLivery={settings.customLivery}
          autoRotate={hangarAutoRotate}
          onSelectAircraft={handleSelectAircraft}
          onSelectLivery={handleSelectLivery}
          onUpdateCustomLivery={handleUpdateCustomLivery}
          onToggleAutoRotate={(enabled) => {
            setHangarAutoRotate(enabled);
            engineRef.current?.setHangarAutoRotate(enabled);
          }}
          onZoom={(factor) => engineRef.current?.zoomHangarCamera(factor)}
          onResetCamera={() => engineRef.current?.resetHangarCamera()}
          onBack={handleExitHome}
          onFlyNow={handleFlyNow}
        />
      )}

      {screen === 'flight' && (
        <FlightHUD
          flightRunId={flightRunId}
          telemetry={telemetry}
          cameraMode={cameraMode}
          paused={paused}
          modalOpen={settingsOpen || controlsOpen}
          settings={settings}
          googleMosaicActive={googleMosaicActive && settings.useGoogleSatellite}
          onControlsChange={handleControlsChange}
          onCameraChange={handleCameraChange}
          onTogglePause={handleTogglePause}
          onResetFlight={handleResetFlight}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenControls={() => setControlsOpen((v) => !v)}
          onUserGesture={handleUserGesture}
          onExitHome={handleExitHome}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onChange={handleSettingsChange}
        onClose={() => setSettingsOpen(false)}
      />

      <ControlsModal
        open={controlsOpen}
        onClose={() => setControlsOpen(false)}
      />

      {/* Mobile Portrait Orientation Guard Overlay */}
      {isPortraitMobile && !dismissPortraitNotice && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#070b12]/96 p-6 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center border border-amber-400/60 bg-amber-500/15 text-amber-400">
            <RotateCw className="h-8 w-8" />
          </div>
          <h2 className="font-display text-2xl font-bold tracking-wide text-white">
            Rotate Device to Landscape
          </h2>
          <p className="mt-2 max-w-xs text-sm text-slate-300">
            Fun2PlayGo Flight Simulator is built for horizontal 16:9 widescreen flight controls.
          </p>
          <button
            type="button"
            onClick={() => {
              void requestLandscapeAndFullscreen();
              setDismissPortraitNotice(true);
            }}
            className="mt-6 min-h-[44px] border border-slate-700 bg-slate-900 px-5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Lock Landscape / Continue
          </button>
        </div>
      )}
    </main>
  );
}
