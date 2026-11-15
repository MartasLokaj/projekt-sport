import * as THREE from 'three';
import { TUNING } from '../../shared/tuning.ts';
import type { River } from './river.ts';
import type { Canyon } from './scenery.ts';

// Kayak: the monkeys round the river (KAYAK.md). Small, round and cute, built in code.
// - Hangers: under every rope bridge, going hand over hand along it and back (they never walk on the planks).
// - Walkers: on the rock ledges of both walls, strolling to and fro.
// Now and then a monkey ahead of the boat throws a banana at it. The banana flies in an arc to where the boat
// will be; if the boat is still there when it lands, Kayak.ts covers the screen with a banana for a moment.

export type MonkeyEvent = 'throw' | 'hit' | 'miss';

type Monkey = {
  root: THREE.Group;
  arms: THREE.Group[];
  legs: THREE.Group[];
  tail: THREE.Mesh;
  kind: 'hang' | 'walk';
  /** Where it is on its line (0..1), which way it goes, and how long the line is (metres). */
  at: number;
  going: 1 | -1;
  length: number;
  spot: (at: number) => THREE.Vector3;
  phase: number;
  thrown: boolean;
  /** Seconds left of the throwing move (0 = not throwing). */
  throwing: number;
};

type Banana = { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; age: number; flying: boolean };

export class Monkeys {
  readonly group = new THREE.Group();
  private readonly monkeys: Monkey[] = [];
  private readonly bananas: Banana[] = [];
  private wait: number = TUNING.kayak.monkeys.throwEvery * 0.5;
  /** Where the last banana landed (for the splash). */
  readonly landed = new THREE.Vector3();

  constructor(river: River, canyon: Canyon) {
    const cfg = TUNING.kayak.monkeys;
    let seed = 41;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const fur = new THREE.MeshStandardMaterial({ color: cfg.fur, roughness: 0.9 });
    const face = new THREE.MeshStandardMaterial({ color: cfg.face, roughness: 0.9 });
    const dark = new THREE.MeshBasicMaterial({ color: '#2b1d14' });
    const ball = new THREE.SphereGeometry(1, 14, 10);
    const limb = new THREE.CylinderGeometry(0.045, 0.04, 1, 7);
    limb.translate(0, -0.5, 0);
    const tailShape = new THREE.TorusGeometry(0.17, 0.03, 6, 12, Math.PI * 1.4);
    const part = (material: THREE.Material, x: number, y: number, z: number, sx: number, sy = sx, sz = sx): THREE.Mesh => {
      const mesh = new THREE.Mesh(ball, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      return mesh;
    };
    /** One monkey, 1 m tall before scaling, facing +z, its feet at 0. */
    const build = (): Pick<Monkey, 'root' | 'arms' | 'legs' | 'tail'> => {
      const root = new THREE.Group();
      root.add(part(fur, 0, 0.43, 0, 0.21, 0.25, 0.19), part(face, 0, 0.41, 0.09, 0.14, 0.17, 0.12));
      const head = new THREE.Group();
      head.position.y = 0.8;
      head.add(
        part(fur, 0, 0, 0, 0.21, 0.2, 0.2),
        part(face, 0, -0.03, 0.09, 0.16, 0.14, 0.14),
        part(face, -0.21, 0.02, 0, 0.08, 0.08, 0.04),
        part(face, 0.21, 0.02, 0, 0.08, 0.08, 0.04),
        part(dark, -0.065, 0.01, 0.215, 0.027),
        part(dark, 0.065, 0.01, 0.215, 0.027),
        part(dark, 0, -0.045, 0.235, 0.02, 0.014, 0.014),
      );
      root.add(head);
      const limbs = (x: number, y: number, length: number): THREE.Group[] =>
        [-1, 1].map((side) => {
          const pivot = new THREE.Group();
          pivot.position.set(side * x, y, 0);
          const bone = new THREE.Mesh(limb, fur);
          bone.scale.y = length;
          pivot.add(bone, part(face, 0, -length, 0, 0.06));
          root.add(pivot);
          return pivot;
        });
      const arms = limbs(0.2, 0.6, 0.42);
      const legs = limbs(0.1, 0.27, 0.25);
      const tail = new THREE.Mesh(tailShape, fur);
      tail.position.set(0, 0.36, -0.2);
      tail.rotation.set(0, Math.PI / 2, -0.6);
      root.add(tail);
      root.scale.setScalar(cfg.size);
      this.group.add(root);
      return { root, arms, legs, tail };
    };
    const add = (kind: Monkey['kind'], length: number, spot: Monkey['spot']): void => {
      this.monkeys.push({ ...build(), kind, at: 0.1 + random() * 0.8, going: random() < 0.5 ? -1 : 1, length, spot, phase: random() * 6.28, thrown: false, throwing: 0 });
    };

    // Hangers: their hands on the planks, the body under the bridge.
    const hang = (0.6 + 0.4) * cfg.size;
    for (const bridge of canyon.bridges) {
      for (let i = 0; i < cfg.perBridge; i++) {
        // Only over the middle part: the ends are over the rock.
        add('hang', bridge.length * 0.7, (at) => bridge.deck(0.15 + at * 0.7).add(new THREE.Vector3(0, -hang, 0)));
      }
    }

    // Walkers: each on a stretch of a ledge that is wide enough all along.
    const span = river.points[river.points.length - 1].s - river.firstS;
    const walkers = Math.round((span / 100) * cfg.walkersPer100m);
    for (let i = 0; i < walkers; i++) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const side = random() < 0.5 ? -1 : 1;
        const row = random() < 0.6 ? 1 : 3;
        const from = river.firstS + 6 + random() * (span - cfg.walkStretch - 12);
        const wide = [0, 0.25, 0.5, 0.75, 1].every((k) => canyon.onWall(side, from + k * cfg.walkStretch, row, 0.5).width > 1.3);
        if (!wide) continue;
        add('walk', cfg.walkStretch, (at) => {
          const p = canyon.onWall(side, from + at * cfg.walkStretch, row, 0.5);
          return new THREE.Vector3(p.x, p.y, p.z);
        });
        break;
      }
    }

    // Two bananas are plenty: they fly one at a time.
    const bananaShape = new THREE.TorusGeometry(0.3, 0.085, 7, 12, Math.PI * 0.85);
    const bananaMaterial = new THREE.MeshStandardMaterial({ color: cfg.banana, roughness: 0.6 });
    for (let i = 0; i < 2; i++) {
      const mesh = new THREE.Mesh(bananaShape, bananaMaterial);
      mesh.visible = false;
      this.group.add(mesh);
      this.bananas.push({ mesh, from: new THREE.Vector3(), to: new THREE.Vector3(), age: 0, flying: false });
    }
  }

  /** A new run: every monkey may throw again. */
  reset(): void {
    for (const monkey of this.monkeys) monkey.thrown = false;
    for (const banana of this.bananas) banana.flying = banana.mesh.visible = false;
    this.wait = TUNING.kayak.monkeys.throwEvery * 0.5;
  }

  /**
   * Every frame. boat: where it is, which way the river carries it on (unit vector) and its speed over the
   * ground; mayThrow = the run is on. Says when a banana is thrown, hits the boat or misses.
   */
  update(dt: number, time: number, boat: { x: number; z: number; fx: number; fz: number; vx: number; vz: number }, mayThrow: boolean): MonkeyEvent | null {
    const cfg = TUNING.kayak.monkeys;
    let event: MonkeyEvent | null = null;
    let thrower: Monkey | null = null;
    let nearest = Infinity;
    this.wait -= dt;

    for (const monkey of this.monkeys) {
      const here = monkey.spot(monkey.at);
      const dx = here.x - boat.x;
      const dz = here.z - boat.z;
      const distance = Math.hypot(dx, dz);
      monkey.root.visible = distance < cfg.showWithin;
      if (!monkey.root.visible) continue;

      const hanging = monkey.kind === 'hang';
      if (monkey.throwing > 0) {
        // Stops, turns to the boat, swings one arm; the other keeps hold of the bridge.
        monkey.throwing -= dt;
        const p = 1 - Math.max(0, monkey.throwing) / 0.6;
        monkey.root.rotation.y = Math.atan2(-dx, -dz);
        monkey.arms[1].rotation.x = hanging ? Math.PI - 2.6 * p : -2.8 + 2.4 * p;
      } else {
        const speed = hanging ? cfg.hangSpeed : cfg.walkSpeed;
        monkey.at += (monkey.going * speed * dt) / monkey.length;
        if (monkey.at > 1 || monkey.at < 0) {
          monkey.at = Math.max(0, Math.min(1, monkey.at));
          monkey.going = monkey.going > 0 ? -1 : 1;
        }
        const next = monkey.spot(Math.max(0, Math.min(1, monkey.at + monkey.going * 0.02)));
        if (next.distanceToSquared(here) > 1e-6) monkey.root.rotation.y = Math.atan2(next.x - here.x, next.z - here.z);
        const step = time * (hanging ? 5 : 8) + monkey.phase;
        const swing = Math.sin(step);
        if (hanging) {
          // Hand over hand: the arms reach up and take turns forward; the body swings under them.
          monkey.arms[0].rotation.x = Math.PI + 0.5 * swing;
          monkey.arms[1].rotation.x = Math.PI - 0.5 * swing;
          monkey.legs[0].rotation.x = 0.35 * Math.sin(step + 1);
          monkey.legs[1].rotation.x = -0.35 * Math.sin(step + 1);
          monkey.root.rotation.z = 0.16 * swing;
          here.y += 0.05 * Math.abs(swing) * cfg.size;
        } else {
          monkey.arms[0].rotation.x = 0.7 * swing;
          monkey.arms[1].rotation.x = -0.7 * swing;
          monkey.legs[0].rotation.x = -0.6 * swing;
          monkey.legs[1].rotation.x = 0.6 * swing;
          monkey.root.rotation.z = 0.07 * swing;
          here.y += 0.04 * Math.abs(Math.cos(step)) * cfg.size;
        }
      }
      monkey.tail.rotation.z = -0.6 + 0.3 * Math.sin(time * 3 + monkey.phase);
      monkey.root.position.copy(here);

      // Who throws next: the nearest one ahead of the boat that has not thrown yet.
      const ahead = dx * boat.fx + dz * boat.fz;
      if (mayThrow && this.wait <= 0 && !monkey.thrown && monkey.throwing <= 0 && ahead > 3 && distance > cfg.throwNear && distance < cfg.throwFar && distance < nearest) {
        nearest = distance;
        thrower = monkey;
      }
    }

    const free = this.bananas.find((banana) => !banana.flying);
    if (thrower && free) {
      thrower.thrown = true;
      thrower.throwing = 0.6;
      this.wait = cfg.throwEvery * (0.75 + Math.random() * 0.5);
      free.flying = true;
      free.age = -0.3; // the arm swings first
      free.from.copy(thrower.root.position).add(new THREE.Vector3(0, 0.9 * cfg.size, 0));
      const lead = cfg.flySeconds + 0.3;
      const off = Math.random() * Math.PI * 2;
      const miss = Math.random() * cfg.aimError;
      free.to.set(boat.x + boat.vx * lead + Math.cos(off) * miss, 0.5, boat.z + boat.vz * lead + Math.sin(off) * miss);
      event = 'throw';
    }

    for (const banana of this.bananas) {
      if (!banana.flying) continue;
      banana.age += dt;
      const p = banana.age / cfg.flySeconds;
      banana.mesh.visible = p >= 0;
      if (p < 0) continue;
      if (p >= 1) {
        banana.flying = banana.mesh.visible = false;
        this.landed.copy(banana.to);
        event = Math.hypot(boat.x - banana.to.x, boat.z - banana.to.z) < cfg.hitRadius ? 'hit' : 'miss';
        continue;
      }
      banana.mesh.position.lerpVectors(banana.from, banana.to, p);
      banana.mesh.position.y += cfg.flyHeight * 4 * p * (1 - p);
      banana.mesh.rotation.set(time * 9, time * 5, time * 7);
    }
    return event;
  }
}
