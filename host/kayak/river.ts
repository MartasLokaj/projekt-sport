import { TUNING } from '../../shared/tuning.ts';

// Kayak: the river, made from a seed (KAYAK.md "Race and river"; first graybox version).
// A centre line that bends left and right, a width that changes slowly, rocks in the water, a current.
// Several courses (TUNING.kayak.courses); a longer one may have forks: an island splits the river into a narrow
// FAST way (white water, small rocks) and a wide, calm, slow SAFE way.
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
/** A fork: from s to s a rock island splits the river into a FAST way (on side `fast`: -1 left, 1 right) and a SAFE way. */
export type Fork = { from: number; to: number; fast: 1 | -1 };
export type CourseName = keyof typeof TUNING.kayak.courses;
/** The river's settings: the usual ones with a course's own on top. */
type RiverSettings = { [K in keyof typeof TUNING.kayak.river]: number };
export const COURSES = Object.keys(TUNING.kayak.courses) as CourseName[];
/** The calm spot behind a rock: a circle. spin: +1 turns a boat in it to the right, -1 to the left. */
export type Eddy = { x: number; z: number; r: number; spin: 1 | -1 };

const STEP = 1;
const RAD = Math.PI / 180;

/** 0 below 0, 1 above 1, smooth between. */
function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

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
  readonly forks: Fork[] = [];
  readonly course: CourseName;
  private readonly cfg: RiverSettings;
  /** s of the first point (negative: the calm water before the start line). */
  readonly firstS: number;

  constructor(course: CourseName = 'short') {
    const plan = TUNING.kayak.courses[course];
    const cfg: RiverSettings = { ...TUNING.kayak.river, ...plan.river };
    this.course = course;
    this.cfg = cfg;
    for (const fork of plan.forks) this.forks.push({ from: fork.at, to: fork.at + fork.length, fast: fork.fast < 0 ? -1 : 1 });
    const random = randomFrom(cfg.seed);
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
      // Wider where an island splits it (easing out and in before and after the island).
      let wider = 0;
      for (const fork of this.forks) wider = Math.max(wider, ease((at - (fork.from - 16)) / 16) * ease((fork.to + 16 - at) / 16));
      return cfg.halfWidthMin + (cfg.halfWidthMax - cfg.halfWidthMin) * wave + cfg.forkExtra * wider;
    };
    /** Not in a fork, nor this close before or after one. */
    const clearOfForks = (at: number, before: number, after: number): boolean => !this.forks.some((fork) => at > fork.from - before && at < fork.to + after);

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
      if (!clearOfForks(at, 18, 10)) continue;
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
      if (!clearOfForks(spot, 12, 6)) continue;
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
      this.addRock(spot, d, r);
    }

    // The FAST way of each fork: a few small rocks, by turns against the island and against the bank.
    for (const fork of this.forks) {
      for (let i = 0; i < cfg.fastRocks; i++) {
        const at = fork.from + ((fork.to - fork.from) * (i + 1)) / (cfg.fastRocks + 1);
        const island = this.islandAt(at)!;
        const inner = island.c + fork.fast * island.w;
        const outer = fork.fast * this.at(at).half;
        const d = i % 2 === 0 ? inner + fork.fast * (cfg.fastRockRadius + 0.5) : outer - fork.fast * (cfg.fastRockRadius + 0.5);
        this.addRock(at, d, cfg.fastRockRadius);
      }
    }

    // Rapids: spread evenly over the river, never in the first quarter.
    for (let i = 0; i < cfg.rapids; i++) {
      const share = 0.3 + (0.6 * (i + between(0.2, 0.8))) / cfg.rapids;
      let from = Math.min(cfg.length - cfg.rapidLength - 10, share * cfg.length);
      // Not on top of a fork (its FAST way is white water already): move on to behind it.
      const fork = this.forks.find((f) => from + cfg.rapidLength > f.from - 20 && from < f.to + 12);
      if (fork) from = fork.to + 14;
      if (from > cfg.length - cfg.rapidLength - 10) continue;
      if (this.rapids.some((r) => from < r.to + 10 && from + cfg.rapidLength > r.from - 10)) continue;
      this.rapids.push({ from, to: from + cfg.rapidLength });
    }
  }

  /** A rock in the water with the calm spot behind it. */
  private addRock(s: number, d: number, r: number): void {
    const point = this.at(s);
    const right = rightOf(point.dir);
    const rock = { s, d, x: point.x + right.x * d, z: point.z + right.z * d, r };
    this.rocks.push(rock);
    // A boat caught in the eddy is turned towards the nearer bank.
    const f = forwardOf(point.dir);
    const behind = r + this.cfg.eddyBehind;
    this.eddies.push({ x: rock.x + f.x * behind, z: rock.z + f.z * behind, r: this.cfg.eddyRadius, spin: d >= 0 ? 1 : -1 });
  }

  /** The island at s, if a fork is there: its middle (d) and half of its width (rounded off at both tips). */
  islandAt(s: number): { c: number; w: number; fork: Fork } | null {
    const cfg = this.cfg;
    for (const fork of this.forks) {
      if (s <= fork.from || s >= fork.to) continue;
      const t = Math.min(1, (s - fork.from) / cfg.islandTip, (fork.to - s) / cfg.islandTip);
      const w = cfg.islandHalf * Math.sqrt(1 - (1 - t) * (1 - t));
      return { c: fork.fast * (this.at(s).half - cfg.fastWidth - cfg.islandHalf), w, fork };
    }
    return null;
  }

  /** Which way of a fork a spot is in, and how far into the fork (0 at its ends .. 1); null = no fork here. */
  wayAt(s: number, d: number): { way: 'fast' | 'safe' | 'island'; deep: number } | null {
    const island = this.islandAt(s);
    if (!island) return null;
    const deep = Math.min(1, (s - island.fork.from) / 6, (island.fork.to - s) / 6);
    if (Math.abs(d - island.c) < island.w) return { way: 'island', deep };
    return { way: (d - island.c) * island.fork.fast > 0 ? 'fast' : 'safe', deep };
  }

  /**
   * How close to a shore a spot is: 0 = open water .. 1 = at a bank or at the island's edge (more = past it).
   * The waves die down and the foam gathers there.
   */
  shoreAt(s: number, d: number): number {
    const bank = Math.abs(d) / this.at(s).half;
    const island = this.islandAt(s);
    if (!island || island.w < 0.05) return bank;
    return Math.max(bank, 1 - Math.max(0, Math.abs(d - island.c) - island.w) / 7);
  }

  /** How rough the water is at a spot: 0 = calm, 1 = in the middle of rapids (eases in and out over a few metres). */
  rapidAt(s: number, d = 0): number {
    const fork = this.wayAt(s, d);
    if (fork?.way === 'fast') return fork.deep;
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

  /** The current at a spot: metres per second along the river (calm before the start and after the finish). */
  flowAt(s: number, d = 0): { x: number; z: number } {
    if (s < 0 || s > this.length) return { x: 0, z: 0 };
    const f = forwardOf(this.at(s).dir);
    const cfg = this.cfg;
    let speed = cfg.flowSpeed * (1 + (cfg.rapidFlowTimes - 1) * this.rapidAt(s, d));
    const fork = this.wayAt(s, d);
    if (fork?.way === 'safe') speed *= 1 - (1 - cfg.safeFlowTimes) * fork.deep;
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
