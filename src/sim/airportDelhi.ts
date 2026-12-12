import * as THREE from 'three';
import {
  RUNWAY_HALF_LEN,
  RUNWAY_HALF_WIDTH,
  WATER_SURFACE_Y,
} from './flightPhysics';
import {
  createGroundTerrainTexture,
  createRunwayAsphaltTileTexture,
  createRunwayEndDecalTexture,
  createSkyDomeMaterial,
} from './proceduralTextures';
import { FlightTelemetry, GraphicsQuality, ObstacleBox } from './types';

export interface DelhiAirportHandle {
  group: THREE.Group;
  obstacles: ObstacleBox[];
  update: (dt: number, telemetry: FlightTelemetry, cameraPos: THREE.Vector3) => void;
  setQuality: (quality: GraphicsQuality) => void;
  dispose: () => void;
}

export function createDelhiAirportWorld(
  maxAnisotropy: number,
  getTerrainHeightAt: (x: number, z: number) => number,
  sunDirection: THREE.Vector3,
  initialQuality: GraphicsQuality = 'medium'
): DelhiAirportHandle {
  const group = new THREE.Group();
  const obstacles: ObstacleBox[] = [];

  const runwayTileTex = createRunwayAsphaltTileTexture(maxAnisotropy);
  const decal28Tex = createRunwayEndDecalTexture('28', maxAnisotropy);
  const decal10Tex = createRunwayEndDecalTexture('10', maxAnisotropy);
  const terrainTex = createGroundTerrainTexture(maxAnisotropy);

  // 1. Atmospheric Sky Dome (follows camera position so horizon never clips)
  const skyGeo = new THREE.SphereGeometry(22000, 24, 14);
  const skyMat = createSkyDomeMaterial(sunDirection);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // 2. Terrain Mesh (optimized 64x64 grid for mobile fill-rate, covering 36km x 36km)
  const terrainGeo = new THREE.PlaneGeometry(36000, 36000, 64, 64);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    posAttr.setY(i, getTerrainHeightAt(x, z));
  }
  terrainGeo.computeVertexNormals();

  const terrainMat = new THREE.MeshStandardMaterial({
    map: terrainTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 3. Yamuna-Inspired River Water Surface East of Airport (with water collision support)
  const riverShapePoints: THREE.Vector3[] = [];
  for (let z = -14000; z <= 14000; z += 500) {
    const cx = 1650 + Math.sin(z * 0.00045) * 280 + Math.cos(z * 0.0009) * 110;
    riverShapePoints.push(new THREE.Vector3(cx, WATER_SURFACE_Y + 0.12, z));
  }
  const waterGeo = new THREE.PlaneGeometry(540, 28000, 8, 56);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const lx = wPos.getX(i);
    const lz = wPos.getZ(i);
    const cx = 1650 + Math.sin(lz * 0.00045) * 280 + Math.cos(lz * 0.0009) * 110;
    wPos.setX(i, cx + lx);
    wPos.setY(i, WATER_SURFACE_Y + 0.18);
  }
  waterGeo.computeVertexNormals();
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x1d4e6b,
    roughness: 0.14,
    metalness: 0.55,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // 4. Crisp Tiled Runway 28 / 10 + High-DPI Threshold Decals
  const runwayGeo = new THREE.PlaneGeometry(
    RUNWAY_HALF_WIDTH * 2,
    RUNWAY_HALF_LEN * 2
  );
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMat = new THREE.MeshStandardMaterial({
    map: runwayTileTex,
    roughness: 0.78,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const runwayMesh = new THREE.Mesh(runwayGeo, runwayMat);
  runwayMesh.position.y = 0.05;
  runwayMesh.receiveShadow = true;
  group.add(runwayMesh);

  // Runway 28 End Decal (+Z) & Runway 10 End Decal (-Z)
  const decalGeo = new THREE.PlaneGeometry(RUNWAY_HALF_WIDTH * 2 - 2, 340);
  decalGeo.rotateX(-Math.PI / 2);

  const decal28 = new THREE.Mesh(
    decalGeo,
    new THREE.MeshStandardMaterial({
      map: decal28Tex,
      transparent: true,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  decal28.position.set(0, 0.07, RUNWAY_HALF_LEN - 170);
  decal28.receiveShadow = true;
  group.add(decal28);

  const decal10 = new THREE.Mesh(
    decalGeo,
    new THREE.MeshStandardMaterial({
      map: decal10Tex,
      transparent: true,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  decal10.rotation.y = Math.PI;
  decal10.position.set(0, 0.07, -RUNWAY_HALF_LEN + 170);
  decal10.receiveShadow = true;
  group.add(decal10);

  // Asphalt Shoulders & Blast Pads
  const asphaltMat = new THREE.MeshStandardMaterial({
    color: 0x2b313a,
    roughness: 0.88,
    metalness: 0.03,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shoulderMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(84, RUNWAY_HALF_LEN * 2 + 180).rotateX(-Math.PI / 2),
    asphaltMat
  );
  shoulderMesh.position.y = 0.025;
  shoulderMesh.receiveShadow = true;
  group.add(shoulderMesh);

  // 5. Parallel Taxiway, Exits & Terminal Apron
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x676f78,
    roughness: 0.88,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  const parallelTaxiway = new THREE.Mesh(
    new THREE.PlaneGeometry(28, RUNWAY_HALF_LEN * 2).rotateX(-Math.PI / 2),
    asphaltMat
  );
  parallelTaxiway.position.set(145, 0.03, 0);
  parallelTaxiway.receiveShadow = true;
  group.add(parallelTaxiway);

  const taxiCenterLine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, RUNWAY_HALF_LEN * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  taxiCenterLine.position.set(145, 0.05, 0);
  group.add(taxiCenterLine);

  for (const ez of [-1720, -850, 0, 850, 1720]) {
    const link = new THREE.Mesh(
      new THREE.PlaneGeometry(115, 24).rotateX(-Math.PI / 2),
      asphaltMat
    );
    link.position.set(85, 0.032, ez);
    link.receiveShadow = true;
    group.add(link);
  }

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(290, 1450).rotateX(-Math.PI / 2),
    concreteMat
  );
  apron.position.set(305, 0.03, 120);
  apron.receiveShadow = true;
  group.add(apron);

  // 6. Terminal 3 Concourse + Registered Building Collision Boxes
  const terminalGroup = new THREE.Group();
  terminalGroup.position.set(430, 0, 120);

  const terminalWallMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.45,
    metalness: 0.25,
  });
  const glassFacadeMat = new THREE.MeshStandardMaterial({
    color: 0x103252,
    roughness: 0.14,
    metalness: 0.65,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.55,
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

  const glassCurtain = new THREE.Mesh(new THREE.BoxGeometry(4, 18, 600), glassFacadeMat);
  glassCurtain.position.set(-13, 11, 0);
  terminalGroup.add(glassCurtain);

  const cantileveredRoof = new THREE.Mesh(new THREE.BoxGeometry(118, 3.2, 650), roofMat);
  cantileveredRoof.position.set(28, 25.5, 0);
  cantileveredRoof.castShadow = true;
  terminalGroup.add(cantileveredRoof);

  for (const pz of [-220, 220]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(140, 14, 34), glassFacadeMat);
    pier.position.set(-72, 7, pz);
    pier.castShadow = true;
    terminalGroup.add(pier);

    obstacles.push({
      id: `terminal_pier_${pz}`,
      name: 'Terminal Boarding Pier',
      minX: 430 - 72 - 70,
      maxX: 430 - 72 + 70,
      minY: 0,
      maxY: 16,
      minZ: 120 + pz - 18,
      maxZ: 120 + pz + 18,
    });

    const pierRoof = new THREE.Mesh(new THREE.BoxGeometry(148, 2.2, 40), roofMat);
    pierRoof.position.set(-72, 15, pz);
    terminalGroup.add(pierRoof);

    for (let j = -50; j <= 30; j += 40) {
      const jetway = new THREE.Mesh(new THREE.BoxGeometry(4, 3.4, 24), terminalWallMat);
      jetway.position.set(-85 + j * 0.4, 4.5, pz + (pz > 0 ? -24 : 24));
      terminalGroup.add(jetway);
    }
  }
  group.add(terminalGroup);

  // 7. ATC Control Tower + Collision Box
  const towerGroup = new THREE.Group();
  towerGroup.position.set(310, 0, -560);
  const towerShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 6.4, 72, 14),
    terminalWallMat
  );
  towerShaft.position.y = 36;
  towerShaft.castShadow = true;
  towerGroup.add(towerShaft);

  const cabBase = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 5.2, 7, 12), roofMat);
  cabBase.position.y = 74;
  towerGroup.add(cabBase);

  const cabGlass = new THREE.Mesh(
    new THREE.CylinderGeometry(11.2, 10.2, 6.2, 12),
    glassFacadeMat
  );
  cabGlass.position.y = 80;
  towerGroup.add(cabGlass);

  const cabRoof = new THREE.Mesh(new THREE.ConeGeometry(12.2, 3.2, 12), roofMat);
  cabRoof.position.y = 84.5;
  towerGroup.add(cabRoof);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 14, 6), roofMat);
  spire.position.y = 92;
  towerGroup.add(spire);
  group.add(towerGroup);

  obstacles.push({
    id: 'atc_tower',
    name: 'VIDP ATC Tower',
    minX: 310 - 11,
    maxX: 310 + 11,
    minY: 0,
    maxY: 98,
    minZ: -560 - 11,
    maxZ: -560 + 11,
  });

  // 8. Maintenance Hangars + Collision Boxes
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

  // 9. Instanced Runway Edge & Approach Lights
  const edgeLightCount = 128;
  const lightGeo = new THREE.SphereGeometry(0.45, 6, 6);
  const edgeLights = new THREE.InstancedMesh(
    lightGeo,
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
    edgeLightCount
  );
  const dummy = new THREE.Object3D();
  let lIdx = 0;
  for (let i = 0; i < edgeLightCount / 2; i++) {
    const z = -RUNWAY_HALF_LEN + (i / (edgeLightCount / 2 - 1)) * (RUNWAY_HALF_LEN * 2);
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
    new THREE.SphereGeometry(0.55, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
    alsCount
  );
  let aIdx = 0;
  for (let r = 1; r <= 12; r++) {
    const z = RUNWAY_HALF_LEN + r * 52;
    if (r === 5) {
      for (let x = -18; x <= 18; x += 9) {
        dummy.position.set(x, 0.6, z);
        dummy.updateMatrix();
        if (aIdx < alsCount) alsLights.setMatrixAt(aIdx++, dummy.matrix);
      }
    } else {
      dummy.position.set(-2.5, 0.6, z);
      dummy.updateMatrix();
      if (aIdx < alsCount) alsLights.setMatrixAt(aIdx++, dummy.matrix);
      dummy.position.set(2.5, 0.6, z);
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

  // 10. Instanced Trees with LOD/Quality Scaling
  const maxTreeCount = 380;
  const treeTrunkGeo = new THREE.CylinderGeometry(0.45, 0.7, 4.5, 5);
  const treeCrownGeo = new THREE.ConeGeometry(4.2, 10, 6);
  treeCrownGeo.translate(0, 6.8, 0);

  const trunks = new THREE.InstancedMesh(
    treeTrunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.9 }),
    maxTreeCount
  );
  const crowns = new THREE.InstancedMesh(
    treeCrownGeo,
    new THREE.MeshStandardMaterial({ color: 0x355e2b, roughness: 0.85 }),
    maxTreeCount
  );
  const tintColor = new THREE.Color();

  for (let i = 0; i < maxTreeCount; i++) {
    let tx = (Math.random() - 0.5) * 7600;
    const tz = (Math.random() - 0.5) * 7600;
    if (Math.abs(tx) < 580 && Math.abs(tz) < 2700) {
      tx += tx >= 0 ? 700 : -700;
    }
    if (tx > 1050 && tx < 2250) {
      tx += 1250; // Keep trees out of river channel
    }
    const ty = getTerrainHeightAt(tx, tz);
    const scale = 0.85 + Math.random() * 0.55;
    dummy.position.set(tx, ty + 2.2 * scale, tz);
    dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    crowns.setMatrixAt(i, dummy.matrix);

    tintColor.setHSL(0.26 + (Math.random() - 0.5) * 0.05, 0.42, 0.25 + Math.random() * 0.12);
    crowns.setColorAt(i, tintColor);
  }
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.computeBoundingSphere();
  crowns.computeBoundingSphere();
  group.add(trunks, crowns);

  // 11. Distant Horizon Mountain Ring (natural distant landscape silhouette)
  const mountainCount = 48;
  const mountainGeo = new THREE.ConeGeometry(1600, 950, 6);
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x5c6d7e,
    roughness: 0.96,
    metalness: 0.0,
  });
  const mountains = new THREE.InstancedMesh(mountainGeo, mountainMat, mountainCount);
  for (let i = 0; i < mountainCount; i++) {
    const ang = (i / mountainCount) * Math.PI * 2;
    const rad = 14800 + Math.random() * 2600;
    const mx = Math.cos(ang) * rad;
    const mz = Math.sin(ang) * rad;
    const mh = 0.7 + Math.random() * 1.1;
    dummy.position.set(mx, 280 * mh, mz);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(0.8 + Math.random() * 0.7, mh, 0.8 + Math.random() * 0.7);
    dummy.updateMatrix();
    mountains.setMatrixAt(i, dummy.matrix);
  }
  mountains.instanceMatrix.needsUpdate = true;
  mountains.computeBoundingSphere();
  group.add(mountains);

  // 12. Optimized Layered Cloud Deck (Low-poly Icosahedron detail=1, opaque-lit for zero mobile overdraw!)
  const maxCloudCount = 140;
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.95,
    metalness: 0.0,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, maxCloudCount);
  for (let i = 0; i < maxCloudCount; i++) {
    const cx = (Math.random() - 0.5) * 18000;
    const cz = (Math.random() - 0.5) * 18000;
    const cy = 1150 + Math.random() * 900;
    const sx = 240 + Math.random() * 440;
    const sy = 50 + Math.random() * 75;
    const sz = 200 + Math.random() * 380;
    dummy.position.set(cx, cy, cz);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  clouds.instanceMatrix.needsUpdate = true;
  clouds.computeBoundingSphere();
  group.add(clouds);

  const setQuality = (quality: GraphicsQuality) => {
    if (quality === 'low') {
      trunks.count = 110;
      crowns.count = 110;
      clouds.count = 45;
    } else if (quality === 'medium') {
      trunks.count = 240;
      crowns.count = 240;
      clouds.count = 95;
    } else {
      trunks.count = maxTreeCount;
      crowns.count = maxTreeCount;
      clouds.count = maxCloudCount;
    }
  };
  setQuality(initialQuality);

  const update = (dt: number, telemetry: FlightTelemetry, cameraPos: THREE.Vector3) => {
    skyDome.position.copy(cameraPos);

    const dev = telemetry.glideslopeDeviationDeg;
    const whiteCount =
      dev > 0.55 ? 4 : dev > 0.2 ? 3 : dev > -0.2 ? 2 : dev > -0.55 ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      papiMaterials[3 - i].color.setHex(i < whiteCount ? 0xffffff : 0xef4444);
    }

    clouds.position.x = (clouds.position.x + dt * 4.5) % 18000;
  };

  const dispose = () => {
    runwayTileTex.dispose();
    decal28Tex.dispose();
    decal10Tex.dispose();
    terrainTex.dispose();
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

  return { group, obstacles, update, setQuality, dispose };
}
