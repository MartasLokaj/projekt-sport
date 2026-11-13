import type { KayakSide, KayakStrokeKind } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';

// Kayak: recognising real paddle strokes (KAYAK.md, phase K1).
//
// The phone is the middle of the paddle shaft: held sideways in both hands in front of the chest, screen towards
// the player. The player paddles for real: reach forward, dip one blade, pull it back with a body twist, lift it
// out, then the other side. Two angles of the shaft are followed all the time:
//
//   roll  = how far the right end is below level (+) or the left end (−). Gyroscope added up (quick), pulled
//           gently towards what gravity says (steady). Measured from the position set with Ready.
//   twist = the shaft's turn around the vertical axis, + = left end forward. Gyroscope added up; it slowly
//           creeps back to the middle, because paddling left and right is even and the gyroscope drifts.
//
// A stroke has parts, and each is read from the movement:
//   catch = the blade goes into the water: the roll crosses `catchDeg` on that side. Its time is THE time of the
//           stroke (the two paddlers are compared on it).
//   pull  = while the blade is in the water, that end of the shaft moves back (the twist changes). How far it
//           moved is the stroke's length, how quickly (and how hard the phone was pushed) its power.
//   exit  = the blade comes out: the roll comes back under `exitShare` of the catch angle.
// Only dipping an end without pulling it back is a splash, not a stroke: you could not paddle a kayak like that.
//
// The first strokes after Ready are practice: from them the phone learns how big this player's strokes are, so
// that big and small people are judged against their own stroke. It also checks which way the shaft turns while
// pulling: if a phone reports its turning the other way round (so every pull looks like a push), the twist is
// flipped once, after the practice.
//
// No browser code here: it can be tested in Node, also on logged samples.

export type KayakSample = {
  /** Phone clock, milliseconds since 1970. */
  t: number;
  /** Gyroscope, degrees per second, around the phone's x, y and z axes. */
  rate: [number, number, number];
  /** The world's "up" in the phone's axes (unit vector), or null when unknown. */
  up: [number, number, number] | null;
  /** Whether `up` comes from the combined orientation sensor (trusted more during quick moves). */
  fused: boolean;
  /** How hard the phone is being pushed, without gravity (metres per second squared), or null when unknown. */
  accel: number | null;
};

export type DetectedStroke = {
  kind: KayakStrokeKind;
  side: KayakSide;
  /** Phone clock time of the catch (blade into the water). */
  catchAt: number;
  /** How long the blade was in the water (milliseconds). */
  duration: number;
  /** How far the blade was pulled back: degrees of shaft twist, and percent of this player's usual stroke. */
  lengthDeg: number;
  length: number;
  /** Deepest dip of the blade's end (degrees below level). */
  dip: number;
  /** 0..100 from the pull's speed, the push on the phone and the player's sensitivity. */
  power: number;
  /** 0..100: a long, deep enough stroke for this player = 100; a short dab = low. */
  quality: number;
  /** One of the practice strokes after Ready (the phone is still learning the player's stroke size). */
  practice: boolean;
  /** [ms from the catch, roll, twist, roll speed, twist speed, push, turn x, y, z, up x, y, z (×100)] before the catch to the exit. */
  trace: number[][];
};

type Point = {
  t: number;
  roll: number;
  twist: number;
  rollRate: number;
  twistRate: number;
  accel: number;
  rate: [number, number, number];
  up: [number, number, number] | null;
};

const DEG = 180 / Math.PI;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

export class KayakStrokeDetector {
  /** This player's own sensitivity (1 = 100 %), set from their profile. */
  playerSensitivity = 1;
  /** The phone lies too flat to tell which end is which (the gyroscope alone carries on meanwhile). */
  flat = true;
  private recent: Point[] = [];
  /** Roll before the neutral position is taken off, or null before the first usable reading. */
  private angle: number | null = null;
  private neutral: number | null = null;
  private yaw = 0;
  private lastT: number | null = null;
  private lastUp: [number, number, number] | null = null;
  /** The stroke going on: a blade is in the water. reach = how far forward that end is (degrees of twist). */
  /** pull: back from the furthest reach so far. push: forward from the furthest back so far (a back stroke, or a flipped phone). */
  private water: {
    dir: 1 | -1;
    catchAt: number;
    maxDip: number;
    reachMax: number;
    reachMin: number;
    low: number;
    push: number;
    peakAccel: number;
  } | null = null;
  /** 1, or -1 when practice showed that this phone reports the twist the other way round. */
  private twistDir: 1 | -1 = 1;
  /** Practice strokes so far, and what was learned from them (null = still practising). */
  private practice: { length: number; dip: number; pushed: boolean }[] = [];
  private own: { length: number; dip: number } | null = null;

  /** Sets the phone's position right now as "paddle level, straight". False when it cannot be read or is far from level. */
  calibrate(): boolean {
    if (this.angle === null || this.flat || Math.abs(this.angle) > TUNING.kayak.stroke.maxNeutralDeg) return false;
    this.neutral = this.angle;
    this.yaw = 0;
    this.water = null;
    this.practice = [];
    this.own = null;
    this.twistDir = 1;
    return true;
  }

  /** Forgets the neutral position and the learned stroke size (the player must press Ready again). */
  reset(): void {
    this.neutral = null;
    this.water = null;
    this.recent = [];
    this.practice = [];
    this.own = null;
  }

  get ready(): boolean {
    return this.neutral !== null;
  }

  /** Roll from neutral in degrees, + = right end down (0 before Ready). */
  get roll(): number {
    return this.angle === null || this.neutral === null ? 0 : this.angle - this.neutral;
  }

  /** Twist in degrees, + = left end forward (0 before Ready), within the limit shown on the big screen. */
  get twist(): number {
    const max = TUNING.kayak.stroke.twistMaxDeg;
    return this.neutral === null ? 0 : Math.max(-max, Math.min(max, this.yaw));
  }

  /** Which blade is in the water right now. */
  get inWater(): KayakSide | null {
    return this.water ? (this.water.dir > 0 ? 'right' : 'left') : null;
  }

  /** Practice strokes still to do before the phone knows the player's stroke size. */
  get practiceLeft(): number {
    return this.own ? 0 : TUNING.kayak.stroke.practiceStrokes - this.practice.length;
  }

  /** The player's usual stroke: twist length and dip in degrees (the defaults while still practising). */
  /** True when practice found that this phone reports the twist the other way round (for the log). */
  get twistFlipped(): boolean {
    return this.twistDir < 0;
  }

  get usual(): { length: number; dip: number } {
    const cfg = TUNING.kayak.stroke;
    return this.own ?? { length: cfg.defaultLengthDeg, dip: cfg.defaultDipDeg };
  }

  /** The blade counts as in the water from this dip (degrees): a share of the player's own usual dip. */
  private get catchDeg(): number {
    const cfg = TUNING.kayak.stroke;
    return Math.min(cfg.catchMaxDeg, Math.max(cfg.catchMinDeg, this.usual.dip * cfg.catchShare));
  }

  sample(s: KayakSample): DetectedStroke | null {
    const cfg = TUNING.kayak.stroke;
    const [wx, wy, wz] = s.rate;
    const up = s.up ?? this.lastUp;
    if (s.up) this.lastUp = s.up;
    const dt = this.lastT === null ? 0 : Math.min(100, Math.max(0, s.t - this.lastT));
    this.lastT = s.t;

    // Roll speed: the phone's turning around the direction the player faces (the screen's back, laid flat).
    // Twist speed: its turning around "up".
    let rollRate = -wz;
    let twistRate = 0;
    let measured: number | null = null;
    if (up) {
      const [ux, uy, uz] = up;
      const flatness = Math.sqrt(Math.max(0, 1 - uz * uz));
      if (flatness > 0.2) rollRate = -(-uz * ux * wx - uz * uy * wy + (1 - uz * uz) * wz) / flatness;
      twistRate = -(wx * ux + wy * uy + wz * uz) * cfg.twistSign * this.twistDir;
      // ux tells which end of the phone is on the player's left; uy how far the top end is above level.
      this.flat = !s.up || Math.abs(ux) < cfg.minUpright;
      if (!this.flat) measured = Math.sign(ux) * Math.asin(Math.max(-1, Math.min(1, uy))) * DEG;
    } else this.flat = true;
    rollRate *= cfg.sideSign;

    if (this.angle === null) {
      if (measured === null) return null;
      this.angle = measured;
    } else {
      this.angle += (rollRate * dt) / 1000;
      if (measured !== null) {
        const blendMs = s.fused ? cfg.gravityBlendFusedMs : cfg.gravityBlendMs;
        this.angle += (measured - this.angle) * (1 - Math.exp(-dt / blendMs));
      }
    }
    if (this.neutral === null) return null;
    this.yaw = (this.yaw + (twistRate * dt) / 1000) * Math.exp(-dt / cfg.twistCentreMs);

    const previous = this.recent.at(-1);
    const point: Point = { t: s.t, roll: this.roll, twist: this.yaw, rollRate, twistRate, accel: s.accel ?? 0, rate: s.rate, up: s.up };
    this.recent.push(point);
    const keep = cfg.traceBeforeMs + cfg.maxStrokeMs + 200;
    while (this.recent.length > 0 && this.recent[0].t < s.t - keep) this.recent.shift();

    if (!this.water) {
      if (!previous) return null;
      const catchDeg = this.catchDeg;
      for (const dir of [1, -1] as const) {
        const before = previous.roll * dir;
        const now = point.roll * dir;
        if (before >= catchDeg || now < catchDeg) continue;
        // The catch: the moment the roll crossed the line, between the last two readings.
        const catchAt = previous.t + ((catchDeg - before) / (now - before)) * (s.t - previous.t);
        // The reach: the furthest forward this end was just before going in.
        const reach = Math.max(...this.recent.filter((p) => p.t >= catchAt - cfg.reachLookbackMs).map((p) => -p.twist * dir));
        const at = -point.twist * dir;
        this.water = { dir, catchAt, maxDip: now, reachMax: reach, reachMin: at, low: at, push: 0, peakAccel: point.accel };
        break;
      }
      return null;
    }

    const w = this.water;
    const dip = point.roll * w.dir;
    const reach = -point.twist * w.dir;
    if (dip > w.maxDip) w.maxDip = dip;
    if (reach > w.reachMax) w.reachMax = w.reachMin = reach; // still reaching forward: the pull starts from here
    else if (reach < w.reachMin) w.reachMin = reach;
    if (reach < w.low) w.low = reach;
    else w.push = Math.max(w.push, reach - w.low);
    if (point.accel > w.peakAccel) w.peakAccel = point.accel;
    const catchDeg = this.catchDeg;
    if (dip >= catchDeg * cfg.exitShare && s.t - w.catchAt < cfg.maxStrokeMs) return null;

    // The exit: the blade is out. Judge the stroke.
    this.water = null;
    const duration = s.t - w.catchAt;
    if (w.maxDip < cfg.bigDipDeg || duration < cfg.minStrokeMs) return null; // too small: only big strokes count

    const usual = this.usual;
    const pull = Math.max(0, w.reachMax - w.reachMin);
    // While practising, a stroke pushed forward still counts: the phone may report its twist the other way round.
    const practice = this.own === null;
    const pushed = practice && w.push > pull;
    const lengthDeg = pushed ? w.push : pull;
    const quality = Math.round(100 * clamp01(lengthDeg / (usual.length * cfg.fullLengthShare)) * clamp01(w.maxDip / (usual.dip * cfg.fullDipShare)));
    const kind: KayakStrokeKind = lengthDeg >= cfg.minLengthDeg && quality >= cfg.splashBelowQuality ? 'forward' : 'splash';
    const pullSpeed = lengthDeg / (duration / 1000);
    const fromSpeed = clamp01((pullSpeed - cfg.minPullSpeed) / (cfg.maxPullSpeed - cfg.minPullSpeed));
    const fromPush = s.accel === null ? fromSpeed : clamp01((w.peakAccel - cfg.minAccel) / (cfg.maxAccel - cfg.minAccel));
    const blend = fromSpeed * (1 - cfg.accelWeight) + fromPush * cfg.accelWeight;
    const power = Math.min(100, Math.max(1, Math.round(Math.pow(blend, cfg.curveExponent) * this.playerSensitivity * 1000) / 10));

    // Practice: real strokes (pulled back, not just dipped) teach the phone this player's size.
    if (practice && lengthDeg >= cfg.minLengthDeg) {
      this.practice.push({ length: lengthDeg, dip: w.maxDip, pushed });
      if (this.practice.length >= cfg.practiceStrokes) {
        // Most practice strokes "pushed": this phone reports the twist the other way round.
        if (this.practice.filter((p) => p.pushed).length * 2 > this.practice.length) {
          this.twistDir = -1;
          this.yaw = -this.yaw;
        }
        this.own = {
          length: Math.min(cfg.ownLengthMaxDeg, Math.max(cfg.ownLengthMinDeg, median(this.practice.map((p) => p.length)))),
          dip: Math.min(cfg.ownDipMaxDeg, Math.max(cfg.ownDipMinDeg, median(this.practice.map((p) => p.dip)))),
        };
      }
    }

    let trace = this.recent.filter((p) => p.t >= w.catchAt - cfg.traceBeforeMs);
    const step = Math.ceil(trace.length / cfg.traceMaxSamples);
    if (step > 1) trace = trace.filter((_, i) => i % step === 0);
    return {
      kind,
      side: w.dir > 0 ? 'right' : 'left',
      catchAt: w.catchAt,
      duration: Math.round(duration),
      lengthDeg: Math.round(lengthDeg),
      length: Math.min(150, Math.round((lengthDeg / usual.length) * 100)),
      dip: Math.round(w.maxDip),
      power,
      quality,
      practice,
      trace: trace.map((p) => [
        Math.round(p.t - w.catchAt),
        Math.round(p.roll),
        Math.round(p.twist),
        Math.round(p.rollRate),
        Math.round(p.twistRate),
        Math.round(p.accel * 10) / 10,
        ...p.rate.map(Math.round),
        ...(p.up ?? [0, 0, 0]).map((v) => Math.round(v * 100)),
      ]),
    };
  }
}
