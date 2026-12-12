import * as THREE from 'three';
import { AIRCRAFT_CATALOG } from './aircraftCatalog';
import { LIVERY_CATALOG } from './liveryCatalog';
import {
  CockpitDisplayRenderer,
  createAircraftFuselageTexture,
  createFuselageBumpTexture,
  createTailFinTexture,
  createWingTexture,
} from './proceduralTextures';
import {
  AircraftSpec,
  FlightControlsInput,
  FlightTelemetry,
  GraphicsQuality,
  LiveryDefinition,
} from './types';

export interface AircraftModelHandle {
  spec: AircraftSpec;
  livery: LiveryDefinition;
  root: THREE.Group;
  cockpitCameraAnchor: THREE.Object3D;
  wingCameraAnchor: THREE.Object3D;
  cockpitInterior: THREE.Group;
  displays: CockpitDisplayRenderer;
  applyLivery: (livery: LiveryDefinition) => void;
  update: (dt: number, telemetry: FlightTelemetry, controls: FlightControlsInput) => void;
  setQuality: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

function createSweptWingGeometry(
  span: number,
  rootChord: number,
  tipChord: number,
  rootThick: number,
  tipThick: number,
  sweepZ: number,
  dihedralY: number,
  isLeft: boolean
): THREE.BufferGeometry {
  const dir = isLeft ? -1 : 1;
  const profile: [number, number][] = [
    [0.0, 0.0],
    [0.015, 0.18],
    [0.05, 0.36],
    [0.12, 0.50],
    [0.22, 0.58],
    [0.34, 0.60],
    [0.48, 0.50],
    [0.64, 0.36],
    [0.82, 0.19],
    [1.0, 0.025],
    [1.0, -0.015],
    [0.82, -0.09],
    [0.64, -0.20],
    [0.46, -0.29],
    [0.30, -0.34],
    [0.16, -0.32],
    [0.06, -0.24],
    [0.015, -0.14],
  ];

  const nProf = profile.length;
  const spans = [0, 0.38, 1.0];
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < spans.length; s++) {
    const t = spans[s];
    const xPos = dir * t * span;
    const chord =
      t <= 0.38
        ? THREE.MathUtils.lerp(rootChord, rootChord * 0.64, t / 0.38)
        : THREE.MathUtils.lerp(rootChord * 0.64, tipChord, (t - 0.38) / 0.62);
    const thick = THREE.MathUtils.lerp(rootThick, tipThick, t);
    const zLead = t * sweepZ;
    const yBase = t * dihedralY;

    for (let p = 0; p < nProf; p++) {
      const [cx, cy] = profile[p];
      const z = zLead + (cx - 0.25) * chord;
      const y = yBase + cy * thick;
      vertices.push(xPos, y, z);
      uvs.push(t, cx);
    }
  }

  for (let s = 0; s < spans.length - 1; s++) {
    const baseA = s * nProf;
    const baseB = (s + 1) * nProf;
    for (let p = 0; p < nProf; p++) {
      const nextP = (p + 1) % nProf;
      const a0 = baseA + p;
      const a1 = baseA + nextP;
      const b0 = baseB + p;
      const b1 = baseB + nextP;
      if (isLeft) {
        indices.push(a0, a1, b1, a0, b1, b0);
      } else {
        indices.push(a0, b1, a1, a0, b0, b1);
      }
    }
  }

  const tipCenterIdx = vertices.length / 3;
  const tipBase = (spans.length - 1) * nProf;
  vertices.push(dir * span, dihedralY, sweepZ + tipChord * 0.25);
  uvs.push(1, 0.5);
  for (let p = 0; p < nProf; p++) {
    const nextP = (p + 1) % nProf;
    if (isLeft) {
      indices.push(tipCenterIdx, tipBase + nextP, tipBase + p);
    } else {
      indices.push(tipCenterIdx, tipBase + p, tipBase + nextP);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createControlSurfaceGeometry(
  width: number,
  chord: number,
  thick: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, thick * 0.5);
  shape.lineTo(chord, 0.015);
  shape.lineTo(chord, -0.015);
  shape.lineTo(0, -thick * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: false,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-width / 2, 0, 0);
  return geo;
}

function buildFuselageProfile(spec: AircraftSpec): THREE.Vector2[] {
  const halfLen = spec.lengthM / 2;
  const r = spec.fuselageRadiusM;
  const noseSharp = spec.id === 'b737' || spec.id === 'a350' ? 0.92 : 1.0;

  return [
    new THREE.Vector2(0.01, -halfLen),
    new THREE.Vector2(r * 0.13 * noseSharp, -halfLen * 0.968),
    new THREE.Vector2(r * 0.30 * noseSharp, -halfLen * 0.895),
    new THREE.Vector2(r * 0.58 * noseSharp, -halfLen * 0.745),
    new THREE.Vector2(r * 0.84, -halfLen * 0.575),
    new THREE.Vector2(r * 0.98, -halfLen * 0.415),
    new THREE.Vector2(r, -halfLen * 0.24),
    new THREE.Vector2(r, halfLen * 0.46),
    new THREE.Vector2(r * 0.97, halfLen * 0.61),
    new THREE.Vector2(r * 0.88, halfLen * 0.72),
    new THREE.Vector2(r * 0.73, halfLen * 0.805),
    new THREE.Vector2(r * 0.52, halfLen * 0.885),
    new THREE.Vector2(r * 0.30, halfLen * 0.95),
    new THREE.Vector2(r * 0.11, halfLen * 0.988),
    new THREE.Vector2(0.01, halfLen),
  ];
}

function buildTurbofanEngine(
  scale: number,
  flatChin: boolean,
  chromeMat: THREE.Material,
  cowlMat: THREE.Material,
  darkMetalMat: THREE.Material,
  bladeMat: THREE.Material,
  titaniumMat: THREE.Material
): { group: THREE.Group; fanGroup: THREE.Group } {
  const group = new THREE.Group();

  const cowlPts = [
    new THREE.Vector2(0.84 * scale, -1.65 * scale),
    new THREE.Vector2(1.02 * scale, -0.95 * scale),
    new THREE.Vector2(1.18 * scale, -0.10 * scale),
    new THREE.Vector2(1.20 * scale, 0.75 * scale),
    new THREE.Vector2(1.14 * scale, 1.38 * scale),
    new THREE.Vector2(1.01 * scale, 1.56 * scale),
    new THREE.Vector2(0.94 * scale, 1.48 * scale),
    new THREE.Vector2(0.95 * scale, 0.35 * scale),
    new THREE.Vector2(0.76 * scale, -1.45 * scale),
  ];
  const cowlGeo = new THREE.LatheGeometry(cowlPts, 32);
  cowlGeo.rotateX(-Math.PI / 2);
  const cowlMesh = new THREE.Mesh(cowlGeo, cowlMat);
  cowlMesh.castShadow = true;
  cowlMesh.receiveShadow = true;
  group.add(cowlMesh);

  const lipGeo = new THREE.TorusGeometry(1.055 * scale, 0.085 * scale, 14, 32);
  const lipMesh = new THREE.Mesh(lipGeo, chromeMat);
  lipMesh.position.z = -1.48 * scale;
  group.add(lipMesh);

  const linerGeo = new THREE.CylinderGeometry(
    0.94 * scale,
    0.94 * scale,
    1.1 * scale,
    24,
    1,
    true
  );
  linerGeo.rotateX(Math.PI / 2);
  const linerMesh = new THREE.Mesh(linerGeo, darkMetalMat);
  linerMesh.position.z = -0.95 * scale;
  group.add(linerMesh);

  const nozzleGeo = new THREE.CylinderGeometry(
    0.68 * scale,
    0.84 * scale,
    0.65 * scale,
    24,
    1,
    true
  );
  nozzleGeo.rotateX(Math.PI / 2);
  const nozzleMesh = new THREE.Mesh(nozzleGeo, titaniumMat);
  nozzleMesh.position.z = 1.75 * scale;
  group.add(nozzleMesh);

  const coreGeo = new THREE.ConeGeometry(0.42 * scale, 1.35 * scale, 20);
  coreGeo.rotateX(Math.PI / 2);
  const coreMesh = new THREE.Mesh(coreGeo, darkMetalMat);
  coreMesh.position.z = 2.02 * scale;
  group.add(coreMesh);

  const ductBack = new THREE.Mesh(new THREE.CircleGeometry(0.92 * scale, 24), darkMetalMat);
  ductBack.rotation.y = Math.PI;
  ductBack.position.z = -0.68 * scale;
  group.add(ductBack);

  const fanGroup = new THREE.Group();
  fanGroup.position.z = -1.06 * scale;

  const spinnerGeo = new THREE.ConeGeometry(0.28 * scale, 0.56 * scale, 20);
  spinnerGeo.rotateX(-Math.PI / 2);
  const spinner = new THREE.Mesh(
    spinnerGeo,
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 })
  );
  spinner.position.z = -0.18 * scale;
  fanGroup.add(spinner);

  const tipRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.11 * scale, 0.018 * scale, 8, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  tipRing.position.z = -0.32 * scale;
  fanGroup.add(tipRing);

  const bladeGeo = new THREE.BoxGeometry(0.085 * scale, 0.66 * scale, 0.025 * scale);
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(
      Math.cos(angle) * 0.58 * scale,
      Math.sin(angle) * 0.58 * scale,
      0
    );
    blade.rotation.z = angle + Math.PI / 2;
    blade.rotation.y = 0.48;
    fanGroup.add(blade);
  }

  group.add(fanGroup);

  if (flatChin) {
    // Classic Boeing 737-800 "hamster pouch" flattened lower nacelle contour
    group.scale.set(1.06, 0.90, 1.0);
  }

  return { group, fanGroup };
}

function buildTurbopropEngine(
  cowlMat: THREE.Material,
  darkMetalMat: THREE.Material,
  titaniumMat: THREE.Material,
  chromeMat: THREE.Material,
  accentMat: THREE.Material
): { group: THREE.Group; fanGroup: THREE.Group; blurDisc: THREE.Mesh } {
  const group = new THREE.Group();

  // Sleek PW127M nacelle housing under wing
  const cowl = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.50, 2.75, 10, 18),
    cowlMat
  );
  cowl.rotation.x = Math.PI / 2;
  cowl.scale.set(0.95, 1.05, 1.0);
  cowl.castShadow = true;
  group.add(cowl);

  // Chin oil-cooler air intake
  const chinIntake = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.32, 0.85),
    darkMetalMat
  );
  chinIntake.position.set(0, -0.38, -1.25);
  group.add(chinIntake);

  // Side exhaust stub
  const exhaust = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.55, 12),
    titaniumMat
  );
  exhaust.rotation.x = Math.PI / 2.6;
  exhaust.position.set(0.32, -0.15, 0.45);
  group.add(exhaust);

  // Spinning 6-Blade Hamilton Sundstrand 568F Propeller
  const fanGroup = new THREE.Group();
  fanGroup.position.set(0, 0.04, -1.92);

  const spinnerGeo = new THREE.ConeGeometry(0.30, 0.72, 20);
  spinnerGeo.rotateX(-Math.PI / 2);
  const spinner = new THREE.Mesh(spinnerGeo, chromeMat);
  spinner.position.z = -0.22;
  fanGroup.add(spinner);

  const propBladeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.35,
    metalness: 0.25,
  });

  const bladeGeo = new THREE.BoxGeometry(0.22, 1.92, 0.032);
  const tipGeo = new THREE.BoxGeometry(0.20, 0.14, 0.035);
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const pivot = new THREE.Group();
    pivot.rotation.z = angle;

    const blade = new THREE.Mesh(bladeGeo, propBladeMat);
    blade.position.y = 1.02;
    blade.rotation.y = 0.28;
    blade.castShadow = true;

    const tip = new THREE.Mesh(tipGeo, accentMat);
    tip.position.y = 1.92;
    tip.rotation.y = 0.28;

    pivot.add(blade, tip);
    fanGroup.add(pivot);
  }

  // Translucent prop blur disc visible above ~35% torque
  const blurDisc = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 1.96, 36),
    new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  blurDisc.position.z = 0.02;
  fanGroup.add(blurDisc);

  group.add(fanGroup);
  return { group, fanGroup, blurDisc };
}

function createWingtipGeometry(
  style: AircraftSpec['wingtipStyle'],
  scale: number
): { upShape: THREE.ExtrudeGeometry | null; downShape: THREE.ExtrudeGeometry | null } {
  if (style === 'tapered' || style === 'raked') {
    return { upShape: null, downShape: null };
  }

  const up = new THREE.Shape();
  if (style === 'blended') {
    up.moveTo(0, 0);
    up.lineTo(1.7 * scale, 0);
    up.quadraticCurveTo(2.55 * scale, 1.45 * scale, 2.35 * scale, 2.95 * scale);
    up.lineTo(1.65 * scale, 2.95 * scale);
    up.quadraticCurveTo(1.4 * scale, 1.35 * scale, 0, 0);
  } else if (style === 'scimitar') {
    up.moveTo(0, 0);
    up.lineTo(1.35 * scale, 0);
    up.lineTo(2.05 * scale, 2.15 * scale);
    up.lineTo(1.45 * scale, 2.15 * scale);
  } else {
    up.moveTo(0, 0);
    up.lineTo(1.45 * scale, 0);
    up.lineTo(1.85 * scale, 2.25 * scale);
    up.lineTo(1.15 * scale, 2.25 * scale);
  }
  up.closePath();

  const upGeo = new THREE.ExtrudeGeometry(up, {
    depth: 0.09 * scale,
    bevelEnabled: true,
    bevelThickness: 0.02 * scale,
    bevelSize: 0.02 * scale,
    bevelSegments: 2,
  });
  upGeo.rotateY(Math.PI / 2);

  let downGeo: THREE.ExtrudeGeometry | null = null;
  if (style === 'scimitar') {
    const down = new THREE.Shape();
    down.moveTo(0.2 * scale, 0);
    down.lineTo(1.15 * scale, 0);
    down.lineTo(1.65 * scale, -0.95 * scale);
    down.lineTo(1.18 * scale, -0.95 * scale);
    down.closePath();
    downGeo = new THREE.ExtrudeGeometry(down, {
      depth: 0.06 * scale,
      bevelEnabled: false,
    });
    downGeo.rotateY(Math.PI / 2);
  }

  return { upShape: upGeo, downShape: downGeo };
}

function buildBoeingYoke(
  darkMetalMat: THREE.Material,
  chromeMat: THREE.Material,
  xPos: number
): THREE.Group {
  const column = new THREE.Group();
  column.position.set(xPos, 0.05, -0.18);

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.038, 0.50, 12),
    chromeMat
  );
  post.position.set(0, 0.25, 0);
  post.rotation.x = 0.14;
  column.add(post);

  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 0.50, -0.05);

  const centerHub = new THREE.Mesh(
    new THREE.BoxGeometry(0.13, 0.08, 0.06),
    darkMetalMat
  );
  const crossBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.035, 0.035),
    darkMetalMat
  );
  const leftHorn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 0.17, 10),
    darkMetalMat
  );
  leftHorn.position.set(-0.14, 0.06, 0);
  leftHorn.rotation.z = 0.18;

  const rightHorn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.022, 0.17, 10),
    darkMetalMat
  );
  rightHorn.position.set(0.14, 0.06, 0);
  rightHorn.rotation.z = -0.18;

  wheelGroup.add(centerHub, crossBar, leftHorn, rightHorn);
  column.add(wheelGroup);
  return column;
}

export function createAircraftModel(
  spec: AircraftSpec,
  initialLivery: LiveryDefinition,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  initialQuality: GraphicsQuality = 'medium'
): AircraftModelHandle {
  const root = new THREE.Group();
  let activeLivery = initialLivery;
  let isLow = initialQuality === 'low';

  const displays = new CockpitDisplayRenderer(
    maxAnisotropy,
    isLow ? 256 : 512,
    spec
  );

  let fuselageTex = createAircraftFuselageTexture(
    spec,
    activeLivery,
    maxAnisotropy,
    !isLow
  );
  let tailTex = createTailFinTexture(activeLivery, maxAnisotropy, !isLow);
  const fuselageBumpTex = createFuselageBumpTexture(maxAnisotropy);
  const wingTex = createWingTexture(maxAnisotropy, !isLow);

  const fuselageMat = new THREE.MeshPhysicalMaterial({
    map: fuselageTex,
    bumpMap: fuselageBumpTex,
    bumpScale: 0.015,
    roughness: 0.28,
    metalness: 0.18,
    clearcoat: isLow ? 0 : 0.78,
    clearcoatRoughness: 0.14,
  });

  const tailFinMat = new THREE.MeshPhysicalMaterial({
    map: tailTex,
    roughness: 0.28,
    metalness: 0.20,
    clearcoat: isLow ? 0 : 0.75,
  });

  const accentSolidMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(activeLivery.tailColor),
    roughness: 0.30,
    metalness: 0.22,
    clearcoat: isLow ? 0 : 0.75,
  });

  const accentTrimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(activeLivery.accentColor),
    roughness: 0.32,
    metalness: 0.45,
  });

  const engineCowlMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(activeLivery.engineColor),
    roughness: 0.28,
    metalness: 0.22,
    clearcoat: isLow ? 0 : 0.72,
  });

  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.38,
    metalness: 0.32,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
  });

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.32,
    metalness: 0.85,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.75,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
    metalness: 0.05,
  });

  const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
    color: spec.id === 'a350' ? 0x050a14 : 0x0b1628,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: isLow || isSoftwareGl ? 0 : 1.0,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.56,
    depthWrite: false,
  });

  const exteriorGroup = new THREE.Group();
  root.add(exteriorGroup);

  const halfLen = spec.lengthM / 2;
  const r = spec.fuselageRadiusM;
  const scaleFactor = r / 1.98;

  // 1. Fuselage Shell
  const fuseGeo = new THREE.LatheGeometry(buildFuselageProfile(spec), 44);
  fuseGeo.rotateX(-Math.PI / 2);
  const fuseMesh = new THREE.Mesh(fuseGeo, fuselageMat);
  fuseMesh.castShadow = true;
  fuseMesh.receiveShadow = true;
  exteriorGroup.add(fuseMesh);

  // Wing-body fairing (Belly for low-wing jets, Dorsal shoulder wingbox for ATR 72)
  const fairingGeo = new THREE.CapsuleGeometry(
    r * 0.62,
    spec.lengthM * 0.22,
    10,
    20
  );
  fairingGeo.rotateX(Math.PI / 2);
  fairingGeo.scale(1.24, 0.56, 1.0);
  const fairingMesh = new THREE.Mesh(
    fairingGeo,
    spec.highWing ? fuselageMat : accentSolidMat
  );
  fairingMesh.position.set(0, spec.highWing ? r * 0.82 : -r * 0.72, 0.5 * scaleFactor);
  fairingMesh.castShadow = true;
  exteriorGroup.add(fairingMesh);

  // ATR 72 lower fuselage gear sponson pods
  if (spec.highWing) {
    [-1, 1].forEach((side) => {
      const sponson = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.46, 3.8, 8, 14),
        accentSolidMat
      );
      sponson.rotation.x = Math.PI / 2;
      sponson.scale.set(0.85, 0.75, 1.0);
      sponson.position.set(side * (r * 0.96), -r * 0.52, 0.85);
      sponson.castShadow = true;
      exteriorGroup.add(sponson);
    });
  }

  // Dorsal Satcom / VHF antenna
  const satcomDome = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.16 * scaleFactor, 0.85 * scaleFactor, 6, 12),
    fuselageMat
  );
  satcomDome.rotation.x = Math.PI / 2;
  satcomDome.scale.set(1, 0.55, 1);
  satcomDome.position.set(0, r * 1.02, -halfLen * 0.22);
  exteriorGroup.add(satcomDome);

  // Cockpit Windshield Band & Mullions
  const wsZ = -halfLen * 0.815;
  const wsY = r * 0.34;
  const windshieldBandGeo = new THREE.CylinderGeometry(
    r * 0.60,
    r * 0.78,
    0.58 * scaleFactor,
    24,
    1,
    true,
    Math.PI * 0.62,
    Math.PI * 0.76
  );
  windshieldBandGeo.rotateY(Math.PI);
  const windshieldBand = new THREE.Mesh(windshieldBandGeo, cockpitGlassMat);
  windshieldBand.position.set(0, wsY, wsZ);
  windshieldBand.rotation.x = 0.28;
  exteriorGroup.add(windshieldBand);

  for (const ang of [-0.52, -0.24, 0, 0.24, 0.52]) {
    const mullion = new THREE.Mesh(
      new THREE.BoxGeometry(0.055 * scaleFactor, 0.60 * scaleFactor, 0.06 * scaleFactor),
      darkMetalMat
    );
    mullion.position.set(
      Math.sin(ang) * r * 0.68,
      wsY,
      wsZ - Math.cos(ang) * r * 0.46 + r * 0.39
    );
    mullion.rotation.y = -ang;
    mullion.rotation.x = 0.28;
    exteriorGroup.add(mullion);
  }

  // 2. Main Wings + Winglets + Flap Track Fairings + Animated Control Surfaces
  const wingHalfSpan = (spec.wingspanM - r * 1.78) / 2;
  const wingRootX = r * 0.88;
  const wingRootY = spec.highWing ? r * 0.85 : -r * 0.34;
  const wingRootZ = spec.highWing ? -halfLen * 0.08 : -halfLen * 0.12;

  const rootChord = spec.highWing ? 3.2 : 6.1 * scaleFactor;
  const tipChord = spec.highWing ? 1.55 : spec.wingtipStyle === 'raked' ? 1.15 * scaleFactor : 1.55 * scaleFactor;
  const rootThick = spec.highWing ? 0.38 : 0.72 * scaleFactor;
  const tipThick = spec.highWing ? 0.14 : 0.21 * scaleFactor;
  const sweepZ = spec.highWing ? 0.95 : (spec.wingspanM > 50 ? 11.4 : 6.6);
  const dihedralY = spec.highWing ? 0.22 : (spec.wingspanM > 50 ? 2.55 : 1.48);

  const leftWing = new THREE.Mesh(
    createSweptWingGeometry(
      wingHalfSpan,
      rootChord,
      tipChord,
      rootThick,
      tipThick,
      sweepZ,
      dihedralY,
      true
    ),
    wingMat
  );
  leftWing.position.set(-wingRootX, wingRootY, wingRootZ);
  leftWing.castShadow = true;
  leftWing.receiveShadow = true;
  exteriorGroup.add(leftWing);

  const rightWing = new THREE.Mesh(
    createSweptWingGeometry(
      wingHalfSpan,
      rootChord,
      tipChord,
      rootThick,
      tipThick,
      sweepZ,
      dihedralY,
      false
    ),
    wingMat
  );
  rightWing.position.set(wingRootX, wingRootY, wingRootZ);
  rightWing.castShadow = true;
  rightWing.receiveShadow = true;
  exteriorGroup.add(rightWing);

  // Wingtips (Sharklets / Split Scimitar / Blended / Raked)
  const tipX = wingRootX + wingHalfSpan;
  const tipY = wingRootY + dihedralY;
  const tipZ = wingRootZ + sweepZ;
  const { upShape, downShape } = createWingtipGeometry(spec.wingtipStyle, scaleFactor);

  if (upShape) {
    [-1, 1].forEach((side) => {
      const wt = new THREE.Mesh(upShape, accentSolidMat);
      wt.position.set(side * (tipX - 0.1), tipY - 0.05, tipZ - 0.35 * scaleFactor);
      wt.rotation.z = side * -0.18;
      wt.castShadow = true;
      exteriorGroup.add(wt);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.12 * scaleFactor, 0.35 * scaleFactor, 0.72 * scaleFactor),
        accentTrimMat
      );
      stripe.position.set(
        side * (tipX + 0.24 * scaleFactor),
        tipY + 1.85 * scaleFactor,
        tipZ + 0.95 * scaleFactor
      );
      exteriorGroup.add(stripe);

      if (downShape) {
        const vent = new THREE.Mesh(downShape, accentTrimMat);
        vent.position.set(side * (tipX - 0.05), tipY - 0.04, tipZ - 0.2 * scaleFactor);
        vent.rotation.z = side * 0.14;
        exteriorGroup.add(vent);
      }
    });
  } else if (spec.wingtipStyle === 'raked') {
    [-1, 1].forEach((side) => {
      const rakedTip = new THREE.Mesh(
        createSweptWingGeometry(
          2.8 * scaleFactor,
          tipChord,
          0.52 * scaleFactor,
          tipThick,
          0.08 * scaleFactor,
          2.6 * scaleFactor,
          0.52 * scaleFactor,
          side < 0
        ),
        accentSolidMat
      );
      rakedTip.position.set(side * tipX, tipY, tipZ);
      rakedTip.castShadow = true;
      exteriorGroup.add(rakedTip);
    });
  }

  // Flap Track Fairings
  for (const frac of [0.22, 0.45, 0.68]) {
    const distX = wingRootX + wingHalfSpan * frac;
    for (const side of [-1, 1]) {
      const fairing = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.15 * scaleFactor, 1.75 * scaleFactor, 6, 10),
        wingMat
      );
      fairing.rotation.x = Math.PI / 2;
      fairing.position.set(
        side * distX,
        wingRootY + frac * dihedralY - 0.18 * scaleFactor,
        wingRootZ + frac * sweepZ + rootChord * 0.40
      );
      exteriorGroup.add(fairing);
    }
  }

  // Flaps & Ailerons
  const flapWidth = wingHalfSpan * 0.44;
  const flapZ = wingRootZ + sweepZ * 0.28 + rootChord * 0.62;
  const flapY = wingRootY + dihedralY * 0.28;
  const flapX = wingRootX + wingHalfSpan * 0.28;
  const flapGeo = createControlSurfaceGeometry(
    flapWidth,
    1.1 * scaleFactor,
    0.15 * scaleFactor
  );

  const leftFlapGroup = new THREE.Group();
  leftFlapGroup.position.set(-flapX, flapY, flapZ);
  const leftFlapMesh = new THREE.Mesh(flapGeo, wingMat);
  leftFlapMesh.rotation.y = spec.highWing ? -0.08 : -0.28;
  leftFlapGroup.add(leftFlapMesh);
  exteriorGroup.add(leftFlapGroup);

  const rightFlapGroup = new THREE.Group();
  rightFlapGroup.position.set(flapX, flapY, flapZ);
  const rightFlapMesh = new THREE.Mesh(flapGeo, wingMat);
  rightFlapMesh.rotation.y = spec.highWing ? 0.08 : 0.28;
  rightFlapGroup.add(rightFlapMesh);
  exteriorGroup.add(rightFlapGroup);

  const ailWidth = wingHalfSpan * 0.24;
  const ailX = wingRootX + wingHalfSpan * 0.78;
  const ailY = wingRootY + dihedralY * 0.78;
  const ailZ = wingRootZ + sweepZ * 0.78 + tipChord * 0.9;
  const ailGeo = createControlSurfaceGeometry(
    ailWidth,
    0.68 * scaleFactor,
    0.11 * scaleFactor
  );

  const leftAileronGroup = new THREE.Group();
  leftAileronGroup.position.set(-ailX, ailY, ailZ);
  const leftAilMesh = new THREE.Mesh(ailGeo, wingMat);
  leftAilMesh.rotation.y = spec.highWing ? -0.06 : -0.34;
  leftAileronGroup.add(leftAilMesh);
  exteriorGroup.add(leftAileronGroup);

  const rightAileronGroup = new THREE.Group();
  rightAileronGroup.position.set(ailX, ailY, ailZ);
  const rightAilMesh = new THREE.Mesh(ailGeo, wingMat);
  rightAilMesh.rotation.y = spec.highWing ? 0.06 : 0.34;
  rightAileronGroup.add(rightAilMesh);
  exteriorGroup.add(rightAileronGroup);

  // 3. Engines & Nacelles (Twin Turbofans OR ATR 72 6-Blade Turboprops)
  const fanGroups: THREE.Group[] = [];
  const blurDiscs: THREE.Mesh[] = [];
  const engDistX = spec.highWing
    ? wingRootX + wingHalfSpan * 0.31
    : wingRootX + wingHalfSpan * 0.27;
  const engY = spec.highWing ? wingRootY - 0.22 : wingRootY - 0.85 * scaleFactor;
  const engZ = spec.highWing ? wingRootZ - 1.15 : wingRootZ - 1.2 * scaleFactor;

  if (spec.engineType === 'turboprop') {
    [-1, 1].forEach((side) => {
      const tp = buildTurbopropEngine(
        engineCowlMat,
        darkMetalMat,
        titaniumMat,
        chromeMat,
        accentTrimMat
      );
      tp.group.position.set(side * engDistX, engY, engZ);
      exteriorGroup.add(tp.group);
      fanGroups.push(tp.fanGroup);
      blurDiscs.push(tp.blurDisc);
    });
  } else {
    const engScale =
      spec.id === 'b777'
        ? 1.56
        : spec.id === 'a350'
          ? 1.42
          : spec.id === 'b737'
            ? 0.98
            : 1.0;
    const flatChin = spec.id === 'b737';

    [-1, 1].forEach((side) => {
      const tf = buildTurbofanEngine(
        engScale,
        flatChin,
        chromeMat,
        engineCowlMat,
        darkMetalMat,
        chromeMat,
        titaniumMat
      );
      tf.group.position.set(side * engDistX, engY, engZ);
      exteriorGroup.add(tf.group);
      fanGroups.push(tf.fanGroup);

      const pylon = new THREE.Mesh(
        new THREE.BoxGeometry(0.42 * engScale, 1.1 * engScale, 2.9 * engScale),
        wingMat
      );
      pylon.position.set(
        side * engDistX,
        engY + 0.72 * engScale,
        engZ + 0.85 * engScale
      );
      pylon.rotation.x = 0.18;
      exteriorGroup.add(pylon);
    });
  }

  // 4. Empennage (Vertical Fin + UV-Mapped Tail Artwork + T-Tail or Conventional H-Stab)
  const vFinH = 6.2 * scaleFactor;
  const vFinBase = 5.2 * scaleFactor;
  const vFinTop = 2.4 * scaleFactor;
  const vFinSweep = 1.9 * scaleFactor;
  const vFinShape = new THREE.Shape();
  vFinShape.moveTo(0, 0);
  vFinShape.lineTo(vFinBase, 0);
  vFinShape.lineTo(vFinSweep + vFinTop + 2.4 * scaleFactor, vFinH);
  vFinShape.lineTo(vFinSweep + 2.4 * scaleFactor, vFinH);
  vFinShape.closePath();

  const vFinGeo = new THREE.ExtrudeGeometry(vFinShape, {
    depth: 0.34 * scaleFactor,
    bevelEnabled: true,
    bevelThickness: 0.07 * scaleFactor,
    bevelSize: 0.05 * scaleFactor,
    bevelSegments: 2,
  });
  // Normalize UVs cleanly onto 0..1 for the tail logo texture
  const vPos = vFinGeo.attributes.position;
  const vUv = vFinGeo.attributes.uv;
  if (vPos && vUv) {
    for (let i = 0; i < vPos.count; i++) {
      const px = vPos.getX(i);
      const py = vPos.getY(i);
      vUv.setXY(
        i,
        THREE.MathUtils.clamp(px / (vFinBase + vFinSweep), 0, 1),
        THREE.MathUtils.clamp(py / vFinH, 0, 1)
      );
    }
    vUv.needsUpdate = true;
  }
  vFinGeo.rotateY(-Math.PI / 2);

  const vFinMesh = new THREE.Mesh(vFinGeo, tailFinMat);
  vFinMesh.position.set(
    0.17 * scaleFactor,
    r * 0.68,
    halfLen * 0.61
  );
  vFinMesh.castShadow = true;
  exteriorGroup.add(vFinMesh);

  const rudderGroup = new THREE.Group();
  rudderGroup.position.set(0, r * 0.68 + vFinH * 0.46, halfLen * 0.89);
  const rudderMesh = new THREE.Mesh(
    createControlSurfaceGeometry(vFinH * 0.72, 1.25 * scaleFactor, 0.24 * scaleFactor),
    accentSolidMat
  );
  rudderMesh.rotation.z = Math.PI / 2;
  rudderMesh.rotation.x = -0.26;
  rudderGroup.add(rudderMesh);
  exteriorGroup.add(rudderGroup);

  // Horizontal Stabilizers (atop vertical fin on ATR 72 T-tail, or lower fuselage on jets)
  const hStabSpan = 6.0 * scaleFactor;
  const hStabY = spec.tTail ? r * 0.68 + vFinH - 0.15 : r * 0.34;
  const hStabZ = spec.tTail ? halfLen * 0.83 : halfLen * 0.76;
  const hStabRootX = spec.tTail ? 0.12 : r * 0.30;

  const hStabLeft = new THREE.Mesh(
    createSweptWingGeometry(
      hStabSpan,
      3.0 * scaleFactor,
      1.1 * scaleFactor,
      0.26 * scaleFactor,
      0.10 * scaleFactor,
      2.65 * scaleFactor,
      spec.tTail ? 0.0 : 0.42 * scaleFactor,
      true
    ),
    wingMat
  );
  hStabLeft.position.set(-hStabRootX, hStabY, hStabZ);
  hStabLeft.castShadow = true;
  exteriorGroup.add(hStabLeft);

  const hStabRight = new THREE.Mesh(
    createSweptWingGeometry(
      hStabSpan,
      3.0 * scaleFactor,
      1.1 * scaleFactor,
      0.26 * scaleFactor,
      0.10 * scaleFactor,
      2.65 * scaleFactor,
      spec.tTail ? 0.0 : 0.42 * scaleFactor,
      false
    ),
    wingMat
  );
  hStabRight.position.set(hStabRootX, hStabY, hStabZ);
  hStabRight.castShadow = true;
  exteriorGroup.add(hStabRight);

  const elevSurfGeo = createControlSurfaceGeometry(
    hStabSpan * 0.74,
    0.70 * scaleFactor,
    0.10 * scaleFactor
  );
  const elevatorGroup = new THREE.Group();
  elevatorGroup.position.set(0, hStabY + 0.18 * scaleFactor, hStabZ + 2.4 * scaleFactor);
  const elevL = new THREE.Mesh(elevSurfGeo, wingMat);
  elevL.position.set(-hStabSpan * 0.52, 0.1 * scaleFactor, 0);
  elevL.rotation.y = -0.34;
  const elevR = new THREE.Mesh(elevSurfGeo, wingMat);
  elevR.position.set(hStabSpan * 0.52, 0.1 * scaleFactor, 0);
  elevR.rotation.y = 0.34;
  elevatorGroup.add(elevL, elevR);
  exteriorGroup.add(elevatorGroup);

  // 5. Retractable Landing Gear (sized to spec.gearHeightM & bogie wheel configuration)
  const noseGearGroup = new THREE.Group();
  const noseAttachY = -r * 0.68;
  const noseStrutLen = Math.max(0.85, spec.gearHeightM - r * 0.68 - 0.34 * scaleFactor);
  noseGearGroup.position.set(0, noseAttachY, -halfLen * 0.72);
  const noseSteerGroup = new THREE.Group();
  noseGearGroup.add(noseSteerGroup);

  const noseStrut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11 * scaleFactor, 0.095 * scaleFactor, noseStrutLen, 14),
    chromeMat
  );
  noseStrut.position.y = -noseStrutLen * 0.5;
  noseSteerGroup.add(noseStrut);

  const noseAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06 * scaleFactor, 0.06 * scaleFactor, 0.7 * scaleFactor, 10),
    darkMetalMat
  );
  noseAxle.rotation.z = Math.PI / 2;
  noseAxle.position.y = -noseStrutLen;
  noseSteerGroup.add(noseAxle);

  const taxiLightPod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10 * scaleFactor, 0.10 * scaleFactor, 0.12 * scaleFactor, 12),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
  );
  taxiLightPod.rotation.x = Math.PI / 2;
  taxiLightPod.position.set(0, -noseStrutLen * 0.52, -0.15 * scaleFactor);
  noseSteerGroup.add(taxiLightPod);

  const noseTireRadius = 0.36 * scaleFactor;
  [-0.25 * scaleFactor, 0.25 * scaleFactor].forEach((tx) => {
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(noseTireRadius, noseTireRadius, 0.18 * scaleFactor, 18),
      rubberMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.position.set(tx, -noseStrutLen, 0);
    tire.castShadow = true;
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(
        noseTireRadius * 0.5,
        noseTireRadius * 0.5,
        0.2 * scaleFactor,
        12
      ),
      chromeMat
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(tx, -noseStrutLen, 0);
    noseSteerGroup.add(tire, hub);
  });
  exteriorGroup.add(noseGearGroup);

  const buildMainGear = (xSign: number): THREE.Group => {
    const gear = new THREE.Group();
    const attachX = spec.highWing ? xSign * (r * 1.15) : xSign * (r * 1.92);
    const attachY = spec.highWing ? -r * 0.62 : -r * 0.64;
    const mainTireRadius = 0.54 * scaleFactor;
    const legLen = Math.max(0.85, spec.gearHeightM - Math.abs(attachY) - mainTireRadius);

    gear.position.set(attachX, attachY, halfLen * 0.06);

    const upperLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16 * scaleFactor, 0.14 * scaleFactor, legLen, 14),
      chromeMat
    );
    upperLeg.position.y = -legLen * 0.5;
    gear.add(upperLeg);

    const sideBrace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06 * scaleFactor, 0.06 * scaleFactor, legLen * 0.88, 8),
      darkMetalMat
    );
    sideBrace.position.set(-xSign * 0.42 * scaleFactor, -legLen * 0.36, 0);
    sideBrace.rotation.z = xSign * 0.62;
    gear.add(sideBrace);

    // Bogie axles (2-wheel, 4-wheel, or B777 6-wheel 3-axle)
    const axleZOffsets =
      spec.mainGearWheelsPerBogie === 6
        ? [-1.1 * scaleFactor, 0, 1.1 * scaleFactor]
        : spec.mainGearWheelsPerBogie === 4
          ? [-0.62 * scaleFactor, 0.62 * scaleFactor]
          : [0];

    if (axleZOffsets.length > 1) {
      const bogieBeam = new THREE.Mesh(
        new THREE.BoxGeometry(0.22 * scaleFactor, 0.18 * scaleFactor, 2.4 * scaleFactor),
        darkMetalMat
      );
      bogieBeam.position.y = -legLen;
      gear.add(bogieBeam);
    }

    for (const az of axleZOffsets) {
      const bogieAxle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.085 * scaleFactor, 0.085 * scaleFactor, 1.0 * scaleFactor, 10),
        darkMetalMat
      );
      bogieAxle.rotation.z = Math.PI / 2;
      bogieAxle.position.set(0, -legLen, az);
      gear.add(bogieAxle);

      [-0.38 * scaleFactor, 0.38 * scaleFactor].forEach((tx) => {
        const tire = new THREE.Mesh(
          new THREE.CylinderGeometry(mainTireRadius, mainTireRadius, 0.27 * scaleFactor, 20),
          rubberMat
        );
        tire.rotation.z = Math.PI / 2;
        tire.position.set(tx, -legLen, az);
        tire.castShadow = true;
        const hub = new THREE.Mesh(
          new THREE.CylinderGeometry(
            mainTireRadius * 0.5,
            mainTireRadius * 0.5,
            0.29 * scaleFactor,
            12
          ),
          chromeMat
        );
        hub.rotation.z = Math.PI / 2;
        hub.position.set(tx, -legLen, az);
        gear.add(tire, hub);
      });
    }

    exteriorGroup.add(gear);
    return gear;
  };
  const leftMainGear = buildMainGear(-1);
  const rightMainGear = buildMainGear(1);

  // 6. Navigation, Strobe & Beacon Lights
  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.18 * scaleFactor, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  portLight.position.set(-tipX, tipY + 0.08, tipZ + 0.2);

  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.18 * scaleFactor, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  stbdLight.position.set(tipX, tipY + 0.08, tipZ + 0.2);

  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const strobeL = new THREE.Mesh(
    new THREE.SphereGeometry(0.22 * scaleFactor, 8, 8),
    strobeMat
  );
  strobeL.position.set(-tipX - 0.05, tipY + 0.12, tipZ + 0.48);
  const strobeR = new THREE.Mesh(
    new THREE.SphereGeometry(0.22 * scaleFactor, 8, 8),
    strobeMat
  );
  strobeR.position.set(tipX + 0.05, tipY + 0.12, tipZ + 0.48);

  const beaconTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.17 * scaleFactor, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beaconTop.position.set(0, r * 1.03, -halfLen * 0.12);
  const beaconBelly = new THREE.Mesh(
    new THREE.SphereGeometry(0.15 * scaleFactor, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beaconBelly.position.set(0, -r * 0.99, halfLen * 0.08);

  exteriorGroup.add(portLight, stbdLight, strobeL, strobeR, beaconTop, beaconBelly);

  // 7. Aircraft-Family-Specific 3D Interior Pilot Cockpit
  const cockpitInterior = new THREE.Group();
  const cOrigin = spec.cameras.cockpitPos;
  // Center cockpit geometry symmetrically around nose center X=0 aligned with camera Z/Y
  cockpitInterior.position.set(0, cOrigin[1] - 0.94, cOrigin[2] + 0.13);
  cockpitInterior.visible = false;
  root.add(cockpitInterior);

  const isBoeing =
    spec.cockpitFamily === 'boeing' || spec.cockpitFamily === 'boeing-wide';
  const isWideDeck =
    spec.cockpitFamily === 'airbus-wide' || spec.cockpitFamily === 'boeing-wide';
  const isAtr = spec.cockpitFamily === 'atr';

  const panelSlateMat = new THREE.MeshStandardMaterial({
    color: isBoeing ? 0x453d36 : isAtr ? 0x263244 : 0x334155,
    roughness: 0.72,
    metalness: 0.2,
  });
  const glareshieldMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
    metalness: 0.1,
  });

  const deckWidth = isWideDeck ? 2.65 : isAtr ? 1.85 : 2.15;

  const cockpitFloor = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth + 0.25, 0.1, 2.4),
    glareshieldMat
  );
  cockpitFloor.position.set(0, 0.0, 0.2);
  cockpitInterior.add(cockpitFloor);

  const mainDash = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth, 0.54, 0.56),
    panelSlateMat
  );
  mainDash.position.set(0, 0.52, -0.58);
  mainDash.rotation.x = -0.22;
  cockpitInterior.add(mainDash);

  const glareshield = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth + 0.05, 0.12, 0.48),
    glareshieldMat
  );
  glareshield.position.set(0, 0.79, -0.56);
  cockpitInterior.add(glareshield);

  // Windshield framing posts + overhead panel
  const halfDeck = deckWidth * 0.43;
  const centerPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 0.75, 0.08),
    glareshieldMat
  );
  centerPost.position.set(0, 1.08, -0.78);
  centerPost.rotation.x = 0.52;
  const leftPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.75, 0.08),
    glareshieldMat
  );
  leftPost.position.set(-halfDeck, 1.05, -0.54);
  leftPost.rotation.x = 0.42;
  leftPost.rotation.z = -0.2;
  const rightPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.75, 0.08),
    glareshieldMat
  );
  rightPost.position.set(halfDeck, 1.05, -0.54);
  rightPost.rotation.x = 0.42;
  rightPost.rotation.z = 0.2;
  const overheadBrow = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth * 0.95, 0.16, 0.65),
    isAtr ? panelSlateMat : glareshieldMat
  );
  overheadBrow.position.set(0, isAtr ? 1.32 : 1.38, -0.28);
  cockpitInterior.add(centerPost, leftPost, rightPost, overheadBrow);

  // Avionics Display Screens
  const pfdMat = new THREE.MeshBasicMaterial({ map: displays.pfdTexture });
  const ndMat = new THREE.MeshBasicMaterial({ map: displays.ndTexture });

  const screenXOffsets = isWideDeck
    ? [-0.88, -0.50, -0.14, 0.18, 0.52, 0.88]
    : isAtr
      ? [-0.56, -0.24, 0.06, 0.36, 0.64]
      : [-0.66, -0.30, 0.04, 0.58];

  screenXOffsets.forEach((sx, idx) => {
    const isPfdSlot = idx === 0 || idx === screenXOffsets.length - 1;
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(isAtr ? 0.25 : 0.31, isAtr ? 0.25 : 0.31),
      isPfdSlot ? pfdMat : ndMat
    );
    scr.position.set(sx, 0.56, -0.29);
    scr.rotation.x = -0.22;
    cockpitInterior.add(scr);
  });

  // Pedestal & Thrust / Power Levers
  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(isAtr ? 0.48 : 0.54, 0.38, 1.1),
    panelSlateMat
  );
  pedestal.position.set(0, 0.22, -0.02);
  cockpitInterior.add(pedestal);

  const throttleLeverGroup = new THREE.Group();
  throttleLeverGroup.position.set(0, 0.42, -0.15);
  [-0.06, 0.06].forEach((lx) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), chromeMat);
    arm.position.set(lx, 0.08, 0);
    const grip = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.04, 0.07),
      isAtr ? accentTrimMat : glareshieldMat
    );
    grip.position.set(lx, 0.17, 0);
    throttleLeverGroup.add(arm, grip);
  });
  cockpitInterior.add(throttleLeverGroup);

  // Flight Controls: Airbus Sidestick vs Boeing/ATR Dual Control Yokes
  let sidestickPivot: THREE.Group | null = null;
  const yokeGroups: THREE.Group[] = [];

  if (!isBoeing && !isAtr) {
    const sidestickBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.6),
      panelSlateMat
    );
    sidestickBase.position.set(-halfDeck * 0.95, 0.2, 0.05);
    cockpitInterior.add(sidestickBase);

    sidestickPivot = new THREE.Group();
    sidestickPivot.position.set(-halfDeck * 0.95, 0.38, -0.05);
    const stickShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.032, 0.22, 10),
      glareshieldMat
    );
    stickShaft.position.y = 0.11;
    const stickGrip = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 10, 10),
      glareshieldMat
    );
    stickGrip.position.y = 0.22;
    sidestickPivot.add(stickShaft, stickGrip);
    cockpitInterior.add(sidestickPivot);
  } else {
    const captX = isAtr ? -0.38 : -0.52;
    const foX = isAtr ? 0.38 : 0.52;
    const captYoke = buildBoeingYoke(glareshieldMat, chromeMat, captX);
    const foYoke = buildBoeingYoke(glareshieldMat, chromeMat, foX);
    cockpitInterior.add(captYoke, foYoke);
    yokeGroups.push(captYoke, foYoke);
  }

  // Camera Anchors (aircraft-specific positions from spec.cameras)
  const cockpitCameraAnchor = new THREE.Object3D();
  cockpitCameraAnchor.position.set(cOrigin[0], cOrigin[1], cOrigin[2]);
  root.add(cockpitCameraAnchor);

  const wingCameraAnchor = new THREE.Object3D();
  wingCameraAnchor.position.set(
    spec.cameras.wingPos[0],
    spec.cameras.wingPos[1],
    spec.cameras.wingPos[2]
  );
  root.add(wingCameraAnchor);

  let beaconTimer = 0;
  let lastDisplayUpdate = 0;
  let displayInterval = isLow ? 0.1 : 0.045;

  const applyLivery = (nextLivery: LiveryDefinition) => {
    activeLivery = nextLivery;
    const oldFuseTex = fuselageTex;
    const oldTailTex = tailTex;

    fuselageTex = createAircraftFuselageTexture(
      spec,
      nextLivery,
      maxAnisotropy,
      !isLow
    );
    tailTex = createTailFinTexture(nextLivery, maxAnisotropy, !isLow);

    fuselageMat.map = fuselageTex;
    fuselageMat.needsUpdate = true;

    tailFinMat.map = tailTex;
    tailFinMat.needsUpdate = true;

    accentSolidMat.color.set(nextLivery.tailColor);
    accentTrimMat.color.set(nextLivery.accentColor);
    engineCowlMat.color.set(nextLivery.engineColor);

    oldFuseTex.dispose();
    oldTailTex.dispose();
  };

  const setQuality = (quality: GraphicsQuality) => {
    isLow = quality === 'low';
    const cc = isLow ? 0 : 0.75;
    fuselageMat.clearcoat = cc;
    tailFinMat.clearcoat = cc;
    accentSolidMat.clearcoat = cc;
    engineCowlMat.clearcoat = cc;
    fuselageMat.needsUpdate = true;
    tailFinMat.needsUpdate = true;
    accentSolidMat.needsUpdate = true;
    engineCowlMat.needsUpdate = true;
    displayInterval = isLow ? 0.1 : 0.045;
  };

  const update = (dt: number, telemetry: FlightTelemetry, controls: FlightControlsInput) => {
    const rpmRadPerSec = telemetry.crashed
      ? 0
      : (telemetry.n1Percent / 100) * (spec.engineType === 'turboprop' ? 38 : 52) + 4;
    for (let i = 0; i < fanGroups.length; i++) {
      fanGroups[i].rotation.z += rpmRadPerSec * dt;
    }
    for (let i = 0; i < blurDiscs.length; i++) {
      const blurMat = blurDiscs[i].material as THREE.MeshBasicMaterial;
      blurMat.opacity = telemetry.crashed
        ? 0
        : THREE.MathUtils.clamp((telemetry.n1Percent - 20) / 160, 0.04, 0.36);
    }

    const flapAngleRad = THREE.MathUtils.degToRad(telemetry.flapsAngleDeg);
    leftFlapGroup.rotation.x = -flapAngleRad * 0.65;
    leftFlapGroup.position.z = flapZ + (telemetry.flapsAngleDeg / 40) * 0.42 * scaleFactor;
    rightFlapGroup.rotation.x = -flapAngleRad * 0.65;
    rightFlapGroup.position.z = flapZ + (telemetry.flapsAngleDeg / 40) * 0.42 * scaleFactor;

    leftAileronGroup.rotation.x = controls.roll * 0.42;
    rightAileronGroup.rotation.x = -controls.roll * 0.42;
    elevatorGroup.rotation.x = -controls.pitch * 0.36;
    rudderGroup.rotation.y = -controls.yaw * 0.38;

    const g = telemetry.gearPosition;
    noseGearGroup.rotation.x = (1 - g) * -1.48;
    noseGearGroup.visible = g > 0.04;
    noseSteerGroup.rotation.y = telemetry.onGround ? -controls.yaw * 0.45 : 0;

    leftMainGear.rotation.z = (1 - g) * 1.45;
    leftMainGear.visible = g > 0.04;
    rightMainGear.rotation.z = (1 - g) * -1.45;
    rightMainGear.visible = g > 0.04;

    if (sidestickPivot) {
      sidestickPivot.rotation.x = controls.pitch * 0.32;
      sidestickPivot.rotation.z = -controls.roll * 0.35;
    }
    for (let i = 0; i < yokeGroups.length; i++) {
      yokeGroups[i].rotation.x = controls.pitch * 0.22;
      const wheel = yokeGroups[i].children[1];
      if (wheel) wheel.rotation.z = -controls.roll * 0.65;
    }
    throttleLeverGroup.rotation.x = -controls.throttle * 0.85 + 0.35;

    beaconTimer += dt;
    const beaconOn = !telemetry.crashed && Math.sin(beaconTimer * 4.5) > 0.72;
    beaconTop.visible = beaconOn;
    beaconBelly.visible = beaconOn;

    const strobePhase = beaconTimer % 1.4;
    const strobeOn =
      !telemetry.crashed &&
      ((strobePhase > 0.0 && strobePhase < 0.06) ||
        (strobePhase > 0.14 && strobePhase < 0.2));
    strobeL.visible = strobeOn;
    strobeR.visible = strobeOn;

    lastDisplayUpdate += dt;
    if (cockpitInterior.visible && lastDisplayUpdate >= displayInterval) {
      lastDisplayUpdate = 0;
      displays.update(telemetry);
    }
  };

  const dispose = () => {
    displays.dispose();
    fuselageTex.dispose();
    tailTex.dispose();
    fuselageBumpTex.dispose();
    wingTex.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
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
    spec,
    get livery() {
      return activeLivery;
    },
    root,
    cockpitCameraAnchor,
    wingCameraAnchor,
    cockpitInterior,
    displays,
    applyLivery,
    update,
    setQuality,
    dispose,
  };
}

export function createAirbusA320(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  initialQuality: GraphicsQuality = 'medium'
): AircraftModelHandle {
  return createAircraftModel(
    AIRCRAFT_CATALOG.a320,
    LIVERY_CATALOG[0],
    maxAnisotropy,
    isSoftwareGl,
    initialQuality
  );
}
