import type { KayakSide } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';

// Kayak: paddle stroke detection (KAYAK.md, phase K1).
//
// The phone is held sideways with both hands like the shaft of a paddle, screen towards the player.
// A stroke = one end of the phone dips down quickly. Like the badminton swing there is no button:
// the phone listens all the time.
//
// 1. Roll angle (how far the right end is below level) = the gyroscope's turning added up (quick), pulled
//    gently towards what gravity says (steady). Measured from the neutral position set with Ready.
// 2. A roll towards one side faster than `triggerSpeed` is watched. Its fastest moment is remembered:
//    the time (for judging "in sync") and the speed (strength).
// 3. When the roll slows down, it is a stroke on that side if the end really dipped (`dipDeg`) and the roll was
//    fast enough (`minRollSpeed`). Coming back up to level after a stroke is the same movement the other way,
//    but it ends level, not dipped, so it is not a stroke.
// 4. The same side counts again only after the phone came back towards level (`rearmDeg`).
//
// Everything works whichever way round the phone is held, and whichever sign a phone uses for gravity:
// "up" only tells which end is the player's left and how far the ends are from level.

export type KayakSample = {
  /** Phone clock, milliseconds since 1970. */
  t: number;
  /** Gyroscope, degrees per second, around the phone's x, y and z axes. */
  rate: [number, number, number];
  /** The world's "up" (or "down": the sign does not matter) in the phone's axes, unit vector, or null when unknown. */
  up: [number, number, number] | null;
  /** Whether `up` comes from the combined orientation sensor (trusted more during quick moves). */
  fused: boolean;
};

export type DetectedStroke = {
  side: KayakSide;
  /** 0..100 from the speed and the player's sensitivity. */
  strength: number;
  /** Fastest turn of the phone during the stroke (degrees per second). */
  speed: number;
  /** How far below level the end was when the stroke was judged (degrees). */
  dip: number;
  /** Phone clock time of the fastest moment. */
  at: number;
  /** [ms relative to the fastest moment, speed, roll speed towards the right, roll angle, turn x, y, z]. */
  trace: number[][];
};

/** rollRate: degrees per second towards "right end down". roll: degrees from neutral, + = right end down. */
type Point = { t: number; speed: number; rollRate: number; roll: number; rate: [number, number, number] };

const DEG = 180 / Math.PI;

export class KayakStrokeDetector {
  /** This player's own sensitivity (1 = 100 %), set from their profile. */
  playerSensitivity = 1;
  /** The phone lies too flat to tell which end is which (the gyroscope alone carries on meanwhile). */
  flat = true;
  private recent: Point[] = [];
  /** Roll angle before the neutral position is taken off, or null before the first usable reading. */
  private angle: number | null = null;
  private neutral: number | null = null;
  private lastT: number | null = null;
  private motion: { dir: 1 | -1; start: number; peak: Point; peakRoll: number } | null = null;
  private quietUntil = 0;
  /** Whether a stroke on the right (index 1) / left (index 0) may count: false until the phone came back to level. */
  private armed: [boolean, boolean] = [true, true];

  /** Sets the phone's position right now as "paddle level". False when it cannot be read or is far from level. */
  calibrate(): boolean {
    if (this.angle === null || this.flat || Math.abs(this.angle) > TUNING.kayak.stroke.maxNeutralDeg) return false;
    this.neutral = this.angle;
    this.motion = null;
    this.armed = [true, true];
    return true;
  }

  /** Forgets the neutral position (the player must press Ready again). */
  reset(): void {
    this.neutral = null;
    this.motion = null;
    this.recent = [];
  }

  get ready(): boolean {
    return this.neutral !== null;
  }

  /** Roll from neutral in degrees, + = right end down (0 before Ready). */
  get roll(): number {
    return this.angle === null || this.neutral === null ? 0 : this.angle - this.neutral;
  }

  sample(s: KayakSample): DetectedStroke | null {
    const cfg = TUNING.kayak.stroke;
    const [wx, wy, wz] = s.rate;
    const up = s.up;
    const dt = this.lastT === null ? 0 : Math.min(100, Math.max(0, s.t - this.lastT));
    this.lastT = s.t;

    // Roll speed: the phone's turning around the direction the player faces. That direction is the screen's
    // back, laid flat (with the screen exactly towards the player it is simply the turn around z).
    let rollRate = -wz;
    let measured: number | null = null;
    if (up) {
      const [ux, uy, uz] = up;
      const flatness = Math.sqrt(Math.max(0, 1 - uz * uz));
      if (flatness > 0.2) rollRate = -(-uz * ux * wx - uz * uy * wy + (1 - uz * uz) * wz) / flatness;
      // ux tells which end of the phone is on the player's left; uy how far the top end is above level.
      this.flat = Math.abs(ux) < cfg.minUpright;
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

    const point: Point = { t: s.t, speed: Math.hypot(wx, wy, wz), rollRate, roll: this.roll, rate: s.rate };
    this.recent.push(point);
    const keep = cfg.traceBeforeMs + cfg.maxStrokeMs + 200;
    while (this.recent.length > 0 && this.recent[0].t < s.t - keep) this.recent.shift();

    // Back near level: that side may stroke again.
    if (point.roll < cfg.rearmDeg) this.armed[1] = true;
    if (-point.roll < cfg.rearmDeg) this.armed[0] = true;

    if (s.t < this.quietUntil) return null;

    if (!this.motion) {
      if (Math.abs(rollRate) < cfg.triggerSpeed) return null;
      this.motion = { dir: rollRate > 0 ? 1 : -1, start: s.t, peak: point, peakRoll: Math.abs(rollRate) };
      return null;
    }

    const m = this.motion;
    const toward = rollRate * m.dir;
    if (toward > m.peakRoll) m.peakRoll = toward;
    if (toward > 0 && point.speed > m.peak.speed) m.peak = point;
    const dipped = point.roll * m.dir >= cfg.dipDeg;
    const released = toward < m.peakRoll * cfg.releaseRatio;
    const stopped = toward <= 0;
    const timedOut = s.t - m.start >= cfg.maxStrokeMs;
    if (!(released && dipped) && !stopped && !timedOut) return null;

    this.motion = null;
    const index = m.dir > 0 ? 1 : 0;
    if (!dipped || m.peakRoll < cfg.minRollSpeed || !this.armed[index]) return null;
    this.armed[index] = false;
    this.armed[1 - index] = true;
    this.quietUntil = s.t + cfg.cooldownMs;

    const peak = m.peak;
    const t = Math.min(1, Math.max(0, (peak.speed - cfg.minSpeed) / (cfg.maxSpeed - cfg.minSpeed)));
    const strength = Math.min(100, Math.max(1, Math.round(Math.pow(t, cfg.curveExponent) * this.playerSensitivity * 1000) / 10));
    return {
      side: m.dir > 0 ? 'right' : 'left',
      strength,
      speed: Math.round(peak.speed),
      dip: Math.round(point.roll * m.dir),
      at: peak.t,
      trace: this.recent
        .filter((p) => p.t >= peak.t - cfg.traceBeforeMs)
        .map((p) => [Math.round(p.t - peak.t), Math.round(p.speed), Math.round(p.rollRate), Math.round(p.roll), ...p.rate.map(Math.round)]),
    };
  }
}
