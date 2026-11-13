import type { KayakSide } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';

// Kayak: are the two paddlers in sync? (KAYAK.md, "Fair timing over Wi-Fi".)
// Each paddler has a fixed side (front = left, back = right), so only the timing matters: both blades in the
// water at the same moment = in sync (the boat goes straight); one paddler alone = the boat turns.
// Strokes are compared by when they happened on each phone (`at`, already in the server's clock), never by
// when their messages arrived. A stroke waits a short moment for the partner's stroke; the nearest one within
// `pairWindowMs` makes a pair, otherwise the stroke counts alone. No browser or network code here, so it can be
// tested in Node.

/** Seat 0 = front paddler, seat 1 = back paddler. */
export type Seat = 0 | 1;

export type SeatStroke = {
  seat: Seat;
  side: KayakSide;
  /** 0..100. */
  strength: number;
  /** When the stroke happened (server clock, milliseconds). */
  at: number;
};

/** sync = catches close together. apart = both paddled, but too far apart. */
export type PairVerdict = 'sync' | 'apart';

export type StrokePair<T extends SeatStroke> = {
  front: T;
  back: T;
  /** Back paddler's time minus front paddler's, milliseconds: + = the back paddler was later. */
  gap: number;
  verdict: PairVerdict;
};

export function judgePair(front: SeatStroke, back: SeatStroke): { gap: number; verdict: PairVerdict } {
  const gap = back.at - front.at;
  const verdict = Math.abs(gap) <= TUNING.kayak.sync.windowMs ? 'sync' : 'apart';
  return { gap, verdict };
}

export class StrokeSync<T extends SeatStroke> {
  /** Strokes still waiting for the partner's. */
  private waiting: T[] = [];

  /** A new stroke: returns the pair it makes with the partner's nearest waiting stroke, or null (it waits). */
  add(stroke: T): StrokePair<T> | null {
    const cfg = TUNING.kayak.sync;
    let best: T | null = null;
    for (const other of this.waiting) {
      if (other.seat === stroke.seat || Math.abs(other.at - stroke.at) > cfg.pairWindowMs) continue;
      if (!best || Math.abs(other.at - stroke.at) < Math.abs(best.at - stroke.at)) best = other;
    }
    if (!best) {
      this.waiting.push(stroke);
      return null;
    }
    this.waiting.splice(this.waiting.indexOf(best), 1);
    const front = stroke.seat === 0 ? stroke : best;
    const back = stroke.seat === 0 ? best : stroke;
    return { front, back, ...judgePair(front, back) };
  }

  /** Strokes whose partner did not come in time (now = server clock): they count alone. */
  expire(now: number): T[] {
    const cfg = TUNING.kayak.sync;
    const alone = this.waiting.filter((s) => now >= s.at + cfg.pairWindowMs + cfg.syncWaitMs);
    if (alone.length > 0) this.waiting = this.waiting.filter((s) => !alone.includes(s));
    return alone;
  }

  clear(): void {
    this.waiting = [];
  }
}
