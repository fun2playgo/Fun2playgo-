import * as THREE from 'three';
import {
  CockpitDisplayRenderer,
  createA320FuselageTexture,
  createFuselageBumpTexture,
  createWingTexture,
} from './proceduralTextures';
import { FlightControlsInput, FlightTelemetry, GraphicsQuality } from './types';

export interface A320ModelHandle {
  root: THREE.Group;
  cockpitCameraAnchor: THREE.Object3D;
  wingCameraAnchor: THREE.Object3D;
  cockpitInterior: THREE.Group;
  displays: CockpitDisplayRenderer;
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
  // Smooth 20-point supercritical airfoil profile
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

function createControlSurfaceGeometry(width: number, chord: number, thick: number): THREE.BufferGeometry {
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

function buildTurbofanEngine(
  chromeMat: THREE.Material,
  cowlMat: THREE.Material,
  darkMetalMat: THREE.Material,
  bladeMat: THREE.Material,
  titaniumMat: THREE.Material
): { group: THREE.Group; fanGroup: THREE.Group } {
  const group = new THREE.Group();

  const cowlPts = [
    new THREE.Vector2(0.84, -1.65),
    new THREE.Vector2(1.02, -0.95),
    new THREE.Vector2(1.18, -0.10),
    new THREE.Vector2(1.20, 0.75),
    new THREE.Vector2(1.14, 1.38),
    new THREE.Vector2(1.01, 1.56),
    new THREE.Vector2(0.94, 1.48),
    new THREE.Vector2(0.95, 0.35),
    new THREE.Vector2(0.76, -1.45),
  ];
  const cowlGeo = new THREE.LatheGeometry(cowlPts, 32);
  cowlGeo.rotateX(-Math.PI / 2);
  const cowlMesh = new THREE.Mesh(cowlGeo, cowlMat);
  cowlMesh.castShadow = true;
  cowlMesh.receiveShadow = true;
  group.add(cowlMesh);

  // Polished metallic intake lip
  const lipGeo = new THREE.TorusGeometry(1.055, 0.085, 14, 32);
  const lipMesh = new THREE.Mesh(lipGeo, chromeMat);
  lipMesh.position.z = -1.48;
  group.add(lipMesh);

  // Inner acoustic throat barrel
  const linerGeo = new THREE.CylinderGeometry(0.94, 0.94, 1.1, 24, 1, true);
  linerGeo.rotateX(Math.PI / 2);
  const linerMesh = new THREE.Mesh(linerGeo, darkMetalMat);
  linerMesh.position.z = -0.95;
  group.add(linerMesh);

  // Titanium bypass exhaust nozzle & core cone
  const nozzleGeo = new THREE.CylinderGeometry(0.68, 0.84, 0.65, 24, 1, true);
  nozzleGeo.rotateX(Math.PI / 2);
  const nozzleMesh = new THREE.Mesh(nozzleGeo, titaniumMat);
  nozzleMesh.position.z = 1.75;
  group.add(nozzleMesh);

  const coreGeo = new THREE.ConeGeometry(0.42, 1.35, 20);
  coreGeo.rotateX(Math.PI / 2);
  const coreMesh = new THREE.Mesh(coreGeo, darkMetalMat);
  coreMesh.position.z = 2.02;
  group.add(coreMesh);

  // Inner dark fan duct backing
  const ductBack = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), darkMetalMat);
  ductBack.rotation.y = Math.PI;
  ductBack.position.z = -0.68;
  group.add(ductBack);

  // Spinning Fan Assembly
  const fanGroup = new THREE.Group();
  fanGroup.position.z = -1.06;

  const spinnerGeo = new THREE.ConeGeometry(0.28, 0.56, 20);
  spinnerGeo.rotateX(-Math.PI / 2);
  const spinner = new THREE.Mesh(
    spinnerGeo,
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 })
  );
  spinner.position.z = -0.18;
  fanGroup.add(spinner);

  const tipRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.018, 8, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  tipRing.position.z = -0.32;
  fanGroup.add(tipRing);

  const bladeGeo = new THREE.BoxGeometry(0.085, 0.66, 0.025);
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.set(Math.cos(angle) * 0.58, Math.sin(angle) * 0.58, 0);
    blade.rotation.z = angle + Math.PI / 2;
    blade.rotation.y = 0.48;
    fanGroup.add(blade);
  }

  group.add(fanGroup);
  return { group, fanGroup };
}

export function createAirbusA320(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
  initialQuality: GraphicsQuality = 'medium'
): A320ModelHandle {
  const root = new THREE.Group();
  const isLow = initialQuality === 'low';
  const displays = new CockpitDisplayRenderer(maxAnisotropy, isLow ? 256 : 512);

  const fuselageTex = createA320FuselageTexture(maxAnisotropy, !isLow);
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

  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTex,
    roughness: 0.38,
    metalness: 0.32,
  });

  const navyLiveryMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1f3d,
    roughness: 0.30,
    metalness: 0.22,
    clearcoat: isLow ? 0 : 0.75,
  });

  const accentGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.32,
    metalness: 0.50,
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
    color: 0x0b1628,
    roughness: 0.06,
    metalness: 0.15,
    clearcoat: isLow || isSoftwareGl ? 0 : 1.0,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 0.56,
    depthWrite: false,
  });

  const exteriorGroup = new THREE.Group();
  root.add(exteriorGroup);

  // 1. Fuselage (37.57m long)
  const fuseProfile = [
    new THREE.Vector2(0.01, -18.8),
    new THREE.Vector2(0.28, -18.2),
    new THREE.Vector2(0.62, -16.8),
    new THREE.Vector2(1.18, -14.0),
    new THREE.Vector2(1.66, -10.8),
    new THREE.Vector2(1.94, -7.8),
    new THREE.Vector2(1.98, -4.5),
    new THREE.Vector2(1.98, 8.8),
    new THREE.Vector2(1.93, 11.4),
    new THREE.Vector2(1.76, 13.4),
    new THREE.Vector2(1.46, 15.0),
    new THREE.Vector2(1.06, 16.5),
    new THREE.Vector2(0.62, 17.75),
    new THREE.Vector2(0.24, 18.45),
    new THREE.Vector2(0.01, 18.75),
  ];
  const fuseGeo = new THREE.LatheGeometry(fuseProfile, 44);
  fuseGeo.rotateX(-Math.PI / 2);
  const fuseMesh = new THREE.Mesh(fuseGeo, fuselageMat);
  fuseMesh.castShadow = true;
  fuseMesh.receiveShadow = true;
  exteriorGroup.add(fuseMesh);

  // Blended wing-body belly fairing
  const fairingGeo = new THREE.CapsuleGeometry(1.22, 8.2, 10, 20);
  fairingGeo.rotateX(Math.PI / 2);
  fairingGeo.scale(1.24, 0.56, 1.0);
  const fairingMesh = new THREE.Mesh(fairingGeo, navyLiveryMat);
  fairingMesh.position.set(0, -1.42, 0.5);
  fairingMesh.castShadow = true;
  exteriorGroup.add(fairingMesh);

  // Dorsal VHF / Satcom antennas
  const satcomDome = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.18, 0.9, 6, 12),
    fuselageMat
  );
  satcomDome.rotation.x = Math.PI / 2;
  satcomDome.scale.set(1, 0.55, 1);
  satcomDome.position.set(0, 2.02, -4.2);
  exteriorGroup.add(satcomDome);

  // Flush Wrap-Around Cockpit Windshield Glazing (curved visor band matched to nose taper)
  const windshieldBandGeo = new THREE.CylinderGeometry(
    1.18,
    1.54,
    0.58,
    24,
    1,
    true,
    Math.PI * 0.62,
    Math.PI * 0.76
  );
  windshieldBandGeo.rotateY(Math.PI);
  const windshieldBand = new THREE.Mesh(windshieldBandGeo, cockpitGlassMat);
  windshieldBand.position.set(0, 0.68, -15.32);
  windshieldBand.rotation.x = 0.28;
  exteriorGroup.add(windshieldBand);

  // Windshield center & side frame mullions
  for (const ang of [-0.52, -0.24, 0, 0.24, 0.52]) {
    const mullion = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.60, 0.06),
      darkMetalMat
    );
    mullion.position.set(
      Math.sin(ang) * 1.35,
      0.68,
      -15.32 - Math.cos(ang) * 0.92 + 0.78
    );
    mullion.rotation.y = -ang;
    mullion.rotation.x = 0.28;
    exteriorGroup.add(mullion);
  }

  // 2. Supercritical Swept Main Wings + Sharklets + Flush Control Surfaces
  const wingRootY = -0.68;
  const wingRootZ = -2.35;

  const leftWing = new THREE.Mesh(
    createSweptWingGeometry(16.2, 6.2, 1.55, 0.72, 0.22, 6.6, 1.48, true),
    wingMat
  );
  leftWing.position.set(-1.75, wingRootY, wingRootZ);
  leftWing.castShadow = true;
  leftWing.receiveShadow = true;
  exteriorGroup.add(leftWing);

  const rightWing = new THREE.Mesh(
    createSweptWingGeometry(16.2, 6.2, 1.55, 0.72, 0.22, 6.6, 1.48, false),
    wingMat
  );
  rightWing.position.set(1.75, wingRootY, wingRootZ);
  rightWing.castShadow = true;
  rightWing.receiveShadow = true;
  exteriorGroup.add(rightWing);

  // Sharklets
  const sharkletShape = new THREE.Shape();
  sharkletShape.moveTo(0, 0);
  sharkletShape.lineTo(1.5, 0);
  sharkletShape.lineTo(1.85, 2.25);
  sharkletShape.lineTo(1.15, 2.25);
  sharkletShape.closePath();
  const sharkletGeo = new THREE.ExtrudeGeometry(sharkletShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  sharkletGeo.rotateY(Math.PI / 2);

  [-1, 1].forEach((side) => {
    const sharklet = new THREE.Mesh(sharkletGeo, navyLiveryMat);
    sharklet.position.set(side * 17.85, wingRootY + 1.42, wingRootZ + 6.25);
    sharklet.rotation.z = side * -0.18;
    sharklet.castShadow = true;
    exteriorGroup.add(sharklet);

    const tipStripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.35, 0.72),
      accentGoldMat
    );
    tipStripe.position.set(side * 18.18, wingRootY + 3.25, wingRootZ + 7.55);
    exteriorGroup.add(tipStripe);
  });

  // Flap Track Fairings
  for (const distX of [4.8, 8.6, 12.2]) {
    const t = (distX - 1.75) / 16.2;
    for (const side of [-1, 1]) {
      const fairing = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.16, 1.85, 6, 10),
        wingMat
      );
      fairing.rotation.x = Math.PI / 2;
      fairing.position.set(
        side * distX,
        wingRootY + t * 1.48 - 0.18,
        wingRootZ + t * 6.6 + 2.4
      );
      exteriorGroup.add(fairing);
    }
  }

  // Flush Tapered Slotted Flaps & Ailerons
  const flapSurfGeo = createControlSurfaceGeometry(7.0, 1.15, 0.16);
  const leftFlapGroup = new THREE.Group();
  leftFlapGroup.position.set(-6.3, wingRootY + 0.36, wingRootZ + 3.55);
  const leftFlapMesh = new THREE.Mesh(flapSurfGeo, wingMat);
  leftFlapMesh.rotation.y = -0.28;
  leftFlapGroup.add(leftFlapMesh);
  exteriorGroup.add(leftFlapGroup);

  const rightFlapGroup = new THREE.Group();
  rightFlapGroup.position.set(6.3, wingRootY + 0.36, wingRootZ + 3.55);
  const rightFlapMesh = new THREE.Mesh(flapSurfGeo, wingMat);
  rightFlapMesh.rotation.y = 0.28;
  rightFlapGroup.add(rightFlapMesh);
  exteriorGroup.add(rightFlapGroup);

  const ailSurfGeo = createControlSurfaceGeometry(4.0, 0.72, 0.11);
  const leftAileronGroup = new THREE.Group();
  leftAileronGroup.position.set(-14.2, wingRootY + 1.12, wingRootZ + 5.75);
  const leftAilMesh = new THREE.Mesh(ailSurfGeo, wingMat);
  leftAilMesh.rotation.y = -0.34;
  leftAileronGroup.add(leftAilMesh);
  exteriorGroup.add(leftAileronGroup);

  const rightAileronGroup = new THREE.Group();
  rightAileronGroup.position.set(14.2, wingRootY + 1.12, wingRootZ + 5.75);
  const rightAilMesh = new THREE.Mesh(ailSurfGeo, wingMat);
  rightAilMesh.rotation.y = 0.34;
  rightAileronGroup.add(rightAilMesh);
  exteriorGroup.add(rightAileronGroup);

  // 3. Twin CFM56 Turbofan Engines + Pylons
  const leftEng = buildTurbofanEngine(
    chromeMat,
    fuselageMat,
    darkMetalMat,
    chromeMat,
    titaniumMat
  );
  leftEng.group.position.set(-6.1, -1.55, -3.55);
  exteriorGroup.add(leftEng.group);

  const rightEng = buildTurbofanEngine(
    chromeMat,
    fuselageMat,
    darkMetalMat,
    chromeMat,
    titaniumMat
  );
  rightEng.group.position.set(6.1, -1.55, -3.55);
  exteriorGroup.add(rightEng.group);

  [-1, 1].forEach((side) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.44, 1.15, 3.1), wingMat);
    pylon.position.set(side * 6.1, -0.78, -2.65);
    pylon.rotation.x = 0.18;
    exteriorGroup.add(pylon);
  });

  // 4. Empennage (Vertical Fin + Rudder + Horizontal Stabilizers + Elevators)
  const vFinShape = new THREE.Shape();
  vFinShape.moveTo(0, 0);
  vFinShape.lineTo(5.2, 0);
  vFinShape.lineTo(7.1, 6.2);
  vFinShape.lineTo(4.7, 6.2);
  vFinShape.closePath();
  const vFinGeo = new THREE.ExtrudeGeometry(vFinShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  vFinGeo.rotateY(-Math.PI / 2);
  const vFinMesh = new THREE.Mesh(vFinGeo, navyLiveryMat);
  vFinMesh.position.set(0.17, 1.35, 11.4);
  vFinMesh.castShadow = true;
  exteriorGroup.add(vFinMesh);

  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 3.6, 0.72), accentGoldMat);
  finStripe.position.set(0, 4.4, 15.8);
  finStripe.rotation.x = -0.34;
  exteriorGroup.add(finStripe);

  const rudderGroup = new THREE.Group();
  rudderGroup.position.set(0, 4.2, 16.75);
  const rudderMesh = new THREE.Mesh(
    createControlSurfaceGeometry(4.5, 1.3, 0.24),
    navyLiveryMat
  );
  rudderMesh.rotation.z = Math.PI / 2;
  rudderMesh.rotation.x = -0.26;
  rudderGroup.add(rudderMesh);
  exteriorGroup.add(rudderGroup);

  const hStabLeft = new THREE.Mesh(
    createSweptWingGeometry(6.1, 3.1, 1.15, 0.28, 0.11, 2.75, 0.42, true),
    wingMat
  );
  hStabLeft.position.set(-0.6, 0.68, 14.35);
  hStabLeft.castShadow = true;
  exteriorGroup.add(hStabLeft);

  const hStabRight = new THREE.Mesh(
    createSweptWingGeometry(6.1, 3.1, 1.15, 0.28, 0.11, 2.75, 0.42, false),
    wingMat
  );
  hStabRight.position.set(0.6, 0.68, 14.35);
  hStabRight.castShadow = true;
  exteriorGroup.add(hStabRight);

  const elevSurfGeo = createControlSurfaceGeometry(4.6, 0.72, 0.10);
  const elevatorGroup = new THREE.Group();
  elevatorGroup.position.set(0, 0.9, 16.85);
  const elevL = new THREE.Mesh(elevSurfGeo, wingMat);
  elevL.position.set(-3.2, 0.12, 0);
  elevL.rotation.y = -0.36;
  const elevR = new THREE.Mesh(elevSurfGeo, wingMat);
  elevR.position.set(3.2, 0.12, 0);
  elevR.rotation.y = 0.36;
  elevatorGroup.add(elevL, elevR);
  exteriorGroup.add(elevatorGroup);

  // 5. Detailed Retractable Tricycle Landing Gear (with torque links & nose landing lights)
  const noseGearGroup = new THREE.Group();
  noseGearGroup.position.set(0, -1.35, -13.6);
  const noseSteerGroup = new THREE.Group();
  noseGearGroup.add(noseSteerGroup);

  const noseStrut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.095, 1.65, 14),
    chromeMat
  );
  noseStrut.position.y = -0.75;
  noseSteerGroup.add(noseStrut);

  // Torque scissor link & nose taxi light pod
  const noseScissor = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.45, 0.22),
    darkMetalMat
  );
  noseScissor.position.set(0, -1.05, 0.14);
  noseSteerGroup.add(noseScissor);

  const taxiLightPod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 })
  );
  taxiLightPod.rotation.x = Math.PI / 2;
  taxiLightPod.position.set(0, -0.78, -0.15);
  noseSteerGroup.add(taxiLightPod);

  const noseAxle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.06, 0.7, 10),
    darkMetalMat
  );
  noseAxle.rotation.z = Math.PI / 2;
  noseAxle.position.y = -1.45;
  noseSteerGroup.add(noseAxle);

  [-0.26, 0.26].forEach((tx) => {
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.36, 0.18, 20),
      rubberMat
    );
    tire.rotation.z = Math.PI / 2;
    tire.position.set(tx, -1.45, 0);
    tire.castShadow = true;
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.2, 14),
      chromeMat
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.set(tx, -1.45, 0);
    noseSteerGroup.add(tire, hub);
  });
  exteriorGroup.add(noseGearGroup);

  const buildMainGear = (xSign: number): THREE.Group => {
    const gear = new THREE.Group();
    gear.position.set(xSign * 3.85, -1.25, 1.15);

    const upperLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 1.1, 14),
      chromeMat
    );
    upperLeg.position.y = -0.48;
    gear.add(upperLeg);

    const lowerOleo = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.85, 12),
      chromeMat
    );
    lowerOleo.position.y = -1.15;
    gear.add(lowerOleo);

    const sideBrace = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1.35, 8),
      darkMetalMat
    );
    sideBrace.position.set(-xSign * 0.45, -0.55, 0);
    sideBrace.rotation.z = xSign * 0.65;
    gear.add(sideBrace);

    const bogieAxle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 1.0, 10),
      darkMetalMat
    );
    bogieAxle.rotation.z = Math.PI / 2;
    bogieAxle.position.y = -1.52;
    gear.add(bogieAxle);

    [-0.38, 0.38].forEach((tx) => {
      const tire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.56, 0.56, 0.28, 22),
        rubberMat
      );
      tire.rotation.z = Math.PI / 2;
      tire.position.set(tx, -1.52, 0);
      tire.castShadow = true;
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.3, 14),
        chromeMat
      );
      hub.rotation.z = Math.PI / 2;
      hub.position.set(tx, -1.52, 0);
      gear.add(tire, hub);
    });

    exteriorGroup.add(gear);
    return gear;
  };
  const leftMainGear = buildMainGear(-1);
  const rightMainGear = buildMainGear(1);

  // 6. High-Visibility Navigation, Strobe & Beacon Lighting
  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  portLight.position.set(-18.0, wingRootY + 1.5, wingRootZ + 6.45);
  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  stbdLight.position.set(18.0, wingRootY + 1.5, wingRootZ + 6.45);

  const strobeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const strobeL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), strobeMat);
  strobeL.position.set(-18.05, wingRootY + 1.55, wingRootZ + 6.85);
  const strobeR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), strobeMat);
  strobeR.position.set(18.05, wingRootY + 1.55, wingRootZ + 6.85);

  const beaconTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.17, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beaconTop.position.set(0, 2.04, -2.5);
  const beaconBelly = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  beaconBelly.position.set(0, -1.96, 1.5);

  // Wing-root high-intensity LED landing light emitters
  const ldgLightMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const ldgLightL = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), ldgLightMat);
  ldgLightL.position.set(-2.35, -0.78, -4.1);
  const ldgLightR = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), ldgLightMat);
  ldgLightR.position.set(2.35, -0.78, -4.1);

  exteriorGroup.add(
    portLight,
    stbdLight,
    strobeL,
    strobeR,
    beaconTop,
    beaconBelly,
    ldgLightL,
    ldgLightR
  );

  // 7. Detailed Interior Pilot Cockpit
  const cockpitInterior = new THREE.Group();
  cockpitInterior.position.set(0, 0.0, -15.45);
  cockpitInterior.visible = false;
  root.add(cockpitInterior);

  const panelSlateMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.2,
  });
  const glareshieldMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
    metalness: 0.1,
  });

  const cockpitFloor = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.1, 2.4),
    glareshieldMat
  );
  cockpitFloor.position.set(0, 0.0, 0.2);
  cockpitInterior.add(cockpitFloor);

  const mainDash = new THREE.Mesh(
    new THREE.BoxGeometry(2.15, 0.52, 0.56),
    panelSlateMat
  );
  mainDash.position.set(0, 0.52, -0.58);
  mainDash.rotation.x = -0.22;
  cockpitInterior.add(mainDash);

  const glareshield = new THREE.Mesh(
    new THREE.BoxGeometry(2.2, 0.12, 0.48),
    glareshieldMat
  );
  glareshield.position.set(0, 0.79, -0.56);
  cockpitInterior.add(glareshield);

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
  leftPost.position.set(-0.92, 1.05, -0.54);
  leftPost.rotation.x = 0.42;
  leftPost.rotation.z = -0.2;
  const rightPost = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.75, 0.08),
    glareshieldMat
  );
  rightPost.position.set(0.92, 1.05, -0.54);
  rightPost.rotation.x = 0.42;
  rightPost.rotation.z = 0.2;
  const overheadBrow = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.16, 0.65),
    glareshieldMat
  );
  overheadBrow.position.set(0, 1.38, -0.28);
  cockpitInterior.add(centerPost, leftPost, rightPost, overheadBrow);

  const pfdMat = new THREE.MeshBasicMaterial({ map: displays.pfdTexture });
  const ndMat = new THREE.MeshBasicMaterial({ map: displays.ndTexture });

  const captPfd = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), pfdMat);
  captPfd.position.set(-0.66, 0.56, -0.29);
  captPfd.rotation.x = -0.22;

  const captNd = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), ndMat);
  captNd.position.set(-0.30, 0.56, -0.29);
  captNd.rotation.x = -0.22;

  const ecamCenter = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.28), ndMat);
  ecamCenter.position.set(0.04, 0.56, -0.29);
  ecamCenter.rotation.x = -0.22;

  const foPfd = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), pfdMat);
  foPfd.position.set(0.58, 0.56, -0.29);
  foPfd.rotation.x = -0.22;

  cockpitInterior.add(captPfd, captNd, ecamCenter, foPfd);

  const pedestal = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.38, 1.1),
    panelSlateMat
  );
  pedestal.position.set(0, 0.22, -0.02);
  cockpitInterior.add(pedestal);

  const throttleLeverGroup = new THREE.Group();
  throttleLeverGroup.position.set(0, 0.42, -0.15);
  const leverArm1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), chromeMat);
  leverArm1.position.set(-0.06, 0.08, 0);
  const leverGrip1 = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.04, 0.07),
    glareshieldMat
  );
  leverGrip1.position.set(-0.06, 0.17, 0);
  const leverArm2 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), chromeMat);
  leverArm2.position.set(0.06, 0.08, 0);
  const leverGrip2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.04, 0.07),
    glareshieldMat
  );
  leverGrip2.position.set(0.06, 0.17, 0);
  throttleLeverGroup.add(leverArm1, leverGrip1, leverArm2, leverGrip2);
  cockpitInterior.add(throttleLeverGroup);

  const sidestickBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.32, 0.6),
    panelSlateMat
  );
  sidestickBase.position.set(-0.98, 0.2, 0.05);
  cockpitInterior.add(sidestickBase);

  const sidestickPivot = new THREE.Group();
  sidestickPivot.position.set(-0.98, 0.38, -0.05);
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

  // Camera Anchors (carefully positioned outside any interior clipping planes)
  const cockpitCameraAnchor = new THREE.Object3D();
  cockpitCameraAnchor.position.set(-0.48, 0.94, -15.32);
  root.add(cockpitCameraAnchor);

  const wingCameraAnchor = new THREE.Object3D();
  // Positioned cleanly just outside cabin window looking across left wing + CFM56 nacelle
  wingCameraAnchor.position.set(-2.15, 0.32, -4.6);
  root.add(wingCameraAnchor);

  let beaconTimer = 0;
  let lastDisplayUpdate = 0;
  let displayInterval = isLow ? 0.1 : 0.045;

  const setQuality = (quality: GraphicsQuality) => {
    const low = quality === 'low';
    fuselageMat.clearcoat = low ? 0 : 0.72;
    navyLiveryMat.clearcoat = low ? 0 : 0.75;
    fuselageMat.needsUpdate = true;
    navyLiveryMat.needsUpdate = true;
    displayInterval = low ? 0.1 : 0.045;
  };

  const update = (dt: number, telemetry: FlightTelemetry, controls: FlightControlsInput) => {
    const rpmRadPerSec = telemetry.crashed
      ? 0
      : (telemetry.n1Percent / 100) * 52 + 4;
    leftEng.fanGroup.rotation.z += rpmRadPerSec * dt;
    rightEng.fanGroup.rotation.z += rpmRadPerSec * dt;

    const flapAngleRad = THREE.MathUtils.degToRad(telemetry.flapsAngleDeg);
    leftFlapGroup.rotation.x = -flapAngleRad * 0.65;
    leftFlapGroup.position.z = wingRootZ + 3.55 + (telemetry.flapsAngleDeg / 40) * 0.42;
    rightFlapGroup.rotation.x = -flapAngleRad * 0.65;
    rightFlapGroup.position.z = wingRootZ + 3.55 + (telemetry.flapsAngleDeg / 40) * 0.42;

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

    sidestickPivot.rotation.x = controls.pitch * 0.32;
    sidestickPivot.rotation.z = -controls.roll * 0.35;
    throttleLeverGroup.rotation.x = -controls.throttle * 0.85 + 0.35;

    beaconTimer += dt;
    const beaconOn = !telemetry.crashed && Math.sin(beaconTimer * 4.5) > 0.72;
    beaconTop.visible = beaconOn;
    beaconBelly.visible = beaconOn;

    // Double-flash white wingtip strobes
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
    root,
    cockpitCameraAnchor,
    wingCameraAnchor,
    cockpitInterior,
    displays,
    update,
    setQuality,
    dispose,
  };
}
