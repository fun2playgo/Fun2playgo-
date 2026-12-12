import * as THREE from 'three';
import { AIRCRAFT_CATALOG } from './aircraftCatalog';
import {
  AircraftSpec,
  CrashReason,
  DELHI_AIRPORT,
  FlightControlsInput,
  FlightPhaseState,
  FlightTelemetry,
  ObstacleBox,
  SpawnPreset,
} from './types';

export const RUNWAY_HALF_LEN = DELHI_AIRPORT.runwayLengthM / 2; // 1905 m
export const RUNWAY_HALF_WIDTH = DELHI_AIRPORT.runwayWidthM / 2; // 30 m
export const GEAR_HEIGHT_M = 3.15;
export const BELLY_CLEARANCE_M = 1.65;
export const RUNWAY_COMPASS_OFFSET_DEG = 278;

// Water channel coordinates (Yamuna-inspired river east/northeast of airport)
export const WATER_MIN_X = 1150;
export const WATER_MAX_X = 2150;
export const WATER_SURFACE_Y = -0.35;

const GRAVITY = 9.80665;
const AIR_DENSITY_SEA = 1.225;
const MS_TO_KTS = 1.943844;
const M_TO_FT = 3.28084;
const MPS_TO_FPM = 196.8504;

const CRASH_LABELS: Record<CrashReason, string> = {
  TERRAIN_IMPACT: 'Terrain Impact',
  BUILDING_COLLISION: 'Airport Structure Collision',
  WATER_IMPACT: 'Water Surface Impact',
  EXCESSIVE_SINK_RATE: 'Excessive Descent Rate Impact',
  GEAR_UP_IMPACT: 'Gear-Up Belly Impact',
  EXTREME_ATTITUDE_IMPACT: 'Tail / Wing Strike Impact',
};

// Pre-allocated math helpers (Zero GC)
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _worldVel = new THREE.Vector3();
const _airVel = new THREE.Vector3();
const _airNorm = new THREE.Vector3();
const _windVec = new THREE.Vector3();
const _localVel = new THREE.Vector3();
const _liftDir = new THREE.Vector3();
const _dragDir = new THREE.Vector3();
const _totalForce = new THREE.Vector3();
const _invQuat = new THREE.Quaternion();
const _deltaQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

export class FlightPhysicsEngine {
  private spec: AircraftSpec;

  public position = new THREE.Vector3(0, GEAR_HEIGHT_M, RUNWAY_HALF_LEN - 150);
  public velocity = new THREE.Vector3(0, 0, 0);
  public quaternion = new THREE.Quaternion();
  public angularVelocity = new THREE.Vector3(0, 0, 0);

  public n1Ratio = 0.21;
  public gearPosition = 1.0;
  public flapsRatio = 1.0;
  public fuelRemainingKg = 14200;

  public integrityPct = 100;
  public crashed = false;
  public crashReason: CrashReason | null = null;
  private obstacles: ObstacleBox[] = [];

  private wasOnGround = true;
  private lastTouchdownFpm: number | null = null;
  private lastTouchdownRating: 'SMOOTH' | 'FIRM' | 'HARD' | null = null;
  private turbulenceTime = 0;

  public telemetry: FlightTelemetry;

  constructor(
    preset: SpawnPreset = 'runway28',
    spec: AircraftSpec = AIRCRAFT_CATALOG.a320
  ) {
    this.spec = spec;
    this.fuelRemainingKg = spec.defaultFuelKg;
    this.telemetry = this.createInitialTelemetry();
    this.reset(preset);
  }

  public getAircraftSpec(): AircraftSpec {
    return this.spec;
  }

  public setAircraftSpec(spec: AircraftSpec, preset?: SpawnPreset): void {
    this.spec = spec;
    if (preset) {
      this.reset(preset);
    }
  }

  public setObstacles(obstacles: ObstacleBox[]): void {
    this.obstacles = obstacles;
  }

  private createInitialTelemetry(): FlightTelemetry {
    return {
      aircraftId: this.spec.id,
      aircraftName: this.spec.name,
      icaoType: this.spec.icaoType,
      engineType: this.spec.engineType,
      x: 0,
      y: this.spec.gearHeightM,
      z: RUNWAY_HALF_LEN - 150,
      pitchDeg: 0,
      rollDeg: 0,
      headingDeg: RUNWAY_COMPASS_OFFSET_DEG,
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
      fuelFlowKgHr: Math.round(this.spec.maxFuelFlowKgHr * 0.25),
      fuelRemainingKg: this.spec.defaultFuelKg,
      flaps: 1,
      flapsAngleDeg: this.spec.flapAngles[1],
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
  }

  public reset(preset: SpawnPreset = 'runway28'): void {
    this.angularVelocity.set(0, 0, 0);
    this.quaternion.identity();
    this.lastTouchdownFpm = null;
    this.lastTouchdownRating = null;
    this.fuelRemainingKg = this.spec.defaultFuelKg;
    this.integrityPct = 100;
    this.crashed = false;
    this.crashReason = null;

    const gearH = this.spec.gearHeightM;

    if (preset === 'runway28') {
      this.position.set(0, gearH, RUNWAY_HALF_LEN - 150);
      this.velocity.set(0, 0, 0);
      this.n1Ratio = 0.22;
      this.gearPosition = 1.0;
      this.flapsRatio = 1.0;
      this.wasOnGround = true;
    } else {
      const distFromThresholdM = 3600;
      const zStart = RUNWAY_HALF_LEN + distFromThresholdM;
      const altM =
        Math.tan(THREE.MathUtils.degToRad(3.0)) * (distFromThresholdM + 320) +
        gearH;
      this.position.set(0, altM, zStart);
      const approachSpeedMs = (this.spec.vRefKts + 8) / MS_TO_KTS;
      this.velocity.set(
        0,
        -approachSpeedMs * Math.sin(THREE.MathUtils.degToRad(3.0)),
        -approachSpeedMs
      );
      this.n1Ratio = 0.56;
      this.gearPosition = 1.0;
      this.flapsRatio = 3.0;
      this.wasOnGround = false;
    }

    this.updateTelemetry(0, {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: preset === 'runway28' ? 0 : 0.52,
      brakes: false,
      flaps: preset === 'runway28' ? 1 : 3,
      gearDown: true,
    });
  }

  private triggerCrash(reason: CrashReason, groundClampY?: number): void {
    if (this.crashed) return;
    this.crashed = true;
    this.crashReason = reason;
    this.integrityPct = 0;
    this.n1Ratio = 0.0;
    this.angularVelocity.set(0, 0, 0);
    if (groundClampY !== undefined && this.position.y < groundClampY) {
      this.position.y = groundClampY;
    }
    this.velocity.multiplyScalar(0.15);
    this.velocity.y = 0;
  }

  public isPointInWater(x: number, z: number): boolean {
    const riverCenter =
      1650 + Math.sin(z * 0.00045) * 280 + Math.cos(z * 0.0009) * 110;
    return Math.abs(x - riverCenter) < 260;
  }

  public getTerrainHeightAt(x: number, z: number): number {
    if (this.isPointInWater(x, z)) {
      return WATER_SURFACE_Y;
    }

    const dist = Math.hypot(x, z);
    if (dist < 4200) return 0;

    const fade = THREE.MathUtils.smoothstep(dist, 4200, 9500);
    const ridge1 = Math.sin(x * 0.00048) * Math.cos(z * 0.00042);
    const ridge2 = 0.55 * Math.sin(x * 0.00105 + 1.3) * Math.sin(z * 0.00088);
    const distantPeaks =
      dist > 9500
        ? THREE.MathUtils.smoothstep(dist, 9500, 17500) *
          (220 + 260 * Math.abs(Math.sin(x * 0.00032 + z * 0.00028)))
        : 0;
    const hills = (ridge1 + ridge2) * 145 + distantPeaks;
    return Math.max(0, hills * fade);
  }

  private isOnPavedAirportSurface(x: number, z: number): boolean {
    const onRunway =
      Math.abs(x) <= RUNWAY_HALF_WIDTH + 10 &&
      Math.abs(z) <= RUNWAY_HALF_LEN + 90;
    const onTaxiway =
      x >= 30 && x <= 460 && Math.abs(z) <= RUNWAY_HALF_LEN + 40;
    return onRunway || onTaxiway;
  }

  public step(
    dtRaw: number,
    controls: FlightControlsInput,
    windKnots: number,
    turbulenceLevel: number
  ): FlightTelemetry {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.04);
    this.turbulenceTime += dt;

    const spec = this.spec;
    const massKg = spec.operatingMassKg;
    const wingArea = spec.wingAreaM2;
    const maxThrustN = spec.maxThrustKn * 1000;
    const gearHeightM = spec.gearHeightM;
    const bellyClearanceM = spec.bellyClearanceM;

    if (this.crashed) {
      this.velocity.x *= Math.exp(-3.2 * dt);
      this.velocity.z *= Math.exp(-3.2 * dt);
      this.velocity.y = 0;
      this.position.addScaledVector(this.velocity, dt);
      const groundY = this.getTerrainHeightAt(this.position.x, this.position.z);
      if (this.position.y < groundY + bellyClearanceM) {
        this.position.y = groundY + bellyClearanceM;
      }
      this.n1Ratio = Math.max(0, this.n1Ratio - 0.5 * dt);
      return this.updateTelemetry(0, controls, 0, this.velocity.length(), 0);
    }

    // 1. Engine Spool (Turboprops respond faster at low speeds; large high-bypass turbofans spool deeper)
    const targetN1 = 0.21 + THREE.MathUtils.clamp(controls.throttle, 0, 1) * 0.79;
    const baseSpool =
      spec.engineType === 'turboprop'
        ? 0.95
        : spec.mtowKg > 200000
          ? 0.42
          : 0.58;
    const spoolRate = targetN1 > this.n1Ratio ? baseSpool : baseSpool * 1.15;
    this.n1Ratio = THREE.MathUtils.lerp(
      this.n1Ratio,
      targetN1,
      1 - Math.exp(-spoolRate * 3.2 * dt)
    );

    // 2. Actuate landing gear & flaps smoothly
    const targetGear = controls.gearDown ? 1.0 : 0.0;
    const gearRate = spec.mtowKg > 200000 ? 0.13 : 0.17;
    if (Math.abs(this.gearPosition - targetGear) > 0.001) {
      const dir = Math.sign(targetGear - this.gearPosition);
      this.gearPosition = THREE.MathUtils.clamp(
        this.gearPosition + dir * gearRate * dt,
        0,
        1
      );
    } else {
      this.gearPosition = targetGear;
    }

    this.flapsRatio = THREE.MathUtils.lerp(
      this.flapsRatio,
      controls.flaps,
      1 - Math.exp(-1.5 * dt)
    );

    // 3. Aircraft basis vectors
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    // 4. Wind & turbulence (lighter regional aircraft feel slightly more gust response)
    const turbScale = spec.mtowKg < 40000 ? 1.35 : spec.mtowKg > 200000 ? 0.72 : 1.0;
    const windMs = windKnots / MS_TO_KTS;
    _windVec.set(-windMs * 0.42, 0, windMs * 0.91);
    if (turbulenceLevel > 0.01 && this.position.y > gearHeightM + 3) {
      const gust =
        Math.sin(this.turbulenceTime * 1.7) * 0.6 +
        Math.sin(this.turbulenceTime * 4.1) * 0.4;
      _windVec.x += gust * turbulenceLevel * 4.2 * turbScale;
      _windVec.y += Math.cos(this.turbulenceTime * 2.7) * turbulenceLevel * 2.1 * turbScale;
    }

    _worldVel.copy(this.velocity);
    _airVel.copy(_worldVel).sub(_windVec);
    const speedMs = _airVel.length();

    _invQuat.copy(this.quaternion).invert();
    _localVel.copy(_airVel).applyQuaternion(_invQuat);

    const forwardSpeedMs = Math.max(0, -_localVel.z);
    const aoaRad =
      speedMs > 4
        ? Math.atan2(-_localVel.y, Math.max(1.0, Math.abs(_localVel.z)))
        : 0;
    const sideslipRad =
      speedMs > 4
        ? Math.atan2(_localVel.x, Math.max(1.0, Math.abs(_localVel.z)))
        : 0;

    // 5. ISA atmospheric density
    const altM = Math.max(0, this.position.y - gearHeightM);
    const rho = AIR_DENSITY_SEA * Math.exp(-altM / 8500);
    const dynamicPressure = 0.5 * rho * speedMs * speedMs;

    // 6. Aerodynamic Lift, Drag & Engine Thrust Profile
    const flapIdx = Math.min(3, Math.floor(this.flapsRatio));
    const flapFrac = this.flapsRatio - flapIdx;
    const flapCl = THREE.MathUtils.lerp(
      spec.flapClBoost[flapIdx],
      spec.flapClBoost[flapIdx + 1],
      flapFrac
    );
    const flapCd = THREE.MathUtils.lerp(
      spec.flapCdPenalty[flapIdx],
      spec.flapCdPenalty[flapIdx + 1],
      flapFrac
    );

    const aoaDeg = THREE.MathUtils.radToDeg(aoaRad);
    let cl = spec.clBase + flapCl * 0.85 + spec.clSlope * aoaRad;
    if (aoaDeg > 15.5) {
      cl -= (aoaDeg - 15.5) * 0.115;
    }
    cl = THREE.MathUtils.clamp(cl, -0.8, spec.clMax);

    const terrainUnderY = this.getTerrainHeightAt(this.position.x, this.position.z);
    const aglM = Math.max(0, this.position.y - gearHeightM - terrainUnderY);
    const groundEffect = aglM < 20 ? 1 + 0.18 * (1 - aglM / 20) : 1.0;

    const liftN = dynamicPressure * wingArea * cl * groundEffect;
    const cd0 = spec.cd0 + flapCd + this.gearPosition * 0.025;
    const inducedCd = (cl * cl) / (Math.PI * spec.aspectRatio * 0.82 * groundEffect);
    const dragN = dynamicPressure * wingArea * (cd0 + inducedCd);

    const thrustFactor = Math.pow((this.n1Ratio - 0.15) / 0.85, 1.42);
    // Turboprops generate strong low-speed thrust but taper at high airspeed
    const propLapse =
      spec.engineType === 'turboprop'
        ? THREE.MathUtils.clamp(1.18 - speedMs / 225, 0.35, 1.18)
        : 1.0;
    const thrustN =
      maxThrustN *
      THREE.MathUtils.clamp(thrustFactor, 0.015, 1.05) *
      (rho / AIR_DENSITY_SEA) *
      propLapse;

    // 7. Ground clearance height based on landing gear extension
    const gearEffectiveHeight =
      bellyClearanceM + this.gearPosition * (gearHeightM - bellyClearanceM);
    const minCenterY = terrainUnderY + gearEffectiveHeight;
    const onGround = this.position.y <= minCenterY + 0.02 && this.velocity.y <= 1.4;

    // 8. Force accumulation
    _totalForce.set(0, -massKg * GRAVITY, 0);
    _totalForce.addScaledVector(_forward, thrustN);

    if (speedMs > 1.0) {
      _dragDir.copy(_airVel).normalize().negate();
      _totalForce.addScaledVector(_dragDir, dragN);

      _liftDir.copy(_up);
      if (speedMs > 12) {
        _airNorm.copy(_airVel).normalize();
        const proj = _liftDir.dot(_airNorm);
        _liftDir.addScaledVector(_airNorm, -proj).normalize();
      }
      _totalForce.addScaledVector(_liftDir, liftN);

      const sideForceN = -dynamicPressure * wingArea * 1.05 * sideslipRad;
      _totalForce.addScaledVector(_right, sideForceN);
    }

    // Ground friction & rolling resistance when on surface
    const onPaved = this.isOnPavedAirportSurface(this.position.x, this.position.z);
    if (onGround) {
      const baseRollingMu = onPaved ? 0.018 : 0.095;
      const brakeMu = controls.brakes ? 0.36 : 0.0;
      const normalForceN = Math.max(0, massKg * GRAVITY - liftN);

      const groundSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (groundSpeed > 0.05) {
        const decelMag = normalForceN * (baseRollingMu + brakeMu);
        _totalForce.x -= (this.velocity.x / groundSpeed) * decelMag;
        _totalForce.z -= (this.velocity.z / groundSpeed) * decelMag;
      } else if (controls.brakes || thrustN < normalForceN * 0.05) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }

      const lateralSpeed = this.velocity.dot(_right);
      _totalForce.addScaledVector(_right, -lateralSpeed * massKg * 5.2);
      if (_totalForce.y < 0) _totalForce.y = 0;
    }

    // Symplectic Euler linear integration
    this.velocity.x += (_totalForce.x / massKg) * dt;
    this.velocity.y += (_totalForce.y / massKg) * dt;
    this.velocity.z += (_totalForce.z / massKg) * dt;

    if (
      onGround &&
      controls.brakes &&
      this.velocity.length() < 0.4 &&
      thrustN < massKg * GRAVITY * 0.05
    ) {
      this.velocity.set(0, 0, 0);
    }

    const preImpactVy = this.velocity.y;
    this.position.addScaledVector(this.velocity, dt);

    // 9. Ground Contact, Collision & Touchdown Evaluation
    const postTerrainY = this.getTerrainHeightAt(this.position.x, this.position.z);
    const postMinCenterY = postTerrainY + gearEffectiveHeight;

    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const pitchDegNow = THREE.MathUtils.radToDeg(_euler.x);
    const rollDegNow = THREE.MathUtils.radToDeg(_euler.z);

    if (this.position.y <= postMinCenterY) {
      const inWater = this.isPointInWater(this.position.x, this.position.z);
      const postOnPaved = this.isOnPavedAirportSurface(this.position.x, this.position.z);
      const sinkRateFpm = -preImpactVy * MPS_TO_FPM;
      const horizKts = Math.hypot(this.velocity.x, this.velocity.z) * MS_TO_KTS;

      if (inWater) {
        this.triggerCrash('WATER_IMPACT', WATER_SURFACE_Y + bellyClearanceM);
        return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
      }

      if (!this.wasOnGround) {
        if (this.gearPosition < 0.72) {
          this.triggerCrash('GEAR_UP_IMPACT', postTerrainY + bellyClearanceM);
          return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
        }
        if (sinkRateFpm > 1180) {
          this.triggerCrash('EXCESSIVE_SINK_RATE', postMinCenterY);
          return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
        }
        if (Math.abs(rollDegNow) > 25 || pitchDegNow < -7.5 || pitchDegNow > 22) {
          this.triggerCrash('EXTREME_ATTITUDE_IMPACT', postMinCenterY);
          return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
        }
        if (!postOnPaved && horizKts > 65) {
          this.triggerCrash('TERRAIN_IMPACT', postMinCenterY);
          return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
        }

        if (preImpactVy < -0.05) {
          const tdFpm = Math.round(Math.abs(preImpactVy) * MPS_TO_FPM);
          this.lastTouchdownFpm = tdFpm;
          this.lastTouchdownRating =
            tdFpm < 210 ? 'SMOOTH' : tdFpm < 520 ? 'FIRM' : 'HARD';
          if (tdFpm > 650) {
            this.integrityPct = Math.max(
              35,
              this.integrityPct - Math.round((tdFpm - 650) * 0.08)
            );
          }
        }
      } else {
        if (postTerrainY > 8 && horizKts > 40) {
          this.triggerCrash('TERRAIN_IMPACT', postMinCenterY);
          return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
        }
      }

      this.position.y = postMinCenterY;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.wasOnGround = true;
    } else {
      this.wasOnGround =
        this.wasOnGround &&
        this.position.y <= postMinCenterY + 0.14 &&
        this.velocity.y <= 1.4;
    }

    // 10. Airport Building & Structure Collision Check
    const acRadius = spec.collisionRadiusM;
    for (let i = 0; i < this.obstacles.length; i++) {
      const b = this.obstacles[i];
      if (
        this.position.x + acRadius > b.minX &&
        this.position.x - acRadius < b.maxX &&
        this.position.y + gearHeightM > b.minY &&
        this.position.y - bellyClearanceM * 1.2 < b.maxY &&
        this.position.z + acRadius > b.minZ &&
        this.position.z - acRadius < b.maxZ
      ) {
        this.triggerCrash('BUILDING_COLLISION');
        return this.updateTelemetry(0, controls, aoaDeg, speedMs, 0);
      }
    }

    // 11. Rotational Aerodynamics scaled by Aircraft Handling Authorities
    const refControlSpeedMs = Math.max(34, (spec.vRotateKts * 0.72) / MS_TO_KTS);
    const controlAuth = THREE.MathUtils.clamp(forwardSpeedMs / refControlSpeedMs, 0.06, 1.15);

    if (onGround) {
      _euler.setFromQuaternion(this.quaternion, 'YXZ');
      const steerFactor = THREE.MathUtils.clamp(forwardSpeedMs / 10, 0.08, 1.0);
      const noseSteerRate =
        (controls.yaw * 0.46 * spec.yawAuthority + controls.roll * 0.14) * steerFactor;
      _euler.y -= noseSteerRate * dt;
      _euler.z = THREE.MathUtils.lerp(_euler.z, 0, 1 - Math.exp(-10 * dt));

      const rotateSpeedMs = (spec.vRotateKts * 0.68) / MS_TO_KTS;
      if (forwardSpeedMs > rotateSpeedMs && controls.pitch > 0.04) {
        const targetGroundPitch = THREE.MathUtils.degToRad(
          Math.min(13.5, controls.pitch * 13.5)
        );
        _euler.x = THREE.MathUtils.lerp(
          _euler.x,
          targetGroundPitch,
          1 - Math.exp(-2.4 * spec.pitchAuthority * dt)
        );
      } else {
        _euler.x = THREE.MathUtils.lerp(_euler.x, 0, 1 - Math.exp(-7.5 * dt));
      }
      this.quaternion.setFromEuler(_euler);
      this.angularVelocity.set(0, 0, 0);
    } else {
      const targetPitchRate = controls.pitch * 0.36 * spec.pitchAuthority * controlAuth;
      const targetRollRate = -controls.roll * 0.62 * spec.rollAuthority * controlAuth;
      const targetYawRate = -controls.yaw * 0.28 * spec.yawAuthority * controlAuth;

      _euler.setFromQuaternion(this.quaternion, 'YXZ');
      const bankDeg = THREE.MathUtils.radToDeg(_euler.z);
      const pitchDegAir = THREE.MathUtils.radToDeg(_euler.x);

      let rollAssist = targetRollRate;
      if (Math.abs(bankDeg) > 48 && Math.sign(-controls.roll) === Math.sign(bankDeg)) {
        rollAssist *= THREE.MathUtils.clamp((58 - Math.abs(bankDeg)) / 10, 0, 1);
      }
      if (Math.abs(controls.roll) < 0.05 && Math.abs(bankDeg) > 33) {
        rollAssist +=
          THREE.MathUtils.degToRad(Math.sign(bankDeg) * 33 - bankDeg) * 0.65;
      }

      let pitchAssist = targetPitchRate;
      if (pitchDegAir > 24 && controls.pitch > 0) {
        pitchAssist *= THREE.MathUtils.clamp((30 - pitchDegAir) / 6, 0, 1);
      } else if (pitchDegAir < -22 && controls.pitch < 0) {
        pitchAssist *= THREE.MathUtils.clamp((28 + pitchDegAir) / 6, 0, 1);
      }

      const coordYaw =
        Math.sin(_euler.z) *
        0.16 *
        THREE.MathUtils.clamp(forwardSpeedMs / 75, 0, 1);

      const pitchStability = -aoaRad * 0.32 * controlAuth;

      this.angularVelocity.x = THREE.MathUtils.lerp(
        this.angularVelocity.x,
        pitchAssist + pitchStability,
        1 - Math.exp(-5.0 * dt)
      );
      this.angularVelocity.z = THREE.MathUtils.lerp(
        this.angularVelocity.z,
        rollAssist,
        1 - Math.exp(-5.5 * dt)
      );
      this.angularVelocity.y = THREE.MathUtils.lerp(
        this.angularVelocity.y,
        targetYawRate + coordYaw,
        1 - Math.exp(-4.5 * dt)
      );

      _deltaQuat.setFromAxisAngle(_axisX, this.angularVelocity.x * dt);
      this.quaternion.multiply(_deltaQuat);
      _deltaQuat.setFromAxisAngle(_axisZ, this.angularVelocity.z * dt);
      this.quaternion.multiply(_deltaQuat);
      _deltaQuat.setFromAxisAngle(_axisY, this.angularVelocity.y * dt);
      this.quaternion.multiply(_deltaQuat);
      this.quaternion.normalize();
    }

    // 12. Fuel burn & Telemetry
    const fuelFlowKgHr =
      spec.maxFuelFlowKgHr * (0.28 + Math.pow(this.n1Ratio, 2.1) * 0.92);
    this.fuelRemainingKg = Math.max(
      0,
      this.fuelRemainingKg - (fuelFlowKgHr / 3600) * dt
    );

    const loadFactorG = onGround
      ? 1.0
      : THREE.MathUtils.clamp(liftN / (massKg * GRAVITY), -0.5, 3.2);
    return this.updateTelemetry(
      loadFactorG,
      controls,
      aoaDeg,
      speedMs,
      fuelFlowKgHr
    );
  }

  private computeFlightState(
    onGround: boolean,
    airspeedKts: number,
    groundSpeedKts: number,
    aglFt: number,
    vsFpm: number,
    stallWarning: boolean,
    throttle: number
  ): FlightPhaseState {
    if (this.crashed) return 'CRASHED';
    if (stallWarning) return 'STALLED';
    if (onGround) {
      if (groundSpeedKts < 2) return 'PARKED';
      if (throttle >= 0.65) return 'TAKEOFF';
      if (this.lastTouchdownFpm !== null && airspeedKts > 35) return 'LANDING';
      return 'TAXIING';
    }
    if (aglFt < 1200 && vsFpm < -180 && this.gearPosition > 0.5) {
      return 'LANDING';
    }
    if (vsFpm > 250) return 'CLIMBING';
    if (vsFpm < -250) return 'DESCENDING';
    return 'CRUISING';
  }

  private updateTelemetry(
    gForce: number,
    controls: FlightControlsInput,
    aoaDeg = 0,
    airSpeedMs = 0,
    fuelFlowKgHr = 780
  ): FlightTelemetry {
    const spec = this.spec;
    const gearHeightM = spec.gearHeightM;
    _euler.setFromQuaternion(this.quaternion, 'YXZ');

    const pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    const rollDeg = -THREE.MathUtils.radToDeg(_euler.z);
    let headingDeg =
      RUNWAY_COMPASS_OFFSET_DEG - THREE.MathUtils.radToDeg(_euler.y);
    headingDeg = ((headingDeg % 360) + 360) % 360;

    const terrainUnderY = this.getTerrainHeightAt(this.position.x, this.position.z);
    const mslM = Math.max(0, this.position.y - gearHeightM);
    const aglM = Math.max(0, this.position.y - gearHeightM - terrainUnderY);
    const aglFt = Math.round(aglM * M_TO_FT);
    const altitudeFt = Math.round(DELHI_AIRPORT.elevationFt + mslM * M_TO_FT);

    const airspeedKts = Math.round(airSpeedMs * MS_TO_KTS);
    const groundSpeedKts = Math.round(
      Math.hypot(this.velocity.x, this.velocity.z) * MS_TO_KTS
    );
    const verticalSpeedFpm = Math.round(this.velocity.y * MPS_TO_FPM);
    const mach = Number((airSpeedMs / 340.3).toFixed(2));

    const tdzZ = RUNWAY_HALF_LEN - 300;
    const dx = this.position.x;
    const dz = this.position.z - tdzZ;
    const distM = Math.hypot(dx, dz);
    const distanceToRunwayNm = Number((distM / 1852).toFixed(1));
    const idealAngleDeg = 3.0;
    const actualAngleDeg =
      dz > 30 ? THREE.MathUtils.radToDeg(Math.atan2(mslM, dz)) : idealAngleDeg;
    const glideslopeDeviationDeg = Number((actualAngleDeg - idealAngleDeg).toFixed(2));

    const stallKts = spec.vStallCleanKts - this.flapsRatio * 5.5;
    const stallWarning =
      !this.crashed &&
      aglFt > 25 &&
      (aoaDeg > 14.5 || (airspeedKts < stallKts && airspeedKts > 20));
    const overspeedWarning = !this.crashed && airspeedKts > spec.vMaxKts;

    const flapIdx = Math.min(4, Math.round(this.flapsRatio));
    const onGround =
      this.position.y <= terrainUnderY + gearHeightM + 0.14 &&
      this.velocity.y < 1.4;
    const onRunway =
      onGround &&
      Math.abs(this.position.x) <= RUNWAY_HALF_WIDTH + 6 &&
      Math.abs(this.position.z) <= RUNWAY_HALF_LEN + 60;

    const flightState = this.computeFlightState(
      onGround,
      airspeedKts,
      groundSpeedKts,
      aglFt,
      verticalSpeedFpm,
      stallWarning,
      controls.throttle
    );

    this.telemetry = {
      aircraftId: spec.id,
      aircraftName: spec.name,
      icaoType: spec.icaoType,
      engineType: spec.engineType,
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      pitchDeg,
      rollDeg,
      headingDeg,
      airspeedKts,
      groundSpeedKts,
      verticalSpeedFpm,
      altitudeFt,
      aglFt,
      mach,
      aoaDeg,
      gForce: Number(gForce.toFixed(2)),
      throttlePercent: Math.round(controls.throttle * 100),
      n1Percent: Math.round(this.n1Ratio * 100),
      egtCelsius: Math.round(
        this.crashed ? 180 : (spec.engineType === 'turboprop' ? 320 : 390) + this.n1Ratio * 520
      ),
      fuelFlowKgHr: Math.round(fuelFlowKgHr),
      fuelRemainingKg: Math.round(this.fuelRemainingKg),
      flaps: controls.flaps,
      flapsAngleDeg: spec.flapAngles[flapIdx],
      gearDown: controls.gearDown,
      gearPosition: this.gearPosition,
      brakesActive: controls.brakes,
      onGround,
      onRunway,
      flightState,
      integrityPct: this.integrityPct,
      crashed: this.crashed,
      crashReason: this.crashReason,
      crashLabel: this.crashReason ? CRASH_LABELS[this.crashReason] : null,
      stallWarning,
      overspeedWarning,
      distanceToRunwayNm,
      glideslopeDeviationDeg,
      lastTouchdownFpm: this.lastTouchdownFpm,
      lastTouchdownRating: this.lastTouchdownRating,
    };

    return this.telemetry;
  }
}
