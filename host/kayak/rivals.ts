import { TUNING } from '../../shared/tuning.ts';
import { Boat, type Bump } from './boat.ts';
import { gateCrossing, type River } from './river.ts';

// Kayak: the computer's boats (KAYAK.md). Each is a real boat with the same physics as the players': it moves
// only by its two paddlers' strokes. Both together = straight and fast, one alone = a turn, exactly as for the
// players. The "brain" picks a line down the river (through the gates, round rocks and the kraken, one way of
// each fork) and decides, stroke by stroke, whether both paddle or only one. No drawing here: testable in Node.

export type RivalLevel = keyof typeof TUNING.kayak.rivals.levels;
/** Something in the water to keep clear of (the kraken): where, and how wide a berth. */
export type Hazard = { x: number; z: number; r: number };

export class Rival {
  readonly boat = new Boat();
  readonly name: string;
  readonly colour: string;
  /** Penalty seconds (missed gates) and the race time at which it crossed the finish line (null = still racing). */
  penalty = 0;
  finishedAt: number | null = null;
  /** Race time of each paddler's last stroke (front, back), for the drawing. */
  readonly strokeAt: [number, number] = [-9, -9];
  private gateOpen: boolean[] = [];
  private nextStroke = 0;
  /** Which way it takes at each fork. */
  private ways: ('fast' | 'safe')[] = [];
  private readonly lane: number;
  private readonly back: number;

  constructor(
    private readonly river: River,
    index: number,
    private readonly level: RivalLevel,
  ) {
    const cfg = TUNING.kayak.rivals;
    this.name = cfg.names[index % cfg.names.length];
    this.colour = cfg.colours[index % cfg.colours.length];
    this.lane = cfg.lanes[index % cfg.lanes.length];
    this.back = cfg.backs[index % cfg.backs.length];
    this.place();
  }

  /** Back to the start, beside the player's boat. */
  place(): void {
    const river = this.river;
    const s = -TUNING.kayak.river.startPad - this.back;
    this.boat.place(river, s);
    const point = river.at(s);
    this.boat.x += Math.cos(point.dir) * this.lane;
    this.boat.z += Math.sin(point.dir) * this.lane;
    this.boat.d = this.lane;
    this.penalty = 0;
    this.finishedAt = null;
    this.strokeAt[0] = this.strokeAt[1] = -9;
    this.gateOpen = river.gates.map(() => true);
    this.nextStroke = 0.15 + Math.random() * 0.4;
    const fastShare = TUNING.kayak.rivals.levels[this.level].fastShare;
    this.ways = river.forks.map(() => (Math.random() < fastShare ? 'fast' : 'safe'));
  }

  /** Total time so far or at the finish (race seconds + penalties). */
  total(raceTime: number): number {
    return (this.finishedAt ?? raceTime) + this.penalty;
  }

  /** Where across the river it wants to be right now (d, metres to the right of the middle). */
  private targetD(hazard: Hazard | null): number {
    const river = this.river;
    const s = this.boat.s;
    const d = this.boat.d;
    const half = river.at(s + 4).half;
    let lo = -(half - 1.4);
    let hi = half - 1.4;
    let target = Math.max(lo, Math.min(hi, this.lane));

    // The next gate, when it is near.
    const gateIndex = river.gates.findIndex((gate, i) => this.gateOpen[i] && gate.s > s - 0.5);
    const gate = gateIndex >= 0 ? river.gates[gateIndex] : null;
    if (gate && gate.s - s < 28) target = gate.d;

    // A fork: its own way, from well before the island's tip.
    river.forks.forEach((fork, i) => {
      if (s < fork.from - 40 || s > fork.to - 2) return;
      // Once past the island's tip it is in the way it is in: no crossing over the island.
      const here = river.wayAt(s, d);
      if (here && here.way !== 'island') this.ways[i] = here.way;
      const tip = TUNING.kayak.river.islandTip;
      const island = river.islandAt(Math.max(fork.from + tip, Math.min(fork.to - tip, s + 8)));
      if (!island) return;
      const bank = river.at(Math.max(fork.from, s + 4)).half;
      const side = this.ways[i] === 'fast' ? fork.fast : -fork.fast;
      const inner = island.c + side * (island.w + 1.1);
      const outer = side * (bank - 1.1);
      lo = Math.min(inner, outer);
      hi = Math.max(inner, outer);
      target = (inner + outer) / 2;
    });

    // Rocks just ahead on its line: pass on the side it is already on.
    for (const rock of river.rocks) {
      const ahead = rock.s - s;
      if (ahead < -1 || ahead > 13) continue;
      const clear = rock.r + 1.7;
      if (Math.abs(rock.d - target) > clear) continue;
      let side = d >= rock.d ? 1 : -1;
      if (rock.d + side * clear > hi || rock.d + side * clear < lo) side = -side;
      target = rock.d + side * clear;
    }

    // The kraken (or its warning) ahead.
    if (hazard) {
      const at = river.locate(hazard.x, hazard.z, s + 10);
      const ahead = at.s - s;
      if (ahead > -1 && ahead < 24 && Math.abs(at.d - target) < hazard.r) {
        let side = d >= at.d ? 1 : -1;
        if (at.d + side * hazard.r > hi || at.d + side * hazard.r < lo) side = -side;
        target = at.d + side * hazard.r;
      }
    }
    return Math.max(lo, Math.min(hi, target));
  }

  /**
   * One step of the physics clock. raceTime = seconds since the race began, playerS = where the player's boat
   * is (to ease off or hurry). Returns what it bumped into, if anything.
   */
  step(dt: number, raceTime: number, playerS: number, hazard: Hazard | null): Bump | null {
    const cfg = TUNING.kayak.rivals;
    const level = cfg.levels[this.level];
    const river = this.river;
    const boat = this.boat;
    if (this.finishedAt === null && raceTime >= this.nextStroke) {
      const target = this.targetD(hazard);
      const wanted = river.at(boat.s + 4).dir + Math.max(-0.7, Math.min(0.7, Math.atan2(target - boat.d, cfg.lookAhead)));
      let off = wanted - boat.heading;
      off = Math.atan2(Math.sin(off), Math.cos(off));
      const size = level.size * (0.9 + Math.random() * 0.2);
      if (Math.abs(off) > (cfg.steerDeg * Math.PI) / 180) {
        // Only one paddles: the front paddler (left side) turns the boat right, the back paddler left.
        const seat = off > 0 ? 0 : 1;
        boat.stroke(seat, size);
        this.strokeAt[seat] = raceTime;
      } else {
        const front = boat.stroke(0, size);
        const back = boat.stroke(1, size);
        if (Math.random() < level.together) boat.inSync(front, back);
        this.strokeAt[0] = this.strokeAt[1] = raceTime;
      }
      const gap = boat.s - playerS;
      const pace = gap > cfg.leadRest ? cfg.restTimes : gap < -cfg.behindRush ? cfg.rushTimes : 1;
      this.nextStroke = raceTime + level.strokeEvery * pace * (0.92 + Math.random() * 0.16);
    }
    const was = { s: boat.s, d: boat.d };
    const bump = boat.step(dt, river);
    river.gates.forEach((gate, i) => {
      if (!this.gateOpen[i]) return;
      const result = gateCrossing(gate, was, boat);
      if (!result) return;
      this.gateOpen[i] = false;
      if (result === 'missed') this.penalty += TUNING.kayak.river.missSeconds;
    });
    if (this.finishedAt === null && boat.s >= river.length) this.finishedAt = raceTime;
    return bump;
  }
}

/** Two boats that touch push each other apart and share the speed they met with. */
export function bumpBoats(a: Boat, b: Boat): boolean {
  const reach = TUNING.kayak.rivals.radius * 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const distance = Math.hypot(dx, dz);
  if (distance >= reach || distance < 1e-6) return false;
  const nx = dx / distance;
  const nz = dz / distance;
  const over = (reach - distance) / 2;
  a.x -= nx * over;
  a.z -= nz * over;
  b.x += nx * over;
  b.z += nz * over;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing > 0) {
    a.vx -= nx * closing * 0.6;
    a.vz -= nz * closing * 0.6;
    b.vx += nx * closing * 0.6;
    b.vz += nz * closing * 0.6;
  }
  return true;
}
