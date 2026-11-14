import '../ui/kayak.css';
import type { KayakPaddle, KayakSide, KayakStroke, KayakStrokeKind, PlayerInfo } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { StrokeSync, type PairVerdict, type Seat, type SeatStroke } from './sync.ts';

// Kayak stroke test on the big screen (KAYAK.md, phase K1): a test bench, not the game yet.
// Each paddler has a fixed side: the front paddler paddles only on the left, the back paddler only on the right.
// Left: each player's paddle, seen from behind the paddler, moving live with their phone (a blade under the wavy
// line is in the water). Right: a timeline with a lane per paddler. Every stroke is a mark at the moment of its
// catch: taller = more power, wider = longer, paler = lower quality; a small ring = a splash (dipped, not pulled
// back). Both catches close together are joined: green = in sync (the boat goes straight), with the gap in
// milliseconds. A stroke with no partner = that paddler alone, so the boat turns (purple, with an arrow). The gap is measured between the phones' own catch times, so Wi-Fi delay does not matter; each
// phone's delay is shown on its card to prove it.

type StrokeMsg = KayakStroke & { playerId: string; receivedAt: number };

type MarkState = 'waiting' | 'alone' | 'splash' | 'practice' | PairVerdict;

type Mark = SeatStroke & {
  state: MarkState;
  kind: KayakStrokeKind;
  /** Percent of the player's usual stroke, and 0..100. */
  length: number;
  quality: number;
  /** The partner's mark and the gap to it (this one minus the partner, ms), once paired. */
  partner: Mark | null;
  gap: number;
  /** For the log. */
  delay: number | null;
  clockError: number | null;
};

type Pose = {
  /** What is drawn (degrees), following the target smoothly. */
  roll: number;
  twist: number;
  /** The latest from the phone. */
  targetRoll: number;
  targetTwist: number;
  ready: boolean;
  practiceLeft: number;
  /** A stroke from the Mac keyboard being played. */
  key: { side: KayakSide; start: number } | null;
};

type Card = { root: HTMLElement; name: HTMLElement; last: HTMLElement; detail: HTMLElement; stats: HTMLElement };

const SEAT_NAMES = ['Front · left side', 'Back · right side'] as const;
/** Each seat's fixed side: the front paddler paddles on the left, the back paddler on the right. */
const SEAT_SIDE: readonly KayakSide[] = ['left', 'right'];
/** A stroke on the left alone turns the boat right, and the other way round. */
const TURN_TEXT = ['Front alone → turns right', 'Back alone → turns left'] as const;
const TURN_ARROW = ['↱', '↰'] as const;
const COLOURS: Record<MarkState, string> = {
  waiting: '#8aa4b8',
  alone: '#9c36b5',
  splash: '#8aa4b8',
  practice: '#4dabf7',
  sync: '#2f9e44',
  apart: '#f08c00',
};
const RAD = Math.PI / 180;

function el(tag: string, className: string, parent: HTMLElement, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function newPose(): Pose {
  return { roll: 0, twist: 0, targetRoll: 0, targetTwist: 0, ready: false, practiceLeft: 0, key: null };
}

export class StrokeLab {
  /** Called with every judged pair, for the log (logs/kayak-strokes.jsonl). */
  onPair: ((entry: Record<string, unknown>) => void) | null = null;

  private readonly root: HTMLElement;
  private readonly roomEl: HTMLElement;
  private readonly verdictEl: HTMLElement;
  private readonly teamEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly cards: Card[] = [];
  private readonly sync = new StrokeSync<Mark>();
  private running = false;
  /** The two paddlers: the first two players in the lobby (null = empty seat, Mac keys only). */
  private seats: (PlayerInfo | null)[] = [null, null];
  private poses: Pose[] = [newPose(), newPose()];
  private marks: Mark[] = [];
  private counts = [0, 0];
  /** Strokes each paddler made alone (turns). */
  private alone = [0, 0];
  /** Finished pairs (gap = back minus front) for the team's numbers. */
  private pairs: { gap: number; verdict: PairVerdict }[] = [];
  private verdictAt = 0;
  private lastFrame = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'kayak-screen';
    this.root.hidden = true;
    const head = el('div', 'kayak-head', this.root);
    el('h1', '', head, 'Kayak · stroke test');
    const line = el('p', '', head, 'Room ');
    this.roomEl = el('b', '', line, '····');
    line.append(' · front paddler paddles only on the LEFT, back paddler only on the RIGHT · press Ready, 4 practice strokes, then paddle together · Esc back');
    el(
      'p',
      '',
      head,
      'Green = both at once (straight) · purple = one alone (turns) · taller = more power · wider = longer · ring = splash. Mac keys: A front, L back, T = the river.',
    );
    this.verdictEl = el('div', 'kayak-verdict', this.root);
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'kayak-timeline';
    this.root.append(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    const cardsEl = el('div', 'kayak-cards', this.root);
    for (let seat = 0; seat < 2; seat++) {
      const root = el('div', 'kayak-card', cardsEl);
      this.cards.push({
        root,
        name: el('div', 'kayak-name', root),
        last: el('div', 'kayak-last', root, 'Waiting for a stroke…'),
        detail: el('div', 'kayak-detail', root),
        stats: el('div', 'kayak-detail', root),
      });
    }
    this.teamEl = el('div', 'kayak-team', this.root);
    document.body.append(this.root);
    this.renderSeats();
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  start(): void {
    this.root.hidden = false;
    if (this.running) return;
    this.running = true;
    this.marks = [];
    this.pairs = [];
    this.counts = [0, 0];
    this.alone = [0, 0];
    this.poses = [newPose(), newPose()];
    this.sync.clear();
    this.verdictEl.textContent = '';
    this.teamEl.textContent = '';
    for (const card of this.cards) {
      card.last.textContent = 'Waiting for a stroke…';
      card.last.className = 'kayak-last';
      card.detail.textContent = card.stats.textContent = '';
    }
    this.lastFrame = performance.now();
    const loop = (): void => {
      if (!this.running) return;
      this.tick();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop(): void {
    this.running = false;
    this.root.hidden = true;
  }

  setRoom(room: string): void {
    this.roomEl.textContent = room;
  }

  setPlayers(players: PlayerInfo[]): void {
    this.seats = [players[0] ?? null, players[1] ?? null];
    this.renderSeats();
  }

  /** Where a phone's paddle shaft is right now (about 30 times a second). */
  onPaddle(msg: KayakPaddle & { playerId: string }): void {
    const seat = this.seats.findIndex((p) => p?.id === msg.playerId);
    if (seat < 0) return;
    const pose = this.poses[seat];
    pose.targetRoll = msg.roll;
    pose.targetTwist = msg.twist;
    pose.ready = msg.ready;
    pose.practiceLeft = msg.practiceLeft;
  }

  /** A finished stroke from a phone. */
  onStroke(msg: StrokeMsg): void {
    const seat = this.seats.findIndex((p) => p?.id === msg.playerId);
    if (seat < 0) return;
    // Before the phone's first clock sync its own time cannot be used: take the arrival time instead.
    const synced = msg.clockError !== null;
    const at = synced ? msg.catchAt : msg.receivedAt - msg.duration;
    const delay = synced ? Math.max(0, Math.round(msg.receivedAt - (msg.catchAt + msg.duration))) : null;
    // The side the phone saw does not matter: each seat paddles on its own side.
    this.addStroke(seat as Seat, msg.kind, msg.practice, msg.length, msg.power, msg.quality, at, delay, msg.clockError);
    this.cards[seat].detail.textContent =
      `in the water ${msg.duration} ms · pulled ${msg.lengthDeg}° · dipped ${msg.dip}° · ` +
      (delay === null ? 'clock not synced yet' : `arrived ${delay} ms after the blade came out · clock ±${msg.clockError} ms`) +
      ` · ${msg.fused ? 'orientation sensor' : 'gravity only'}`;
  }

  /** A forward stroke from the Mac keyboard (testing without phones). */
  keyStroke(seat: Seat): void {
    const lab = TUNING.kayak.lab;
    this.poses[seat].key = { side: SEAT_SIDE[seat], start: performance.now() };
    this.addStroke(seat, 'forward', false, lab.keyLength, lab.keyPower, lab.keyQuality, Date.now(), 0, 0);
    this.cards[seat].detail.textContent = 'From the Mac keyboard';
  }

  private addStroke(
    seat: Seat,
    kind: KayakStrokeKind,
    practice: boolean,
    length: number,
    power: number,
    quality: number,
    at: number,
    delay: number | null,
    clockError: number | null,
  ): void {
    const state: MarkState = kind === 'splash' ? 'splash' : practice ? 'practice' : 'waiting';
    const side = SEAT_SIDE[seat];
    const mark: Mark = { seat, side, strength: power, at, state, kind, length, quality, partner: null, gap: 0, delay, clockError };
    this.marks.push(mark);
    const card = this.cards[seat];
    if (kind === 'splash') {
      card.last.textContent = 'Splash: dipped, not pulled back';
      card.last.className = 'kayak-last splash';
      return;
    }
    this.counts[seat]++;
    card.last.textContent = `${practice ? 'Practice stroke' : 'Stroke'} · length ${Math.round(length)} % · power ${Math.round(power)} % · quality ${Math.round(quality)} %`;
    card.last.className = `kayak-last ${side}`;
    card.stats.textContent = `${this.counts[seat]} strokes`;
    if (practice) return;

    const pair = this.sync.add(mark);
    if (!pair) return;
    const { front, back, gap, verdict } = pair;
    front.state = back.state = verdict;
    front.partner = back;
    back.partner = front;
    back.gap = gap;
    front.gap = -gap;
    this.pairs.push({ gap, verdict });
    this.showVerdict(verdict, gap);
    this.renderTeam();
    this.onPair?.({
      t: Math.round(front.at),
      front: this.seats[0]?.name ?? 'keyboard',
      back: this.seats[1]?.name ?? 'keyboard',
      gap: Math.round(gap),
      verdict,
      lengths: [Math.round(front.length), Math.round(back.length)],
      powers: [Math.round(front.strength), Math.round(back.strength)],
      qualities: [Math.round(front.quality), Math.round(back.quality)],
      delays: [front.delay, back.delay],
      clockErrors: [front.clockError, back.clockError],
      windowMs: TUNING.kayak.sync.windowMs,
    });
  }

  private nameOf(seat: number): string {
    return this.seats[seat]?.name ?? SEAT_NAMES[seat];
  }

  private showVerdict(verdict: PairVerdict, gap: number): void {
    const ms = Math.abs(Math.round(gap));
    const first = this.nameOf(gap > 0 ? 0 : 1);
    this.verdictEl.textContent = verdict === 'sync' ? `IN SYNC! · ${ms} ms` : `${ms} ms apart · ${first} was first`;
    this.verdictEl.className = `kayak-verdict ${verdict} show`;
    this.verdictAt = performance.now();
  }

  /** A stroke whose partner did not come: that paddler alone, so the boat turns. */
  private showTurn(seat: Seat): void {
    this.alone[seat]++;
    this.verdictEl.textContent = `${TURN_ARROW[seat]} ${TURN_TEXT[seat]}`;
    this.verdictEl.className = 'kayak-verdict turn show';
    this.verdictAt = performance.now();
    this.renderTeam();
  }

  private renderSeats(): void {
    this.cards.forEach((card, seat) => {
      const player = this.seats[seat];
      card.name.textContent = player
        ? `${SEAT_NAMES[seat]} · ${player.name}${player.connected ? '' : ' (away)'}`
        : `${SEAT_NAMES[seat]} · no phone (Mac key ${seat === 0 ? 'A' : 'L'})`;
      card.name.style.setProperty('--colour', player?.colour ?? '#b8c8da');
      card.root.classList.toggle('away', !player?.connected);
    });
  }

  private renderTeam(): void {
    const recent = this.pairs.slice(-TUNING.kayak.lab.statsPairs);
    const inSync = recent.filter((p) => p.verdict === 'sync').length;
    let text = recent.length ? `${this.pairs.length} pairs · ${Math.round((inSync / recent.length) * 100)} % in sync (last ${recent.length})` : 'No pairs yet';
    text += ` · turns: ${this.alone[0]} ↱ ${this.alone[1]} ↰`;
    if (recent.length >= 3) {
      const mean = recent.reduce((sum, p) => sum + p.gap, 0) / recent.length;
      const ms = Math.abs(Math.round(mean));
      text += ms < 10 ? ' · nobody is ahead on average' : ` · ${this.nameOf(mean > 0 ? 0 : 1)} catches ${ms} ms earlier on average`;
    }
    this.teamEl.textContent = text;
  }

  // ---------- Drawing ----------

  private tick(): void {
    const lab = TUNING.kayak.lab;
    const now = Date.now(); // the Mac's clock is the server's clock
    const frame = performance.now();
    const dt = Math.min(0.1, (frame - this.lastFrame) / 1000);
    this.lastFrame = frame;
    for (const mark of this.sync.expire(now)) {
      mark.state = 'alone';
      this.showTurn(mark.seat);
    }
    this.marks = this.marks.filter((m) => now - m.at < (lab.timelineSeconds + 1) * 1000);
    if (frame - this.verdictAt > lab.verdictMs) this.verdictEl.classList.remove('show');

    // The paddles follow the phones (or play a keyboard stroke).
    for (const pose of this.poses) {
      let roll = pose.targetRoll;
      let twist = pose.targetTwist;
      if (pose.key) {
        const p = (frame - pose.key.start) / lab.keyStrokeMs;
        if (p >= 1) pose.key = null;
        else {
          const dir = pose.key.side === 'left' ? -1 : 1;
          roll = dir * lab.keyDipDeg * Math.sin(Math.PI * p);
          twist = -dir * lab.keyTwistDeg * Math.cos(Math.PI * p);
        }
      }
      const blend = 1 - Math.exp(-lab.paddleFollow * dt);
      pose.roll += (roll - pose.roll) * blend;
      pose.twist += (twist - pose.twist) * blend;
    }

    const canvas = this.canvas;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    const paddleW = Math.min(340, w * 0.28);
    const x0 = paddleW + 46;
    const x1 = w - 24;
    const laneH = h / 2;
    const x = (t: number): number => x1 - ((now - t) / (lab.timelineSeconds * 1000)) * (x1 - x0);
    const centre = (seat: number): number => laneH * (seat + 0.5);
    const reach = (laneH / 2 - 16) * 0.92;

    c.textBaseline = 'middle';
    for (const seat of [0, 1]) {
      const y = centre(seat);
      // Lane and its centre line.
      c.fillStyle = 'rgba(255, 255, 255, 0.45)';
      c.beginPath();
      c.roundRect(x0 - 34, y - reach - 6, x1 - x0 + 46, reach * 2 + 12, 18);
      c.fill();
      c.strokeStyle = 'rgba(31, 50, 71, 0.35)';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x0, y);
      c.lineTo(x1, y);
      c.stroke();
      c.font = '800 16px ui-rounded, system-ui, sans-serif';
      c.fillStyle = 'rgba(31, 50, 71, 0.55)';
      c.textAlign = 'center';
      c.fillText(seat === 0 ? 'L' : 'R', x0 - 17, y);
      this.drawPaddle(c, paddleW / 2 + 4, y - reach * 0.12, Math.min(paddleW * 0.44, reach * 1.5), seat, frame);
    }

    // One thin line per second.
    c.strokeStyle = 'rgba(31, 50, 71, 0.12)';
    c.lineWidth = 1;
    for (let s = 1; s < lab.timelineSeconds; s++) {
      const gx = x(now - s * 1000);
      c.beginPath();
      c.moveTo(gx, 8);
      c.lineTo(gx, h - 8);
      c.stroke();
    }

    // Pairs: a line between the two marks with the gap.
    c.textAlign = 'center';
    for (const mark of this.marks) {
      if (mark.seat !== 0 || !mark.partner) continue;
      const xa = x(mark.at);
      const xb = x(mark.partner.at);
      if (Math.max(xa, xb) < x0) continue;
      c.strokeStyle = COLOURS[mark.state];
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(Math.max(x0, xa), centre(0));
      c.lineTo(Math.max(x0, xb), centre(1));
      c.stroke();
      const label = `${Math.abs(Math.round(mark.gap))} ms`;
      const lx = Math.max(x0 + 30, (xa + xb) / 2);
      c.font = '900 17px ui-rounded, system-ui, sans-serif';
      const tw = c.measureText(label).width + 16;
      c.fillStyle = COLOURS[mark.state];
      c.beginPath();
      c.roundRect(lx - tw / 2, laneH - 14, tw, 28, 14);
      c.fill();
      c.fillStyle = '#ffffff';
      c.fillText(label, lx, laneH + 1);
    }

    // The strokes themselves.
    for (const mark of this.marks) {
      const mx = x(mark.at);
      if (mx < x0) continue;
      const y = centre(mark.seat);
      if (mark.kind === 'splash') {
        c.strokeStyle = COLOURS.splash;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(mx, y, 7, 0, Math.PI * 2);
        c.stroke();
        continue;
      }
      const size = 22 + (mark.strength / 100) * (reach - 22);
      const width = 7 + (Math.min(130, mark.length) / 100) * 13;
      c.fillStyle = COLOURS[mark.state];
      c.globalAlpha = 0.45 + 0.55 * (mark.quality / 100);
      c.beginPath();
      c.roundRect(mx - width / 2, y - size / 2, width, size, Math.min(8, width / 2));
      c.fill();
      c.globalAlpha = 1;
      if (mark.state === 'alone') {
        c.font = '900 22px ui-rounded, system-ui, sans-serif';
        c.fillStyle = COLOURS.alone;
        c.fillText(TURN_ARROW[mark.seat], mx, y - size / 2 - 14);
      }
    }
  }

  /**
   * A paddle seen from behind the paddler: it tilts with the phone's roll; an end that reaches forward (twist) is
   * further away, so its blade is drawn smaller. A blade under the wavy line is in the water.
   */
  private drawPaddle(c: CanvasRenderingContext2D, cx: number, cy: number, half: number, seat: number, frame: number): void {
    const pose = this.poses[seat];
    const player = this.seats[seat];
    const colour = player?.colour ?? '#8aa4b8';
    const roll = Math.max(-70, Math.min(70, pose.roll)) * RAD;
    const twist = Math.max(-70, Math.min(70, pose.twist)) * RAD;
    const span = half * (0.55 + 0.45 * Math.cos(twist));
    const waterY = cy + Math.sin(TUNING.kayak.lab.waterDeg * RAD) * half;

    // Water.
    c.strokeStyle = '#3bc9db';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.beginPath();
    for (let i = 0; i <= 24; i++) {
      const wx = cx - half * 1.1 + (i / 24) * half * 2.2;
      const wy = waterY + Math.sin(i * 1.3 + frame / 320) * 2.5;
      if (i === 0) c.moveTo(wx, wy);
      else c.lineTo(wx, wy);
    }
    c.stroke();

    // Shaft.
    const ends = [-1, 1].map((end) => ({
      end,
      x: cx + end * span * Math.cos(roll),
      y: cy + end * span * Math.sin(roll),
      // + twist = the left end is forward (further away, smaller).
      scale: 1 + end * 0.3 * Math.sin(twist),
    }));
    c.strokeStyle = '#1f3247';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(ends[0].x, ends[0].y);
    c.lineTo(ends[1].x, ends[1].y);
    c.stroke();
    for (const e of ends) {
      const wet = e.y > waterY;
      c.fillStyle = wet ? colour : '#ffffff';
      c.strokeStyle = colour;
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(e.x, e.y, half * 0.13 * e.scale, half * 0.22 * e.scale, roll, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // What the paddler should do now.
    const hint = !player ? '' : !pose.ready ? 'Press Ready on the phone' : pose.practiceLeft > 0 ? `Practice: ${pose.practiceLeft} to go` : '';
    if (hint) {
      c.font = '800 17px ui-rounded, system-ui, sans-serif';
      c.fillStyle = '#1f3247';
      c.textAlign = 'center';
      c.fillText(hint, cx, cy - half * 0.62);
    }
  }
}
