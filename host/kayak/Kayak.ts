import * as THREE from 'three';
import '../ui/kayak.css';
import type { KayakCue, KayakPaddle, KayakStroke, PlayerInfo } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { Boat, type Push } from './boat.ts';
import { forwardOf, gateCrossing, rightOf, River } from './river.ts';
import { StrokeSync, type Seat, type SeatStroke } from './sync.ts';

// Kayak: the river run (KAYAK.md, phases K2 + first graybox river). Two paddlers in one boat, one side each:
// the front paddler paddles on the left (turns the boat right), the back paddler on the right (turns it left).
// Both at once = straight and fast; one alone = a turn. The clock starts when the boat crosses the START line and
// stops at the FINISH line. Banks and rocks bump and slow the boat; nothing ends the run.
// On the way: slalom gates (go between the two green poles; a missed gate adds seconds), rapids (faster, white
// water that shakes the boat) and eddies (the calm ring behind each rock, which slows and turns the boat).
// The total time (run + penalties) earns a bronze, silver or gold medal.
// Feel (K4): both phones buzz on an in-sync pair, on a bump and when the boost starts (`onCue`).
// Sync meter (K5): in-sync pairs in a row fill it, an out-of-sync pair takes some back, a stroke alone (steering)
// changes nothing; a full meter = a few seconds of boost.
// Graybox look for now: plain water, banks, cone trees, rocks, a simple boat with two figures and their paddles,
// which copy the phones live. Mac keys: A = front paddler's stroke, L = back paddler's, R or Enter = again.

type StrokeMsg = KayakStroke & { playerId: string; receivedAt: number };
type Mark = SeatStroke & { push: Push };

type Pose = {
  /** What is drawn (degrees), following the phone smoothly. */
  roll: number;
  twist: number;
  targetRoll: number;
  targetTwist: number;
  /** Which end of the phone dipped last (the phone may be held either way round). */
  sign: 1 | -1;
  ready: boolean;
  practiceLeft: number;
  /** Whether this seat's phone has sent anything yet. */
  seen: boolean;
  /** A stroke from the Mac keyboard being played (start time). */
  key: number | null;
};

const SEAT_LABEL = ['FRONT · left', 'BACK · right'] as const;
const GATE_COLOURS = { open: '#22b84a', passed: '#c9d6e2', missed: '#e03131' } as const;
const STEP = 1 / 120;
const RAD = Math.PI / 180;

function el(tag: string, className: string, parent: HTMLElement, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  parent.append(element);
  return element;
}

function newPose(): Pose {
  return { roll: 0, twist: 0, targetRoll: 0, targetTwist: 0, sign: 1, ready: false, practiceLeft: 0, seen: false, key: null };
}

/** 72400 ms → "1:12.4". */
function formatTime(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const rest = (tenths % 600) / 10;
  return `${Math.floor(tenths / 600)}:${rest < 10 ? '0' : ''}${rest.toFixed(1)}`;
}

/** A banner across the river with a word on it. */
function bannerTexture(text: string, background: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 96;
  const c = canvas.getContext('2d')!;
  c.fillStyle = background;
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#ffffff';
  c.font = '900 70px ui-rounded, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const x of [170, 512, 854]) c.fillText(text, x, 52);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Kayak {
  /** Called with every judged pair, for the log (logs/kayak-strokes.jsonl). */
  onPair: ((entry: Record<string, unknown>) => void) | null = null;
  /** Called to make a player's phone buzz. */
  onCue: ((playerId: string, cue: KayakCue) => void) | null = null;

  private readonly root: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly distanceEl: HTMLElement;
  private readonly bigEl: HTMLElement;
  private readonly flashEl: HTMLElement;
  private readonly meterEl: HTMLElement;
  private readonly meterFillEl: HTMLElement;
  private readonly meterTextEl: HTMLElement;
  private readonly seatEls: HTMLElement[] = [];
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 400);
  private readonly clock = new THREE.Clock();
  private readonly river = new River();
  private readonly boat = new Boat();
  private readonly sync = new StrokeSync<Mark>();
  private readonly boatGroup = new THREE.Group();
  private readonly paddles: THREE.Group[] = [];
  private readonly bodies: THREE.MeshStandardMaterial[] = [];
  private readonly bladeMaterials: THREE.MeshStandardMaterial[] = [];
  private seats: (PlayerInfo | null)[] = [null, null];
  private poses: Pose[] = [newPose(), newPose()];
  private running = false;
  private accumulator = 0;
  private cameraHeading = 0;
  /** Milliseconds on the clock; startedAt = performance time of crossing the START line (null before it). */
  private startedAt: number | null = null;
  private finishedMs: number | null = null;
  private flashAt = 0;
  private pairs = 0;
  private inSync = 0;
  private alone = 0;
  private bumps = 0;
  private bob = 0;
  /** Each gate: not reached yet, passed or missed; and the material of its poles (its colour shows the state). */
  private gateStates: ('open' | 'passed' | 'missed')[] = [];
  private readonly gateMaterials: THREE.MeshStandardMaterial[] = [];
  /** Penalty seconds so far (missed gates). */
  private penalty = 0;
  private inRapids = false;
  /** The sync meter, 0 to 1; full starts the boost. */
  private meter = 0;
  private boosts = 0;
  private bestStreak = 0;
  private streak = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'kayak-river';
    this.root.hidden = true;
    const view = el('div', 'kr-view', this.root);
    const top = el('div', 'kr-top', this.root);
    this.timerEl = el('div', 'kr-timer', top, '0:00.0');
    this.distanceEl = el('div', 'kr-distance', top);
    this.meterEl = el('div', 'kr-meter', top);
    this.meterFillEl = el('div', 'kr-meter-fill', this.meterEl);
    this.meterTextEl = el('div', 'kr-meter-text', this.meterEl, 'SYNC');
    this.flashEl = el('div', 'kr-flash', this.root);
    this.bigEl = el('div', 'kr-big', this.root);
    const seatsEl = el('div', 'kr-seats', this.root);
    for (let seat = 0; seat < 2; seat++) this.seatEls.push(el('div', 'kr-seat', seatsEl));
    el('div', 'kr-help', this.root, 'Both together = straight · front alone = turn right · back alone = turn left · go through the green gates · fill the SYNC meter for a boost · Mac: A front, L back, R again, T stroke test, Esc back');
    document.body.append(this.root);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.scenery.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    view.append(this.renderer.domElement);
    this.scene.background = new THREE.Color('#bfe6f7');
    this.scene.fog = new THREE.Fog('#bfe6f7', 70, 190);
    this.buildWorld();
    this.buildBoat();
  }

  // ---------- Public ----------

  get visible(): boolean {
    return !this.root.hidden;
  }

  start(): void {
    this.root.hidden = false;
    this.restart();
    if (this.running) return;
    this.running = true;
    this.onResize();
    window.addEventListener('resize', this.onResize);
    this.clock.getDelta();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  stop(): void {
    this.root.hidden = true;
    this.running = false;
    this.renderer.setAnimationLoop(null);
    window.removeEventListener('resize', this.onResize);
  }

  /** Back to the start: the boat in the calm water before the START line, the clock at zero. */
  restart(): void {
    this.boat.place(this.river, -TUNING.kayak.river.startPad);
    this.sync.clear();
    this.startedAt = null;
    this.finishedMs = null;
    this.pairs = this.inSync = this.alone = this.bumps = 0;
    this.penalty = 0;
    this.inRapids = false;
    this.meter = this.boosts = this.streak = this.bestStreak = 0;
    this.gateStates = this.river.gates.map(() => 'open');
    for (const material of this.gateMaterials) material.color.set(GATE_COLOURS.open);
    this.accumulator = 0;
    this.cameraHeading = this.boat.heading;
    this.flashEl.classList.remove('show');
    this.timerEl.textContent = '0:00.0';
    this.placeCamera(true);
  }

  setPlayers(players: PlayerInfo[]): void {
    this.seats = [players[0] ?? null, players[1] ?? null];
    this.seats.forEach((player, seat) => {
      const colour = player?.colour ?? '#8aa4b8';
      this.bodies[seat]?.color.set(colour);
      this.bladeMaterials[seat]?.color.set(colour);
      if (!player) this.poses[seat] = newPose();
    });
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
    pose.seen = true;
  }

  /** A finished stroke from a phone. */
  onStroke(msg: StrokeMsg): void {
    const seat = this.seats.findIndex((p) => p?.id === msg.playerId);
    if (seat < 0 || msg.practice) return; // practice strokes teach the phone, they do not move the boat
    if (msg.kind === 'splash') {
      this.flash('Splash! Pull the paddle back', 'splash');
      return;
    }
    // Before the phone's first clock sync its own time cannot be used: take the arrival time instead.
    const at = msg.clockError !== null ? msg.catchAt : msg.receivedAt - msg.duration;
    this.addStroke(seat as Seat, Boat.strokeSize(msg.length, msg.power), at, msg.power);
  }

  /** A full stroke from the Mac keyboard (testing without phones). */
  keyStroke(seat: Seat): void {
    const lab = TUNING.kayak.lab;
    this.poses[seat].key = performance.now();
    this.addStroke(seat, Boat.strokeSize(lab.keyLength, lab.keyPower), Date.now(), lab.keyPower);
  }

  // ---------- Rules ----------

  private addStroke(seat: Seat, size: number, at: number, power: number): void {
    if (this.finishedMs !== null) return;
    const push = this.boat.stroke(seat, size);
    const mark: Mark = { seat, side: seat === 0 ? 'left' : 'right', strength: power, at, push };
    const pair = this.sync.add(mark);
    if (!pair) return;
    this.pairs++;
    const ms = Math.abs(Math.round(pair.gap));
    if (pair.verdict === 'sync') {
      this.inSync++;
      this.boat.inSync(pair.front.push, pair.back.push);
      this.flash(`IN SYNC! · ${ms} ms`, 'sync');
      this.cue('sync');
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.fillMeter(1);
    } else {
      this.flash(`Out of sync · ${ms} ms`, 'apart');
      this.streak = 0;
      this.fillMeter(-TUNING.kayak.boost.apartCost);
    }
    this.onPair?.({
      t: Math.round(pair.front.at),
      front: this.seats[0]?.name ?? 'keyboard',
      back: this.seats[1]?.name ?? 'keyboard',
      gap: Math.round(pair.gap),
      verdict: pair.verdict,
      river: Math.round(this.boat.s),
      windowMs: TUNING.kayak.sync.windowMs,
    });
  }

  /** Moves the sync meter by so many pairs' worth; a full meter starts the boost and empties. */
  private fillMeter(pairs: number): void {
    if (this.boat.boostLeft > 0) return; // the meter rests while the boost runs
    this.meter = Math.max(0, Math.min(1, this.meter + pairs / TUNING.kayak.boost.pairsToFill));
    if (this.meter < 1 - 1e-6) return;
    this.meter = 0;
    this.boosts++;
    this.boat.boost();
    this.flash('BOOST!', 'boost');
    this.cue('boost');
  }

  /** Makes both paddlers' phones buzz. */
  private cue(cue: KayakCue): void {
    for (const player of this.seats) if (player) this.onCue?.(player.id, cue);
  }

  /** Gates whose line the boat just crossed: between the poles = passed, outside = missed (penalty seconds). */
  private judgeGates(was: { s: number; d: number }): void {
    if (this.finishedMs !== null) return;
    this.river.gates.forEach((gate, i) => {
      if (this.gateStates[i] !== 'open') return;
      const result = gateCrossing(gate, was, this.boat);
      if (!result) return;
      this.gateStates[i] = result;
      this.gateMaterials[i].color.set(GATE_COLOURS[result]);
      if (result === 'missed') {
        const seconds = TUNING.kayak.river.missSeconds;
        this.penalty += seconds;
        this.flash(`Missed gate! +${seconds} s`, 'bump');
      } else this.flash('Gate ✓', 'sync');
    });
  }

  private flash(text: string, kind: string): void {
    this.flashEl.textContent = text;
    this.flashEl.className = `kr-flash ${kind} show`;
    this.flashAt = performance.now();
  }

  private frame(): void {
    const dt = Math.min(0.1, this.clock.getDelta());
    const now = performance.now();

    // A stroke whose partner did not come: that paddler alone, the boat turns.
    for (const mark of this.sync.expire(Date.now())) {
      this.alone++;
      this.flash(mark.seat === 0 ? '↱ Front alone: turning right' : '↰ Back alone: turning left', 'turn');
    }

    this.accumulator += dt;
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      const before = this.boat.s;
      const was = { s: this.boat.s, d: this.boat.d };
      const bump = this.boat.step(STEP, this.river);
      this.judgeGates(was);
      if (bump && this.finishedMs === null) {
        this.bumps++;
        this.flash(bump === 'rock' ? 'Rock!' : 'Bank!', 'bump');
        this.cue('bump');
      }
      if (this.startedAt === null && before < 0 && this.boat.s >= 0) this.startedAt = performance.now();
      if (this.startedAt !== null && this.finishedMs === null && this.boat.s >= this.river.length) {
        this.finishedMs = performance.now() - this.startedAt + this.penalty * 1000;
      }
    }
    const rough = this.river.rapidAt(this.boat.s) > 0;
    if (rough && !this.inRapids && this.finishedMs === null) this.flash('Rapids! Hold on', 'bump');
    this.inRapids = rough;

    this.updatePaddles(dt, now);
    this.bob += dt;
    this.boatGroup.position.set(this.boat.x, Math.sin(this.bob * 2.1) * 0.03, this.boat.z);
    this.boatGroup.rotation.set(0, -this.boat.heading, Math.sin(this.bob * 1.7) * 0.02);
    this.placeCamera(false, dt);
    this.updateHud(now);
    this.renderer.render(this.scene, this.camera);
  }

  /** The paddles copy the phones: each on its own side (front left, back right), whichever way the phone is held. */
  private updatePaddles(dt: number, now: number): void {
    const lab = TUNING.kayak.lab;
    this.poses.forEach((pose, seat) => {
      const side = seat === 0 ? -1 : 1; // -1 = the left blade is this paddler's
      if (Math.abs(pose.targetRoll) > 6) pose.sign = pose.targetRoll > 0 ? 1 : -1;
      // dip: how far the working end is down. reach: how far forward it is (+) or back (-).
      let dip = Math.abs(pose.targetRoll);
      let reach = -pose.targetTwist * pose.sign;
      if (pose.key !== null) {
        const p = (now - pose.key) / lab.keyStrokeMs;
        if (p >= 1) pose.key = null;
        else {
          dip = lab.keyDipDeg * Math.sin(Math.PI * p);
          reach = lab.keyTwistDeg * Math.cos(Math.PI * p);
        }
      }
      const blend = 1 - Math.exp(-lab.paddleFollow * dt);
      pose.roll += (Math.min(65, dip) * side - pose.roll) * blend;
      // + twist = the left end forward: the left paddler reaching forward is +, the right paddler -.
      pose.twist += (Math.max(-70, Math.min(70, reach)) * -side - pose.twist) * blend;
      const paddle = this.paddles[seat];
      paddle.rotation.y = -pose.twist * RAD;
      paddle.rotation.z = -pose.roll * RAD;
    });
  }

  private placeCamera(snap: boolean, dt = 0): void {
    const cfg = TUNING.kayak.run;
    const riverDir = this.river.at(this.boat.s).dir;
    let off = this.boat.heading - riverDir;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    const wanted = riverDir + Math.max(-1.2, Math.min(1.2, off)) * cfg.cameraTurnShare;
    let delta = wanted - this.cameraHeading;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.cameraHeading += snap ? delta : delta * (1 - Math.exp(-cfg.cameraFollow * dt));
    const f = forwardOf(this.cameraHeading);
    const fov = 55 + (this.boat.boostLeft > 0 ? TUNING.kayak.boost.fovAdd : 0);
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += snap ? fov - this.camera.fov : (fov - this.camera.fov) * (1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.set(this.boat.x - f.x * cfg.cameraBack, cfg.cameraHeight, this.boat.z - f.z * cfg.cameraBack);
    this.camera.lookAt(this.boat.x + f.x * cfg.cameraAhead, 0.6, this.boat.z + f.z * cfg.cameraAhead);
  }

  private updateHud(now: number): void {
    if (now - this.flashAt > TUNING.kayak.run.flashMs) this.flashEl.classList.remove('show');
    const s = this.boat.s;
    if (this.finishedMs === null && this.startedAt !== null) this.timerEl.textContent = formatTime(now - this.startedAt + this.penalty * 1000);
    const passed = this.gateStates.filter((state) => state === 'passed').length;
    const distance =
      `${Math.max(0, Math.min(this.river.length, Math.round(s)))} / ${this.river.length} m · gates ${passed} / ${this.gateStates.length}` +
      (this.penalty > 0 ? ` · +${this.penalty} s` : '');
    if (this.distanceEl.textContent !== distance) this.distanceEl.textContent = distance;

    const boosting = this.boat.boostLeft > 0 && this.finishedMs === null;
    const fill = boosting ? this.boat.boostLeft / TUNING.kayak.boost.seconds : this.meter;
    this.meterFillEl.style.width = `${Math.round(fill * 100)}%`;
    this.meterEl.classList.toggle('boost', boosting);
    const meterText = boosting ? 'BOOST!' : 'SYNC';
    if (this.meterTextEl.textContent !== meterText) this.meterTextEl.textContent = meterText;

    this.seats.forEach((player, seat) => {
      const pose = this.poses[seat];
      const state = !player
        ? `Mac key ${seat === 0 ? 'A' : 'L'}`
        : !player.connected
          ? 'away'
          : !pose.ready
            ? 'press Ready'
            : pose.practiceLeft > 0
              ? `practice: ${pose.practiceLeft} to go`
              : 'ready';
      const text = `${SEAT_LABEL[seat]} · ${player?.name ?? 'no phone'} · ${state}`;
      const seatEl = this.seatEls[seat];
      if (seatEl.textContent !== text) seatEl.textContent = text;
      seatEl.style.setProperty('--colour', player?.colour ?? '#8aa4b8');
    });

    let big = '';
    if (this.finishedMs !== null) {
      const share = this.pairs ? Math.round((this.inSync / this.pairs) * 100) : 0;
      const run = TUNING.kayak.run;
      const seconds = this.finishedMs / 1000;
      const medal = seconds <= run.goldSeconds ? '🥇 GOLD' : seconds <= run.silverSeconds ? '🥈 SILVER' : seconds <= run.bronzeSeconds ? '🥉 BRONZE' : 'No medal this time';
      const next = seconds <= run.goldSeconds ? '' : ` (${seconds <= run.silverSeconds ? `gold under ${formatTime(run.goldSeconds * 1000)}` : seconds <= run.bronzeSeconds ? `silver under ${formatTime(run.silverSeconds * 1000)}` : `bronze under ${formatTime(run.bronzeSeconds * 1000)}`})`;
      big =
        `${medal} · ${formatTime(this.finishedMs)}${next}\n` +
        `gates ${passed} / ${this.gateStates.length}${this.penalty > 0 ? ` (+${this.penalty} s)` : ''} · ${share} % in sync · best streak ${this.bestStreak} · ${this.boosts} ${this.boosts === 1 ? 'boost' : 'boosts'} · ${this.bumps} bumps\nEnter = again`;
    } else if (this.startedAt === null) {
      const phones = this.seats.map((p, seat) => (p?.connected ? this.poses[seat] : null)).filter((p): p is Pose => p !== null);
      if (phones.some((p) => !p.ready)) big = 'Hold the phone like a paddle and press Ready';
      else if (phones.some((p) => p.practiceLeft > 0)) big = 'Practice: 4 big strokes each';
      else big = 'Paddle together to the START line!';
    }
    if (this.bigEl.textContent !== big) this.bigEl.textContent = big;
    this.bigEl.classList.toggle('finish', this.finishedMs !== null);
  }

  private readonly onResize = (): void => {
    const width = this.root.clientWidth || window.innerWidth;
    const height = this.root.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };

  // ---------- Building the world ----------

  private buildWorld(): void {
    const river = this.river;
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#7aa88a', 1.5));
    const sun = new THREE.DirectionalLight('#fff3d6', 2.2);
    sun.position.set(60, 90, 40);
    this.scene.add(sun);

    // Ribbons along the river: water in the middle, a sandy edge, then grass.
    const ribbon = (inner: (half: number) => number, outer: (half: number) => number, y: number, side: 1 | -1): THREE.BufferGeometry => {
      const positions: number[] = [];
      const indices: number[] = [];
      river.points.forEach((p, i) => {
        const r = rightOf(p.dir);
        const a = inner(p.half) * side;
        const b = outer(p.half) * side;
        positions.push(p.x + r.x * a, y, p.z + r.z * a, p.x + r.x * b, y, p.z + r.z * b);
        if (i === 0) return;
        const k = i * 2;
        // Counter-clockwise seen from above, so the top side is the one that is drawn.
        if (side > 0) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
        else indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      return geometry;
    };
    const water = new THREE.Mesh(ribbon((h) => -h - 1, (h) => h + 1, 0, 1), new THREE.MeshStandardMaterial({ color: '#38b6dd', roughness: 0.35 }));
    this.scene.add(water);
    const sand = new THREE.MeshStandardMaterial({ color: '#ecd9a0', roughness: 1 });
    const grass = new THREE.MeshStandardMaterial({ color: '#7fc96b', roughness: 1 });
    for (const side of [1, -1] as const) {
      this.scene.add(new THREE.Mesh(ribbon((h) => h, (h) => h + 2.2, 0.22, side), sand));
      this.scene.add(new THREE.Mesh(ribbon((h) => h + 2.2, (h) => h + 70, 0.34, side), grass));
    }
    // Far ground under everything, so no gaps show at the ends.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.05, -river.length / 2);
    this.scene.add(ground);

    // Light streaks on the water along the current: they make the boat's speed visible.
    const streak = new THREE.PlaneGeometry(0.12, 1.6);
    streak.rotateX(-Math.PI / 2);
    const streaks = new THREE.InstancedMesh(streak, new THREE.MeshBasicMaterial({ color: '#d6f3ff', transparent: true, opacity: 0.55 }), 420);
    const dummy = new THREE.Object3D();
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < streaks.count; i++) {
      const p = river.at(river.firstS + random() * (river.length + TUNING.kayak.river.endPad - river.firstS));
      const r = rightOf(p.dir);
      const d = (random() * 2 - 1) * (p.half - 0.6);
      dummy.position.set(p.x + r.x * d, 0.02, p.z + r.z * d);
      dummy.rotation.set(0, -p.dir, 0);
      dummy.updateMatrix();
      streaks.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(streaks);

    // Trees on the banks (cones on trunks).
    const crown = new THREE.ConeGeometry(1.5, 4.2, 7);
    crown.translate(0, 3.4, 0);
    const trees = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ color: '#3f9b55', roughness: 1, flatShading: true }), 260);
    const trunk = new THREE.CylinderGeometry(0.28, 0.34, 1.4, 6);
    trunk.translate(0, 0.9, 0);
    const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#8a6242', roughness: 1 }), trees.count);
    for (let i = 0; i < trees.count; i++) {
      const p = river.at(river.firstS + random() * (river.length + TUNING.kayak.river.endPad - river.firstS));
      const r = rightOf(p.dir);
      const d = (random() < 0.5 ? -1 : 1) * (p.half + 3.5 + random() * random() * 34);
      const scale = 0.7 + random() * 0.8;
      dummy.position.set(p.x + r.x * d, 0.3, p.z + r.z * d);
      dummy.rotation.set(0, random() * 6.28, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trees.setMatrixAt(i, dummy.matrix);
      trunks.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(trees, trunks);

    // Rocks.
    const rockMaterial = new THREE.MeshStandardMaterial({ color: '#8d99a6', roughness: 0.95, flatShading: true });
    for (const rock of river.rocks) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(rock.r, 0), rockMaterial);
      mesh.position.set(rock.x, rock.r * 0.2, rock.z);
      mesh.rotation.set(rock.s, rock.d, rock.r * 5);
      mesh.scale.y = 0.8;
      this.scene.add(mesh);
    }

    // Rapids: a pale, rough-looking stretch with many more streaks.
    for (const rapid of river.rapids) {
      const positions: number[] = [];
      const indices: number[] = [];
      for (let at = rapid.from, i = 0; at <= rapid.to + 1e-6; at += 1, i++) {
        const p = river.at(at);
        const side = rightOf(p.dir);
        positions.push(p.x - side.x * p.half, 0.012, p.z - side.z * p.half, p.x + side.x * p.half, 0.012, p.z + side.z * p.half);
        if (i > 0) indices.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      this.scene.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.32, depthWrite: false })));
      const foam = new THREE.InstancedMesh(streak, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }), 150);
      for (let i = 0; i < foam.count; i++) {
        const p = river.at(rapid.from + random() * (rapid.to - rapid.from));
        const side = rightOf(p.dir);
        const d = (random() * 2 - 1) * (p.half - 0.4);
        dummy.position.set(p.x + side.x * d, 0.03, p.z + side.z * d);
        dummy.rotation.set(0, -p.dir + (random() - 0.5) * 0.9, 0);
        dummy.scale.set(1.6, 1, 0.45 + random() * 0.5);
        dummy.updateMatrix();
        foam.setMatrixAt(i, dummy.matrix);
      }
      this.scene.add(foam);
    }
    dummy.scale.setScalar(1);

    // Eddies: a pale ring on the water behind each rock.
    const eddyMaterial = new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.4, depthWrite: false });
    for (const eddy of river.eddies) {
      for (const [inner, outer] of [[0.35, 0.5], [0.72, 0.9]]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(eddy.r * inner, eddy.r * outer, 28), eddyMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(eddy.x, 0.025, eddy.z);
        this.scene.add(ring);
      }
    }

    // Slalom gates: two poles with a bar across the top. Their colour shows open / passed / missed.
    for (const gate of river.gates) {
      const p = river.at(gate.s);
      const material = new THREE.MeshStandardMaterial({ color: GATE_COLOURS.open, roughness: 0.6 });
      this.gateMaterials.push(material);
      const group = new THREE.Group();
      const side = rightOf(p.dir);
      group.position.set(p.x + side.x * gate.d, 0, p.z + side.z * gate.d);
      group.rotation.y = -p.dir;
      for (const end of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.8, 10), material);
        pole.position.set((end * gate.gap) / 2, 1.4, 0);
        group.add(pole);
      }
      const bar = new THREE.Mesh(new THREE.BoxGeometry(gate.gap + 0.2, 0.16, 0.16), material);
      bar.position.y = 2.8;
      group.add(bar);
      this.scene.add(group);
    }

    // START and FINISH: two posts and a banner across the river.
    const gate = (s: number, text: string, colour: string): void => {
      const p = river.at(s);
      const width = p.half * 2 + 3;
      const group = new THREE.Group();
      group.position.set(p.x, 0, p.z);
      group.rotation.y = -p.dir;
      const postMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7 });
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5, 10), postMaterial);
        post.position.set((side * width) / 2, 2.5, 0);
        group.add(post);
      }
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(width, 1.1),
        new THREE.MeshBasicMaterial({ map: bannerTexture(text, colour), side: THREE.DoubleSide }),
      );
      banner.position.y = 4.4;
      group.add(banner);
      // A line on the water under the banner.
      const line = new THREE.Mesh(new THREE.PlaneGeometry(p.half * 2, 0.5), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.75 }));
      line.rotation.x = -Math.PI / 2;
      line.position.y = 0.03;
      group.add(line);
      this.scene.add(group);
    };
    gate(0, 'START', '#2f9e44');
    gate(river.length, 'FINISH', '#e8590c');
  }

  private buildBoat(): void {
    const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshStandardMaterial({ color: '#ff8a1f', roughness: 0.5 }));
    hull.scale.set(0.46, 0.3, 2.4);
    hull.position.y = 0.12;
    this.boatGroup.add(hull);
    const deck = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.8 }));
    deck.scale.set(0.3, 0.1, 1.5);
    deck.position.y = 0.36;
    this.boatGroup.add(deck);

    const skin = new THREE.MeshStandardMaterial({ color: '#f3c79a', roughness: 0.8 });
    const shaftMaterial = new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.6 });
    // The boat points towards -z: the front paddler sits at -z.
    [-0.75, 0.75].forEach((z, seat) => {
      const body = new THREE.MeshStandardMaterial({ color: '#8aa4b8', roughness: 0.7 });
      this.bodies.push(body);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.34, 4, 10), body);
      torso.position.set(0, 0.72, z);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), skin);
      head.position.set(0, 1.22, z);
      this.boatGroup.add(torso, head);

      // The paddle: a shaft across the boat with a blade at each end; only this paddler's own blade is coloured.
      const paddle = new THREE.Group();
      paddle.position.set(0, 0.92, z - 0.32);
      paddle.rotation.order = 'YZX';
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.3, 8), shaftMaterial);
      shaft.rotation.z = Math.PI / 2;
      paddle.add(shaft);
      const blade = new THREE.MeshStandardMaterial({ color: '#8aa4b8', roughness: 0.6 });
      this.bladeMaterials.push(blade);
      for (const end of [-1, 1]) {
        const own = end === (seat === 0 ? -1 : 1);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.2, 0.03), own ? blade : shaftMaterial);
        mesh.position.x = end * 1.3;
        paddle.add(mesh);
      }
      this.paddles.push(paddle);
      this.boatGroup.add(paddle);
    });
    this.scene.add(this.boatGroup);
  }
}
