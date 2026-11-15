import { TUNING } from '../../shared/tuning.ts';
import { forwardOf, rightOf, type River } from './river.ts';
import type { Seat } from './sync.ts';

// Kayak: the boat's physics (KAYAK.md "Boat physics"). Simple 2D, own code, testable in Node.
// One side each: the front paddler's stroke (left side) pushes the boat forward and turns it RIGHT, the back
// paddler's (right side) forward and LEFT. An in-sync pair cancels the two turns exactly and adds extra speed, so
// paddling together goes straight and fast; paddling alone turns the boat.
// Heading in radians: 0 = towards -z, + = turned to the right (the same as the river's direction).

/** One stroke's push, handed out over a short time. */
export type Push = {
  seat: Seat;
  /** Totals for the whole push, and how much time of it is left (seconds). */
  speed: number;
  turn: number;
  left: number;
  /** How much it has turned the boat so far (radians), so an in-sync partner can take it back. */
  turned: number;
};

export type Bump = 'bank' | 'rock' | 'island';

export class Boat {
  x = 0;
  z = 0;
  heading = 0;
  /** Speed through the water (the current is added on top), metres per second. */
  vx = 0;
  vz = 0;
  /** Where the boat is on the river (kept up to date by `step`). */
  s = 0;
  d = 0;
  private pushes: Push[] = [];
  private sinceBump = Infinity;
  /** Seconds this boat has been moving (drives the shaking in rapids). */
  private time = 0;
  /** Seconds of boost left (extra push forward). */
  boostLeft = 0;

  /** Starts the boost: an extra push forward for a few seconds. */
  boost(): void {
    this.boostLeft = TUNING.kayak.boost.seconds;
  }

  /** Puts the boat on the centre line at s metres, pointing down the river, standing still. */
  place(river: River, s: number): void {
    const point = river.at(s);
    this.x = point.x;
    this.z = point.z;
    this.heading = point.dir;
    this.vx = this.vz = 0;
    this.s = s;
    this.d = 0;
    this.pushes = [];
    this.sinceBump = Infinity;
    this.time = 0;
    this.boostLeft = 0;
  }

  /** Speed through the water along the boat (m/s). */
  get speed(): number {
    const f = forwardOf(this.heading);
    return this.vx * f.x + this.vz * f.z;
  }

  /** How big a stroke counts: 1 = a full stroke (the player's usual length, full power). */
  static strokeSize(length: number, power: number): number {
    const cfg = TUNING.kayak.boat;
    const fromLength = Math.min(cfg.maxLengthShare, Math.max(cfg.minLengthShare, length / 100));
    return fromLength * (cfg.powerFloor + (1 - cfg.powerFloor) * Math.min(1, Math.max(0, power / 100)));
  }

  /** A paddler's stroke: forward, and a turn away from their side. Returns the push (for `inSync`). */
  stroke(seat: Seat, size: number): Push {
    const cfg = TUNING.kayak.boat;
    const turn = ((cfg.strokeTurnDeg * Math.PI) / 180) * size * (seat === 0 ? 1 : -1);
    const push: Push = { seat, speed: cfg.strokeSpeed * size, turn, left: cfg.pushSeconds, turned: 0 };
    this.pushes.push(push);
    return push;
  }

  /** The two strokes were in sync: their turns cancel out (also what they already turned) and the boat gets extra speed. */
  inSync(a: Push, b: Push): void {
    const cfg = TUNING.kayak.boat;
    const undo = -(a.turned + b.turned);
    for (const push of [a, b]) {
      push.turn = 0;
      push.turned = 0;
    }
    const size = (a.speed + b.speed) / (2 * cfg.strokeSpeed);
    this.pushes.push({ seat: 0, speed: cfg.syncBonusSpeed * size, turn: undo, left: cfg.pushSeconds, turned: 0 });
  }

  /** Moves the boat by dt seconds on the river. Returns what it bumped into, if anything new. */
  step(dt: number, river: River): Bump | null {
    const cfg = TUNING.kayak.boat;
    // Strokes still pushing.
    let gain = 0;
    for (const push of this.pushes) {
      const share = Math.min(dt, push.left) / cfg.pushSeconds;
      gain += push.speed * share;
      this.heading += push.turn * share;
      push.turned += push.turn * share;
      push.left -= dt;
    }
    this.pushes = this.pushes.filter((push) => push.left > 0);
    if (this.boostLeft > 0) {
      gain += TUNING.kayak.boost.accel * Math.min(dt, this.boostLeft);
      this.boostLeft -= dt;
    }

    // Water: gentle drag forwards, strong drag sideways (a kayak does not slide sideways).
    const f = forwardOf(this.heading);
    const r = rightOf(this.heading);
    const forward = (this.vx * f.x + this.vz * f.z) * Math.exp(-cfg.drag * dt) + gain;
    const sideways = (this.vx * r.x + this.vz * r.z) * Math.exp(-cfg.sideDrag * dt);
    this.vx = f.x * forward + r.x * sideways;
    this.vz = f.z * forward + r.z * sideways;

    const water = TUNING.kayak.river;
    this.time += dt;
    const flow = river.flowAt(this.s, this.d);

    // Rapids shake the boat: it is turned to and fro and pushed sideways (two wobbles that never repeat quite alike).
    const rough = river.rapidAt(this.s, this.d);
    if (rough > 0) {
      const turnWobble = Math.sin(this.time * 4.7) * 0.6 + Math.sin(this.time * 7.9 + 1.3) * 0.4;
      const sideWobble = Math.sin(this.time * 3.1 + 2) * 0.6 + Math.sin(this.time * 6.3) * 0.4;
      this.heading += ((water.rapidTurnDeg * Math.PI) / 180) * turnWobble * rough * dt;
      this.vx += r.x * water.rapidSide * sideWobble * rough * dt;
      this.vz += r.z * water.rapidSide * sideWobble * rough * dt;
    }

    // An eddy (the calm spot behind a rock): no current, extra drag, and it turns the boat.
    const eddy = river.eddyAt(this.x, this.z);
    if (eddy) {
      const less = 1 - water.eddyBackflow * eddy.depth;
      flow.x *= less;
      flow.z *= less;
      const slow = Math.exp(-water.eddyDrag * eddy.depth * dt);
      this.vx *= slow;
      this.vz *= slow;
      this.heading += ((water.eddyTurnDeg * Math.PI) / 180) * eddy.spin * eddy.depth * dt;
    }

    this.x += (this.vx + flow.x) * dt;
    this.z += (this.vz + flow.z) * dt;

    this.sinceBump += dt;
    let bump: Bump | null = null;

    // Rocks.
    for (const rock of river.rocks) {
      const dx = this.x - rock.x;
      const dz = this.z - rock.z;
      const reach = rock.r + cfg.radius;
      const distance = Math.hypot(dx, dz);
      if (distance >= reach || distance < 1e-6) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      this.x = rock.x + nx * reach;
      this.z = rock.z + nz * reach;
      this.bounceOff(nx, nz);
      bump = 'rock';
    }

    // Banks.
    const where = river.locate(this.x, this.z, this.s);
    const point = river.at(where.s);
    const room = point.half - cfg.radius;
    if (Math.abs(where.d) > room) {
      const side = Math.sign(where.d);
      const right = rightOf(point.dir);
      const over = Math.abs(where.d) - room;
      this.x -= right.x * side * over;
      this.z -= right.z * side * over;
      this.bounceOff(-right.x * side, -right.z * side);
      // The bank also straightens the boat a little, so it does not stay stuck nose-first.
      let off = this.heading - point.dir;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      this.heading -= off * cfg.bankStraighten;
      where.d = side * room;
      bump = 'bank';
    }
    // The island of a fork: the boat is pushed out to the side it is on, and slides along it.
    const island = river.islandAt(where.s);
    if (island && Math.abs(where.d - island.c) < island.w + cfg.radius) {
      const side = where.d >= island.c ? 1 : -1;
      const right = rightOf(point.dir);
      const over = island.w + cfg.radius - Math.abs(where.d - island.c);
      this.x += right.x * side * over;
      this.z += right.z * side * over;
      this.bounceOff(right.x * side, right.z * side);
      let off = this.heading - point.dir;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      this.heading -= off * cfg.bankStraighten;
      where.d = island.c + side * (island.w + cfg.radius);
      bump = 'island';
    }
    this.s = where.s;
    this.d = where.d;

    if (!bump || this.sinceBump < cfg.bumpCooldown) return null;
    this.sinceBump = 0;
    return bump;
  }

  /** Something throws the boat: it now moves at this speed along the unit vector n, turned by `spin` radians; strokes still pushing are lost. */
  knock(nx: number, nz: number, speed: number, spin: number): void {
    this.vx = nx * speed;
    this.vz = nz * speed;
    this.heading += spin;
    this.pushes = [];
    this.boostLeft = 0;
  }

  /** Bounces off something whose surface points along the unit vector n (only when moving into it). */
  private bounceOff(nx: number, nz: number): void {
    const cfg = TUNING.kayak.boat;
    const into = this.vx * nx + this.vz * nz;
    if (into >= 0) return;
    this.vx -= (1 + cfg.bounce) * into * nx;
    this.vz -= (1 + cfg.bounce) * into * nz;
    this.vx *= cfg.bumpKeepSpeed;
    this.vz *= cfg.bumpKeepSpeed;
  }
}
