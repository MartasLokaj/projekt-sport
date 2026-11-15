import * as THREE from 'three';
import '../ui/kayak.css';
import type { KayakCue, KayakPaddle, KayakStroke, PlayerInfo } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { sound } from '../audio/sound.ts';
import { makeClouds, makeSky } from '../badminton/venue/sea.ts';
import { Boat, type Push } from './boat.ts';
import { Spray } from './effects.ts';
import { Kraken } from './kraken.ts';
import { Monkeys } from './monkeys.ts';
import { RivalBoat } from './rivalBoats.ts';
import { bumpBoats, Rival, type RivalLevel } from './rivals.ts';
import { Paddler } from './paddlers.ts';
import { COURSES, forwardOf, gateCrossing, rightOf, River, type CourseName } from './river.ts';
import { makeCanyon, makeWater, waveHeight, type Canyon, type Water } from './scenery.ts';
import { StrokeSync, type Seat, type SeatStroke } from './sync.ts';

// Kayak: the river run (KAYAK.md, phases K2 + first graybox river). Two paddlers in one boat, one side each:
// the front paddler paddles on the left (turns the boat right), the back paddler on the right (turns it left).
// Both at once = straight and fast; one alone = a turn. The clock starts when the boat crosses the START line and
// stops at the FINISH line. Banks and rocks bump and slow the boat; nothing ends the run.
// On the way: slalom gates (go between the two green poles; a missed gate adds seconds), rapids (faster, white
// water that shakes the boat) and eddies (the calm ring behind each rock, which slows and turns the boat).
// The total time (run + penalties) earns a bronze, silver or gold medal.
// Courses (← → before the start): SHORT, and MEDIUM, which is longer and has forks: an island splits the river
// into a narrow white-water FAST way and a wide calm SAFE way (a sign on the island's tip shows which is which).
// Kraken (MEDIUM course): at a few marks a "!" blinks on the water ahead, then a tentacle comes up there for a few
// seconds; a boat that touches it is thrown back and spun (kraken.ts).
// Monkeys (monkeys.ts): they go hand over hand under the rope bridges and stroll on the ledges; now and then one
// throws a banana, and a boat it hits has a banana over the picture for two seconds.
// Race: up to three computer boats (rivals.ts, rivalBoats.ts) start beside the players' boat and go on the
// players' first stroke; the standings show who leads, the finish says which place the players took.
// Feel (K4): both phones buzz on an in-sync pair, on a bump and when the boost starts (`onCue`).
// Sync meter (K5): in-sync pairs in a row fill it, an out-of-sync pair takes some back, a stroke alone (steering)
// changes nothing; a full meter = a few seconds of boost.
// Look (K9): a sandstone canyon with waterfalls and rope bridges, and water with real waves that the boat rides
// (pitching over them, leaning into turns), foam, white rapids and the boat's wake (scenery.ts), our chibi characters
// whose paddles copy the phones live (paddlers.ts), splashes and drips (effects.ts),
// sounds and the river's rush. Mac keys: A = front paddler's stroke, L = back paddler's, R or Enter = again.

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

/** The sign before a fork: SAFE on one half, FAST on the other, each with an arrow to its side. */
function forkSignTexture(fast: 1 | -1): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 208;
  const c = canvas.getContext('2d')!;
  c.font = '900 120px ui-rounded, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const side of [-1, 1]) {
    const isFast = side === fast;
    c.fillStyle = isFast ? '#e03131' : '#2f9e44';
    c.fillRect(side < 0 ? 0 : 512, 0, 512, canvas.height);
    c.fillStyle = '#ffffff';
    const word = isFast ? 'FAST' : 'SAFE';
    c.fillText(side < 0 ? `◀ ${word}` : `${word} ▶`, side < 0 ? 256 : 768, 112);
  }
  c.strokeStyle = '#ffffff';
  c.lineWidth = 12;
  c.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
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
  private river = new River();
  /** Everything that belongs to the course (rebuilt when the course changes). */
  private world = new THREE.Group();
  private sun!: THREE.DirectionalLight;
  /** Which way of a fork the boat is in (to announce it once). */
  private way: 'fast' | 'safe' | null = null;
  private readonly boat = new Boat();
  private readonly sync = new StrokeSync<Mark>();
  private readonly boatGroup = new THREE.Group();
  private readonly paddles: THREE.Group[] = [];
  private readonly paddlers: Paddler[] = [];
  private readonly spray = new Spray();
  private readonly kraken = new Kraken();
  /** How many of the course's kraken marks the boat has passed, and seconds since the kraken last threw the boat. */
  private krakensDone = 0;
  private sinceKnock = Infinity;
  private water: Water | null = null;
  private canyon: Canyon | null = null;
  private monkeys: Monkeys | null = null;
  /** The computer's boats, how many and how good they are; the performance time the race began (null = not yet). */
  private rivals: RivalBoat[] = [];
  private rivalCount = 3;
  private rivalLevel: RivalLevel = 'normal';
  private goAt: number | null = null;
  /** The players' place at the finish (1 = won). */
  private place: number | null = null;
  private readonly standingsEl: HTMLElement;
  private readonly bananaEl: HTMLElement;
  /** Performance time until which the banana covers the picture (0 = not). */
  private bananaUntil = 0;
  /** The boat's heading last frame and its smoothed lean into the turn (radians). */
  private lastHeading = 0;
  private lean = 0;
  /** The sky dome and clouds: they travel with the boat, so they never come closer. */
  private readonly sky = new THREE.Group();
  private time = 0;
  /** Per seat: whether the blade was in the water last frame, and how long it still drips (seconds). */
  private bladeWet = [false, false];
  private dripLeft = [0, 0];
  private sprayDebt = 0;
  private readonly bladeMaterials: THREE.MeshStandardMaterial[] = [];
  /** Height of each paddle's middle while it is held. */
  private readonly paddleRest: number[] = [];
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
    this.standingsEl = el('div', 'kr-standings', this.root);
    this.flashEl = el('div', 'kr-flash', this.root);
    this.bigEl = el('div', 'kr-big', this.root);
    this.bananaEl = el('div', 'kr-banana', this.root);
    el('span', '', this.bananaEl, '🍌');
    const seatsEl = el('div', 'kr-seats', this.root);
    for (let seat = 0; seat < 2; seat++) this.seatEls.push(el('div', 'kr-seat', seatsEl));
    el('div', 'kr-help', this.root, 'Both together = straight · front alone = turn right · back alone = turn left · go through the green gates · steer round the kraken · monkeys throw bananas · fill the SYNC meter for a boost · Mac: A front, L back, ← → course, R again, T stroke test, Esc back');
    document.body.append(this.root);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.scenery.maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    view.append(this.renderer.domElement);
    const horizon = TUNING.badminton.beach.skyHorizon;
    this.scene.background = new THREE.Color(horizon);
    this.scene.fog = new THREE.Fog(horizon, 70, 190);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#d9a57c', 1.5));
    this.sun = new THREE.DirectionalLight('#fff3d6', 2.2);
    this.sun.position.set(60, 90, 40);
    // Sky and clouds (the beach's), carried along with the boat.
    let cloudSeed = 5;
    this.sky.add(makeSky(this.sun.position), makeClouds(() => (cloudSeed = (cloudSeed * 16807) % 2147483647) / 2147483647));
    this.scene.add(this.sun, this.sky, this.spray.group, this.kraken.group);
    this.buildWorld();
    this.buildBoat();
    this.buildRivals();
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
    sound.setRiver(null);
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
    this.way = null;
    this.kraken.reset();
    this.goAt = null;
    this.place = null;
    for (const boat of this.rivals) boat.rival.place();
    this.monkeys?.reset();
    this.bananaUntil = 0;
    this.bananaEl.classList.remove('show');
    this.krakensDone = 0;
    this.sinceKnock = Infinity;
    this.meter = this.boosts = this.streak = this.bestStreak = 0;
    this.gateStates = this.river.gates.map(() => 'open');
    for (const material of this.gateMaterials) material.color.set(GATE_COLOURS.open);
    this.accumulator = 0;
    this.spray.clear();
    this.bladeWet = [false, false];
    this.dripLeft = [0, 0];
    for (const paddler of this.paddlers) paddler.setCheering(false);
    this.cameraHeading = this.lastHeading = this.boat.heading;
    this.lean = 0;
    this.flashEl.classList.remove('show');
    this.timerEl.textContent = '0:00.0';
    this.placeCamera(true);
  }

  /** ← → before the start (or after the finish): the next or the previous course. */
  switchCourse(step: 1 | -1): void {
    if (this.startedAt !== null && this.finishedMs === null) return;
    const next = COURSES[(COURSES.indexOf(this.river.course) + step + COURSES.length) % COURSES.length];
    if (next !== this.river.course) this.setCourse(next);
  }

  /** Builds another course's river and puts the boat at its start. */
  setCourse(course: CourseName): void {
    this.scene.remove(this.world);
    this.world.traverse((thing) => {
      if (!(thing instanceof THREE.Mesh)) return;
      thing.geometry.dispose();
      for (const material of Array.isArray(thing.material) ? thing.material : [thing.material]) {
        (material as THREE.MeshBasicMaterial).map?.dispose();
        material.dispose();
      }
    });
    this.world = new THREE.Group();
    this.gateMaterials.length = 0;
    this.river = new River(course);
    this.buildWorld();
    this.buildRivals();
    this.restart();
    this.flash(`${TUNING.kayak.courses[course].label} course`, 'sync');
  }

  /** The choices from the setup screen: which river, how many computer boats and how good they are. */
  setRace(course: CourseName, rivals: number, level: RivalLevel): void {
    if (course !== this.river.course) this.setCourse(course);
    this.setRivals(rivals, level);
  }

  /** How many computer boats race (0 to 3) and how good they are. Starts the run again. */
  setRivals(count: number, level: RivalLevel): void {
    this.rivalCount = Math.max(0, Math.min(3, Math.round(count)));
    this.rivalLevel = level;
    this.buildRivals();
    this.restart();
  }

  private buildRivals(): void {
    for (const boat of this.rivals) this.scene.remove(boat.group);
    this.rivals = Array.from({ length: this.rivalCount }, (_, i) => new RivalBoat(new Rival(this.river, i, this.rivalLevel), i));
    for (const boat of this.rivals) this.scene.add(boat.group);
  }

  /** Seconds since the race began (the players' first stroke); 0 before it. */
  private get raceTime(): number {
    return this.goAt === null ? 0 : (performance.now() - this.goAt) / 1000;
  }

  setPlayers(players: PlayerInfo[]): void {
    this.seats = [players[0] ?? null, players[1] ?? null];
    this.seats.forEach((player, seat) => {
      const colour = player?.colour ?? '#8aa4b8';
      this.paddlers[seat]?.setPlayer(player);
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
    if (this.goAt === null) {
      this.goAt = performance.now();
      if (this.rivals.length > 0) this.flash('GO!', 'sync');
    }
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
    sound.play('jingle-point', TUNING.kayak.sounds.boost);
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
        sound.play('ui-back', TUNING.kayak.sounds.miss);
      } else {
        this.flash('Gate ✓', 'sync');
        sound.play('sparkle', TUNING.kayak.sounds.gate);
      }
    });
  }

  /** Wakes the kraken when the boat passes one of the course's marks, and plays its warning and its coming up. */
  private updateKraken(dt: number): void {
    const cfg = TUNING.kayak.kraken;
    const marks = TUNING.kayak.courses[this.river.course].krakens;
    this.sinceKnock += dt;
    if (this.finishedMs === null && this.startedAt !== null && this.kraken.asleep && this.krakensDone < marks.length && this.boat.s >= marks[this.krakensDone]) {
      this.krakensDone++;
      // Ahead of the boat, near its own line (a little to one side or the other), clear of the banks.
      let s = this.boat.s + cfg.ahead;
      // Never in a gate: that would not be fair. Just behind it instead.
      const gate = this.river.gates.find((g) => Math.abs(g.s - s) < cfg.gateClear);
      if (gate) s = gate.s + cfg.gateClear;
      s = Math.min(this.river.length - 6, s);
      const point = this.river.at(s);
      const room = point.half - cfg.radius - 1.2;
      const d = Math.max(-room, Math.min(room, this.boat.d + (Math.random() * 2 - 1) * cfg.aside));
      const right = rightOf(point.dir);
      this.kraken.wake(point.x + right.x * d, point.z + right.z * d);
      this.flash('⚠ KRAKEN ahead!', 'bump');
      this.cue('bump');
      sound.play('ui-back', cfg.warnVolume, 0.6);
    }
    const event = this.kraken.update(dt, this.time);
    if (event === 'emerge') {
      this.spray.splash(this.kraken.x, this.kraken.z, 1.5);
      this.spray.ring(this.kraken.x, this.kraken.z, 0.6, 3.2, 1.2, 0.7);
      sound.play('golf-splash', cfg.splashVolume, 0.6);
    }
  }

  /** The monkeys move; a banana one of them threw may land on the boat: then it covers the picture for a moment. */
  private updateMonkeys(dt: number, now: number): void {
    const cfg = TUNING.kayak.monkeys;
    const flow = this.river.flowAt(this.boat.s, this.boat.d);
    const f = forwardOf(this.river.at(this.boat.s).dir);
    const running = this.startedAt !== null && this.finishedMs === null;
    const event = this.monkeys?.update(dt, this.time, { x: this.boat.x, z: this.boat.z, fx: f.x, fz: f.z, vx: this.boat.vx + flow.x, vz: this.boat.vz + flow.z }, running);
    if (event === 'throw') sound.play('ui-select', cfg.throwVolume, 1.5);
    else if (event === 'miss' && this.monkeys) this.spray.splash(this.monkeys.landed.x, this.monkeys.landed.z, 0.7);
    else if (event === 'hit' && running) {
      this.flash('Banana!', 'boost');
      this.cue('bump');
      sound.play('shuttle-sand', cfg.hitVolume, 0.8);
      this.bananaEl.style.setProperty('--banana-time', `${cfg.screenSeconds}s`);
      this.bananaEl.classList.remove('show');
      void this.bananaEl.offsetWidth; // so the animation starts again
      this.bananaEl.classList.add('show');
      this.bananaUntil = now + cfg.screenSeconds * 1000;
    }
    if (this.bananaUntil > 0 && now >= this.bananaUntil) {
      this.bananaUntil = 0;
      this.bananaEl.classList.remove('show');
    }
  }

  /** The computer boats paddle on, and all the boats bump each other. */
  private stepRivals(): void {
    if (this.goAt === null) return;
    const hazard = this.kraken.asleep ? null : { x: this.kraken.x, z: this.kraken.z, r: 3 };
    const time = this.raceTime;
    this.rivals.forEach(({ rival }, i) => {
      rival.step(STEP, time, this.boat.s, hazard);
      this.hitKraken(rival.boat, false);
      bumpBoats(this.boat, rival.boat);
      for (let j = i + 1; j < this.rivals.length; j++) bumpBoats(rival.boat, this.rivals[j].rival.boat);
    });
  }

  /** Draws the computer boats on the waves, with a splash where a paddle goes in. */
  private updateRivals(dt: number): void {
    const within = TUNING.kayak.rivals.showWithin;
    for (const boat of this.rivals) {
      const b = boat.rival.boat;
      const near = Math.hypot(b.x - this.boat.x, b.z - this.boat.z) < within;
      const splash = boat.update(dt, this.raceTime, near ? waveHeight(this.river, b.s, b.d, this.time) : 0, near);
      if (splash) this.spray.splash(splash.x, splash.z, 0.6, b.vx * 0.4, b.vz * 0.4);
    }
  }

  /** The tentacle is solid: a boat that touches it is thrown back upstream and spun. */
  private hitKraken(boat: Boat, mine: boolean): void {
    if (!this.kraken.solid || (mine && this.finishedMs !== null)) return;
    const cfg = TUNING.kayak.kraken;
    const dx = boat.x - this.kraken.x;
    const dz = boat.z - this.kraken.z;
    const reach = cfg.radius + TUNING.kayak.boat.radius;
    const distance = Math.hypot(dx, dz);
    if (distance >= reach) return;
    const nx = distance > 1e-6 ? dx / distance : 0;
    const nz = distance > 1e-6 ? dz / distance : 1;
    boat.x = this.kraken.x + nx * reach;
    boat.z = this.kraken.z + nz * reach;
    // Thrown only when it ran into it (the players' boat at most once a second).
    if (mine ? this.sinceKnock < 1 : boat.vx * nx + boat.vz * nz > -0.5) return;
    // Mostly back up the river, a little away from the tentacle.
    const f = forwardOf(this.river.at(boat.s).dir);
    const bx = -f.x * 0.8 + nx * 0.6;
    const bz = -f.z * 0.8 + nz * 0.6;
    const length = Math.hypot(bx, bz) || 1;
    boat.knock(bx / length, bz / length, cfg.knockSpeed, cfg.spinDeg * RAD * (Math.random() < 0.5 ? -1 : 1));
    this.spray.splash(boat.x, boat.z, 1.5);
    if (!mine) return;
    this.sinceKnock = 0;
    this.bumps++;
    this.streak = 0;
    this.flash('KRAKEN! Thrown back', 'bump');
    this.cue('bump');
    sound.play('golf-wall', cfg.hitVolume, 0.7);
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
      this.hitKraken(this.boat, true);
      this.stepRivals();
      this.judgeGates(was);
      if (bump && this.finishedMs === null) {
        this.bumps++;
        this.flash(bump === 'rock' ? 'Rock!' : bump === 'island' ? 'Island!' : 'Bank!', 'bump');
        this.cue('bump');
        sound.play('golf-wall', TUNING.kayak.sounds.bump);
        this.spray.splash(this.boat.x, this.boat.z, 1.5);
      }
      if (this.startedAt === null && before < 0 && this.boat.s >= 0) this.startedAt = performance.now();
      if (this.startedAt !== null && this.finishedMs === null && this.boat.s >= this.river.length) {
        this.finishedMs = performance.now() - this.startedAt + this.penalty * 1000;
        const medal = this.finishedMs / 1000 <= TUNING.kayak.courses[this.river.course].bronzeSeconds;
        sound.play(medal ? 'jingle-win' : 'jingle-hole-in', TUNING.kayak.sounds.finish);
        for (const paddler of this.paddlers) paddler.setCheering(true);
        // The place: boats already home with a better total, and those still out that will beat it.
        const mine = this.raceTime + this.penalty;
        this.place = 1 + this.rivals.filter(({ rival }) => (rival.finishedAt !== null ? rival.total(0) : this.raceTime + (this.river.length - rival.boat.s) / 4 + rival.penalty) < mine).length;
      }
    }
    const way = this.river.wayAt(this.boat.s, this.boat.d)?.way ?? null;
    if (way !== 'island' && way !== this.way) {
      this.way = way;
      if (way === 'fast') this.flash('FAST way! Hold on', 'bump');
      else if (way === 'safe') this.flash('SAFE way', 'sync');
    }
    const rough = this.river.rapidAt(this.boat.s, this.boat.d) > 0;
    if (rough && !this.inRapids && way === null && this.finishedMs === null) this.flash('Rapids! Hold on', 'bump');
    this.inRapids = rough;

    this.time += dt;
    this.updateKraken(dt);
    this.updateMonkeys(dt, now);
    this.updateRivals(dt);
    const roughness = this.river.rapidAt(this.boat.s, this.boat.d);
    this.rideWaves(dt);
    this.boatGroup.updateMatrixWorld(true);
    this.updatePaddles(dt, now);
    this.updateWaterEffects(dt);
    const ahead = forwardOf(this.boat.heading);
    this.water?.update(this.time, { x: this.boat.x, z: this.boat.z, fx: ahead.x, fz: ahead.z, speed: Math.hypot(this.boat.vx, this.boat.vz) });
    this.canyon?.update(this.time);
    this.sky.position.set(this.boat.x, 0, this.boat.z);
    sound.setRiver(roughness);
    this.placeCamera(false, dt);
    this.updateHud(now);
    this.renderer.render(this.scene, this.camera);
  }

  /** The boat sits on the waves: it rises and falls with them, its nose pitches over them, and it leans into turns. */
  private rideWaves(dt: number): void {
    const look = TUNING.kayak.look;
    const f = forwardOf(this.boat.heading);
    const r = rightOf(this.boat.heading);
    const water = (ahead: number, right: number): number => {
      const at = this.river.locate(this.boat.x + f.x * ahead + r.x * right, this.boat.z + f.z * ahead + r.z * right, this.boat.s);
      return waveHeight(this.river, at.s, at.d, this.time);
    };
    const bow = water(1.6, 0);
    const stern = water(-1.6, 0);
    const left = water(0, -0.4);
    const right = water(0, 0.4);
    let turned = this.boat.heading - this.lastHeading;
    turned = Math.atan2(Math.sin(turned), Math.cos(turned));
    this.lastHeading = this.boat.heading;
    if (dt > 0) this.lean += (Math.max(-0.16, Math.min(0.16, (turned / dt) * look.leanPerTurn)) - this.lean) * (1 - Math.exp(-6 * dt));
    this.boatGroup.position.set(this.boat.x, (bow + stern + left + right) / 4, this.boat.z);
    // Turned first, then pitched (nose up = +) and rolled (right side up = +) in the boat's own directions.
    this.boatGroup.rotation.set(Math.atan2(bow - stern, 3.2) * look.pitchTimes, -this.boat.heading, Math.atan2(right - left, 0.8) * 0.6 - this.lean);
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
      const finished = this.finishedMs !== null;
      paddle.rotation.y = finished ? 0 : -pose.twist * RAD;
      paddle.rotation.z = finished ? 0 : -pose.roll * RAD;
      paddle.position.y = this.paddleRest[seat] - (finished ? 0.28 : 0); // laid on the deck while they cheer
      this.paddlers[seat].update(dt, paddle.rotation.y, paddle.rotation.z);

      // The blade going into the water splashes, and drips for a moment after it comes out.
      const fx = TUNING.kayak.effects;
      const wet = !finished && Math.abs(pose.roll) > fx.bladeInDeg;
      if (wet !== this.bladeWet[seat]) {
        this.bladeWet[seat] = wet;
        const tip = this.bladeTip(seat);
        if (wet) {
          this.spray.splash(tip.x, tip.z, 0.8, this.boat.vx * 0.4, this.boat.vz * 0.4);
          sound.play('golf-splash', TUNING.kayak.sounds.stroke, 1.25 + Math.random() * 0.35);
        } else this.dripLeft[seat] = fx.dripSeconds;
      }
      if (this.dripLeft[seat] > 0) {
        this.dripLeft[seat] -= dt;
        const tip = this.bladeTip(seat);
        if (Math.random() < dt * 40) this.spray.drip(tip.x, Math.max(0.1, tip.y), tip.z);
      }
    });
  }

  /** Where this paddler's own blade is in the world right now. */
  private bladeTip(seat: number): THREE.Vector3 {
    const paddle = this.paddles[seat];
    paddle.updateWorldMatrix(true, false);
    return paddle.localToWorld(new THREE.Vector3((seat === 0 ? -1 : 1) * 1.3, 0, 0));
  }

  /** The bow's spray in a boost, and everything already flying or spreading. */
  private updateWaterEffects(dt: number): void {
    const fx = TUNING.kayak.effects;
    const f = forwardOf(this.boat.heading);
    const r = rightOf(this.boat.heading);
    const flow = this.river.flowAt(this.boat.s, this.boat.d);
    if (this.boat.boostLeft > 0 && this.finishedMs === null) {
      this.sprayDebt += fx.boostDropsPerSecond * dt;
      for (; this.sprayDebt >= 1; this.sprayDebt--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const out = (1 + Math.random() * 1.5) * side;
        this.spray.drop(
          this.boat.x + f.x * 2.1,
          0.15,
          this.boat.z + f.z * 2.1,
          this.boat.vx + flow.x + r.x * out - f.x * 0.8,
          1.2 + Math.random() * 1.6,
          this.boat.vz + flow.z + r.z * out - f.z * 0.8,
          0.03 + Math.random() * 0.04,
        );
      }
    }
    this.spray.update(dt);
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
      `${TUNING.kayak.courses[this.river.course].label} · ${Math.max(0, Math.min(this.river.length, Math.round(s)))} / ${this.river.length} m · gates ${passed} / ${this.gateStates.length}` +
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

    // Who leads: every boat by how far down the river it is (boats that are home keep their finishing order).
    let standings = '';
    if (this.rivals.length > 0) {
      const time = this.raceTime;
      const rows = [
        { name: 'YOU', colour: '#ff8a1f', s: this.boat.s, home: this.finishedMs !== null ? time : null },
        ...this.rivals.map(({ rival }) => ({ name: rival.name, colour: rival.colour, s: rival.boat.s, home: rival.finishedAt })),
      ];
      // The players' clock stops at the finish, so "home" for them is just "before every boat still out".
      rows.sort((a, b) => (a.home !== null && b.home !== null ? 0 : a.home !== null ? -1 : b.home !== null ? 1 : b.s - a.s));
      if (this.place !== null) {
        const me = rows.findIndex((row) => row.name === 'YOU');
        rows.splice(this.place - 1, 0, ...rows.splice(me, 1));
      }
      standings = rows.map((row, i) => `<div class="kr-row${row.name === 'YOU' ? ' me' : ''}"><b>${i + 1}</b><i style="background:${row.colour}"></i>${row.name}</div>`).join('');
    }
    if (this.standingsEl.dataset.rows !== standings) {
      this.standingsEl.dataset.rows = standings;
      this.standingsEl.innerHTML = standings;
    }

    let big = '';
    if (this.finishedMs !== null) {
      const share = this.pairs ? Math.round((this.inSync / this.pairs) * 100) : 0;
      const run = TUNING.kayak.courses[this.river.course];
      const seconds = this.finishedMs / 1000;
      const medal = seconds <= run.goldSeconds ? '🥇 GOLD' : seconds <= run.silverSeconds ? '🥈 SILVER' : seconds <= run.bronzeSeconds ? '🥉 BRONZE' : 'No medal this time';
      const next = seconds <= run.goldSeconds ? '' : ` (${seconds <= run.silverSeconds ? `gold under ${formatTime(run.goldSeconds * 1000)}` : seconds <= run.bronzeSeconds ? `silver under ${formatTime(run.silverSeconds * 1000)}` : `bronze under ${formatTime(run.bronzeSeconds * 1000)}`})`;
      const placed = this.place === null || this.rivals.length === 0 ? '' : `${['🏆 1st', '2nd', '3rd', '4th'][this.place - 1]} of ${this.rivals.length + 1} boats\n`;
      big =
        `${placed}${medal} · ${formatTime(this.finishedMs)}${next}\n` +
        `gates ${passed} / ${this.gateStates.length}${this.penalty > 0 ? ` (+${this.penalty} s)` : ''} · ${share} % in sync · best streak ${this.bestStreak} · ${this.boosts} ${this.boosts === 1 ? 'boost' : 'boosts'} · ${this.bumps} bumps\nEnter = again · ← → other course`;
    } else if (this.startedAt === null) {
      const phones = this.seats.map((p, seat) => (p?.connected ? this.poses[seat] : null)).filter((p): p is Pose => p !== null);
      if (phones.some((p) => !p.ready)) big = 'Hold the phone like a paddle and press Ready';
      else if (phones.some((p) => p.practiceLeft > 0)) big = 'Practice: 4 big strokes each';
      else big = 'Paddle together to the START line!\n← → course';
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
    const scene = this.world;
    this.scene.add(scene);

    // Ribbons along the river: the sandy edge between the water and the canyon walls.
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
    this.water = makeWater(river);
    this.canyon = makeCanyon(river);
    this.monkeys = new Monkeys(river, this.canyon);
    scene.add(this.water.mesh, this.canyon.group, this.monkeys.group);
    const sand = new THREE.MeshStandardMaterial({ color: '#ecd9a0', roughness: 1 });
    for (const side of [1, -1] as const) scene.add(new THREE.Mesh(ribbon((h) => h, (h) => h + 2.4, 0.22, side), sand));
    // Open water far under everything, so no gaps show past the two ends of the canyon.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: TUNING.kayak.look.waterDeep }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.4, -river.length / 2);
    scene.add(ground);

    // Rocks.
    const rockMaterial = new THREE.MeshStandardMaterial({ color: '#8d99a6', roughness: 0.95, flatShading: true });
    for (const rock of river.rocks) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(rock.r, 0), rockMaterial);
      mesh.position.set(rock.x, rock.r * 0.2, rock.z);
      mesh.rotation.set(rock.s, rock.d, rock.r * 5);
      mesh.scale.y = 0.8;
      scene.add(mesh);
    }

    // Eddies: a pale ring on the water behind each rock.
    const eddyMaterial = new THREE.MeshBasicMaterial({ color: '#e8fbff', transparent: true, opacity: 0.4, depthWrite: false });
    for (const eddy of river.eddies) {
      for (const [inner, outer] of [[0.35, 0.5], [0.72, 0.9]]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(eddy.r * inner, eddy.r * outer, 28), eddyMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(eddy.x, 0.07, eddy.z);
        scene.add(ring);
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
      scene.add(group);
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
      line.position.y = 0.07;
      group.add(line);
      scene.add(group);
    };
    gate(0, 'START', '#2f9e44');
    gate(river.length, 'FINISH', '#e8590c');

    // A sign on the upstream tip of each island: which way is FAST and which is SAFE.
    for (const fork of river.forks) {
      const s = fork.from + 2.5;
      const p = river.at(s);
      const island = river.islandAt(s)!;
      const side = rightOf(p.dir);
      const group = new THREE.Group();
      group.position.set(p.x + side.x * island.c, 0, p.z + side.z * island.c);
      group.rotation.y = -p.dir;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 5.2, 8), new THREE.MeshStandardMaterial({ color: '#6b4a2e', roughness: 0.9 }));
      post.position.y = 2.6;
      const board = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.85), new THREE.MeshBasicMaterial({ map: forkSignTexture(fork.fast), side: THREE.DoubleSide }));
      board.position.y = 5.2;
      group.add(post, board);
      scene.add(group);
    }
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

    const shaftMaterial = new THREE.MeshStandardMaterial({ color: '#2b3a4a', roughness: 0.6 });
    // The boat points towards -z: the front paddler sits at -z.
    [-0.75, 0.75].forEach((z, seat) => {
      const paddler = new Paddler(z);
      this.paddlers.push(paddler);
      this.boatGroup.add(paddler.group);
      // A cockpit rim round the paddler's waist.
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.035, 8, 20), shaftMaterial);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 1.25, 1);
      rim.position.set(0, 0.44, z);
      this.boatGroup.add(rim);

      // The paddle: a shaft across the boat with a blade at each end; only this paddler's own blade is coloured.
      const paddle = new THREE.Group();
      paddle.position.copy(paddler.paddleSpot);
      this.paddleRest.push(paddle.position.y);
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
    this.boatGroup.rotation.order = 'YXZ';
    this.scene.add(this.boatGroup);
  }
}
