import type { ClientMessage, KayakCue } from '../../shared/protocol.ts';
import { TUNING } from '../../shared/tuning.ts';
import { KayakStrokeDetector } from './stroke.ts';

// The phone's Kayak screen (KAYAK.md, phase K1). Shown while the big screen has the Kayak stroke test open.
// The phone is the middle of a paddle shaft: the player holds it sideways in both hands in front of the chest,
// presses Ready (that position is "blades level, straight") and paddles for real. Nobody looks at the phone while
// paddling, so the screen is big and simple. The phone sends:
// - the shaft's angles about 30 times a second, so the paddle on the big screen moves with it;
// - every stroke when its blade comes out of the water, with the time of its catch in the server's clock, so two
//   phones can be compared fairly whatever their Wi-Fi delays are (the phone and the server compare clocks regularly).

type MotionPermissionApi = { requestPermission?: () => Promise<'granted' | 'denied'> };

export type KayakScreen = {
  setOpen: (open: boolean) => void;
  /** The player's sensitivity in percent (100 = normal). */
  setSensitivity: (percent: number) => void;
  /** This player's seat: 0 = front (paddles on the left), 1 = back (on the right), null = no seat (3rd player on). */
  setSeat: (seat: 0 | 1 | null) => void;
  onClockPong: (t: number, server: number) => void;
  /** The partner's blade went in, an in-sync pair, a bump, the boost: the phone vibrates and flashes. */
  onCue: (cue: KayakCue) => void;
};

/** The phone's clock in milliseconds since 1970, with sub-millisecond steps. */
function phoneNow(): number {
  return performance.timeOrigin + performance.now();
}

/** An event's time on the phone's clock (most browsers count from page load, old ones from 1970). */
function eventTime(e: Event): number {
  return e.timeStamp > 1e12 ? e.timeStamp : performance.timeOrigin + e.timeStamp;
}

function buzz(pattern: number | number[]): void {
  if ('vibrate' in navigator) navigator.vibrate(pattern); // not supported on iPhone
}

export function initKayakScreen(send: (msg: ClientMessage) => void): KayakScreen {
  const inner = document.getElementById('kayak-inner')!;
  const textEl = document.getElementById('kayak-text')!;
  const lastEl = document.getElementById('kayak-last')!;
  const clockEl = document.getElementById('kayak-clock')!;
  const button = document.getElementById('kayak-ready') as HTMLButtonElement;
  const noteEl = document.getElementById('kayak-note')!;
  const blades = { left: document.getElementById('kayak-blade-left')!, right: document.getElementById('kayak-blade-right')! };
  const cfg = TUNING.kayak.stroke;

  const detector = new KayakStrokeDetector();
  const motionApi = window.DeviceMotionEvent as unknown as MotionPermissionApi | undefined;
  const isIos = typeof motionApi?.requestPermission === 'function';
  const portraitPage = window.matchMedia('(orientation: portrait)');
  let open = false;
  let sensorSeen = false;
  let strokes = 0;
  let lastDrawn = 0;
  let lastSent = 0;
  let shownPractice = -1;
  let seat: 0 | 1 | null = null;
  const seatEl = document.getElementById('kayak-seat')!;
  const flashEl = document.getElementById('kayak-flash')!;
  let flashTimer: number | undefined;
  /** Whether a blade was in the water at the last sample (to catch the moment it goes in). */
  let wasWet = false;

  // ---------- Clock sync ----------
  // offset = server clock − phone clock, from the answer that came back fastest (least Wi-Fi jitter).

  let pongs: { rtt: number; offset: number }[] = [];
  let clock: { offset: number; error: number } | null = null;
  let syncTimer: number | undefined;

  function ping(): void {
    send({ type: 'clock_ping', t: phoneNow() });
  }

  function startSync(): void {
    clearInterval(syncTimer);
    for (let i = 0; i < 5; i++) setTimeout(ping, i * 150);
    syncTimer = window.setInterval(ping, cfg.clockSyncIntervalMs);
  }

  // ---------- Which way is up, in the phone's own axes ----------
  // Preferred: the orientation sensor (it combines gyroscope and accelerometer, so it stays right during a
  // quick stroke). Fallback: gravity from the accelerometer. The sign does not matter to the detector.

  let orientationUp: { up: [number, number, number]; t: number } | null = null;
  window.addEventListener('deviceorientation', (e) => {
    if (e.beta === null || e.gamma === null) return;
    const b = (e.beta * Math.PI) / 180;
    const g = (e.gamma * Math.PI) / 180;
    orientationUp = { up: [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)], t: eventTime(e) };
  });

  function gravityUp(e: DeviceMotionEvent): [number, number, number] | null {
    const g = e.accelerationIncludingGravity;
    const a = e.acceleration;
    if (!g || g.x === null || g.y === null || g.z === null) return null;
    const v = a && a.x !== null && a.y !== null && a.z !== null ? [g.x - a.x, g.y - a.y, g.z - a.z] : [g.x, g.y, g.z];
    const len = Math.hypot(v[0], v[1], v[2]);
    if (len < 1) return null;
    // Android reports the upward push, iPhone the downward pull.
    const sign = isIos ? -1 : 1;
    return [(sign * v[0]) / len, (sign * v[1]) / len, (sign * v[2]) / len];
  }

  // ---------- The screen stays sideways (as in skiing) ----------
  // When the phone's own page is upright (rotation lock on), the content is turned a quarter instead.

  let side: 1 | -1 = 1;
  function applyTurn(): void {
    inner.classList.toggle('turn-right', portraitPage.matches && side > 0);
    inner.classList.toggle('turn-left', portraitPage.matches && side < 0);
  }
  portraitPage.addEventListener('change', applyTurn);

  type OrientationLock = { lock?: (orientation: string) => Promise<void>; unlock?: () => void };
  let lockedByUs = false;
  function lockLandscape(): void {
    if (!cfg.lockLandscape || isIos || lockedByUs || !document.documentElement.requestFullscreen) return;
    lockedByUs = true;
    document.documentElement
      .requestFullscreen()
      .then(() => (screen.orientation as unknown as OrientationLock).lock?.('landscape'))
      .catch(() => {
        // Not allowed or not supported: the turned content still keeps the layout sideways.
      });
  }
  function unlockLandscape(): void {
    if (!lockedByUs) return;
    lockedByUs = false;
    try {
      (screen.orientation as unknown as OrientationLock).unlock?.();
    } catch {
      // Nothing was locked.
    }
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  function render(): void {
    const ready = detector.ready;
    const left = detector.practiceLeft;
    shownPractice = left;
    inner.classList.toggle('ready', ready);
    button.textContent = ready ? 'Re-centre' : 'Ready';
    // Each seat paddles on one side only: front on the left, back on the right.
    const sideWord = seat === 1 ? 'RIGHT' : 'LEFT';
    seatEl.textContent = seat === null ? 'No seat: the kayak is full' : `${seat === 0 ? 'FRONT' : 'BACK'} · paddle on the ${sideWord} only`;
    inner.classList.toggle('seat-left', seat === 0);
    inner.classList.toggle('seat-right', seat === 1);
    textEl.textContent = !ready
      ? 'Hold the phone in both hands in front of your chest, like the middle of a paddle. Blades level, then press Ready.'
      : left > 0
        ? `Practice: ${left} more ${left === 1 ? 'stroke' : 'strokes'} on the ${sideWord.toLowerCase()}. Reach forward, dip, pull back to your hip.`
        : seat === 0
          ? 'Paddle together! Alone = the boat turns right.'
          : 'Paddle together! Alone = the boat turns left.';
  }

  function sendPaddle(): void {
    lastSent = performance.now();
    send({
      type: 'kayak_paddle',
      roll: Math.round(detector.roll * 10) / 10,
      twist: Math.round(detector.twist * 10) / 10,
      ready: detector.ready,
      practiceLeft: detector.practiceLeft,
    });
  }

  // ---------- Motion ----------

  window.addEventListener('devicemotion', (e) => {
    const r = e.rotationRate;
    if (!r || r.alpha === null || r.beta === null || r.gamma === null) return;
    sensorSeen = true;
    if (!open) return;
    const t = eventTime(e);
    const fused = orientationUp !== null && Math.abs(t - orientationUp.t) < 150;
    const up = fused ? orientationUp!.up : gravityUp(e);
    const a = e.acceleration;
    const accel = a && a.x !== null && a.y !== null && a.z !== null ? Math.hypot(a.x, a.y, a.z) : null;
    // rotationRate: beta turns around x, gamma around y, alpha around z.
    const stroke = detector.sample({ t, rate: [r.beta, r.gamma, r.alpha], up, fused, accel });
    // The moment the blade goes in: the partner's phone ticks, so they feel this rhythm without looking.
    const wetNow = detector.inWater !== null;
    if (wetNow && !wasWet && seat !== null) send({ type: 'kayak_catch' });
    wasWet = wetNow;

    const now = performance.now();
    if (now - lastSent >= cfg.paddleSendMs) sendPaddle();
    if (now - lastDrawn >= 50) {
      lastDrawn = now;
      if (up && Math.abs(up[0]) > cfg.sideSure) side = up[0] > 0 ? 1 : -1;
      applyTurn();
      const wet = detector.inWater;
      // Whichever end went in: this player's own side lights up.
      blades.left.classList.toggle('hit', wet !== null);
      blades.right.classList.toggle('hit', wet !== null);
      noteEl.textContent = detector.flat ? 'Hold the phone more upright, screen towards you.' : '';
    }
    if (!stroke) return;

    const { catchAt, ...rest } = stroke;
    send({ type: 'kayak_stroke', ...rest, catchAt: Math.round(catchAt + (clock?.offset ?? 0)), clockError: clock ? Math.round(clock.error) : null, fused });
    sendPaddle();
    strokes++;
    if (stroke.kind === 'forward') buzz(20);
    lastEl.textContent = stroke.kind === 'forward' ? `Stroke #${strokes}` : 'Splash: pull it back!';
    if (detector.practiceLeft !== shownPractice) {
      if (detector.practiceLeft === 0) buzz([30, 40, 30]);
      render();
    }
  });

  // Ready / Re-centre. On an iPhone the first tap also asks for permission to use the motion sensors.
  button.addEventListener('click', async () => {
    lockLandscape(); // first thing in the tap: the phone only allows it straight from a touch
    if (!sensorSeen && isIos) {
      try {
        const orientation = window.DeviceOrientationEvent as unknown as MotionPermissionApi | undefined;
        await motionApi!.requestPermission!();
        await orientation?.requestPermission?.();
      } catch {
        // Denied or failed: the check below tells the player.
      }
    }
    if (!sensorSeen) await new Promise((resolve) => setTimeout(resolve, TUNING.swing.sensorProbeMs));
    if (!sensorSeen) {
      noteEl.textContent = isIos
        ? 'Motion is not allowed. Close this tab, open the game again and tap Allow.'
        : 'This phone has no motion sensor, so it cannot paddle.';
      return;
    }
    if (!detector.calibrate()) {
      noteEl.textContent = 'Hold the phone sideways and level, screen towards you, and press again.';
      return;
    }
    buzz(20);
    strokes = 0;
    lastEl.textContent = '';
    render();
    sendPaddle();
  });

  render();
  return {
    setOpen(next) {
      if (next === open) return;
      open = next;
      if (open) {
        startSync();
        applyTurn();
        detector.reset();
        wasWet = false;
        strokes = 0;
        lastEl.textContent = noteEl.textContent = '';
        render();
      } else {
        clearInterval(syncTimer);
        unlockLandscape();
      }
    },
    setSeat(next) {
      if (next === seat) return;
      seat = next;
      render();
    },
    setSensitivity(percent) {
      detector.playerSensitivity = percent / 100;
    },
    onCue(cue) {
      if (!open) return;
      buzz([...TUNING.kayak.feel[cue]]);
      flashEl.className = `${cue} show`;
      clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => flashEl.classList.remove('show'), TUNING.kayak.feel.flashMs);
    },
    onClockPong(t, server) {
      if (!open) return;
      const now = phoneNow();
      pongs.push({ rtt: now - t, offset: server - (t + now) / 2 });
      pongs = pongs.slice(-8);
      const best = pongs.reduce((a, b) => (b.rtt < a.rtt ? b : a));
      clock = { offset: best.offset, error: best.rtt / 2 };
      clockEl.textContent = `Clock synced (±${Math.round(best.rtt / 2)} ms)`;
    },
  };
}
