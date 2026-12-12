import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WIDTH,
  WATER_SURFACE_Y,
} from './flightPhysics';
import { GoogleSatelliteMosaicResult } from './googleMapsTerrain';
import {
  applySkyPresetToMaterial,
  createCityBuildingAtlasTexture,
  createGroundTerrainBumpTexture,
  createGroundTerrainTexture,
  createRunwayAsphaltTileTexture,
  createRunwayBumpTexture,
  createRunwayEndDecalTexture,
  createSkyDomeMaterial,
  createTerminalGlassTexture,
  SKY_LIGHTING_PRESETS,
} from './proceduralTextures';
import { FlightTelemetry, GraphicsQuality, ObstacleBox, TimeOfDay } from './types';

export interface DelhiAirportHandle {
  group: THREE.Group;
  obstacles: ObstacleBox[];
  update: (dt: number, telemetry: FlightTelemetry, cameraPos: THREE.Vector3) => void;
  setQuality: (quality: GraphicsQuality) => void;
  setTimeOfDay: (preset: TimeOfDay) => void;
  attachGoogleSatelliteOverlay: (result: GoogleSatelliteMosaicResult) => void;
  setGoogleSatelliteVisible: (visible: boolean) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function ensureGeometryColorsAndUVs(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  const pos = nonIndexed.attributes.position;
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  if (!nonIndexed.attributes.uv) {
    const uv = new Float32Array(pos.count * 2);
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  }
  return nonIndexed;
}

function colorizeGeometry(
  geo: THREE.BufferGeometry,
  colorHex: number,
  shadeVariation = 0.08,
  verticalAoMin = 0.72
): THREE.BufferGeometry {
  const g = ensureGeometryColorsAndUVs(geo);
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(colorHex);
  const c = new THREE.Color();

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.01, maxY - minY);

  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y - minY) / spanY, 0, 1);
    const ao = THREE.MathUtils.lerp(verticalAoMin, 1.08, t);
    const jitter = 1 + Math.sin(x * 1.9 + z * 2.3 + y * 1.7) * shadeVariation;
    c.copy(base).multiplyScalar(ao * jitter);
    colors[i * 3] = Math.min(1, c.r);
    colors[i * 3 + 1] = Math.min(1, c.g);
    colors[i * 3 + 2] = Math.min(1, c.b);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function jitterVertices(
  geo: THREE.BufferGeometry,
  amount: number,
  seed: number
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * 2.3 + seed) * Math.cos(y * 2.7 + z * 1.9);
    const n2 = Math.cos(z * 2.1 - seed) * Math.sin(x * 1.8 + y * 2.4);
    pos.setXYZ(
      i,
      x * (1 + n1 * amount),
      y * (1 + n2 * amount * 0.75),
      z * (1 + (n1 - n2) * amount * 0.65)
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds realistic multi-branching 3D tree archetypes (no primitive cones!).
 */
function buildBroadleafTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const barkParts: THREE.BufferGeometry[] = [];
  // Tapered main trunk with root flare
  const mainTrunk = new THREE.CylinderGeometry(0.28, 0.55, 4.2, 7);
  mainTrunk.translate(0, 2.1, 0);
  barkParts.push(colorizeGeometry(mainTrunk, 0x5c4230, 0.06, 0.78));

  // Primary spreading limbs
  const limbAngles = [0.2, 2.35, 4.4];
  for (const ang of limbAngles) {
    const limb = new THREE.CylinderGeometry(0.11, 0.22, 2.9, 5);
    limb.translate(0, 1.45, 0);
    limb.rotateZ(0.58);
    limb.rotateY(ang);
    limb.translate(0, 3.3, 0);
    barkParts.push(colorizeGeometry(limb, 0x624734, 0.05, 0.85));
  }
  const trunkGeo = mergeGeometries(barkParts, false)!;

  // Organic multi-lobe canopy clusters
  const foliageParts: THREE.BufferGeometry[] = [];
  const lobes: { x: number; y: number; z: number; rx: number; ry: number; rz: number; col: number }[] = [
    { x: 0, y: 6.4, z: 0, rx: 3.1, ry: 2.3, rz: 3.0, col: 0x3f6b32 },
    { x: 1.7, y: 5.5, z: 0.9, rx: 2.3, ry: 1.8, rz: 2.2, col: 0x355e2b },
    { x: -1.6, y: 5.6, z: 1.1, rx: 2.2, ry: 1.9, rz: 2.1, col: 0x457435 },
    { x: 0.2, y: 5.3, z: -1.8, rx: 2.3, ry: 1.7, rz: 2.1, col: 0x38612c },
    { x: 0.4, y: 7.4, z: 0.2, rx: 2.0, ry: 1.5, rz: 1.9, col: 0x4c7e3b },
  ];

  lobes.forEach((l, idx) => {
    const blob = new THREE.IcosahedronGeometry(1, 1);
    blob.scale(l.rx, l.ry, l.rz);
    jitterVertices(blob, 0.19, 10 + idx * 7.3);
    blob.translate(l.x, l.y, l.z);
    foliageParts.push(colorizeGeometry(blob, l.col, 0.09, 0.66));
  });

  const foliageGeo = mergeGeometries(foliageParts, false)!;
  return { trunkGeo, foliageGeo };
}

function buildCypressTreeGeometries(): {
  trunkGeo: THREE.BufferGeometry;
  foliageGeo: THREE.BufferGeometry;
} {
  const trunk = new THREE.CylinderGeometry(0.18, 0.36, 4.6, 6);
  trunk.translate(0, 2.3, 0);
  const trunkGeo = colorizeGeometry(trunk, 0x523b2b, 0.05, 0.8);

  const crownParts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 4.1, rx: 1.65, ry: 1.9 },
    { y: 6.0, rx: 1.45, ry: 1.95 },
    { y: 7.9, rx: 1.15, ry: 1.85 },
    { y: 9.6, rx: 0.78, ry: 1.45 },
  ];
  tiers.forEach((t, idx) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(t.rx, t.ry, t.rx * 0.94);
    jitterVertices(g, 0.16, 40 + idx * 4.1);
    g.translate(0, t.y, 0);
    crownParts.push(colorizeGeometry(g, idx > 1 ? 0x3b6930 : 0x2f5626, 0.08, 0.7));
  });
  const foliageGeo = mergeGeometries(crownParts, false)!;
  return { trunkGeo, foliageGeo };
}

/**
 * Builds detailed multi-tier architectural 3D city buildings (towers, mid-rise blocks, warehouses).
 */
function buildCityTowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Podium base
  const podium = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(1.18, 0.18, 1.18));
  podium.translate(0, 0.09, 0);
  parts.push(colorizeGeometry(podium, 0xd8e0ea, 0.02, 0.86));

  // Main glazed shaft
  const shaft = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(0.92, 0.66, 0.92));
  shaft.translate(0, 0.51, 0);
  parts.push(colorizeGeometry(shaft, 0xffffff, 0.02, 0.9));

  // Upper setback crown
  const crown = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(0.68, 0.16, 0.68));
  crown.translate(0, 0.92, 0);
  parts.push(colorizeGeometry(crown, 0xe8eff8, 0.02, 0.95));

  // Rooftop mechanical penthouse + mast
  const mech = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(0.32, 0.06, 0.32));
  mech.translate(0, 1.03, 0);
  parts.push(colorizeGeometry(mech, 0x94a3b8, 0.02, 0.95));

  return mergeGeometries(parts, false)!;
}

function buildMidriseBlockGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const main = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(1.0, 0.88, 0.84));
  main.translate(0, 0.44, 0);
  parts.push(colorizeGeometry(main, 0xf8fafc, 0.02, 0.88));

  // Side wing setback
  const wing = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(0.45, 0.72, 0.96));
  wing.translate(0.18, 0.36, 0);
  parts.push(colorizeGeometry(wing, 0xe2e8f0, 0.02, 0.88));

  // Rooftop parapet & water/HVAC housing
  const roofCap = ensureGeometryColorsAndUVs(new THREE.BoxGeometry(0.4, 0.08, 0.32));
  roofCap.translate(-0.15, 0.92, 0);
  parts.push(colorizeGeometry(roofCap, 0x94a3b8, 0.02, 0.95));

  return mergeGeometries(parts, false)!;
}

/**
 * Builds volumetric-style multi-puff cumulus cloud geometry with baked sun top & shaded base.
 */
function buildCumulusCloudClusterGeometry(): THREE.BufferGeometry {
  const puffs = [
    { x: 0, y: 0.18, z: 0, rx: 1.0, ry: 0.56, rz: 0.88 },
    { x: -0.78, y: 0.02, z: 0.18, rx: 0.72, ry: 0.42, rz: 0.68 },
    { x: 0.82, y: 0.04, z: -0.15, rx: 0.75, ry: 0.44, rz: 0.72 },
    { x: 0.18, y: 0.48, z: 0.12, rx: 0.62, ry: 0.46, rz: 0.58 },
    { x: -0.35, y: 0.36, z: -0.22, rx: 0.54, ry: 0.38, rz: 0.52 },
    { x: 0.35, y: -0.05, z: 0.45, rx: 0.58, ry: 0.32, rz: 0.54 },
  ];

  const parts: THREE.BufferGeometry[] = [];
  puffs.forEach((p, idx) => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(p.rx, p.ry, p.rz);
    jitterVertices(g, 0.12, 100 + idx * 5.7);
    g.translate(p.x, p.y, p.z);
    parts.push(colorizeGeometry(g, 0xffffff, 0.03, 0.76));
  });

  return mergeGeometries(parts, false)!;
}

export function createDelhiAirportWorld(
  maxAnisotropy: number,
  getTerrainHeightAt: (x: number, z: number) => number,
  sunDirection: THREE.Vector3,
  initialQuality: GraphicsQuality = 'medium',
  initialTimeOfDay: TimeOfDay = 'midday'
): DelhiAirportHandle {
  const group = new THREE.Group();
  const obstacles: ObstacleBox[] = [];
  const rand = seededRand(202604);

  const runwayTileTex = createRunwayAsphaltTileTexture(maxAnisotropy);
  const runwayBumpTex = createRunwayBumpTexture(maxAnisotropy);
  const decal28Tex = createRunwayEndDecalTexture('28', maxAnisotropy);
  const decal10Tex = createRunwayEndDecalTexture('10', maxAnisotropy);
  const terrainTex = createGroundTerrainTexture(maxAnisotropy, initialQuality !== 'low');
  const terrainBumpTex = createGroundTerrainBumpTexture(maxAnisotropy);
  const buildingGlassTex = createCityBuildingAtlasTexture(maxAnisotropy, 'glass');
  const buildingResTex = createCityBuildingAtlasTexture(maxAnisotropy, 'residential');
  const terminalGlassTex = createTerminalGlassTexture(maxAnisotropy);

  // 1. Atmospheric Sky Dome (follows camera position so horizon never clips)
  const skyGeo = new THREE.SphereGeometry(24000, 32, 18);
  const skyMat = createSkyDomeMaterial(sunDirection, initialTimeOfDay);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // 2. Sculpted Continuous 128x128 Terrain Mesh (36km x 36km) with Biome Vertex Colors
  const terrainSegs = initialQuality === 'low' ? 72 : 128;
  const terrainGeo = new THREE.PlaneGeometry(36000, 36000, terrainSegs, terrainSegs);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  const terrainColors = new Float32Array(posAttr.count * 3);
  const cTmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeightAt(x, z);
    posAttr.setY(i, y);

    const dist = Math.hypot(x, z);
    if (y < 0.0) {
      // River sandy silt bed
      cTmp.setHex(0xb49f79);
    } else if (dist < 2600) {
      // Airfield trimmed grass & compacted soil
      cTmp.setHex(0x8e9b74);
    } else if (y > 80) {
      // Aravalli rocky foothill tint
      const rockMix = THREE.MathUtils.clamp((y - 80) / 180, 0, 1);
      cTmp.setHex(0x7d8462).lerp(new THREE.Color(0x6c6b63), rockMix);
    } else {
      cTmp.setHex(0xa2ab88);
    }
    terrainColors[i * 3] = cTmp.r;
    terrainColors[i * 3 + 1] = cTmp.g;
    terrainColors[i * 3 + 2] = cTmp.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    bumpMap: terrainBumpTex,
    bumpScale: 1.4,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2b. Optional High-Res Google Maps Satellite Ground Mosaic Layer (attaches dynamically over VIDP)
  let googleOverlayMesh: THREE.Mesh | null = null;
  let googleOverlayTex: THREE.CanvasTexture | null = null;
  let googleSatelliteEnabled = true;

  // 3. Reflective Animated GLSL Water Surface (Yamuna River Channel East of Airport)
  const waterGeo = new THREE.PlaneGeometry(540, 28000, 12, 84);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const lx = wPos.getX(i);
    const lz = wPos.getZ(i);
    const cx = 1650 + Math.sin(lz * 0.00045) * 280 + Math.cos(lz * 0.0009) * 110;
    wPos.setX(i, cx + lx);
    wPos.setY(i, WATER_SURFACE_Y + 0.16);
  }
  waterGeo.computeVertexNormals();

  const skyCfg = SKY_LIGHTING_PRESETS[initialTimeOfDay];
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: skyCfg.sunDir.clone().normalize() },
      uSunColor: { value: new THREE.Color(skyCfg.sunColor) },
      uSkyColor: { value: new THREE.Color(skyCfg.horizonColor) },
      uDeepColor: { value: new THREE.Color(0x0f344c) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyColor;
      uniform vec3 uDeepColor;
      varying vec3 vWorldPos;

      void main() {
        float w1 = sin(vWorldPos.x * 0.075 + uTime * 1.4) * cos(vWorldPos.z * 0.055 - uTime * 1.1);
        float w2 = sin(vWorldPos.x * 0.19 - uTime * 2.1 + vWorldPos.z * 0.16);
        vec3 n = normalize(vec3((w1 + w2 * 0.45) * 0.08, 1.0, (w1 - w2 * 0.5) * 0.08));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
        vec3 baseWater = mix(uDeepColor, uSkyColor * 0.85, clamp(fresnel * 0.85 + 0.18, 0.0, 1.0));

        vec3 halfDir = normalize(normalize(uSunDir) + viewDir);
        float spec = pow(max(dot(n, halfDir), 0.0), 96.0) * 1.15;
        vec3 finalCol = baseWater + uSunColor * spec;
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  group.add(waterMesh);

  // 4. Crisp Tiled Runway 28 / 10 with Aggregate Bump Map + Threshold Decals
  const runwayGeo = new THREE.PlaneGeometry(RUNWAY_HALF_WIDTH * 2, RUNWAY_HALF_LEN * 2);
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMat = new THREE.MeshStandardMaterial({
    map: runwayTileTex,
    bumpMap: runwayBumpTex,
    bumpScale: 0.12,
    roughness: 0.72,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runwayMesh = new THREE.Mesh(runwayGeo, runwayMat);
  runwayMesh.position.y = 0.055;
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  const decalGeo = new THREE.PlaneGeometry(RUNWAY_HALF_WIDTH * 2 - 2, 340);
  decalGeo.rotateX(-Math.PI / 2);

  const decal28 = new THREE.Mesh(
    decalGeo,
    new THREE.MeshStandardMaterial({
      map: decal28Tex,
      transparent: true,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  decal28.position.set(0, 0.075, RUNWAY_HALF_LEN - 170);
  decal28.receiveShadow = true;
  group.add(decal28);

  const decal10 = new THREE.Mesh(
    decalGeo,
    new THREE.MeshStandardMaterial({
      map: decal10Tex,
      transparent: true,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  decal10.rotation.y = Math.PI;
  decal10.position.set(0, 0.075, -RUNWAY_HALF_LEN + 170);
  decal10.receiveShadow = true;
  group.add(decal10);

  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2b313a,
    bumpMap: runwayBumpTex,
    bumpScale: 0.08,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shoulderMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(88, RUNWAY_HALF_LEN * 2 + 210).rotateX(-Math.PI / 2),
    asphaltMat
  );
  shoulderMesh.position.y = 0.03;
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  // 5. Parallel Taxiway, Rapid-Exit Links, Hold-Short Bars & Terminal Apron
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x717984,
    bumpMap: runwayBumpTex,
    bumpScale: 0.05,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const parallelTaxiway = new THREE.Mesh(
    new THREE.PlaneGeometry(30, RUNWAY_HALF_LEN * 2).rotateX(-Math.PI / 2),
    asphaltMat
  );
  parallelTaxiway.position.set(145, 0.035, 0);
  parallelTaxiway.receiveShadow = true;
  group.add(parallelTaxiway);

  const taxiCenterMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const taxiCenterLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.75, RUNWAY_HALF_LEN * 2).rotateX(-Math.PI / 2),
    taxiCenterMat
  );
  taxiCenterLine.position.set(145, 0.055, 0);
  group.add(taxiCenterLine);

  const holdBarMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  for (const ez of [-1720, -850, 0, 850, 1720]) {
    const link = new THREE.Mesh(
      new THREE.PlaneGeometry(118, 25).rotateX(-Math.PI / 2),
      asphaltMat
    );
    link.position.set(85, 0.038, ez);
    link.receiveShadow = true;
    group.add(link);

    const linkLine = new THREE.Mesh(
      new THREE.PlaneGeometry(110, 0.65).rotateX(-Math.PI / 2),
      taxiCenterMat
    );
    linkLine.position.set(85, 0.055, ez);
    group.add(linkLine);

    const holdBar = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 24).rotateX(-Math.PI / 2),
      holdBarMat
    );
    holdBar.position.set(58, 0.06, ez);
    group.add(holdBar);
  }

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(310, 1480).rotateX(-Math.PI / 2),
    concreteMat
  );
  apron.position.set(310, 0.035, 120);
  apron.receiveShadow = true;
  group.add(apron);

  // Apron Aircraft Stand Lead-in Lines
  for (let standZ = -260; standZ <= 480; standZ += 74) {
    const leadLine = new THREE.Mesh(
      new THREE.PlaneGeometry(86, 0.65).rotateX(-Math.PI / 2),
      taxiCenterMat
    );
    leadLine.position.set(275, 0.055, standZ);
    group.add(leadLine);
  }

  // 6. Architectural Terminal 3 Concourse + V-Strut Canopy + Radar ATC Tower + Fuel Farm
  const terminalGroup = new THREE.Group();
  terminalGroup.position.set(430, 0, 120);

  const terminalWallMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.42,
    metalness: 0.28,
  });
  const glassFacadeMat = new THREE.MeshPhysicalMaterial({
    map: terminalGlassTex,
    roughness: 0.14,
    metalness: 0.55,
    clearcoat: 0.6,
    emissive: new THREE.Color(0xfef08a),
    emissiveMap: terminalGlassTex,
    emissiveIntensity: skyCfg.nightFactor * 0.85,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.48,
    metalness: 0.62,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.78,
  });

  const mainHall = new THREE.Mesh(new THREE.BoxGeometry(95, 24, 620), terminalWallMat);
  mainHall.position.set(35, 12, 0);
  mainHall.castShadow = true;
  mainHall.receiveShadow = true;
  terminalGroup.add(mainHall);

  obstacles.push({
    id: 'terminal_main',
    name: 'Terminal 3 Main Concourse',
    minX: 430 + 35 - 48,
    maxX: 430 + 35 + 48,
    minY: 0,
    maxY: 27,
    minZ: 120 - 310,
    maxZ: 120 + 310,
  });

  // Curved glass curtain wall facing runway
  const glassCurtain = new THREE.Mesh(new THREE.BoxGeometry(3.5, 20, 616), glassFacadeMat);
  glassCurtain.position.set(-13.5, 11.5, 0);
  terminalGroup.add(glassCurtain);

  // Sweeping modular Terminal 3 roof bays + exterior V-columns
  const cantileveredRoof = new THREE.Mesh(new THREE.BoxGeometry(124, 2.8, 650), roofMat);
  cantileveredRoof.position.set(28, 25.5, 0);
  cantileveredRoof.castShadow = true;
  terminalGroup.add(cantileveredRoof);

  for (let b = -280; b <= 280; b += 70) {
    const waveRib = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 126, 12, 1, false, 0, Math.PI),
      steelMat
    );
    waveRib.rotation.z = Math.PI / 2;
    waveRib.scale.set(1.0, 0.32, 1.5);
    waveRib.position.set(28, 26.8, b);
    terminalGroup.add(waveRib);

    // Exterior diagonal V-columns supporting canopy overhang
    const strutA = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 26, 6), steelMat);
    strutA.position.set(-23, 13, b - 4);
    strutA.rotation.z = -0.22;
    strutA.rotation.x = 0.16;
    const strutB = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 26, 6), steelMat);
    strutB.position.set(-23, 13, b + 4);
    strutB.rotation.z = -0.22;
    strutB.rotation.x = -0.16;
    terminalGroup.add(strutA, strutB);
  }

  for (const pz of [-220, 220]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(142, 14, 34), glassFacadeMat);
    pier.position.set(-72, 7, pz);
    pier.castShadow = true;
    terminalGroup.add(pier);

    obstacles.push({
      id: `terminal_pier_${pz}`,
      name: 'Terminal Boarding Pier',
      minX: 430 - 72 - 71,
      maxX: 430 - 72 + 71,
      minY: 0,
      maxY: 16,
      minZ: 120 + pz - 18,
      maxZ: 120 + pz + 18,
    });

    const pierRoof = new THREE.Mesh(new THREE.BoxGeometry(150, 2.2, 42), roofMat);
    pierRoof.position.set(-72, 15, pz);
    terminalGroup.add(pierRoof);

    // Glazed Jetways + Apron Floodlight Masts
    for (let j = -50; j <= 30; j += 40) {
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.2, 26), glassFacadeMat);
      bridge.position.set(-85 + j * 0.4, 4.6, pz + (pz > 0 ? -24 : 24));
      const rotunda = new THREE.Mesh(
        new THREE.CylinderGeometry(2.6, 2.6, 4.5, 10),
        terminalWallMat
      );
      rotunda.position.set(-85 + j * 0.4, 2.4, pz + (pz > 0 ? -12 : 12));
      terminalGroup.add(bridge, rotunda);
    }
  }
  group.add(terminalGroup);

  // 7. VIDP ATC Control Tower + Rotating Primary Radar Dish
  const towerGroup = new THREE.Group();
  towerGroup.position.set(310, 0, -560);
  const towerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 6.8, 74, 16),
    terminalWallMat
  );
  towerShaft.position.y = 37;
  towerShaft.castShadow = true;
  towerGroup.add(towerShaft);

  const cabBase = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 5.2, 7, 14), roofMat);
  cabBase.position.y = 75;
  towerGroup.add(cabBase);

  const cabGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(11.4, 10.2, 6.4, 14),
    glassFacadeMat
  );
  cabGlass.position.y = 81;
  towerGroup.add(cabGlass);

  const cabRoof = new THREE.Mesh(new THREE.ConeGeometry(12.5, 3.4, 14), roofMat);
  cabRoof.position.y = 86;
  towerGroup.add(cabRoof);

  const radarPivot = new THREE.Group();
  radarPivot.position.y = 89.2;
  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(9.5, 1.4, 1.8), steelMat);
  radarBar.position.y = 1.4;
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 2.2, 8), roofMat);
  radarPivot.add(radarBar, radarMast);
  towerGroup.add(radarPivot);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 14, 6), roofMat);
  spire.position.y = 95;
  towerGroup.add(spire);
  group.add(towerGroup);

  obstacles.push({
    id: 'atc_tower',
    name: 'VIDP ATC Tower',
    minX: 310 - 11,
    maxX: 310 + 11,
    minY: 0,
    maxY: 102,
    minZ: -560 - 11,
    maxZ: -560 + 11,
  });

  // 8. Maintenance Hangars + Aviation Fuel Storage Tanks
  for (let h = 0; h < 3; h++) {
    const hz = -320 + h * 155;
    const hangarGroup = new THREE.Group();
    hangarGroup.position.set(-225, 0, hz);
    const body = new THREE.Mesh(new THREE.BoxGeometry(72, 22, 95), terminalWallMat);
    body.position.y = 11;
    body.castShadow = true;
    body.receiveShadow = true;
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 36, 95, 14, 1, false, 0, Math.PI),
      roofMat
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 22;
    roof.scale.set(1, 0.28, 1);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 17, 68),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    door.position.set(36, 8.5, 0);
    hangarGroup.add(body, roof, door);
    group.add(hangarGroup);

    obstacles.push({
      id: `hangar_${h}`,
      name: `Maintenance Hangar ${h + 1}`,
      minX: -225 - 36,
      maxX: -225 + 36,
      minY: 0,
      maxY: 32,
      minZ: hz - 48,
      maxZ: hz + 48,
    });
  }

  // Fuel Farm White Tanks (South-West of apron)
  for (let f = 0; f < 4; f++) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 14, 15, 16),
      terminalWallMat
    );
    tank.position.set(-240, 7.5, 360 + f * 44);
    tank.castShadow = true;
    group.add(tank);
  }

  // 9. Realistic 3D City & Aerocity / Dwarka / Gurgaon Skyline (up to 560 instanced architectural buildings!)
  const glassBuildingMat = new THREE.MeshStandardMaterial({
    map: buildingGlassTex,
    roughness: 0.24,
    metalness: 0.65,
    vertexColors: true,
    emissive: new THREE.Color(0xffedd5),
    emissiveMap: buildingGlassTex,
    emissiveIntensity: skyCfg.nightFactor * 0.9,
  });
  const resBuildingMat = new THREE.MeshStandardMaterial({
    map: buildingResTex,
    roughness: 0.62,
    metalness: 0.14,
    vertexColors: true,
    emissive: new THREE.Color(0xfef08a),
    emissiveMap: buildingResTex,
    emissiveIntensity: skyCfg.nightFactor * 0.75,
  });

  const maxTowers = 180;
  const maxMidrises = 380;
  const towerGeo = buildCityTowerGeometry();
  const midriseGeo = buildMidriseBlockGeometry();

  const cityTowers = new THREE.InstancedMesh(towerGeo, glassBuildingMat, maxTowers);
  const cityMidrises = new THREE.InstancedMesh(midriseGeo, resBuildingMat, maxMidrises);
  cityTowers.castShadow = true;
  cityTowers.receiveShadow = true;
  cityMidrises.castShadow = true;
  cityMidrises.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();

  // Urban district clusters surrounding VIDP (Aerocity NE, Gurgaon South-East, Dwarka NW, Vasant Kunj)
  const districts = [
    { cx: 790, cz: -450, spreadX: 380, spreadZ: 950, hMin: 34, hMax: 85 }, // Aerocity hospitality towers
    { cx: 920, cz: 1450, spreadX: 520, spreadZ: 1200, hMin: 42, hMax: 128 }, // Gurgaon / CyberHub skyline
    { cx: -760, cz: -1200, spreadX: 480, spreadZ: 1400, hMin: 28, hMax: 72 }, // Dwarka Sub-city
    { cx: -680, cz: 1100, spreadX: 550, spreadZ: 1200, hMin: 24, hMax: 65 }, // Bijwasan / South West
    { cx: 2580, cz: -300, spreadX: 520, spreadZ: 2400, hMin: 36, hMax: 115 }, // East of river South Delhi
  ];

  const isInsideAirportKeepout = (bx: number, bz: number): boolean => {
    // Keep clear of runway extended centerline & airport apron/hangars/river
    if (Math.abs(bx) < 280 && Math.abs(bz) < 4200) return true; // Extended runway approach corridor!
    if (bx > -360 && bx < 590 && Math.abs(bz) < 2250) return true;
    const riverC = 1650 + Math.sin(bz * 0.00045) * 280 + Math.cos(bz * 0.0009) * 110;
    if (Math.abs(bx - riverC) < 330) return true;
    return false;
  };

  let tIdx = 0;
  let mIdx = 0;

  while (tIdx < maxTowers) {
    const d = districts[tIdx % districts.length];
    const bx = d.cx + (rand() - 0.5) * 2 * d.spreadX;
    const bz = d.cz + (rand() - 0.5) * 2 * d.spreadZ;
    if (isInsideAirportKeepout(bx, bz)) continue;

    const by = getTerrainHeightAt(bx, bz);
    const w = 26 + rand() * 32;
    const depth = 26 + rand() * 32;
    const h = d.hMin + rand() * (d.hMax - d.hMin);

    dummy.position.set(bx, by, bz);
    dummy.rotation.set(0, Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.12, 0);
    dummy.scale.set(w, h, depth);
    dummy.updateMatrix();
    cityTowers.setMatrixAt(tIdx, dummy.matrix);

    tintColor.setHSL(0.57 + (rand() - 0.5) * 0.05, 0.14, 0.85 + rand() * 0.14);
    cityTowers.setColorAt(tIdx, tintColor);

    // Register tall close-in skyline buildings as real collidable obstacles
    if (h > 62 && Math.hypot(bx, bz) < 3600) {
      obstacles.push({
        id: `city_tower_${tIdx}`,
        name: 'High-Rise City Tower',
        minX: bx - w * 0.5,
        maxX: bx + w * 0.5,
        minY: by,
        maxY: by + h,
        minZ: bz - depth * 0.5,
        maxZ: bz + depth * 0.5,
      });
    }
    tIdx++;
  }

  while (mIdx < maxMidrises) {
    const d = districts[mIdx % districts.length];
    const bx = d.cx + (rand() - 0.5) * 2.5 * d.spreadX;
    const bz = d.cz + (rand() - 0.5) * 2.5 * d.spreadZ;
    if (isInsideAirportKeepout(bx, bz)) continue;

    const by = getTerrainHeightAt(bx, bz);
    const w = 18 + rand() * 28;
    const depth = 16 + rand() * 26;
    const h = 14 + rand() * 34;

    dummy.position.set(bx, by, bz);
    dummy.rotation.set(0, (rand() - 0.5) * 0.35 + (mIdx % 2) * (Math.PI / 2), 0);
    dummy.scale.set(w, h, depth);
    dummy.updateMatrix();
    cityMidrises.setMatrixAt(mIdx, dummy.matrix);

    tintColor.setHSL(0.09 + (rand() - 0.5) * 0.04, 0.12, 0.8 + rand() * 0.18);
    cityMidrises.setColorAt(mIdx, tintColor);
    mIdx++;
  }

  cityTowers.instanceMatrix.needsUpdate = true;
  cityMidrises.instanceMatrix.needsUpdate = true;
  if (cityTowers.instanceColor) cityTowers.instanceColor.needsUpdate = true;
  if (cityMidrises.instanceColor) cityMidrises.instanceColor.needsUpdate = true;
  cityTowers.computeBoundingSphere();
  cityMidrises.computeBoundingSphere();
  group.add(cityTowers, cityMidrises);

  // 10. Runway Edge & Approach Lighting Systems
  const edgeLightCount = 128;
  const edgeLights = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.45, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    edgeLightCount
  );
  let lIdx = 0;
  for (let i = 0; i < edgeLightCount / 2; i++) {
    const z = -RUNWAY_HALF_LEN + (i / (edgeLightCount / 2 - 1)) * (RUNWAY_HALF_LEN * 2);
    dummy.scale.setScalar(1);
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(-RUNWAY_HALF_WIDTH - 1.5, 0.35, z);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(lIdx++, dummy.matrix);

    dummy.position.set(RUNWAY_HALF_WIDTH + 1.5, 0.35, z);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(lIdx++, dummy.matrix);
  }
  edgeLights.instanceMatrix.needsUpdate = true;
  edgeLights.computeBoundingSphere();
  group.add(edgeLights);

  const alsCount = 34;
  const alsLights = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.58, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
    alsCount
  );
  let aIdx = 0;
  for (let r = 1; r <= 12; r++) {
    const z = RUNWAY_HALF_LEN + r * 52;
    dummy.scale.setScalar(1);
    dummy.rotation.set(0, 0, 0);
    if (r === 5) {
      for (let x = -18; x <= 18; x += 9) {
        dummy.position.set(x, 0.65, z);
        dummy.updateMatrix();
        if (aIdx < alsCount) alsLights.setMatrixAt(aIdx++, dummy.matrix);
      }
    } else {
      dummy.position.set(-2.5, 0.65, z);
      dummy.updateMatrix();
      if (aIdx < alsCount) alsLights.setMatrixAt(aIdx++, dummy.matrix);
      dummy.position.set(2.5, 0.65, z);
      dummy.updateMatrix();
      if (aIdx < alsCount) alsLights.setMatrixAt(aIdx++, dummy.matrix);
    }
  }
  alsLights.count = aIdx;
  alsLights.instanceMatrix.needsUpdate = true;
  alsLights.computeBoundingSphere();
  group.add(alsLights);

  // Functional 4-Light PAPI Glideslope Bar
  const papiMaterials: THREE.MeshBasicMaterial[] = [];
  const papiGroup = new THREE.Group();
  papiGroup.position.set(-46, 0.8, RUNWAY_HALF_LEN - 330);
  for (let p = 0; p < 4; p++) {
    const mat = new THREE.MeshBasicMaterial({ color: p < 2 ? 0xffffff : 0xef4444 });
    papiMaterials.push(mat);
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.1, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7 })
    );
    housing.position.x = -p * 4.2;
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 8), mat);
    lens.position.set(-p * 4.2, 0.1, 0.55);
    papiGroup.add(housing, lens);
  }
  group.add(papiGroup);

  // 11. Realistic Multi-Lobe Branching 3D Trees (Broadleaf + Cypress up to 1,600 instances!)
  const maxBroadleafCount = 1050;
  const maxCypressCount = 550;

  const broadleafParts = buildBroadleafTreeGeometries();
  const cypressParts = buildCypressTreeGeometries();

  const barkMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.82,
    metalness: 0.0,
  });

  const broadTrunks = new THREE.InstancedMesh(
    broadleafParts.trunkGeo,
    barkMat,
    maxBroadleafCount
  );
  const broadCrowns = new THREE.InstancedMesh(
    broadleafParts.foliageGeo,
    foliageMat,
    maxBroadleafCount
  );
  const cypTrunks = new THREE.InstancedMesh(
    cypressParts.trunkGeo,
    barkMat,
    maxCypressCount
  );
  const cypCrowns = new THREE.InstancedMesh(
    cypressParts.foliageGeo,
    foliageMat,
    maxCypressCount
  );
  broadCrowns.castShadow = true;
  broadCrowns.receiveShadow = true;
  cypCrowns.castShadow = true;
  cypCrowns.receiveShadow = true;

  const populateTrees = (
    trunksMesh: THREE.InstancedMesh,
    crownsMesh: THREE.InstancedMesh,
    count: number,
    scaleMin: number,
    scaleMax: number
  ) => {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 5) {
      attempts++;
      // Clustered groves along riverbanks, parks, Aerocity avenues & hillsides
      let tx = (rand() - 0.5) * 9800;
      let tz = (rand() - 0.5) * 9800;
      if (placed % 3 === 0) {
        // Boulevard / riverbank grove
        const anchorZ = (rand() - 0.5) * 7000;
        const riverC = 1650 + Math.sin(anchorZ * 0.00045) * 280;
        tx = riverC + (rand() > 0.5 ? 320 + rand() * 350 : -320 - rand() * 350);
        tz = anchorZ;
      }

      // Avoid runway/apron/buildings/water
      if (Math.abs(tx) < 560 && Math.abs(tz) < 2600) continue;
      const riverC = 1650 + Math.sin(tz * 0.00045) * 280 + Math.cos(tz * 0.0009) * 110;
      if (Math.abs(tx - riverC) < 290) continue;

      const ty = getTerrainHeightAt(tx, tz);
      const s = scaleMin + rand() * (scaleMax - scaleMin);
      dummy.position.set(tx, ty, tz);
      dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.06);
      dummy.scale.set(s * (0.9 + rand() * 0.2), s, s * (0.9 + rand() * 0.2));
      dummy.updateMatrix();
      trunksMesh.setMatrixAt(placed, dummy.matrix);
      crownsMesh.setMatrixAt(placed, dummy.matrix);

      tintColor.setHSL(0.24 + (rand() - 0.5) * 0.06, 0.36 + rand() * 0.14, 0.78 + rand() * 0.24);
      crownsMesh.setColorAt(placed, tintColor);
      placed++;
    }
    trunksMesh.count = placed;
    crownsMesh.count = placed;
    trunksMesh.instanceMatrix.needsUpdate = true;
    crownsMesh.instanceMatrix.needsUpdate = true;
    if (crownsMesh.instanceColor) crownsMesh.instanceColor.needsUpdate = true;
    trunksMesh.computeBoundingSphere();
    crownsMesh.computeBoundingSphere();
  };

  populateTrees(broadTrunks, broadCrowns, maxBroadleafCount, 0.9, 1.85);
  populateTrees(cypTrunks, cypCrowns, maxCypressCount, 1.0, 1.9);
  group.add(broadTrunks, broadCrowns, cypTrunks, cypCrowns);

  // 12. Continuous Sculpted Distant Ridge Ring (replaces blocky cone mountains!)
  const ridgeGeo = new THREE.RingGeometry(13200, 19600, 128, 6);
  ridgeGeo.rotateX(-Math.PI / 2);
  const rPos = ridgeGeo.attributes.position;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const z = rPos.getZ(i);
    const dist = Math.hypot(x, z);
    const edgeFade = Math.sin(THREE.MathUtils.clamp((dist - 13200) / 6400, 0, 1) * Math.PI);
    const ang = Math.atan2(z, x);
    const peak =
      360 +
      280 * Math.sin(ang * 7.0 + 0.6) +
      190 * Math.cos(ang * 13.0 - 1.2) +
      120 * Math.sin(ang * 23.0 + dist * 0.0004);
    rPos.setY(i, Math.max(0, peak * edgeFade));
  }
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    color: 0x627385,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  group.add(ridgeMesh);

  // 13. Multi-Lobe Volumetric-Style 3D Cumulus Cloud Formations
  const maxCloudCount = 150;
  const cloudGeo = buildCumulusCloudClusterGeometry();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, maxCloudCount);
  for (let i = 0; i < maxCloudCount; i++) {
    const cx = (rand() - 0.5) * 20000;
    const cz = (rand() - 0.5) * 20000;
    const cy = 1100 + rand() * 1150;
    const sx = 220 + rand() * 440;
    const sy = 95 + rand() * 145;
    const sz = 200 + rand() * 400;
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  clouds.instanceMatrix.needsUpdate = true;
  clouds.computeBoundingSphere();
  group.add(clouds);

  const attachGoogleSatelliteOverlay = (result: GoogleSatelliteMosaicResult) => {
    if (googleOverlayMesh) {
      group.remove(googleOverlayMesh);
      googleOverlayMesh.geometry.dispose();
      (googleOverlayMesh.material as THREE.Material).dispose();
      googleOverlayTex?.dispose();
    }

    googleOverlayTex = result.texture;
    const span = result.worldSpanMeters;
    const segs = 32;
    const geo = new THREE.PlaneGeometry(span, span, segs, segs);
    geo.rotateX(-Math.PI / 2);

    // Match overlay vertices seamlessly to terrain heights (staying flat on airport plateau)
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const wx = p.getX(i) + result.centerOffsetX;
      const wz = p.getZ(i) + result.centerOffsetZ;
      const th = getTerrainHeightAt(wx, wz);
      p.setY(i, Math.max(0.015, th + 0.015));
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: result.texture,
      transparent: true,
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    googleOverlayMesh = new THREE.Mesh(geo, mat);
    googleOverlayMesh.position.set(result.centerOffsetX, 0, result.centerOffsetZ);
    googleOverlayMesh.receiveShadow = true;
    googleOverlayMesh.visible = googleSatelliteEnabled;
    group.add(googleOverlayMesh);
  };

  const setGoogleSatelliteVisible = (visible: boolean) => {
    googleSatelliteEnabled = visible;
    if (googleOverlayMesh) {
      googleOverlayMesh.visible = visible;
    }
  };

  const setTimeOfDay = (preset: TimeOfDay) => {
    const cfg = SKY_LIGHTING_PRESETS[preset];
    applySkyPresetToMaterial(skyMat, preset);
    (waterMat.uniforms.uSunDir.value as THREE.Vector3).copy(cfg.sunDir);
    (waterMat.uniforms.uSunColor.value as THREE.Color).setHex(cfg.sunColor);
    (waterMat.uniforms.uSkyColor.value as THREE.Color).setHex(cfg.horizonColor);

    glassFacadeMat.emissiveIntensity = cfg.nightFactor * 0.9;
    glassBuildingMat.emissiveIntensity = cfg.nightFactor * 0.95;
    resBuildingMat.emissiveIntensity = cfg.nightFactor * 0.8;

    cloudMat.color.setHex(
      preset === 'golden' ? 0xffe4cc : preset === 'dusk' ? 0x949ab8 : 0xf8fafc
    );
    ridgeMat.color.setHex(
      preset === 'golden' ? 0x7c6878 : preset === 'dusk' ? 0x2c334a : 0x627385
    );
  };

  const setQuality = (quality: GraphicsQuality) => {
    if (quality === 'low') {
      broadTrunks.count = 280;
      broadCrowns.count = 280;
      cypTrunks.count = 140;
      cypCrowns.count = 140;
      cityTowers.count = 60;
      cityMidrises.count = 110;
      clouds.count = 55;
    } else if (quality === 'medium') {
      broadTrunks.count = 650;
      broadCrowns.count = 650;
      cypTrunks.count = 320;
      cypCrowns.count = 320;
      cityTowers.count = 125;
      cityMidrises.count = 250;
      clouds.count = 100;
    } else {
      broadTrunks.count = maxBroadleafCount;
      broadCrowns.count = maxBroadleafCount;
      cypTrunks.count = maxCypressCount;
      cypCrowns.count = maxCypressCount;
      cityTowers.count = maxTowers;
      cityMidrises.count = maxMidrises;
      clouds.count = maxCloudCount;
    }
  };
  setQuality(initialQuality);

  let waterClock = 0;
  const update = (dt: number, telemetry: FlightTelemetry, cameraPos: THREE.Vector3) => {
    skyDome.position.copy(cameraPos);
    waterClock += dt;
    waterMat.uniforms.uTime.value = waterClock;
    radarPivot.rotation.y += dt * 1.35;

    const dev = telemetry.glideslopeDeviationDeg;
    const whiteCount =
      dev > 0.55 ? 4 : dev > 0.2 ? 3 : dev > -0.2 ? 2 : dev > -0.55 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      papiMaterials[3 - i].color.setHex(i < whiteCount ? 0xffffff : 0xef4444);
    }

    clouds.position.x = (clouds.position.x + dt * 4.5) % 20000;
  };

  const dispose = () => {
    runwayTileTex.dispose();
    runwayBumpTex.dispose();
    decal28Tex.dispose();
    decal10Tex.dispose();
    terrainTex.dispose();
    terrainBumpTex.dispose();
    buildingGlassTex.dispose();
    buildingResTex.dispose();
    terminalGlassTex.dispose();
    googleOverlayTex?.dispose();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
  };

  return {
    group,
    obstacles,
    update,
    setQuality,
    setTimeOfDay,
    attachGoogleSatelliteOverlay,
    setGoogleSatelliteVisible,
    dispose,
  };
}
