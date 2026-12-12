import * as THREE from 'three';

interface ParticleState {
  active: boolean;
  kind: 'smoke' | 'fire' | 'spark';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
}

const POOL_SIZE = 72;
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Zero-GC Object-Pooled InstancedMesh VFX for crash smoke, fire glow, and metallic sparks.
 */
export class CrashEffectsManager {
  public mesh: THREE.InstancedMesh;
  private particles: ParticleState[] = [];
  private activeCrash = false;
  private origin = new THREE.Vector3();
  private emitTimer = 0;

  constructor() {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, POOL_SIZE);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        kind: 'smoke',
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        baseScale: 1,
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color.setHex(0x334155));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public trigger(pos: THREE.Vector3): void {
    this.activeCrash = true;
    this.origin.copy(pos);
    this.mesh.visible = true;
    this.emitTimer = 0;

    // Initial burst of sparks & fire
    for (let i = 0; i < 32; i++) {
      const kind = i < 16 ? 'spark' : 'fire';
      this.spawnParticle(kind, pos);
    }
  }

  public reset(): void {
    this.activeCrash = false;
    this.mesh.visible = false;
    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles[i].active = false;
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private spawnParticle(kind: 'smoke' | 'fire' | 'spark', pos: THREE.Vector3): void {
    const slot = this.particles.find((p) => !p.active);
    if (!slot) return;

    slot.active = true;
    slot.kind = kind;
    slot.age = 0;

    if (kind === 'spark') {
      slot.x = pos.x + (Math.random() - 0.5) * 4;
      slot.y = pos.y + Math.random() * 1.5;
      slot.z = pos.z + (Math.random() - 0.5) * 4;
      slot.vx = (Math.random() - 0.5) * 26;
      slot.vy = 6 + Math.random() * 16;
      slot.vz = (Math.random() - 0.5) * 26;
      slot.maxAge = 0.55 + Math.random() * 0.45;
      slot.baseScale = 0.35 + Math.random() * 0.35;
    } else if (kind === 'fire') {
      slot.x = pos.x + (Math.random() - 0.5) * 5;
      slot.y = pos.y + Math.random() * 1.2;
      slot.z = pos.z + (Math.random() - 0.5) * 5;
      slot.vx = (Math.random() - 0.5) * 4;
      slot.vy = 4 + Math.random() * 6;
      slot.vz = (Math.random() - 0.5) * 4;
      slot.maxAge = 0.85 + Math.random() * 0.5;
      slot.baseScale = 2.2 + Math.random() * 1.8;
    } else {
      slot.x = pos.x + (Math.random() - 0.5) * 6;
      slot.y = pos.y + 1.0;
      slot.z = pos.z + (Math.random() - 0.5) * 6;
      slot.vx = (Math.random() - 0.5) * 3.5 + 1.2;
      slot.vy = 5.5 + Math.random() * 4.5;
      slot.vz = (Math.random() - 0.5) * 3.5;
      slot.maxAge = 2.6 + Math.random() * 1.4;
      slot.baseScale = 3.2 + Math.random() * 2.5;
    }
  }

  public update(dt: number, aircraftPos: THREE.Vector3): void {
    if (!this.activeCrash) return;
    this.origin.copy(aircraftPos);

    this.emitTimer += dt;
    if (this.emitTimer >= 0.09) {
      this.emitTimer = 0;
      this.spawnParticle('smoke', this.origin);
      if (Math.random() > 0.35) this.spawnParticle('fire', this.origin);
    }

    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) {
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      const t = p.age / p.maxAge;
      if (p.kind === 'spark') {
        p.vy -= 18 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      let scale = p.baseScale;
      if (p.kind === 'smoke') {
        scale = p.baseScale * (0.6 + t * 2.2);
        const shade = THREE.MathUtils.lerp(0.24, 0.14, t);
        _color.setRGB(shade, shade, shade + 0.02);
      } else if (p.kind === 'fire') {
        scale = p.baseScale * (1 - t * 0.65);
        _color.setRGB(1.0, THREE.MathUtils.lerp(0.55, 0.12, t), 0.05);
      } else {
        scale = p.baseScale * (1 - t);
        _color.setHex(0xfef08a);
      }

      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(Math.max(0.05, scale));
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, _color);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
