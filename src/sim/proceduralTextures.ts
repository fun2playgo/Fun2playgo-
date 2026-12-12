import * as THREE from 'three';
import { AIRCRAFT_CATALOG } from './aircraftCatalog';
import { LIVERY_CATALOG } from './liveryCatalog';
import {
  AircraftSpec,
  FlightTelemetry,
  LiveryDefinition,
  LiveryEmblem,
  TimeOfDay,
} from './types';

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

function configureDataTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function drawTailEmblem(
  ctx: CanvasRenderingContext2D,
  emblem: LiveryEmblem,
  cx: number,
  cy: number,
  scale: number,
  primary: string,
  secondary: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (emblem === 'wings') {
    ctx.fillStyle = primary;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-80 + i * 16, 40 - i * 24);
      ctx.lineTo(90, -55 + i * 14);
      ctx.lineTo(70, -35 + i * 14);
      ctx.lineTo(-55 + i * 16, 52 - i * 24);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(-60, 58);
    ctx.lineTo(85, -2);
    ctx.lineTo(65, 18);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === 'sunburst') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 8;
    for (let a = 0; a < 12; a++) {
      const rad = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * 38, Math.sin(rad) * 38);
      ctx.lineTo(Math.cos(rad) * 92, Math.sin(rad) * 92);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === 'crest') {
    ctx.strokeStyle = primary;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(-42, 34);
    ctx.quadraticCurveTo(0, -68, 52, -32);
    ctx.quadraticCurveTo(6, -12, -24, 42);
    ctx.closePath();
    ctx.fill();
  } else if (emblem === 'compass') {
    ctx.fillStyle = primary;
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, -86);
      ctx.lineTo(18, 0);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
  } else if (emblem === 'tulip') {
    ctx.fillStyle = primary;
    ctx.beginPath();
    ctx.ellipse(0, 0, 76, 76, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.moveTo(0, -52);
    ctx.quadraticCurveTo(44, -10, 20, 44);
    ctx.lineTo(-20, 44);
    ctx.quadraticCurveTo(-44, -10, 0, -52);
    ctx.fill();
  } else {
    // star
    ctx.fillStyle = primary;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 78 : 34;
      const rad = (i / 10) * Math.PI * 2 - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(rad) * r, Math.sin(rad) * r);
      else ctx.lineTo(Math.cos(rad) * r, Math.sin(rad) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = secondary;
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Generates high-detail shared fuselage livery & structural panel texture
 * dynamically parameterized by aircraft type and any of the 125+ airline liveries.
 */
export function createAircraftFuselageTexture(
  spec: AircraftSpec,
  livery: LiveryDefinition,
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

  // Base fuselage skin
  ctx.fillStyle = livery.fuselageColor;
  ctx.fillRect(0, 0, W, H);

  // Subtle fuselage station seams
  for (let y = 0; y < H; y += 32) {
    ctx.fillStyle =
      y % 64 === 0 ? 'rgba(15, 23, 42, 0.04)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(0, y, W, 1.5);
  }
  for (let x = 0; x < W; x += 64) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.028)';
    ctx.fillRect(x, 0, 1.5, H);
  }

  // Painted lower underbelly
  ctx.fillStyle = livery.bellyColor;
  ctx.fillRect(0, 0, W * 0.168, H);
  ctx.fillRect(W * 0.832, 0, W * 0.168, H);

  // Side livery patterns (right side centered around u=0.25, left side around u=0.75)
  const drawSideLivery = (centerU: number, isRightSide: boolean) => {
    const cx = centerU * W;
    const sign = isRightSide ? -1 : 1;

    if (livery.pattern === 'cheatline') {
      const stripeX = cx + (isRightSide ? -32 : 32);
      ctx.fillStyle = livery.secondaryAccent;
      ctx.fillRect(stripeX - 10, H * 0.145, 16, H * 0.75);
      ctx.fillStyle = livery.accentColor;
      ctx.fillRect(stripeX + (isRightSide ? -18 : 8), H * 0.145, 7, H * 0.75);
    } else if (livery.pattern === 'wave') {
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(cx - sign * 200, H * 0.65);
      ctx.bezierCurveTo(
        cx - sign * 60,
        H * 0.72,
        cx + sign * 80,
        H * 0.82,
        cx + sign * 150,
        H
      );
      ctx.lineTo(cx - sign * 200, H);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = livery.accentColor;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(cx - sign * 185, H * 0.63);
      ctx.bezierCurveTo(
        cx - sign * 40,
        H * 0.70,
        cx + sign * 95,
        H * 0.80,
        cx + sign * 145,
        H * 0.96
      );
      ctx.stroke();
    } else if (livery.pattern === 'diagonal') {
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(cx - sign * 200, H * 0.70);
      ctx.lineTo(cx + sign * 135, H * 0.86);
      ctx.lineTo(cx + sign * 135, H);
      ctx.lineTo(cx - sign * 200, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = livery.accentColor;
      ctx.fillRect(cx + (isRightSide ? -26 : 16), H * 0.15, 11, H * 0.70);
    } else if (livery.pattern === 'chevron') {
      ctx.fillStyle = livery.accentColor;
      ctx.beginPath();
      ctx.moveTo(cx - sign * 185, H * 0.74);
      ctx.lineTo(cx + sign * 75, H * 0.62);
      ctx.lineTo(cx + sign * 125, H * 0.78);
      ctx.lineTo(cx - sign * 185, H * 0.90);
      ctx.closePath();
      ctx.fill();
    } else if (livery.pattern === 'ribbons') {
      const rx = cx + (isRightSide ? -24 : 18);
      ctx.fillStyle = livery.tailColor;
      ctx.fillRect(rx, H * 0.15, 12, H * 0.78);
      ctx.fillStyle = livery.accentColor;
      ctx.fillRect(rx + (isRightSide ? -14 : 14), H * 0.18, 8, H * 0.75);
      ctx.fillStyle = livery.secondaryAccent;
      ctx.fillRect(rx + (isRightSide ? 14 : -10), H * 0.16, 6, H * 0.77);
    }

    // Standard Eurowhite / two-tone tail fairing sweep
    ctx.fillStyle = livery.tailColor;
    ctx.beginPath();
    if (isRightSide) {
      ctx.moveTo(cx - 190, H);
      ctx.lineTo(cx + 125, H);
      ctx.lineTo(cx + 125, H * 0.825);
      ctx.lineTo(cx - 65, H * 0.90);
    } else {
      ctx.moveTo(cx - 125, H);
      ctx.lineTo(cx + 190, H);
      ctx.lineTo(cx + 65, H * 0.90);
      ctx.lineTo(cx - 125, H * 0.825);
    }
    ctx.closePath();
    ctx.fill();
  };

  drawSideLivery(0.25, true);
  drawSideLivery(0.75, false);

  // Cabin windows, doors, cargo hatches & Airline Titles
  const drawCabinSide = (centerU: number, isRightSide: boolean) => {
    const winX = (isRightSide ? 0.283 : 0.717) * W;
    const isWide = spec.fuselageRadiusM > 2.4;
    const isTurboprop = spec.engineType === 'turboprop';

    // Window pitch scaled cleanly to aircraft window count
    const yStart = H * 0.21;
    const yEnd = H * 0.79;
    const step = (yEnd - yStart) / Math.max(12, spec.windowCountPerSide);
    const winW = isWide ? 14 : 16;
    const winH = Math.min(11, step * 0.62);

    for (let y = yStart; y <= yEnd; y += step) {
      if (Math.abs(y - H * 0.19) < 22) continue;
      if (Math.abs(y - H * 0.805) < 22) continue;
      if (!isTurboprop && y > H * 0.46 && y < H * 0.515) continue;

      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(winX - winW / 2 - 1.5, y - winH / 2 - 1.5, winW + 3, winH + 3, 3);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(winX - winW / 2, y - winH / 2, winW, winH, 2);
      ctx.fill();

      ctx.fillStyle = '#7dd3fc';
      ctx.globalAlpha = 0.4;
      ctx.fillRect(winX - winW / 2 + 2, y - winH / 2 + 1.5, winW * 0.36, winH * 0.45);
      ctx.globalAlpha = 1;
    }

    // Passenger Boarding Doors
    const doorPositions = isWide
      ? [H * 0.185, H * 0.38, H * 0.62, H * 0.815]
      : [H * 0.19, H * 0.81];
    for (const dy of doorPositions) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2.4;
      ctx.strokeRect(winX - 19, dy - 15, 38, 30);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.roundRect(winX - 3, dy - 5, 10, 8, 2);
      ctx.fill();
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(winX - 17, dy - 13, 34, 26);
    }

    // Overwing emergency exit outlines on jets
    if (!isTurboprop) {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 2;
      ctx.strokeRect(winX - 12, H * 0.468, 24, 14);
      ctx.strokeRect(winX - 12, H * 0.494, 24, 14);
    }

    if (isRightSide) {
      const cargoX = 0.215 * W;
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(cargoX - 14, H * 0.28, 28, 42);
      ctx.strokeRect(cargoX - 14, H * 0.65, 28, 42);
    }

    // Airline Branding Wordmark above forward cabin windows
    const cleanTitle = livery.airlineName
      .replace(/-Inspired/i, '')
      .replace(/ Edition/i, '')
      .toUpperCase();
    ctx.save();
    ctx.translate(winX + (isRightSide ? 38 : -38), H * 0.31);
    ctx.rotate(isRightSide ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = livery.textColor;
    ctx.font = `700 ${cleanTitle.length > 14 ? 22 : 28}px "Barlow Condensed", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanTitle, 0, 0);
    ctx.restore();

    // Rear fuselage ICAO & registration code
    ctx.save();
    ctx.translate(winX + (isRightSide ? 14 : -14), H * 0.76);
    ctx.rotate(isRightSide ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = livery.textColor;
    ctx.globalAlpha = 0.8;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`VT-${livery.shortCode}`, 0, 0);
    ctx.restore();
    ctx.globalAlpha = 1;
  };

  drawCabinSide(0.25, true);
  drawCabinSide(0.75, false);

  // Radome nose cone ring seam
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, H * 0.085, W, 2.5);

  // Airbus A350 signature curved dark windshield mask
  if (spec.id === 'a350') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(W * 0.28, H * 0.112, W * 0.14, H * 0.036);
    ctx.fillRect(W * 0.58, H * 0.112, W * 0.14, H * 0.036);
  }

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates crisp vertical tail stabilizer livery texture with airline crest/emblem.
 */
export function createTailFinTexture(
  livery: LiveryDefinition,
  maxAnisotropy: number,
  highRes = true
): THREE.CanvasTexture {
  const size = highRes ? 512 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(size / 512, size / 512);

  // Tail base coat
  ctx.fillStyle = livery.tailColor;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal swoosh ribbon
  ctx.fillStyle = livery.secondaryAccent;
  ctx.beginPath();
  ctx.moveTo(0, 512);
  ctx.lineTo(512, 160);
  ctx.lineTo(512, 260);
  ctx.lineTo(140, 512);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = livery.accentColor;
  ctx.beginPath();
  ctx.moveTo(0, 460);
  ctx.lineTo(512, 110);
  ctx.lineTo(512, 155);
  ctx.lineTo(40, 512);
  ctx.closePath();
  ctx.fill();

  // Centered tail emblem
  drawTailEmblem(
    ctx,
    livery.emblem,
    275,
    250,
    1.15,
    livery.accentColor,
    '#ffffff'
  );

  return configureColorTexture(canvas, maxAnisotropy);
}

export function createA320FuselageTexture(
  maxAnisotropy: number,
  highRes = true
): THREE.CanvasTexture {
  return createAircraftFuselageTexture(
    AIRCRAFT_CATALOG.a320,
    LIVERY_CATALOG[0],
    maxAnisotropy,
    highRes
  );
}

/**
 * Generates realistic aluminium skin panel seam & rivet bump map for A320 fuselage.
 */
export function createFuselageBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#525252';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 16) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let x = 0; x < w; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Subtle recessed cabin window grooves
  for (const xBase of [w * 0.283, w * 0.717]) {
    for (let y = h * 0.215; y <= h * 0.785; y += 8.5) {
      ctx.fillStyle = '#404040';
      ctx.fillRect(xBase - 3.5, y - 2, 7, 4);
    }
  }

  return configureDataTexture(canvas, maxAnisotropy);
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

  ctx.fillStyle = '#eef2f7';
  ctx.fillRect(0, 0, 1024, 64);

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

  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 4;
  ctx.strokeRect(110, 240, 440, 320);

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Crisp tiled asphalt texture for the 3810m runway body.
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
  const rand = seededRand(4201);

  ctx.fillStyle = '#242830';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 8500; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const v = 26 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Grooved concrete slab joints
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.32)';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  const trackGrad = ctx.createLinearGradient(w * 0.35, 0, w * 0.65, 0);
  trackGrad.addColorStop(0, 'rgba(12,14,18,0)');
  trackGrad.addColorStop(0.5, 'rgba(12,14,18,0.24)');
  trackGrad.addColorStop(1, 'rgba(12,14,18,0)');
  ctx.fillStyle = trackGrad;
  ctx.fillRect(w * 0.3, 0, w * 0.4, h);

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(16, 0, 8, h);
  ctx.fillRect(w - 24, 0, 8, h);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(w / 2 - 5, 32, 10, 160);
  ctx.fillRect(w / 2 - 5, 288, 10, 160);

  return configureColorTexture(canvas, maxAnisotropy, 1, 24);
}

/**
 * Coarse asphalt aggregate bump map for realistic tarmac specular reflections.
 */
export function createRunwayBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(8123);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6000; i++) {
    const v = 90 + Math.floor(rand() * 76);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }
  return configureDataTexture(canvas, maxAnisotropy, 2, 48);
}

/**
 * Dedicated crisp high-DPI Runway End Marking Decal.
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
  const rand = seededRand(runwayNumber === '28' ? 2800 : 1000);

  ctx.clearRect(0, 0, w, h);

  for (let s = 0; s < 56; s++) {
    const rx = w * 0.5 + (rand() - 0.5) * 140;
    const ry = 80 + rand() * 440;
    const len = 35 + rand() * 90;
    ctx.fillStyle = `rgba(10, 12, 16, ${0.18 + rand() * 0.25})`;
    ctx.fillRect(rx - 2, ry, 4, len);
  }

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

  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 112px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(runwayNumber, w / 2, h - 235);
  ctx.restore();

  ctx.fillRect(w * 0.23, h - 480, 32, 140);
  ctx.fillRect(w * 0.77 - 32, h - 480, 32, 140);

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
 * Generates a realistic 2048x2048 aerial orthophoto ground texture (farmland mosaics,
 * Delhi urban street grids, expressway arteries, greenbelts, sandy banks) to eliminate
 * blocky rectangular artifacts around and beyond the Google Satellite airfield zone.
 */
export function createGroundTerrainTexture(
  maxAnisotropy: number,
  highRes = true
): THREE.CanvasTexture {
  const size = highRes ? 2048 : 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(90210);
  ctx.scale(size / 2048, size / 2048);

  const S = 2048;
  // Base warm Indo-Gangetic plain earth & olive grassland
  ctx.fillStyle = '#5a6646';
  ctx.fillRect(0, 0, S, S);

  // Broad organic soil & foliage tonal clouds (wrapped at borders for seamless tiling)
  const organicTones = [
    '#4d5a3b',
    '#636e4b',
    '#706f4e',
    '#7b7352',
    '#465436',
    '#576541',
  ];
  for (let i = 0; i < 240; i++) {
    const cx = rand() * S;
    const cy = rand() * S;
    const r = 70 + rand() * 190;
    ctx.fillStyle = organicTones[i % organicTones.length];
    ctx.globalAlpha = 0.22;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (cx + ox + r < 0 || cx + ox - r > S || cy + oy + r < 0 || cy + oy - r > S) continue;
        ctx.beginPath();
        ctx.ellipse(
          cx + ox,
          cy + oy,
          r,
          r * (0.55 + rand() * 0.55),
          rand() * Math.PI,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;

  // Varied Indian agricultural field patchwork (tilted polygons, subtle irrigation bunds)
  const cropTones = ['#5b6f3d', '#6e7c44', '#7e7d4b', '#4d6134', '#867c56', '#646f43'];
  for (let f = 0; f < 420; f++) {
    const fx = rand() * S;
    const fy = rand() * S;
    const fw = 28 + rand() * 92;
    const fh = 22 + rand() * 76;
    const ang = (rand() - 0.5) * 0.45 + (f % 3 === 0 ? 0.4 : 0);

    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(ang);
    ctx.fillStyle = cropTones[f % cropTones.length];
    ctx.globalAlpha = 0.42;
    ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
    ctx.strokeStyle = 'rgba(42, 46, 32, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-fw / 2, -fh / 2, fw, fh);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Urban colony / suburban blocks scattered between agricultural pockets
  for (let u = 0; u < 38; u++) {
    const ux = rand() * S;
    const uy = rand() * S;
    const uw = 120 + rand() * 190;
    const uh = 100 + rand() * 160;
    const ang = (rand() - 0.5) * 0.5;

    ctx.save();
    ctx.translate(ux, uy);
    ctx.rotate(ang);
    ctx.fillStyle = 'rgba(105, 102, 95, 0.52)';
    ctx.fillRect(-uw / 2, -uh / 2, uw, uh);

    // Mini street grid inside neighborhood footprint
    ctx.strokeStyle = 'rgba(65, 68, 72, 0.58)';
    ctx.lineWidth = 2;
    for (let sx = -uw / 2 + 18; sx < uw / 2; sx += 20) {
      ctx.beginPath();
      ctx.moveTo(sx, -uh / 2);
      ctx.lineTo(sx, uh / 2);
      ctx.stroke();
    }
    for (let sy = -uh / 2 + 18; sy < uh / 2; sy += 20) {
      ctx.beginPath();
      ctx.moveTo(-uw / 2, sy);
      ctx.lineTo(uw / 2, sy);
      ctx.stroke();
    }

    // Miniature rooftop clusters
    for (let b = 0; b < 45; b++) {
      const bx = -uw / 2 + 4 + rand() * (uw - 12);
      const by = -uh / 2 + 4 + rand() * (uh - 12);
      const shade = 115 + Math.floor(rand() * 55);
      ctx.fillStyle = `rgb(${shade},${shade - 3},${shade - 7})`;
      ctx.fillRect(bx, by, 6 + rand() * 8, 6 + rand() * 8);
    }
    ctx.restore();
  }

  // Arterial paved roads & NH-style dual highways
  ctx.lineCap = 'round';
  for (let r = 0; r < 14; r++) {
    const startX = rand() * S;
    const startY = 0;
    const endX = startX + (rand() - 0.5) * 700;
    const endY = S;
    ctx.strokeStyle = 'rgba(62, 66, 72, 0.78)';
    ctx.lineWidth = r < 4 ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(
      (startX + endX) / 2 + (rand() - 0.5) * 180,
      S * 0.5,
      endX,
      endY
    );
    ctx.stroke();
  }
  for (let r = 0; r < 10; r++) {
    const startY = rand() * S;
    const endY = startY + (rand() - 0.5) * 600;
    ctx.strokeStyle = 'rgba(66, 70, 76, 0.72)';
    ctx.lineWidth = r < 3 ? 6.5 : 3.5;
    ctx.beginPath();
    ctx.moveTo(0, startY);
    ctx.quadraticCurveTo(
      S * 0.5,
      (startY + endY) / 2 + (rand() - 0.5) * 160,
      S,
      endY
    );
    ctx.stroke();
  }

  // Subtle fine vegetation & soil micro-grain
  for (let g = 0; g < 16000; g++) {
    const gx = rand() * S;
    const gy = rand() * S;
    ctx.fillStyle = g % 2 === 0 ? 'rgba(28, 36, 20, 0.14)' : 'rgba(205, 200, 170, 0.10)';
    ctx.fillRect(gx, gy, 2.5, 2.5);
  }

  return configureColorTexture(canvas, maxAnisotropy, 12, 12);
}

/**
 * Terrain surface relief bump map to give ground depth under oblique sunlight.
 */
export function createGroundTerrainBumpTexture(
  maxAnisotropy: number
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(33451);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 8000; i++) {
    const v = 96 + Math.floor(rand() * 64);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rand() * size, rand() * size, 3, 3);
  }
  return configureDataTexture(canvas, maxAnisotropy, 20, 20);
}

/**
 * Generates high-DPI 1024x1024 architectural facade texture used across city towers,
 * Aerocity hotels, and residential mid-rises (reflective glass bays, mullions, lit windows).
 */
export function createCityBuildingAtlasTexture(
  maxAnisotropy: number,
  variant: 'glass' | 'residential' = 'glass'
): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(variant === 'glass' ? 7711 : 5522);

  if (variant === 'glass') {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1e3a5f');
    grad.addColorStop(0.5, '#17304f');
    grad.addColorStop(1, '#10233a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Curtained glass floor bands + mullions
    const cols = 10;
    const rows = 26;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      // Spandrel structural floor beam
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, r * rh, w, 7);

      for (let c = 0; c < cols; c++) {
        const px = c * cw + 3;
        const py = r * rh + 8;
        const pw = cw - 6;
        const ph = rh - 10;
        const roll = rand();
        if (roll > 0.72) {
          // Warm interior office glow
          ctx.fillStyle = roll > 0.88 ? '#fde68a' : '#7dd3fc';
          ctx.globalAlpha = 0.45 + rand() * 0.35;
        } else {
          // Sky reflection tint variation
          ctx.fillStyle = roll > 0.35 ? '#38bdf8' : '#0f172a';
          ctx.globalAlpha = 0.25 + rand() * 0.28;
        }
        ctx.fillRect(px, py, pw, ph);
        ctx.globalAlpha = 1;
      }
    }

    // Vertical aluminum mullions
    ctx.fillStyle = '#475569';
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect(c * cw - 1.5, 0, 3, h);
    }
  } else {
    // Limestone/stucco residential & hospitality facade with recessed balconies
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, w, h);

    const cols = 8;
    const rows = 20;
    const cw = w / cols;
    const rh = h / rows;

    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, r * rh, w, 5);
      for (let c = 0; c < cols; c++) {
        const px = c * cw + 8;
        const py = r * rh + 10;
        const pw = cw - 16;
        const ph = rh - 18;
        ctx.fillStyle = rand() > 0.7 ? '#fbbf24' : '#1e293b';
        ctx.globalAlpha = rand() > 0.7 ? 0.55 : 0.85;
        ctx.fillRect(px, py, pw, ph);
        ctx.globalAlpha = 1;

        // Balcony rail line
        ctx.fillStyle = '#64748b';
        ctx.fillRect(px - 3, py + ph - 5, pw + 6, 4);
      }
    }
  }

  return configureColorTexture(canvas, maxAnisotropy);
}

/**
 * Generates detailed Terminal 3 architectural glass & steel mullion curtain texture.
 */
export function createTerminalGlassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(3030);

  ctx.fillStyle = '#0f2944';
  ctx.fillRect(0, 0, w, h);

  const cols = 32;
  const rows = 4;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = rand() > 0.55 ? '#bae6fd' : '#38bdf8';
      ctx.globalAlpha = 0.16 + rand() * 0.25;
      ctx.fillRect(c * cw + 2, r * rh + 3, cw - 4, rh - 6);
    }
  }
  ctx.globalAlpha = 1;

  // Warm illuminated interior concourse lower level
  const warmGrad = ctx.createLinearGradient(0, h * 0.5, 0, h);
  warmGrad.addColorStop(0, 'rgba(253, 224, 71, 0)');
  warmGrad.addColorStop(1, 'rgba(253, 224, 71, 0.28)');
  ctx.fillStyle = warmGrad;
  ctx.fillRect(0, h * 0.5, w, h * 0.5);

  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 3;
  for (let c = 0; c <= cols; c++) {
    ctx.beginPath();
    ctx.moveTo(c * cw, 0);
    ctx.lineTo(c * cw, h);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * rh);
    ctx.lineTo(w, r * rh);
    ctx.stroke();
  }

  return configureColorTexture(canvas, maxAnisotropy, 3, 1);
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

export interface SkyLightingPreset {
  sunDir: THREE.Vector3;
  zenithColor: number;
  horizonColor: number;
  groundColor: number;
  sunColor: number;
  fogColor: number;
  fogDensity: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  nightFactor: number;
}

export const SKY_LIGHTING_PRESETS: Record<TimeOfDay, SkyLightingPreset> = {
  morning: {
    sunDir: new THREE.Vector3(220, 125, -130).normalize(),
    zenithColor: 0x2667b8,
    horizonColor: 0xd8e8f6,
    groundColor: 0x7d8a96,
    sunColor: 0xffe4bd,
    fogColor: 0xd2e2f0,
    fogDensity: 0.000095,
    sunIntensity: 2.35,
    hemiSky: 0xcbe5ff,
    hemiGround: 0x786c57,
    hemiIntensity: 0.95,
    exposure: 1.06,
    nightFactor: 0.05,
  },
  midday: {
    sunDir: new THREE.Vector3(140, 235, 110).normalize(),
    zenithColor: 0x1b59a8,
    horizonColor: 0xb9d7f0,
    groundColor: 0x6f8090,
    sunColor: 0xfff6e3,
    fogColor: 0xbcd8ee,
    fogDensity: 0.000078,
    sunIntensity: 2.55,
    hemiSky: 0xcce8ff,
    hemiGround: 0x6e6452,
    hemiIntensity: 1.0,
    exposure: 1.08,
    nightFactor: 0.0,
  },
  golden: {
    sunDir: new THREE.Vector3(-250, 58, -140).normalize(),
    zenithColor: 0x22437a,
    horizonColor: 0xf4b17b,
    groundColor: 0x6c5347,
    sunColor: 0xffb36b,
    fogColor: 0xe6ad7c,
    fogDensity: 0.000092,
    sunIntensity: 2.45,
    hemiSky: 0xfdcba0,
    hemiGround: 0x5c4738,
    hemiIntensity: 0.85,
    exposure: 1.04,
    nightFactor: 0.35,
  },
  dusk: {
    sunDir: new THREE.Vector3(-280, 14, -180).normalize(),
    zenithColor: 0x0b1633,
    horizonColor: 0x8f4e5c,
    groundColor: 0x1e2536,
    sunColor: 0xff7b54,
    fogColor: 0x3b354a,
    fogDensity: 0.000105,
    sunIntensity: 1.35,
    hemiSky: 0x5c6d9c,
    hemiGround: 0x262833,
    hemiIntensity: 0.72,
    exposure: 1.12,
    nightFactor: 0.85,
  },
};

/**
 * Atmospheric Sky Dome ShaderMaterial with Rayleigh zenith-horizon gradient and sun disc glow.
 */
export function createSkyDomeMaterial(
  sunDirection: THREE.Vector3,
  preset: TimeOfDay = 'midday'
): THREE.ShaderMaterial {
  const cfg = SKY_LIGHTING_PRESETS[preset];
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone().normalize() },
      uZenithColor: { value: new THREE.Color(cfg.zenithColor) },
      uHorizonColor: { value: new THREE.Color(cfg.horizonColor) },
      uGroundColor: { value: new THREE.Color(cfg.groundColor) },
      uSunColor: { value: new THREE.Color(cfg.sunColor) },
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
          ? mix(uHorizonColor, uZenithColor, pow(h, 0.50))
          : mix(uHorizonColor, uGroundColor, pow(-h, 0.45));

        vec3 sunDirN = normalize(uSunDir);
        float sunAmt = max(dot(dir, sunDirN), 0.0);
        // Atmospheric Mie scatter horizon band + bright solar disc
        float horizonMie = pow(sunAmt, 4.0) * (1.0 - smoothstep(0.0, 0.35, max(h, 0.0))) * 0.25;
        float sunGlow = pow(sunAmt, 16.0) * 0.32 + pow(sunAmt, 260.0) * 1.1 + horizonMie;
        vec3 finalCol = sky + uSunColor * sunGlow;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
}

export function applySkyPresetToMaterial(
  mat: THREE.ShaderMaterial,
  preset: TimeOfDay
): void {
  const cfg = SKY_LIGHTING_PRESETS[preset];
  (mat.uniforms.uSunDir.value as THREE.Vector3).copy(cfg.sunDir);
  (mat.uniforms.uZenithColor.value as THREE.Color).setHex(cfg.zenithColor);
  (mat.uniforms.uHorizonColor.value as THREE.Color).setHex(cfg.horizonColor);
  (mat.uniforms.uGroundColor.value as THREE.Color).setHex(cfg.groundColor);
  (mat.uniforms.uSunColor.value as THREE.Color).setHex(cfg.sunColor);
}


/**
 * Live 3D Cockpit Glass Displays (PFD + ND/ECAM/Engine) calibrated to the active AircraftSpec.
 */
export class CockpitDisplayRenderer {
  public pfdCanvas: HTMLCanvasElement;
  public pfdCtx: CanvasRenderingContext2D;
  public pfdTexture: THREE.CanvasTexture;

  public ndCanvas: HTMLCanvasElement;
  public ndCtx: CanvasRenderingContext2D;
  public ndTexture: THREE.CanvasTexture;

  private resolution: number;
  private spec: AircraftSpec;

  constructor(
    maxAnisotropy: number,
    resolution = 512,
    spec: AircraftSpec = AIRCRAFT_CATALOG.a320
  ) {
    this.resolution = resolution;
    this.spec = spec;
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

  public setAircraftSpec(spec: AircraftSpec): void {
    this.spec = spec;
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
    const fmaMode = t.crashed
      ? 'CRASHED'
      : this.spec.engineType === 'turboprop'
        ? t.n1Percent > 88
          ? 'PWR TO'
          : t.onGround
            ? 'PWR GI'
            : 'PWR CLB'
        : t.n1Percent > 88
          ? 'MAN TOGA'
          : t.onGround
            ? 'MAN IDLE'
            : 'THR CLB';
    ctx.fillText(fmaMode, 92, 38);
    ctx.fillStyle = t.stallWarning ? '#ef4444' : '#4ade80';
    ctx.fillText(`${this.spec.icaoType} · ${t.flightState}`, 256, 38);
    ctx.fillStyle = t.gearDown ? '#4ade80' : '#94a3b8';
    ctx.fillText(t.gearDown ? 'GEAR DN' : 'GEAR UP', 432, 38);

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

    // Airspeed Tape with Vmo redline & Vref bug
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
      ctx.fillStyle = s > this.spec.vMaxKts ? '#ef4444' : '#e2e8f0';
      ctx.fillRect(86, y, 12, 2);
      if (s % 20 === 0) ctx.fillText(`${s}`, 80, y + 6);
    }
    // Vref Cyan Bug
    const vRefY = 242 - (this.spec.vRefKts - t.airspeedKts) * 3.0;
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(84, vRefY - 3, 16, 6);
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 224, 92, 36);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 224, 92, 36);
    ctx.fillStyle = t.overspeedWarning ? '#ef4444' : '#4ade80';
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

    const engMetric = this.spec.engineType === 'turboprop' ? 'TRQ' : 'N1';
    drawEngineArc(105, `ENG1 ${engMetric}`, t.n1Percent, t.egtCelsius);
    drawEngineArc(250, `ENG2 ${engMetric}`, t.n1Percent, t.egtCelsius);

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
