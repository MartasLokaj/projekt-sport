import { TUNING } from '../../shared/tuning.ts';

// Kayak: the river, made from a seed (KAYAK.md "Race and river"; first graybox version).
// A centre line that bends left and right, a width that changes slowly, rocks in the water, a current.
// s = metres along the river: 0 at the START line, `length` at the FINISH line; d = metres to the right of the
// centre line. The world is flat: x to the right, z towards the camera, the river starts out towards -z.
// No drawing here, so it can be tested in Node (host/kayak/Kayak.ts draws it).

export type RiverPoint = {
  s: number;
  x: number;
  z: number;
  /** Direction of the river in radians: 0 = towards -z, + = turned to the right. */
  dir: number;
  /** Half of the width. */
  half: number;
};

export type Rock = { s: number; d: number; x: number; z: number; r: number };
/** A slalom gate: two poles `gap` apart, the middle between them at d. Go through downstream. */
export type Gate = { s: number; d: number; gap: number };
/** A stretch of rapids, from s to s. */
export type Rapid = { from: number; to: number };
/** The calm spot behind a rock: a circle. spin: +1 turns a boat in it to the right, -1 to the left. */
export type Eddy = { x: number; z: number; r: number; spin: 1 | -1 };

const STEP = 1;
const RAD = Math.PI / 180;

/** Small seeded random generator (mulberry32): the same numbers every time for the same seed. */
function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Unit vectors for a direction: forward along it, and to its right. */
export function forwardOf(dir: number): { x: number; z: number } {
  return { x: Math.sin(dir), z: -Math.cos(dir) };
}
export function rightOf(dir: number): { x: number; z: number } {
  return { x: Math.cos(dir), z: Math.sin(dir) };
}

export class River {
  readonly length: number;
  readonly points: RiverPoint[] = [];
  readonly rocks: Rock[] = [];
  readonly gates: Gate[] = [];
  readonly rapids: Rapid[] = [];
  readonly eddies: Eddy[] = [];
  /** s of the first point (negative: the calm water before the start line). */
  readonly firstS: number;

  constructor(seed: number = TUNING.kayak.river.seed) {
    const cfg = TUNING.kayak.river;
    const random = randomFrom(seed);
    const between = (min: number, max: number): number => min + (max - min) * random();
    this.length = cfg.length;
    this.firstS = -cfg.startPad - 12;
    const lastS = cfg.length + cfg.endPad;

    // Bends: each one turns the river by `turn` radians between s = from and s = to (smoothly in and out).
    const bends: { from: number; to: number; turn: number }[] = [];
    let s = cfg.firstStraight;
    let dirSoFar = 0;
    while (s < cfg.length - 20) {
      const length = between(cfg.bendLengthMin, cfg.bendLengthMax);
      let turn = between(cfg.bendDegMin, cfg.bendDegMax) * RAD * (random() < 0.5 ? -1 : 1);
      // Do not let the river curl round on itself: turn back towards the first direction when it is far off.
      if (Math.abs(dirSoFar + turn) > cfg.maxDirDeg * RAD) turn = -turn;
      bends.push({ from: s, to: s + length, turn });
      dirSoFar += turn;
      s += length + between(cfg.straightMin, cfg.straightMax);
    }
    const dirAt = (at: number): number => {
      let dir = 0;
      for (const bend of bends) {
        if (at <= bend.from) break;
        const p = Math.min(1, (at - bend.from) / (bend.to - bend.from));
        dir += bend.turn * (p - Math.sin(2 * Math.PI * p) / (2 * Math.PI)); // eases in and out
      }
      return dir;
    };
    const phaseA = between(0, 6.28);
    const phaseB = between(0, 6.28);
    const halfAt = (at: number): number => {
      const wave = 0.5 + 0.3 * Math.sin(at / 23 + phaseA) + 0.2 * Math.sin(at / 9.5 + phaseB);
      return cfg.halfWidthMin + (cfg.halfWidthMax - cfg.halfWidthMin) * wave;
    };

    // Walk the centre line. The start line (s = 0) is at x = 0, z = 0.
    let x = 0;
    let z = -this.firstS; // the river starts straight towards -z, so the first point is behind the start line
    for (let at = this.firstS; at <= lastS + 1e-6; at += STEP) {
      const dir = dirAt(at);
      this.points.push({ s: at, x, z, dir, half: halfAt(at) });
      const f = forwardOf(dirAt(at + STEP / 2));
      x += f.x * STEP;
      z += f.z * STEP;
    }

    // Gates first, so the rocks can keep clear of them.
    let lastD = 0;
    for (let at = cfg.gatesFrom; at < cfg.length - 14; at += cfg.gateEvery * between(0.85, 1.15)) {
      const room = this.at(at).half - cfg.gateBankGap - cfg.gateGap / 2;
      const d = Math.max(-room, Math.min(room, lastD + between(-cfg.gateShift, cfg.gateShift)));
      this.gates.push({ s: at, d, gap: cfg.gateGap });
      lastD = d;
    }

    for (let at = cfg.rocksFrom; at < cfg.length - 12; at += cfg.rockEvery * between(0.7, 1.3)) {
      // Not right at a gate: move on to the nearest free spot.
      let spot = at;
      const gate = this.gates.find((g) => Math.abs(g.s - spot) < cfg.rockGateClear);
      if (gate) spot = gate.s + cfg.rockGateClear;
      if (spot >= cfg.length - 12) break;
      const point = this.at(spot);
      const r = between(cfg.rockRadiusMin, cfg.rockRadiusMax);
      const room = point.half - cfg.rockBankGap - r;
      let d = between(-room, room);
      // Near a gate the rock stays out of the line through it, on the side where there is more room.
      const near = this.gates.find((g) => Math.abs(g.s - spot) < cfg.rockGateNear);
      if (near && Math.abs(d - near.d) < cfg.rockGateAside) {
        d = near.d + (near.d > 0 ? -1 : 1) * cfg.rockGateAside;
        if (Math.abs(d) > room) continue;
      }
      const right = rightOf(point.dir);
      const rock = { s: spot, d, x: point.x + right.x * d, z: point.z + right.z * d, r };
      this.rocks.push(rock);
      // The calm spot behind it. A boat caught in it is turned towards the nearer bank.
      const f = forwardOf(point.dir);
      const behind = r + cfg.eddyBehind;
      this.eddies.push({ x: rock.x + f.x * behind, z: rock.z + f.z * behind, r: cfg.eddyRadius, spin: d >= 0 ? 1 : -1 });
    }

    // Rapids: spread evenly over the river, never in the first quarter.
    for (let i = 0; i < cfg.rapids; i++) {
      const share = 0.3 + (0.6 * (i + between(0.2, 0.8))) / cfg.rapids;
      const from = Math.min(cfg.length - cfg.rapidLength - 10, share * cfg.length);
      this.rapids.push({ from, to: from + cfg.rapidLength });
    }
  }

  /** How rough the water is at s: 0 = calm, 1 = in the middle of rapids (eases in and out over a few metres). */
  rapidAt(s: number): number {
    for (const rapid of this.rapids) {
      if (s <= rapid.from || s >= rapid.to) continue;
      return Math.min(1, (s - rapid.from) / 4, (rapid.to - s) / 4);
    }
    return 0;
  }

  /** The eddy at a spot: how deep in it the spot is (0 = outside .. 1 = its middle) and which way it turns. */
  eddyAt(x: number, z: number): { depth: number; spin: 1 | -1 } | null {
    for (const eddy of this.eddies) {
      const distance = Math.hypot(x - eddy.x, z - eddy.z);
      if (distance < eddy.r) return { depth: 1 - distance / eddy.r, spin: eddy.spin };
    }
    return null;
  }

  /** The river at s metres (between the stored points). */
  at(s: number): RiverPoint {
    const i = Math.max(0, Math.min(this.points.length - 2, Math.floor((s - this.firstS) / STEP)));
    const a = this.points[i];
    const b = this.points[i + 1];
    const t = Math.max(0, Math.min(1, (s - a.s) / STEP));
    return { s: a.s + t * STEP, x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dir: a.dir + (b.dir - a.dir) * t, half: a.half + (b.half - a.half) * t };
  }

  /** Where a spot is on the river: s along it and d to the right of the centre line. hint = roughly where (s). */
  locate(x: number, z: number, hint: number): { s: number; d: number } {
    const around = Math.round((hint - this.firstS) / STEP);
    let best = 0;
    let bestDistance = Infinity;
    for (let i = Math.max(0, around - 25); i <= Math.min(this.points.length - 1, around + 25); i++) {
      const p = this.points[i];
      const distance = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    const p = this.points[best];
    const f = forwardOf(p.dir);
    const r = rightOf(p.dir);
    return { s: p.s + (x - p.x) * f.x + (z - p.z) * f.z, d: (x - p.x) * r.x + (z - p.z) * r.z };
  }

  /** The current at s: metres per second along the river (calm before the start and after the finish). */
  flowAt(s: number): { x: number; z: number } {
    if (s < 0 || s > this.length) return { x: 0, z: 0 };
    const f = forwardOf(this.at(s).dir);
    const cfg = TUNING.kayak.river;
    const speed = cfg.flowSpeed * (1 + (cfg.rapidFlowTimes - 1) * this.rapidAt(s));
    return { x: f.x * speed, z: f.z * speed };
  }
}

/**
 * Did the boat just go past this gate's line downstream? 'passed' = between the poles, 'missed' = outside them,
 * null = it has not crossed the line in this step. (s, d) before and after the step.
 */
export function gateCrossing(gate: Gate, before: { s: number; d: number }, after: { s: number; d: number }): 'passed' | 'missed' | null {
  if (before.s >= gate.s || after.s < gate.s) return null;
  const t = (gate.s - before.s) / (after.s - before.s);
  const d = before.d + (after.d - before.d) * t;
  return Math.abs(d - gate.d) <= gate.gap / 2 ? 'passed' : 'missed';
}
