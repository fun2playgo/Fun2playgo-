import { FlightTelemetry } from './types';

/**
 * 100% Procedural Web Audio API Aviation Soundscape (zero external audio files).
 * Responds in real time to engine N1, wind airspeed, ground wheel roll,
 * gear hydraulics, flap actuators, stall/overspeed warnings, and crash impacts.
 */
export class FlightAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private turbineOsc: OscillatorNode | null = null;
  private turbineGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private wheelFilter: BiquadFilterNode | null = null;
  private wheelGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private enabled = true;
  private volume = 0.65;

  private wasOnGround = true;
  private wasCrashed = false;
  private prevGearDown = true;
  private prevFlaps = 1;
  private lastWarningMs = 0;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.enabled ? this.volume * 0.45 : 0;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Turbofan N1 Fan Whine
    const turbOsc = ctx.createOscillator();
    turbOsc.type = 'sawtooth';
    turbOsc.frequency.value = 110;
    const turbFilter = ctx.createBiquadFilter();
    turbFilter.type = 'bandpass';
    turbFilter.frequency.value = 340;
    turbFilter.Q.value = 2.4;
    const turbGain = ctx.createGain();
    turbGain.gain.value = 0.06;
    turbOsc.connect(turbFilter);
    turbFilter.connect(turbGain);
    turbGain.connect(master);
    turbOsc.start();
    this.turbineOsc = turbOsc;
    this.turbineGain = turbGain;

    // 2. Shared Filtered White Noise Buffer
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = noiseBuffer;

    // Jet Exhaust Rumble
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = noiseBuffer;
    rumbleSrc.loop = true;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 140;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.1;
    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(master);
    rumbleSrc.start();
    this.rumbleFilter = rumbleFilter;
    this.rumbleGain = rumbleGain;

    // Aerodynamic Wind Ambience
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 500;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();
    this.windFilter = windFilter;
    this.windGain = windGain;

    // Runway Wheel Rolling Rumble
    const wheelSrc = ctx.createBufferSource();
    wheelSrc.buffer = noiseBuffer;
    wheelSrc.loop = true;
    const wheelFilter = ctx.createBiquadFilter();
    wheelFilter.type = 'lowpass';
    wheelFilter.frequency.value = 110;
    const wheelGain = ctx.createGain();
    wheelGain.gain.value = 0.0;
    wheelSrc.connect(wheelFilter);
    wheelFilter.connect(wheelGain);
    wheelGain.connect(master);
    wheelSrc.start();
    this.wheelFilter = wheelFilter;
    this.wheelGain = wheelGain;
  }

  public setConfig(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = volume;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        enabled ? volume * 0.45 : 0,
        this.ctx.currentTime,
        0.08
      );
    }
  }

  public syncInitialState(telemetry: FlightTelemetry): void {
    this.wasOnGround = telemetry.onGround;
    this.wasCrashed = telemetry.crashed;
    this.prevGearDown = telemetry.gearDown;
    this.prevFlaps = telemetry.flaps;
  }

  public update(telemetry: FlightTelemetry, isActiveFlight: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    if (!isActiveFlight) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      return;
    }

    this.masterGain.gain.setTargetAtTime(
      this.enabled ? this.volume * 0.45 : 0,
      this.ctx.currentTime,
      0.08
    );

    const now = this.ctx.currentTime;
    const n1 = telemetry.crashed ? 0 : Math.max(0.2, telemetry.n1Percent / 100);

    if (this.turbineOsc && this.turbineGain) {
      const isProp = telemetry.engineType === 'turboprop';
      this.turbineOsc.frequency.setTargetAtTime(
        isProp ? 58 + n1 * 105 : 95 + n1 * 235,
        now,
        0.08
      );
      this.turbineGain.gain.setTargetAtTime(
        telemetry.crashed ? 0 : 0.04 + n1 * 0.14,
        now,
        0.08
      );
    }

    if (this.rumbleFilter && this.rumbleGain) {
      this.rumbleFilter.frequency.setTargetAtTime(90 + n1 * 240, now, 0.08);
      this.rumbleGain.gain.setTargetAtTime(
        telemetry.crashed ? 0 : 0.06 + Math.pow(n1, 1.8) * 0.34,
        now,
        0.08
      );
    }

    if (this.windFilter && this.windGain) {
      const spdFrac = Math.min(1, telemetry.airspeedKts / 320);
      this.windFilter.frequency.setTargetAtTime(280 + spdFrac * 950, now, 0.1);
      this.windGain.gain.setTargetAtTime(
        telemetry.crashed ? 0 : spdFrac * spdFrac * 0.28,
        now,
        0.1
      );
    }

    // Runway wheel rolling noise
    if (this.wheelFilter && this.wheelGain) {
      const rollFrac =
        telemetry.onGround && !telemetry.crashed
          ? Math.min(1, telemetry.groundSpeedKts / 140)
          : 0;
      this.wheelFilter.frequency.setTargetAtTime(75 + rollFrac * 180, now, 0.06);
      this.wheelGain.gain.setTargetAtTime(rollFrac * 0.32, now, 0.06);
    }

    // Gear hydraulic actuator cue
    if (telemetry.gearDown !== this.prevGearDown) {
      this.prevGearDown = telemetry.gearDown;
      this.playActuatorSound(telemetry.gearDown ? 130 : 165, 0.7);
    }

    // Flap motor actuator cue
    if (telemetry.flaps !== this.prevFlaps) {
      this.prevFlaps = telemetry.flaps;
      this.playActuatorSound(240, 0.42);
    }

    // Crash impact sound
    if (!this.wasCrashed && telemetry.crashed) {
      this.playCrashImpactSound();
    } else if (!this.wasOnGround && telemetry.onGround && telemetry.airspeedKts > 40) {
      this.playTouchdownThump();
    }

    // Cockpit stall / overspeed warning alert
    const nowMs = performance.now();
    if (
      !telemetry.crashed &&
      (telemetry.stallWarning || telemetry.overspeedWarning) &&
      nowMs - this.lastWarningMs > 750
    ) {
      this.lastWarningMs = nowMs;
      this.playCockpitWarning(telemetry.stallWarning ? 780 : 1040);
    }

    this.wasOnGround = telemetry.onGround;
    this.wasCrashed = telemetry.crashed;
  }

  private playActuatorSound(freq: number, duration: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(freq * 0.88, now + duration);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playCockpitWarning(freq: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = now + i * 0.16;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.07, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.12);
    }
  }

  private playTouchdownThump(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  private playCrashImpactSound(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const now = this.ctx.currentTime;

    // Deep non-graphic structural boom
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.65);
    oscGain.gain.setValueAtTime(0.75, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.75);

    // Filtered metallic crunch noise burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(140, now + 0.8);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.55, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.88);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
