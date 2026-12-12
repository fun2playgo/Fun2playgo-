import * as THREE from 'three';
import { FlightTelemetry } from './types';

function configureColorTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-detail Airbus A320 fuselage livery & structural panel texture.
 */
export function createA320FuselageTexture(
  maxAnisotropy: number,
  highRes = true
): THREE.CanvasTexture {
  const w = highRes ? 2048 : 1024;
  const h = highRes ? 1024 : 512;
  const scale = w / 2048;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  const W = 2048;
  const H = 1024;

  // Pearl white fuselage upper skin
  ctx.fillStyle = '#f4f7fb';
  ctx.fillRect(0, 0, W, H);

  // Subtle metallic shading & fuselage station panel seams
  for (let y = 0; y < H; y += 32) {
    ctx.fillStyle =
      y % 64 === 0 ? 'rgba(15, 23, 42, 0.032)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(0, y, W, 1.5);
  }
  for (let x = 0; x < W; x += 64) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.025)';
    ctx.fillRect(x, 0, 1.5, H);
  }

  // Deep navy metallic underbelly
  const bellyGrad = ctx.createLinearGradient(0, 0, W * 0.19, 0);
  bellyGrad.addColorStop(0, '#0c1b33');
  bellyGrad.addColorStop(0.72, '#172e52');
  bellyGrad.addColorStop(1, '#1c3a66');
  ctx.fillStyle = bellyGrad;
  ctx.fillRect(0, 0, W * 0.162, H);
  ctx.fillRect(W * 0.838, 0, W * 0.162, H);

  const drawSideLivery = (centerU: number, isRightSide: boolean) => {
    const cx = centerU * W;
    const stripeOffset = isRightSide ? -32 : 32;
    const stripeX = cx + stripeOffset;

    // Cobalt & saffron-amber cheatlines
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(stripeX - 10, H * 0.155, 18, H * 0.74);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(stripeX + (isRightSide ? -19 : 10), H * 0.155, 7, H * 0.74);

    // Swept tail navy wrap
    ctx.fillStyle = '#0c1f3d';
    ctx.beginPath();
    if (isRightSide) {
      ctx.moveTo(cx - 185, H);
      ctx.lineTo(cx + 125, H);
      ctx.lineTo(cx + 125, H * 0.81);
      ctx.lineTo(cx - 65, H * 0.89);
    } else {
      ctx.moveTo(cx - 125, H);
      ctx.lineTo(cx + 185, H);
      ctx.lineTo(cx + 65, H * 0.89);
      ctx.lineTo(cx - 125, H * 0.81);
    }
    ctx.closePath();
    ctx.fill();
  };

  drawSideLivery(0.25, true);
  drawSideLivery(0.75, false);

  // Realistic Passenger Cabin Windows, Doors & Markings
  const drawCabinSide = (centerU: number, isRightSide: boolean) => {
    const winX = (isRightSide ? 0.283 : 0.717) * W;

    for (let y = H * 0.215; y <= H * 0.785; y += 17) {
      if (Math.abs(y - H * 0.195) < 22) continue;
      if (Math.abs(y - H * 0.805) < 22) continue;
      if (y > H * 0.458 && y < H * 0.518) continue;

      // Outer window bezel
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(winX - 8, y - 5.5, 16, 11, 3.5);
      ctx.fill();

      // Inner dark tinted glass
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(winX - 6.5, y - 4.2, 13, 8.4, 2.5);
      ctx.fill();

      // Sky reflection highlight
      ctx.fillStyle = '#7dd3fc';
      ctx.globalAlpha = 0.35;
      ctx.fillRect(winX - 4, y - 2.5, 5, 4);
      ctx.globalAlpha = 1;
    }

    // Forward & Aft Cabin Doors
    const doorPositions = [H * 0.195, H * 0.805];
    for (const dy of doorPositions) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(winX - 20, dy - 16, 40, 32);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(winX - 3, dy - 5, 11, 9, 2);
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(winX - 18, dy - 14, 36, 28);
    }

    // Overwing emergency exit outlines
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.strokeRect(winX - 13, H * 0.466, 26, 15);
    ctx.strokeRect(winX - 13, H * 0.492, 26, 15);

    // Lower Cargo Bay Doors (right side)
    if (isRightSide) {
      const cargoX = 0.215 * W;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(cargoX - 14, H * 0.29, 28, 42);
      ctx.strokeRect(cargoX - 14, H * 0.64, 28, 42);
    }

    // Crisp Airline Title along upper forward fuselage
    ctx.save();
    ctx.translate(winX + (isRightSide ? 36 : -36), H * 0.31);
    ctx.rotate(isRightSide ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = '#0c1f3d';
    ctx.font = '700 28px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FUN2PLAYGO', 0, 0);
    ctx.restore();
  };

  drawCabinSide(0.25, true);
  drawCabinSide(0.75, false);

  // Radome nose weather radar cone seam
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, H * 0.085, W, 2.5);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates realistic swept wing composite skin texture.
 */
export function createWingTexture(
  maxAnisotropy: number,
  highRes = true
): THREE.CanvasTexture {
  const size = highRes ? 1024 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(size / 1024, size / 1024);

  const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
  grad.addColorStop(0, '#e2e8f0');
  grad.addColorStop(0.5, '#d5dde7');
  grad.addColorStop(1, '#c3cddb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Leading-edge anti-ice metallic silver strip
  ctx.fillStyle = '#eef2f7';
  ctx.fillRect(0, 0, 1024, 64);

  // Rib & spar panel lines
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 14; i++) {
    const pos = (i / 14) * 1024;
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, 1024);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(1024, pos);
    ctx.stroke();
  }

  // Overwing "NO STEP" outline
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.strokeRect(110, 240, 440, 320);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Crisp tiled asphalt texture for the 3810m runway body (repeat(1, 24) avoids stretching).
 */
export function createRunwayAsphaltTileTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#242830';
  ctx.fillRect(0, 0, w, h);

  // Fine tarmac aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const v = 28 + Math.floor(Math.random() * 26);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle longitudinal tire wear tracks down center
  const trackGrad = ctx.createLinearGradient(w * 0.35, 0, w * 0.65, 0);
  trackGrad.addColorStop(0, 'rgba(12,14,18,0)');
  trackGrad.addColorStop(0.5, 'rgba(12,14,18,0.22)');
  trackGrad.addColorStop(1, 'rgba(12,14,18,0)');
  ctx.fillStyle = trackGrad;
  ctx.fillRect(w * 0.3, 0, w * 0.4, h);

  // Crisp edge stripes
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(16, 0, 8, h);
  ctx.fillRect(w - 24, 0, 8, h);

  // 2 Crisp dashed centerline segments per tile
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(w / 2 - 5, 32, 10, 160);
  ctx.fillRect(w / 2 - 5, 288, 10, 160);

  return configureColorTexture(canvas, maxAnisotropy, 1, 24);
}

/**
 * Dedicated crisp high-DPI Runway End Marking Decal (threshold piano keys, number, aiming blocks, TDZ).
 */
export function createRunwayEndDecalTexture(
  runwayNumber: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, w, h);

  // Rubber skid marks in touchdown zone
  for (let s = 0; s < 48; s++) {
    const rx = w * 0.5 + (Math.random() - 0.5) * 140;
    const ry = 80 + Math.random() * 440;
    const len = 35 + Math.random() * 90;
    ctx.fillStyle = `rgba(10, 12, 16, ${0.18 + Math.random() * 0.25})`;
    ctx.fillRect(rx - 2, ry, 4, len);
  }

  // Threshold bar + 12 Piano keys at bottom of decal (entry end)
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(28, h - 22, w - 56, 12);

  const keyCount = 12;
  const keyW = 20;
  const gap = 16;
  const startX = w / 2 - ((keyCount - 1) * (keyW + gap) + keyW) / 2;
  for (let k = 0; k < keyCount; k++) {
    if (k === 5 || k === 6) continue;
    ctx.fillRect(startX + k * (keyW + gap), h - 148, keyW, 112);
  }

  // Crisp Runway Number ("28" or "10")
  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 112px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(runwayNumber, w / 2, h - 235);
  ctx.restore();

  // Aiming point blocks
  ctx.fillRect(w * 0.23, h - 480, 32, 140);
  ctx.fillRect(w * 0.77 - 32, h - 480, 32, 140);

  // Touchdown zone bars
  for (let b = 0; b < 3; b++) {
    const ty = h - 660 - b * 140;
    ctx.fillRect(w * 0.28, ty, 14, 72);
    ctx.fillRect(w * 0.28 + 20, ty, 14, 72);
    ctx.fillRect(w * 0.72 - 14, ty, 14, 72);
    ctx.fillRect(w * 0.72 - 34, ty, 14, 72);
  }

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates natural organic ground terrain texture without hard grid seams.
 */
export function createGroundTerrainTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#536140';
  ctx.fillRect(0, 0, size, size);

  const tones = ['#495838', '#5b6845', '#676f4a', '#6f6948', '#445235'];
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle = tones[i % tones.length];
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rw = 18 + Math.random() * 68;
    const rh = 18 + Math.random() * 68;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x, y, rw, rh);
    // Seamless wrap edges
    if (x + rw > size) ctx.fillRect(x - size, y, rw, rh);
    if (y + rh > size) ctx.fillRect(x, y - size, rw, rh);
  }
  ctx.globalAlpha = 1;

  return configureColorTexture(canvas, maxAnisotropy, 32, 32);
}

/**
 * Generates soft radial contact shadow texture.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    8,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Atmospheric Sky Dome ShaderMaterial with Rayleigh zenith-horizon gradient and sun disc glow.
 */
export function createSkyDomeMaterial(
  sunDirection: THREE.Vector3
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color(0x1f5ca8) },
      uHorizonColor: { value: new THREE.Color(0xb6d4ee) },
      uGroundColor: { value: new THREE.Color(0x6d7d8c) },
      uSunColor: { value: new THREE.Color(0xfff4d8) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -1.0, 1.0);
        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(h, 0.52))
          : mix(uHorizonColor, uGroundColor, pow(-h, 0.45));

        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunAmt, 14.0) * 0.28 + pow(sunAmt, 220.0) * 0.85;
        vec3 finalCol = sky + uSunColor * sunGlow;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

/**
 * Live 3D Cockpit Glass Displays (PFD + ND/ECAM) with quality-aware canvas resolution.
 */
export class CockpitDisplayRenderer {
  public pfdCanvas: HTMLCanvasElement;
  public pfdCtx: CanvasRenderingContext2D;
  public pfdTexture: THREE.CanvasTexture;

  public ndCanvas: HTMLCanvasElement;
  public ndCtx: CanvasRenderingContext2D;
  public ndTexture: THREE.CanvasTexture;

  private resolution: number;

  constructor(maxAnisotropy: number, resolution = 512) {
    this.resolution = resolution;
    this.pfdCanvas = document.createElement('canvas');
    this.pfdCanvas.width = resolution;
    this.pfdCanvas.height = resolution;
    this.pfdCtx = this.pfdCanvas.getContext('2d')!;
    this.pfdTexture = configureColorTexture(this.pfdCanvas, maxAnisotropy);

    this.ndCanvas = document.createElement('canvas');
    this.ndCanvas.width = resolution;
    this.ndCanvas.height = resolution;
    this.ndCtx = this.ndCanvas.getContext('2d')!;
    this.ndTexture = configureColorTexture(this.ndCanvas, maxAnisotropy);
  }

  public update(t: FlightTelemetry): void {
    this.drawPFD(t);
    this.drawND(t);
    this.pfdTexture.needsUpdate = true;
    this.ndTexture.needsUpdate = true;
  }

  private drawPFD(t: FlightTelemetry): void {
    const ctx = this.pfdCtx;
    const scale = this.resolution / 512;
    ctx.save();
    ctx.scale(scale, scale);

    const W = 512;
    const H = 512;
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 62);
    ctx.lineTo(W - 16, 62);
    ctx.stroke();

    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = t.crashed ? '#ef4444' : '#38bdf8';
    ctx.fillText(
      t.crashed ? 'CRASHED' : t.n1Percent > 88 ? 'MAN TOGA' : t.onGround ? 'MAN IDLE' : 'THR CLB',
      92,
      38
    );
    ctx.fillStyle = t.stallWarning ? '#ef4444' : '#4ade80';
    ctx.fillText(t.flightState, 256, 38);
    ctx.fillStyle = t.gearDown ? '#4ade80' : '#94a3b8';
    ctx.fillText(t.gearDown ? 'GEAR DN' : 'GEAR UP', 420, 38);

    const cx = 248;
    const cy = 248;
    const boxSize = 216;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - boxSize / 2, cy - boxSize / 2, boxSize, boxSize, 18);
    ctx.clip();

    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-t.rollDeg));
    const pitchPx = t.pitchDeg * 4.5;

    ctx.fillStyle = '#0284c7';
    ctx.fillRect(-300, -400 + pitchPx, 600, 400);
    ctx.fillStyle = '#78481c';
    ctx.fillRect(-300, pitchPx, 600, 400);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-240, pitchPx);
    ctx.lineTo(240, pitchPx);
    ctx.stroke();

    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillStyle = '#ffffff';
    for (let deg = -20; deg <= 20; deg += 5) {
      if (deg === 0) continue;
      const py = pitchPx - deg * 4.5;
      const halfW = deg % 10 === 0 ? 36 : 18;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfW, py);
      ctx.lineTo(halfW, py);
      ctx.stroke();
      if (deg % 10 === 0) {
        ctx.fillText(`${Math.abs(deg)}`, halfW + 18, py + 5);
        ctx.fillText(`${Math.abs(deg)}`, -halfW - 18, py + 5);
      }
    }
    ctx.restore();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 42, cy);
    ctx.lineTo(cx - 16, cy);
    ctx.lineTo(cx - 16, cy + 10);
    ctx.moveTo(cx + 42, cy);
    ctx.lineTo(cx + 16, cy);
    ctx.lineTo(cx + 16, cy + 10);
    ctx.stroke();
    ctx.strokeRect(cx - 4, cy - 4, 8, 8);

    // Airspeed Tape
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(14, 92, 86, 300);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(14, 92, 86, 300);

    ctx.save();
    ctx.beginPath();
    ctx.rect(14, 92, 86, 300);
    ctx.clip();
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#e2e8f0';
    const baseSpd = Math.floor(t.airspeedKts / 10) * 10;
    for (let s = baseSpd - 60; s <= baseSpd + 60; s += 10) {
      if (s < 0) continue;
      const y = 242 - (s - t.airspeedKts) * 3.0;
      ctx.fillRect(86, y, 12, 2);
      if (s % 20 === 0) ctx.fillText(`${s}`, 80, y + 6);
    }
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 224, 92, 36);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 224, 92, 36);
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${t.airspeedKts}`, 56, 249);

    // Altitude Tape
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(386, 92, 92, 300);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(386, 92, 92, 300);

    ctx.save();
    ctx.beginPath();
    ctx.rect(386, 92, 92, 300);
    ctx.clip();
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    const baseAlt = Math.floor(t.altitudeFt / 100) * 100;
    for (let a = baseAlt - 600; a <= baseAlt + 600; a += 100) {
      const y = 242 - (a - t.altitudeFt) * 0.35;
      ctx.fillRect(386, y, 10, 2);
      if (a % 200 === 0) ctx.fillText(`${a}`, 402, y + 5);
    }
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(384, 224, 114, 36);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(384, 224, 114, 36);
    ctx.fillStyle = '#4ade80';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${t.altitudeFt}`, 441, 249);

    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(128, 414, 240, 56);
    ctx.strokeStyle = '#64748b';
    ctx.strokeRect(128, 414, 240, 56);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`HDG ${String(Math.round(t.headingDeg)).padStart(3, '0')}°`, 248, 450);

    ctx.fillStyle = t.verticalSpeedFpm < -800 ? '#f87171' : '#38bdf8';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(
      `V/S ${t.verticalSpeedFpm >= 0 ? '+' : ''}${t.verticalSpeedFpm}`,
      496,
      450
    );

    ctx.restore();
  }

  private drawND(t: FlightTelemetry): void {
    const ctx = this.ndCtx;
    const scale = this.resolution / 512;
    ctx.save();
    ctx.scale(scale, scale);

    const W = 512;
    const H = 512;
    ctx.fillStyle = '#060a11';
    ctx.fillRect(0, 0, W, H);

    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4ade80';
    ctx.fillText(`GS ${t.groundSpeedKts} KT`, 22, 34);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`VIDP RWY28`, 185, 34);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#facc15';
    ctx.fillText(`${t.distanceToRunwayNm} NM`, W - 22, 34);

    const cx = 256;
    const cy = 230;
    const r = 136;

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(THREE.MathUtils.degToRad(-t.headingDeg));

    for (let deg = 0; deg < 360; deg += 10) {
      const rad = THREE.MathUtils.degToRad(deg - 90);
      const inner = deg % 30 === 0 ? r - 16 : r - 8;
      ctx.strokeStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * inner, Math.sin(rad) * inner);
      ctx.lineTo(Math.cos(rad) * r, Math.sin(rad) * r);
      ctx.stroke();

      if (deg % 30 === 0) {
        ctx.save();
        ctx.translate(Math.cos(rad) * (r - 32), Math.sin(rad) * (r - 32));
        ctx.rotate(rad + Math.PI / 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${deg === 0 ? 'N' : deg / 10}`, 0, 0);
        ctx.restore();
      }
    }

    const rwyRad = THREE.MathUtils.degToRad(278 - 90);
    ctx.strokeStyle = '#ec4899';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(rwyRad) * (r - 6), Math.sin(rwyRad) * (r - 6));
    ctx.lineTo(Math.cos(rwyRad) * (r + 12), Math.sin(rwyRad) * (r + 12));
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 16);
    ctx.lineTo(cx, cy + 18);
    ctx.moveTo(cx - 18, cy);
    ctx.lineTo(cx + 18, cy);
    ctx.moveTo(cx - 8, cy + 14);
    ctx.lineTo(cx + 8, cy + 14);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(16, 392);
    ctx.lineTo(W - 16, 392);
    ctx.stroke();

    const drawEngineArc = (ex: number, label: string, n1: number, egt: number) => {
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(ex, 446, 36, Math.PI * 0.8, Math.PI * 2.1);
      ctx.stroke();

      const frac = THREE.MathUtils.clamp(n1 / 100, 0, 1);
      ctx.strokeStyle = t.crashed ? '#ef4444' : n1 > 92 ? '#f59e0b' : '#4ade80';
      ctx.beginPath();
      ctx.arc(ex, 446, 36, Math.PI * 0.8, Math.PI * 0.8 + frac * Math.PI * 1.3);
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${n1}%`, ex, 450);
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${label} · ${egt}°C`, ex, 492);
    };

    drawEngineArc(105, 'ENG1 N1', t.n1Percent, t.egtCelsius);
    drawEngineArc(250, 'ENG2 N1', t.n1Percent, t.egtCelsius);

    ctx.textAlign = 'left';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`FLAPS ${t.flaps === 4 ? 'FULL' : t.flaps} (${t.flapsAngleDeg}°)`, 326, 428);
    ctx.fillStyle = t.gearDown ? '#4ade80' : '#94a3b8';
    ctx.fillText(`GEAR  ${t.gearDown ? 'DOWN' : 'UP'}`, 326, 456);
    ctx.fillStyle = t.integrityPct < 100 ? '#f87171' : '#e2e8f0';
    ctx.fillText(`COND  ${t.integrityPct}%`, 326, 484);

    ctx.restore();
  }

  public dispose(): void {
    this.pfdTexture.dispose();
    this.ndTexture.dispose();
  }
}
