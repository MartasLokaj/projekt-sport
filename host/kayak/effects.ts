import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';

// Kayak: water effects (KAYAK.md, phase K9). Two small pools of reusable pieces, each one draw call:
// - drops: little white balls thrown up by a blade going in, by the bow in a boost and by a bump; they fall back;
// - rings: pale circles lying on the water that grow and fade (where a blade went in, and the boat's wake).

type Drop = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; size: number };
type Ring = { x: number; z: number; age: number; life: number; from: number; to: number; strength: number };

export class Spray {
  readonly group = new THREE.Group();
  private readonly dropMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly drops: Drop[] = [];
  private readonly rings: Ring[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly colour = new THREE.Color();
  private readonly ringColour = new THREE.Color(TUNING.kayak.look.foam);

  constructor() {
    const cfg = TUNING.kayak.effects;
    this.dropMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), cfg.maxDrops);
    const ring = new THREE.RingGeometry(0.9, 1, 32);
    ring.rotateX(-Math.PI / 2);
    // Added light: a ring's colour fading to black makes it fade away.
    this.ringMesh = new THREE.InstancedMesh(
      ring,
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      cfg.maxRings,
    );
    for (let i = 0; i < cfg.maxRings; i++) this.ringMesh.setColorAt(i, this.colour.set(0));
    this.dropMesh.count = this.ringMesh.count = 0;
    this.dropMesh.frustumCulled = this.ringMesh.frustumCulled = false;
    this.group.add(this.dropMesh, this.ringMesh);
  }

  clear(): void {
    this.drops.length = this.rings.length = 0;
    this.dropMesh.count = this.ringMesh.count = 0;
  }

  /** A blade (or the boat) hits the water here: drops fly up and a ring spreads. strength 0..1+. */
  splash(x: number, z: number, strength: number, dirX = 0, dirZ = 0): void {
    const cfg = TUNING.kayak.effects;
    const count = Math.round(cfg.splashDrops * Math.min(1.5, strength));
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = (0.4 + Math.random()) * cfg.splashSpeed * 0.5;
      this.drop(x, 0.05, z, Math.cos(angle) * out + dirX, (0.6 + Math.random() * 0.7) * cfg.splashSpeed, Math.sin(angle) * out + dirZ, 0.03 + Math.random() * 0.04);
    }
    this.ring(x, z, 0.15, 0.5 + 0.7 * Math.min(1.3, strength), 0.9, 0.5);
  }

  /** A few drops falling from a blade lifted out of the water. */
  drip(x: number, y: number, z: number): void {
    this.drop(x + (Math.random() - 0.5) * 0.25, y, z + (Math.random() - 0.5) * 0.1, 0, 0, 0, 0.025 + Math.random() * 0.02);
  }

  /** One drop thrown with its own speed (the bow's spray). */
  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    if (this.drops.length >= TUNING.kayak.effects.maxDrops) this.drops.shift();
    this.drops.push({ x, y, z, vx, vy, vz, life: 1.6, size });
  }

  /** A ring on the water: grows from one radius to another over its life (seconds). */
  ring(x: number, z: number, from: number, to: number, life: number, strength: number): void {
    if (this.rings.length >= TUNING.kayak.effects.maxRings) this.rings.shift();
    this.rings.push({ x, z, age: 0, life, from, to, strength });
  }

  update(dt: number): void {
    const gravity = TUNING.kayak.effects.gravity;
    let n = 0;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.vy -= gravity * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.life -= dt;
      if (d.y < 0 || d.life <= 0) this.drops.splice(i, 1);
    }
    for (const d of this.drops) {
      this.dummy.position.set(d.x, d.y, d.z);
      this.dummy.scale.setScalar(d.size);
      this.dummy.updateMatrix();
      this.dropMesh.setMatrixAt(n++, this.dummy.matrix);
    }
    this.dropMesh.count = n;
    this.dropMesh.instanceMatrix.needsUpdate = true;

    n = 0;
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].age += dt;
      if (this.rings[i].age >= this.rings[i].life) this.rings.splice(i, 1);
    }
    for (const r of this.rings) {
      const p = r.age / r.life;
      this.dummy.position.set(r.x, 0.03, r.z);
      this.dummy.scale.setScalar(r.from + (r.to - r.from) * Math.sqrt(p));
      this.dummy.updateMatrix();
      this.ringMesh.setMatrixAt(n, this.dummy.matrix);
      this.ringMesh.setColorAt(n++, this.colour.copy(this.ringColour).multiplyScalar(r.strength * (1 - p) * (1 - p)));
    }
    this.ringMesh.count = n;
    this.ringMesh.instanceMatrix.needsUpdate = true;
    if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
  }
}
