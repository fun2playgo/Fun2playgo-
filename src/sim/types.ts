export type CameraMode =
  | 'cockpit'
  | 'external'
  | 'chase'
  | 'wing'
  | 'free'
  | 'landing';

export type FlapSetting = 0 | 1 | 2 | 3 | 4; // 0: UP, 1: 1+F, 2: 2, 3: 3, 4: FULL

export type SpawnPreset = 'runway28' | 'approach28';

export type SimScreen = 'home' | 'hangar' | 'flight';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'adaptive';

export type TimeOfDay = 'morning' | 'midday' | 'golden' | 'dusk';

export type AircraftId = 'a320' | 'b737' | 'a350' | 'b777' | 'atr72';

export type CockpitFamily = 'airbus' | 'airbus-wide' | 'boeing' | 'boeing-wide' | 'atr';

export type EngineType = 'turbofan' | 'turboprop';

export type LiveryPattern =
  | 'cheatline'
  | 'wave'
  | 'diagonal'
  | 'chevron'
  | 'two-tone'
  | 'ribbons';

export type LiveryEmblem =
  | 'wings'
  | 'sunburst'
  | 'crest'
  | 'compass'
  | 'tulip'
  | 'star';

export interface CustomLiveryConfig {
  airlineName: string;
  fuselageColor: string;
  bellyColor: string;
  tailColor: string;
  accentColor: string;
  pattern: LiveryPattern;
  emblem: LiveryEmblem;
}

export interface LiveryScheme {
  schemeId: string;
  airlineName: string;
  shortCode: string;
  region: 'India' | 'Middle East' | 'Asia-Pacific' | 'Europe' | 'Americas' | 'House';
  tagline: string;
  fuselageColor: string;
  bellyColor: string;
  tailColor: string;
  accentColor: string;
  secondaryAccent: string;
  engineColor: string;
  textColor: string;
  pattern: LiveryPattern;
  emblem: LiveryEmblem;
}

export interface LiveryDefinition extends LiveryScheme {
  id: string; // e.g. "a320__indigo-inspired"
  aircraftId: AircraftId;
  isDefault?: boolean;
}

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
  // Phase 2 saved preferences
  selectedAircraftId: AircraftId;
  selectedLiveryId: string;
  customLivery: CustomLiveryConfig;
  preferredCameraMode: CameraMode;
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
  // Aircraft identity
  aircraftId: AircraftId;
  aircraftName: string;
  icaoType: string;
  engineType: EngineType;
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

export interface AircraftCameraOffsets {
  cockpitPos: [number, number, number];
  wingPos: [number, number, number];
  wingLookOffset: [number, number, number];
  chaseDistance: number;
  chaseHeight: number;
  externalDistance: number;
  externalMinDist: number;
  externalMaxDist: number;
  hangarDistance: number;
  hangarHeight: number;
}

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  manufacturer: string;
  icaoType: string;
  category: string;
  description: string;
  cockpitFamily: CockpitFamily;
  engineType: EngineType;
  engineCount: number;
  engineModel: string;
  passengerCapacity: number;
  rangeNm: number;
  lengthM: number;
  wingspanM: number;
  fuselageRadiusM: number;
  mtowKg: number;
  operatingMassKg: number;
  wingAreaM2: number;
  aspectRatio: number;
  maxThrustKn: number;
  fuelCapacityKg: number;
  defaultFuelKg: number;
  cruiseKts: number;
  vRotateKts: number;
  vRefKts: number;
  vStallCleanKts: number;
  vMaxKts: number;
  gearHeightM: number;
  bellyClearanceM: number;
  collisionRadiusM: number;
  // Aerodynamic & control tuning
  clBase: number;
  clSlope: number;
  clMax: number;
  cd0: number;
  pitchAuthority: number;
  rollAuthority: number;
  yawAuthority: number;
  maxFuelFlowKgHr: number;
  flapAngles: [number, number, number, number, number];
  flapClBoost: [number, number, number, number, number];
  flapCdPenalty: [number, number, number, number, number];
  // Visual geometry parameters
  wingtipStyle: 'sharklet' | 'scimitar' | 'blended' | 'raked' | 'tapered';
  highWing: boolean;
  tTail: boolean;
  mainGearWheelsPerBogie: 2 | 4 | 6;
  windowCountPerSide: number;
  cameras: AircraftCameraOffsets;
}

export const AIRBUS_A320_ID: AircraftId = 'a320';
