import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { A320ModelHandle, createAirbusA320 } from './aircraftA320';
import { createDelhiAirportWorld, DelhiAirportHandle } from './airportDelhi';
import { FlightAudioEngine } from './audioEngine';
import { CrashEffectsManager } from './crashEffects';
import {
  FlightPhysicsEngine,
  GEAR_HEIGHT_M,
  RUNWAY_HALF_LEN,
} from './flightPhysics';
import { loadGoogleSatelliteMosaic } from './googleMapsTerrain';
import {
  createContactShadowTexture,
  SKY_LIGHTING_PRESETS,
} from './proceduralTextures';
import {
  CameraMode,
  FlightControlsInput,
  FlightTelemetry,
  GraphicsQuality,
  SimScreen,
  SimSettings,
  SpawnPreset,
  TimeOfDay,
} from './types';

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

// Pre-allocated math helpers (Zero GC)
const _camDesiredPos = new THREE.Vector3();
const _camDesiredLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3();
const _offsetVec = new THREE.Vector3();
const _aircraftForward = new THREE.Vector3();
const _aircraftUp = new THREE.Vector3();
const _worldPos = new THREE.Vector3();
const _worldQuat = new THREE.Quaternion();

export class FlightSimulatorEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private activeSunOffset = new THREE.Vector3(140, 235, 110);
  private aircraft: A320ModelHandle;
  private airport: DelhiAirportHandle;
  private crashFx: CrashEffectsManager;
  private contactShadow: THREE.Mesh;
  private physics: FlightPhysicsEngine;
  private audio: FlightAudioEngine;
  private onGoogleMosaicReady?: (active: boolean) => void;

  private screenMode: SimScreen = 'home';
  private cameraMode: CameraMode = 'external';
  private paused = false;
  private settings: SimSettings;
  private activeQualityTier: 'low' | 'medium' | 'high' = 'medium';

  private flightInput: FlightControlsInput = {
    pitch: 0,
    roll: 0,
    yaw: 0,
    throttle: 0,
    brakes: false,
    flaps: 1,
    gearDown: true,
  };

  private onTelemetry: (t: FlightTelemetry) => void;
  private onContextLostCb?: (lost: boolean) => void;

  private frameId = 0;
  private lastTimeMs = 0;
  private lastHudEmitMs = 0;
  private disposed = false;

  // Adaptive FPS monitor
  private fpsSamples = 0;
  private fpsAccumDt = 0;
  private currentFps = 60;

  // Crash & camera smoothing state
  private wasCrashed = false;
  private cameraBlend = 1.0;
  private lastAircraftPos = new THREE.Vector3();
  private landingCamPos = new THREE.Vector3(-44, 6.5, RUNWAY_HALF_LEN - 360);

  constructor(
    container: HTMLElement,
    initialSettings: SimSettings,
    onTelemetry: (t: FlightTelemetry) => void,
    onContextLost?: (lost: boolean) => void,
    onGoogleMosaicReady?: (active: boolean) => void
  ) {
    this.container = container;
    this.settings = initialSettings;
    this.onTelemetry = onTelemetry;
    this.onContextLostCb = onContextLost;
    this.onGoogleMosaicReady = onGoogleMosaicReady;
    this.isSoftwareGl = detectSoftwareGl();

    // Determine initial concrete tier (mobile starts lighter when adaptive)
    const isLikelyMobile =
      navigator.maxTouchPoints > 0 && Math.min(window.innerWidth, window.innerHeight) < 768;
    this.activeQualityTier =
      initialSettings.graphicsQuality === 'adaptive'
        ? isLikelyMobile
          ? 'low'
          : 'medium'
        : initialSettings.graphicsQuality;

    // 1. WebGLRenderer setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.activeQualityTier !== 'low',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    const maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    // 2. Scene & Atmospheric Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa6c7e6);
    this.scene.fog = new THREE.FogExp2(0xb6d4ee, 0.000088);

    // PMREM Environment Map
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;
    pmremGenerator.dispose();

    // 3. Camera & OrbitControls (minDistance = 24 prevents fuselage clipping!)
    this.camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.25,
      28000
    );

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 24;
    this.controls.maxDistance = 210;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    // 4. Balanced 3-Point Outdoor Lighting Rig (driven by TimeOfDay preset)
    const skyPreset = SKY_LIGHTING_PRESETS[initialSettings.timeOfDay ?? 'midday'];
    this.scene.background = new THREE.Color(skyPreset.fogColor);
    this.scene.fog = new THREE.FogExp2(skyPreset.fogColor, skyPreset.fogDensity);
    this.renderer.toneMappingExposure = skyPreset.exposure;

    const hemiLight = new THREE.HemisphereLight(
      skyPreset.hemiSky,
      skyPreset.hemiGround,
      skyPreset.hemiIntensity
    );
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    const sunLight = new THREE.DirectionalLight(skyPreset.sunColor, skyPreset.sunIntensity);
    this.activeSunOffset.copy(skyPreset.sunDir).multiplyScalar(280);
    sunLight.position.copy(this.activeSunOffset);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 720;
    const d = 65;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.02;
    this.scene.add(sunLight);
    this.scene.add(sunLight.target);
    this.sunLight = sunLight;

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    rimLight.position.set(-160, 80, -180);
    this.scene.add(rimLight);
    this.rimLight = rimLight;

    // 5. Physics, Aircraft, Airport, Crash VFX & Contact Shadow
    this.physics = new FlightPhysicsEngine(initialSettings.spawnPreset);
    this.aircraft = createAirbusA320(
      maxAnisotropy,
      this.isSoftwareGl,
      this.activeQualityTier
    );
    this.scene.add(this.aircraft.root);

    this.airport = createDelhiAirportWorld(
      maxAnisotropy,
      (x, z) => this.physics.getTerrainHeightAt(x, z),
      skyPreset.sunDir,
      this.activeQualityTier,
      initialSettings.timeOfDay ?? 'midday'
    );
    this.airport.setGoogleSatelliteVisible(initialSettings.useGoogleSatellite ?? true);
    this.scene.add(this.airport.group);
    this.physics.setObstacles(this.airport.obstacles);

    // Load real Google Maps 2D Satellite tile mosaic over VIDP airfield in background (1-shot cached)
    void loadGoogleSatelliteMosaic(maxAnisotropy).then((mosaic) => {
      if (this.disposed || !mosaic) return;
      this.airport.attachGoogleSatelliteOverlay(mosaic);
      this.onGoogleMosaicReady?.(mosaic.fromGoogle);
    });

    this.crashFx = new CrashEffectsManager();
    this.scene.add(this.crashFx.mesh);

    const shadowTex = createContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(42, 46);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.scene.add(this.contactShadow);

    this.audio = new FlightAudioEngine();
    this.audio.setConfig(initialSettings.soundEnabled, initialSettings.soundVolume);

    this.applyQualityTier(this.activeQualityTier);
    this.setScreenMode('home');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored
    );

    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  }

  private applyQualityTier(tier: 'low' | 'medium' | 'high'): void {
    this.activeQualityTier = tier;

    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else if (tier === 'low') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 0.9));
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else if (tier === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.width !== 1024) {
        this.sunLight.shadow.mapSize.set(1024, 1024);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      if (this.sunLight.shadow.mapSize.width !== 2048) {
        this.sunLight.shadow.mapSize.set(2048, 2048);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    this.renderer.setSize(
      Math.max(1, this.container.clientWidth),
      Math.max(1, this.container.clientHeight)
    );
    this.aircraft.setQuality(tier);
    this.airport.setQuality(tier);
  }

  public initAudioOnGesture(): void {
    this.audio.init();
  }

  public setScreenMode(mode: SimScreen): void {
    this.screenMode = mode;
    if (mode === 'home') {
      this.paused = false;
      this.wasCrashed = false;
      this.crashFx.reset();
      this.physics.reset('runway28');
      this.aircraft.root.position.copy(this.physics.position);
      this.aircraft.root.quaternion.copy(this.physics.quaternion);
      this.aircraft.cockpitInterior.visible = false;

      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.controls.autoRotate = !this.isSoftwareGl;
      this.controls.autoRotateSpeed = 0.65;
      this.controls.minDistance = 24;
      this.controls.maxPolarAngle = Math.PI * 0.48;
      this.controls.target.set(0, GEAR_HEIGHT_M + 1.2, this.physics.position.z - 2);
      this.camera.position.set(-29, GEAR_HEIGHT_M + 7.5, this.physics.position.z - 32);
      this.controls.update();
    } else {
      this.startFlight(this.settings.spawnPreset);
    }
  }

  public startFlight(preset: SpawnPreset): void {
    this.screenMode = 'flight';
    this.paused = false;
    this.wasCrashed = false;
    this.crashFx.reset();
    this.physics.reset(preset);
    this.audio.syncInitialState(this.physics.telemetry);

    this.flightInput = {
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: preset === 'runway28' ? 0 : 0.52,
      brakes: false,
      flaps: preset === 'runway28' ? 1 : 3,
      gearDown: true,
    };

    this.aircraft.root.position.copy(this.physics.position);
    this.aircraft.root.quaternion.copy(this.physics.quaternion);
    this.lastAircraftPos.copy(this.physics.position);
    _camCurrentLook.copy(this.physics.position);

    this.setCameraMode(preset === 'approach28' ? 'cockpit' : 'chase', true);
    this.onTelemetry({ ...this.physics.telemetry, fpsEstimate: this.currentFps });
  }

  public setCameraMode(mode: CameraMode, immediate = false): void {
    this.cameraMode = mode;
    const isCockpit = mode === 'cockpit';
    this.aircraft.cockpitInterior.visible = isCockpit;
    this.cameraBlend = immediate ? 1.0 : 0.0;

    if (mode === 'cockpit') {
      this.camera.fov = 60;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = false;
      this.controls.autoRotate = false;
    } else if (mode === 'external' || mode === 'free') {
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = true;
      this.controls.autoRotate = false;
      this.controls.minDistance = 24;
      this.controls.maxPolarAngle = mode === 'free' ? Math.PI * 0.85 : Math.PI * 0.485;
      this.controls.target.copy(this.physics.position);
      this.camera.position.copy(this.physics.position).add(new THREE.Vector3(-28, 10, 36));
      this.controls.update();
    } else if (mode === 'chase') {
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = false;
      this.controls.autoRotate = false;
      if (immediate) {
        _aircraftForward.set(0, 0, -1).applyQuaternion(this.physics.quaternion);
        this.camera.position
          .copy(this.physics.position)
          .addScaledVector(_aircraftForward, -44)
          .add(new THREE.Vector3(0, 10.5, 0));
      }
    } else if (mode === 'wing') {
      this.camera.fov = 56;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = false;
      this.controls.autoRotate = false;
    } else if (mode === 'landing') {
      this.camera.fov = 44;
      this.camera.updateProjectionMatrix();
      this.controls.enabled = false;
      this.controls.autoRotate = false;
      this.landingCamPos.set(
        this.physics.position.x - 44,
        Math.max(5.0, this.physics.position.y - 10),
        this.physics.position.z - 165
      );
      this.camera.position.copy(this.landingCamPos);
    }
  }

  public setControlsInput(input: FlightControlsInput): void {
    this.flightInput = input;
  }

  public applyTimeOfDay(preset: TimeOfDay): void {
    const cfg = SKY_LIGHTING_PRESETS[preset];
    this.activeSunOffset.copy(cfg.sunDir).multiplyScalar(280);
    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunIntensity;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
    this.hemiLight.intensity = cfg.hemiIntensity;
    this.rimLight.intensity = preset === 'dusk' ? 0.3 : 0.45;
    this.renderer.toneMappingExposure = cfg.exposure;
    this.scene.background = new THREE.Color(cfg.fogColor);
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity);
    this.airport.setTimeOfDay(preset);
  }

  public updateSettings(next: SimSettings): void {
    const qualityChanged = next.graphicsQuality !== this.settings.graphicsQuality;
    const timeChanged = next.timeOfDay !== this.settings.timeOfDay;
    const satChanged = next.useGoogleSatellite !== this.settings.useGoogleSatellite;
    this.settings = next;
    this.audio.setConfig(next.soundEnabled, next.soundVolume);

    if (qualityChanged) {
      const targetTier: 'low' | 'medium' | 'high' =
        next.graphicsQuality === 'adaptive' ? 'medium' : next.graphicsQuality;
      this.applyQualityTier(targetTier);
    }
    if (timeChanged) {
      this.applyTimeOfDay(next.timeOfDay);
    }
    if (satChanged) {
      this.airport.setGoogleSatelliteVisible(next.useGoogleSatellite);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.onContextLostCb?.(true);
  };

  private handleContextRestored = (): void => {
    this.onContextLostCb?.(false);
    this.lastTimeMs = performance.now();
    this.scheduleNextTick();
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private updateAdaptiveQuality(dt: number): void {
    if (this.settings.graphicsQuality !== 'adaptive' || this.isSoftwareGl) return;
    this.fpsSamples++;
    this.fpsAccumDt += dt;
    if (this.fpsAccumDt >= 2.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsAccumDt);
      if (this.currentFps < 27 && this.activeQualityTier !== 'low') {
        this.applyQualityTier(this.activeQualityTier === 'high' ? 'medium' : 'low');
      } else if (this.currentFps >= 54 && this.activeQualityTier === 'low') {
        this.applyQualityTier('medium');
      }
      this.fpsSamples = 0;
      this.fpsAccumDt = 0;
    }
  }

  private tick(): void {
    if (this.disposed) return;

    const nowMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;

    this.updateAdaptiveQuality(dt);

    if (this.screenMode === 'home') {
      this.aircraft.update(dt, this.physics.telemetry, {
        pitch: 0,
        roll: 0,
        yaw: 0,
        throttle: 0.12,
        brakes: true,
        flaps: 1,
        gearDown: true,
      });
      this.airport.update(dt, this.physics.telemetry, this.camera.position);
      this.updateGroundShadowAndSun();
      this.controls.update();
    } else {
      if (!this.paused) {
        const prevState = this.physics.telemetry.flightState;
        const tel = this.physics.step(
          dt,
          this.flightInput,
          this.settings.windKnots,
          this.settings.turbulence
        );

        // Trigger pooled crash VFX & pull back to external view on crash
        if (!this.wasCrashed && tel.crashed) {
          this.wasCrashed = true;
          this.crashFx.trigger(this.physics.position);
          if (this.cameraMode === 'cockpit' || this.cameraMode === 'wing') {
            this.setCameraMode('external', false);
          }
        }

        this.aircraft.root.position.copy(this.physics.position);
        this.aircraft.root.quaternion.copy(this.physics.quaternion);
        this.aircraft.update(dt, tel, this.flightInput);
        this.airport.update(dt, tel, this.camera.position);
        this.crashFx.update(dt, this.physics.position);
        this.audio.update(tel, true);

        const stateChanged = tel.flightState !== prevState || tel.crashed;
        if (stateChanged || nowMs - this.lastHudEmitMs >= 85) {
          this.lastHudEmitMs = nowMs;
          this.onTelemetry({ ...tel, fpsEstimate: this.currentFps });
        }
      } else {
        this.audio.update(this.physics.telemetry, false);
      }

      this.updateGroundShadowAndSun();
      this.updateActiveCamera(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  }

  private updateGroundShadowAndSun(): void {
    const pos = this.physics.position;
    const groundY = this.physics.getTerrainHeightAt(pos.x, pos.z);
    const agl = Math.max(0, pos.y - GEAR_HEIGHT_M - groundY);

    this.contactShadow.position.set(pos.x, groundY + 0.08, pos.z);
    const shadowMat = this.contactShadow.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = THREE.MathUtils.clamp(0.46 * (1 - agl / 45), 0, 0.46);
    const scale = 1 + agl * 0.03;
    this.contactShadow.scale.set(scale, 1, scale);

    if (this.sunLight.castShadow) {
      this.sunLight.position.copy(pos).add(this.activeSunOffset);
      this.sunLight.target.position.copy(pos);
      this.sunLight.target.updateMatrixWorld();
    } else {
      this.sunLight.position.copy(this.activeSunOffset);
    }
  }

  private updateActiveCamera(dt: number): void {
    const pos = this.physics.position;
    const quat = this.physics.quaternion;
    this.cameraBlend = Math.min(1, this.cameraBlend + dt * 3.5);
    const smoothAlpha = 1 - Math.exp(-8.5 * dt);

    if (this.cameraMode === 'cockpit') {
      this.aircraft.cockpitCameraAnchor.getWorldPosition(_worldPos);
      this.aircraft.cockpitCameraAnchor.getWorldQuaternion(_worldQuat);
      this.camera.position.copy(_worldPos);
      _aircraftForward.set(0, -0.11, -1).normalize().applyQuaternion(_worldQuat);
      _aircraftUp.set(0, 1, 0).applyQuaternion(_worldQuat);
      _camDesiredLook.copy(_worldPos).addScaledVector(_aircraftForward, 100);
      this.camera.up.copy(_aircraftUp);
      this.camera.lookAt(_camDesiredLook);
    } else if (this.cameraMode === 'chase') {
      this.camera.up.set(0, 1, 0);
      _aircraftForward.set(0, 0, -1).applyQuaternion(quat);
      _camDesiredPos
        .copy(pos)
        .addScaledVector(_aircraftForward, -46)
        .add(new THREE.Vector3(0, 11.0, 0));
      const terrainH = this.physics.getTerrainHeightAt(_camDesiredPos.x, _camDesiredPos.z);
      if (_camDesiredPos.y < terrainH + 2.8) _camDesiredPos.y = terrainH + 2.8;

      this.camera.position.lerp(_camDesiredPos, smoothAlpha);
      _camDesiredLook.copy(pos).addScaledVector(_aircraftForward, 16);
      _camCurrentLook.lerp(_camDesiredLook, smoothAlpha);
      this.camera.lookAt(_camCurrentLook);
    } else if (this.cameraMode === 'wing') {
      this.aircraft.wingCameraAnchor.getWorldPosition(_worldPos);
      this.aircraft.wingCameraAnchor.getWorldQuaternion(_worldQuat);
      this.camera.position.copy(_worldPos);
      _offsetVec.set(-14, -1.6, 5.2).applyQuaternion(_worldQuat);
      _aircraftUp.set(0, 1, 0).applyQuaternion(_worldQuat);
      this.camera.up.copy(_aircraftUp);
      this.camera.lookAt(_camDesiredLook.copy(_worldPos).add(_offsetVec));
    } else if (this.cameraMode === 'external' || this.cameraMode === 'free') {
      this.camera.up.set(0, 1, 0);
      _offsetVec.copy(pos).sub(this.lastAircraftPos);
      this.camera.position.add(_offsetVec);
      this.controls.target.copy(pos);
      this.controls.update();
      // Anti-clipping above terrain
      const camTerrainY = this.physics.getTerrainHeightAt(
        this.camera.position.x,
        this.camera.position.z
      );
      if (this.camera.position.y < camTerrainY + 2.2) {
        this.camera.position.y = camTerrainY + 2.2;
      }
    } else if (this.cameraMode === 'landing') {
      this.camera.up.set(0, 1, 0);
      if (this.landingCamPos.distanceTo(pos) > 760) {
        _aircraftForward.set(0, 0, -1).applyQuaternion(quat);
        this.landingCamPos
          .copy(pos)
          .addScaledVector(_aircraftForward, 260)
          .add(new THREE.Vector3(-44, -6, 0));
        const th = this.physics.getTerrainHeightAt(
          this.landingCamPos.x,
          this.landingCamPos.z
        );
        this.landingCamPos.y = Math.max(th + 4.8, this.landingCamPos.y);
      }
      this.camera.position.lerp(this.landingCamPos, smoothAlpha);
      _camCurrentLook.lerp(pos, smoothAlpha);
      this.camera.lookAt(_camCurrentLook);
    }

    this.lastAircraftPos.copy(pos);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored
    );
    this.controls.dispose();
    this.aircraft.dispose();
    this.airport.dispose();
    this.crashFx.dispose();
    this.audio.dispose();
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
