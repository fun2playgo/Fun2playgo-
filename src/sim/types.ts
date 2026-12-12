export type CameraMode =
  | 'cockpit'
  | 'external'
  | 'chase'
  | 'wing'
  | 'free'
  | 'landing';

export type FlapSetting = 0 | 1 | 2 | 3 | 4; // 0: UP, 1: 1+F, 2: 2, 3: 3, 4: FULL

export type SpawnPreset = 'runway28' | 'approach28';

export type SimScreen = 'home' | 'flight';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'adaptive';

export type TimeOfDay = 'morning' | 'midday' | 'golden' | 'dusk';

export type FlightPhaseState =
  | 'PARKED'
  | 'TAXIING'
  | 'TAKEOFF'
  | 'CLIMBING'
  | 'CRUISING'
  | 'DESCENDING'
  | 'LANDING'
  | 'STALLED'
  | 'CRASHED';

export type CrashReason =
  | 'TERRAIN_IMPACT'
  | 'BUILDING_COLLISION'
  | 'WATER_IMPACT'
  | 'EXCESSIVE_SINK_RATE'
  | 'GEAR_UP_IMPACT'
  | 'EXTREME_ATTITUDE_IMPACT';

export interface ObstacleBox {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface SimSettings {
  sensitivity: number; // 0.5 to 1.5
  invertPitch: boolean;
  soundEnabled: boolean;
  soundVolume: number; // 0 to 1
  windKnots: number; // 0 to 20
  turbulence: number; // 0 to 1
  showHudPfd: boolean;
  spawnPreset: SpawnPreset;
  graphicsQuality: GraphicsQuality;
  timeOfDay: TimeOfDay;
  useGoogleSatellite: boolean;
}

export interface FlightControlsInput {
  pitch: number; // -1 (nose down) to +1 (nose up)
  roll: number; // -1 (left wing down) to +1 (right wing down)
  yaw: number; // -1 (left) to +1 (right)
  throttle: number; // 0 to 1
  brakes: boolean;
  flaps: FlapSetting;
  gearDown: boolean;
}

export interface FlightTelemetry {
  // Position in world meters (Y = altitude above airport datum, runway at Y = 0)
  x: number;
  y: number;
  z: number;
  // Orientation in degrees
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  // Velocities
  airspeedKts: number;
  groundSpeedKts: number;
  verticalSpeedFpm: number;
  altitudeFt: number; // MSL (VIDP elevation 777 ft + meters)
  aglFt: number; // Height above terrain below aircraft
  mach: number;
  // Aerodynamic & Engine
  aoaDeg: number;
  gForce: number;
  throttlePercent: number;
  n1Percent: number;
  egtCelsius: number;
  fuelFlowKgHr: number;
  fuelRemainingKg: number;
  // Systems & Aircraft Condition
  flaps: FlapSetting;
  flapsAngleDeg: number;
  gearDown: boolean;
  gearPosition: number; // 0 (retracted) to 1 (extended)
  brakesActive: boolean;
  onGround: boolean;
  onRunway: boolean;
  flightState: FlightPhaseState;
  integrityPct: number; // 100 = intact, <100 = damaged, 0 = crashed
  crashed: boolean;
  crashReason: CrashReason | null;
  crashLabel: string | null;
  stallWarning: boolean;
  overspeedWarning: boolean;
  // Runway & Approach metrics relative to VIDP RWY 28
  distanceToRunwayNm: number;
  glideslopeDeviationDeg: number;
  lastTouchdownFpm: number | null;
  lastTouchdownRating: 'SMOOTH' | 'FIRM' | 'HARD' | null;
  fpsEstimate?: number;
}

export interface AirportInfo {
  icao: string;
  name: string;
  city: string;
  elevationFt: number;
  runwayName: string;
  runwayHeadingDeg: number;
  runwayLengthM: number;
  runwayWidthM: number;
}

export const DELHI_AIRPORT: AirportInfo = {
  icao: 'VIDP',
  name: 'Indira Gandhi International Airport',
  city: 'New Delhi, India',
  elevationFt: 777,
  runwayName: 'RWY 28 / 10',
  runwayHeadingDeg: 278,
  runwayLengthM: 3810,
  runwayWidthM: 60,
};

export interface AircraftSpec {
  id: string;
  name: string;
  manufacturer: string;
  icaoType: string;
  lengthM: number;
  wingspanM: number;
  mtowKg: number;
  maxThrustKn: number;
  cruiseKts: number;
  vRotateKts: number;
  vRefKts: number;
  vMaxKts: number;
}

export const AIRBUS_A320_SPEC: AircraftSpec = {
  id: 'a320',
  name: 'Airbus A320-200',
  manufacturer: 'Airbus',
  icaoType: 'A320',
  lengthM: 37.57,
  wingspanM: 35.8,
  mtowKg: 78000,
  maxThrustKn: 240,
  cruiseKts: 447,
  vRotateKts: 138,
  vRefKts: 132,
  vMaxKts: 350,
};
