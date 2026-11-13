import '../ui/kayak.css';
import type { KayakSide, KayakStroke, PlayerInfo } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { StrokeSync, type PairVerdict, type Seat, type SeatStroke } from './sync.ts';

// Kayak stroke test on the big screen (KAYAK.md, phase K1): a test bench, not the game yet.
// Two paddles and a timeline. Every stroke from a phone appears as a mark (above the line = left, below = right,
// taller = stronger). Two paddlers' strokes close together are joined: green = in sync, with the gap in
// milliseconds. The gap is measured between the phones' own stroke times, so Wi-Fi delay does not matter;
// each phone's delay is shown on its card to prove it.

type StrokeMsg = KayakStroke & { playerId: string; receivedAt: number };

type Mark = SeatStroke & {
  state: 'waiting' | 'alone' | PairVerdict;
  /** The partner's mark and the gap to it (this one minus the partner, ms), once paired. */
  partner: Mark | null;
  gap: number;
  /** For the log. */
  delay: number | null;
  clockError: number | null;
};

type Card = { root: HTMLElement; name: HTMLElement; last: HTMLElement; detail: HTMLElement; stats: HTMLElement };

const SEAT_NAMES = ['Front paddler', 'Back paddler'] as const;
const COLOURS: Record<Mark['state'], string> = {
  waiting: '#8aa4b8',
  alone: '#8aa4b8',
  sync: '#2f9e44',
  apart: '#f08c00',
  opposite: '#e03131',
};

function el(tag: string, className: string, parent: HTMLElement, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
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
  private marks: Mark[] = [];
  private counts = [0, 0];
  /** Finished pairs (gap = back minus front) for the team's numbers. */
  private pairs: { gap: number; verdict: PairVerdict }[] = [];
  private verdictAt = 0;
  /** Each paddle's last stroke, for its little dip animation. */
  private lastStroke: ({ side: KayakSide; time: number } | null)[] = [null, null];

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'kayak-screen';
    this.root.hidden = true;
    const head = el('div', 'kayak-head', this.root);
    el('h1', '', head, 'Kayak · stroke test');
    const line = el('p', '', head, 'Room ');
    this.roomEl = el('b', '', line, '····');
    line.append(' · hold the phone sideways like a paddle, press Ready, then paddle together · Esc back to the cube');
    el('p', '', head, 'Above the line = left stroke, below = right. Green = in sync. Mac keys: A D front paddler, J L back paddler.');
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
    this.sync.clear();
    this.verdictEl.textContent = '';
    this.teamEl.textContent = '';
    for (const card of this.cards) {
      card.last.textContent = 'Waiting for a stroke…';
      card.last.className = 'kayak-last';
      card.detail.textContent = card.stats.textContent = '';
    }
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

  /** A stroke from a phone. */
  onStroke(msg: StrokeMsg): void {
    const seat = this.seats.findIndex((p) => p?.id === msg.playerId);
    if (seat < 0) return;
    // Before the phone's first clock sync its own time cannot be used: take the arrival time instead.
    const at = msg.clockError === null ? msg.receivedAt : msg.at;
    const delay = msg.clockError === null ? null : Math.max(0, msg.receivedAt - msg.at);
    this.addStroke(seat as Seat, msg.side, msg.strength, at, delay, msg.clockError);
    const card = this.cards[seat];
    card.detail.textContent =
      `${msg.speed}°/s · dipped ${msg.dip}° · ` +
      (delay === null ? 'clock not synced yet' : `arrived ${delay} ms after the stroke · clock ±${msg.clockError} ms`) +
      ` · ${msg.fused ? 'orientation sensor' : 'gravity only'}`;
  }

  /** A stroke from the Mac keyboard (testing without phones). */
  keyStroke(seat: Seat, side: KayakSide): void {
    this.addStroke(seat, side, TUNING.kayak.lab.keyStrength, Date.now(), 0, 0);
    this.cards[seat].detail.textContent = 'From the Mac keyboard';
  }

  private addStroke(seat: Seat, side: KayakSide, strength: number, at: number, delay: number | null, clockError: number | null): void {
    const mark: Mark = { seat, side, strength, at, state: 'waiting', partner: null, gap: 0, delay, clockError };
    this.marks.push(mark);
    this.counts[seat]++;
    this.lastStroke[seat] = { side, time: performance.now() };
    const card = this.cards[seat];
    card.last.textContent = `${side === 'left' ? '◀ LEFT' : 'RIGHT ▶'} · ${Math.round(strength)} %`;
    card.last.className = `kayak-last ${side}`;
    card.stats.textContent = `${this.counts[seat]} strokes`;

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
      frontSide: front.side,
      backSide: back.side,
      gap: Math.round(gap),
      verdict,
      strengths: [Math.round(front.strength), Math.round(back.strength)],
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
    this.verdictEl.textContent =
      verdict === 'sync' ? `IN SYNC! · ${ms} ms` : verdict === 'apart' ? `${ms} ms apart · ${first} was first` : 'Opposite sides';
    this.verdictEl.className = `kayak-verdict ${verdict} show`;
    this.verdictAt = performance.now();
  }

  private renderSeats(): void {
    this.cards.forEach((card, seat) => {
      const player = this.seats[seat];
      card.name.textContent = player
        ? `${SEAT_NAMES[seat]} · ${player.name}${player.connected ? '' : ' (away)'}`
        : `${SEAT_NAMES[seat]} · no phone (Mac keys ${seat === 0 ? 'A D' : 'J L'})`;
      card.name.style.setProperty('--colour', player?.colour ?? '#b8c8da');
      card.root.classList.toggle('away', !player?.connected);
    });
  }

  private renderTeam(): void {
    const recent = this.pairs.slice(-TUNING.kayak.lab.statsPairs);
    const inSync = recent.filter((p) => p.verdict === 'sync').length;
    const sameSide = recent.filter((p) => p.verdict !== 'opposite');
    let text = `${this.pairs.length} pairs · ${Math.round((inSync / recent.length) * 100)} % in sync (last ${recent.length})`;
    if (sameSide.length >= 3) {
      const mean = sameSide.reduce((sum, p) => sum + p.gap, 0) / sameSide.length;
      const ms = Math.abs(Math.round(mean));
      text += ms < 10 ? ' · nobody is ahead on average' : ` · ${this.nameOf(mean > 0 ? 0 : 1)} is ${ms} ms ahead on average`;
    }
    this.teamEl.textContent = text;
  }

  // ---------- Drawing ----------

  private tick(): void {
    const lab = TUNING.kayak.lab;
    const now = Date.now(); // the Mac's clock is the server's clock
    for (const mark of this.sync.expire(now)) mark.state = 'alone';
    this.marks = this.marks.filter((m) => now - m.at < (lab.timelineSeconds + 1) * 1000);
    if (performance.now() - this.verdictAt > lab.verdictMs) this.verdictEl.classList.remove('show');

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

    const paddleW = Math.min(260, w * 0.22);
    const x0 = paddleW + 46;
    const x1 = w - 24;
    const laneH = h / 2;
    const x = (t: number): number => x1 - ((now - t) / (lab.timelineSeconds * 1000)) * (x1 - x0);
    const centre = (seat: number): number => laneH * (seat + 0.5);
    const reach = laneH / 2 - 16;

    c.font = '800 16px ui-rounded, system-ui, sans-serif';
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
      c.fillStyle = 'rgba(31, 50, 71, 0.55)';
      c.textAlign = 'center';
      c.fillText('L', x0 - 17, y - reach * 0.55);
      c.fillText('R', x0 - 17, y + reach * 0.55);
      this.drawPaddle(c, paddleW / 2 + 6, y, paddleW * 0.42, seat);
    }

    // One thin line per second, and "now" at the right edge.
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
      const label = mark.state === 'opposite' ? '✕' : `${Math.abs(Math.round(mark.gap))} ms`;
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
      const size = 22 + (mark.strength / 100) * (reach - 22);
      c.fillStyle = COLOURS[mark.state];
      c.globalAlpha = mark.state === 'alone' ? 0.6 : 1;
      c.beginPath();
      c.roundRect(mx - 8, mark.side === 'left' ? y - size : y, 16, size, 8);
      c.fill();
      c.globalAlpha = 1;
    }
  }

  /** A paddle seen from the paddler's seat: it dips to the side of the last stroke for a moment. */
  private drawPaddle(c: CanvasRenderingContext2D, cx: number, cy: number, half: number, seat: number): void {
    const last = this.lastStroke[seat];
    const age = last ? (performance.now() - last.time) / TUNING.kayak.lab.paddleDipMs : 1;
    const dip = last && age < 1 ? Math.sin(Math.PI * Math.min(1, age * 1.4)) * (1 - age * 0.3) : 0;
    const angle = (last?.side === 'left' ? -1 : 1) * dip * 0.5;
    const colour = this.seats[seat]?.colour ?? '#8aa4b8';
    c.save();
    c.translate(cx, cy);
    c.rotate(angle);
    c.strokeStyle = '#1f3247';
    c.lineWidth = 7;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-half * 0.72, 0);
    c.lineTo(half * 0.72, 0);
    c.stroke();
    for (const end of [-1, 1]) {
      const active = dip > 0.05 && (last?.side === 'left' ? -1 : 1) === end;
      c.fillStyle = active ? colour : '#ffffff';
      c.strokeStyle = colour;
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(end * half * 0.86, 0, half * 0.16, half * 0.24, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
  }
}
