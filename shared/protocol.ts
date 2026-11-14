// JSON messages sent over the WebSocket between server, host and phones.

import type { AvatarLook } from './avatar.ts';

export const WS_PATH = '/ws';

export const MAX_PLAYERS = 4;
/** Number of holes in a game (the holes themselves are defined on the host, host/game/course.ts). */
export const HOLE_COUNT = 9;

/** The courses the lobby offers (see TUNING.rules.courses). */
export type CourseId = 'short' | 'full';
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX_LENGTH = 12;
export const SHIRT_COLOURS = ['#ff5a5f', '#ffb400', '#3ec300', '#00a6ed', '#9b5cff', '#ff7ac6'] as const;

export const SKIN_TONES = ['#ffe0c7', '#f3c79a', '#dba571', '#b67b4c', '#8d5a34', '#5e3b22'] as const;

/** Per-player swing sensitivity in percent: the swing's power is multiplied by it. */
export const SENSITIVITY_MIN = 50;
export const SENSITIVITY_MAX = 150;
export const SENSITIVITY_DEFAULT = 100;

export type Handedness = 'right' | 'left';

export type PlayerInfo = {
  id: string;
  name: string;
  colour: string;
  skinTone: string;
  connected: boolean;
  /** Which way the player putts. Swing detection works the same for both; the character will stand mirrored (Phase 3). */
  handedness: Handedness;
  /** Swing sensitivity in percent (applied on the phone). */
  sensitivity: number;
  /** Face, hair, hat, glasses and gear colours (shared/avatar.ts). Always valid: the server checks it. */
  look: AvatarLook;
};

/** How the phone hits: swinging the phone, or pulling back a finger like a slingshot. */
export type ControlMode = 'swing' | 'slingshot';

/**
 * A hit from a phone.
 * angle: aim in degrees, 0 = straight ahead, positive = to the right (-180..180).
 * power: 0..100 (one decimal).
 * twist: left/right turn of the phone at impact in degrees, which curves the ball (null = unknown or slingshot).
 * backswing (degrees), speed (degrees per second) and radius (swing arc, centimetres) are swing
 * measurements shown on the big screen for tuning (null for the slingshot).
 */
export type Stroke = {
  power: number;
  angle: number;
  mode: ControlMode;
  twist: number | null;
  backswing: number | null;
  speed: number | null;
  radius: number | null;
};

/** Live state of a swing on the phone, for the gauge on the big screen. */
export type SwingProgress = {
  practice: boolean;
  /** ready = start point locked, waiting for the swing; cancelled = no swing after all. */
  phase: 'ready' | 'swinging' | 'cancelled';
  /** Backswing so far (degrees) and the rough power it would give. */
  backswing: number;
  power: number;
};

/**
 * Badminton swing (Swing Lab, phase B1). The phone detects it instantly, with no button.
 * speed: fastest turn of the phone (degrees per second). power: 0..100 from the speed and sensitivity.
 * tilt: angle of the top of the phone above the horizon at the fastest moment (degrees, -90..90), only logged.
 * aim: -1 = swung fully to the left, 0 = straight, 1 = fully to the right.
 * short: the SHORT button was held at the hit (a drop shot, or a short serve).
 * ignored: too slow to be a hit (reaching for the shuttle, getting ready); sent only for the lab and the log.
 * at: when the fastest moment happened, in the server's clock (milliseconds since 1970), so timing
 * can be judged without the Wi-Fi delay. trace: the last moments of motion, for the graph and the log.
 */
export type BadmintonSwing = {
  ignored: boolean;
  short: boolean;
  speed: number;
  power: number;
  aim: number;
  tilt: number;
  at: number;
  /** true when the tilt came from the fused orientation sensor, false when from gravity only. */
  fused: boolean;
  /** Samples: [ms relative to the fastest moment, speed deg/s, tilt deg, turn around x, y, z, turn around up (deg/s)]. */
  trace: number[][];
};

/** Hints from the big screen to one player's phone during badminton. */
export type BadmintonCue = 'smash_chance' | 'super_smash' | 'perfect' | 'your_turn';

/**
 * Kayak (KAYAK.md): one paddle stroke, recognised on the phone held like the middle of a paddle shaft.
 * kind: forward = the blade went in and was pulled back; splash = it was only dipped (not a real stroke).
 * side: which blade. catchAt: when the blade went into the water, in the server's clock (milliseconds since
 * 1970), so two phones can be compared without their Wi-Fi delays. duration: how long it was in the water (ms).
 * length: how far it was pulled back, in percent of this player's usual stroke (lengthDeg: degrees of shaft twist).
 * dip: deepest dip of that end (degrees). power, quality: 0..100. practice: one of the first strokes after Ready,
 * from which the phone learns the player's stroke size (not judged).
 * clockError: how exactly this phone knows the server's clock (± milliseconds), or null before the first sync
 * (then catchAt is not usable and the arrival time is taken instead).
 */
export type KayakSide = 'left' | 'right';
export type KayakStrokeKind = 'forward' | 'splash';
export type KayakStroke = {
  kind: KayakStrokeKind;
  side: KayakSide;
  catchAt: number;
  duration: number;
  length: number;
  lengthDeg: number;
  dip: number;
  power: number;
  quality: number;
  practice: boolean;
  clockError: number | null;
  /** true when "up" came from the combined orientation sensor, false when from gravity only. */
  fused: boolean;
  /** Samples: [ms from the catch, roll, twist, roll speed, twist speed, push m/s², turn x, y, z, up x, y, z (×100)]. */
  trace: number[][];
};

/**
 * Kayak: where the paddle shaft is right now, sent about 30 times a second so the paddle on the big screen moves
 * with the phone. roll: degrees, + = right end down. twist: degrees around the vertical axis, + = left end forward.
 * ready: the player pressed Ready. practiceLeft: practice strokes still to do.
 */
export type KayakPaddle = { roll: number; twist: number; ready: boolean; practiceLeft: number };

/** What happened to the ball after a stroke, reported by the host. */
export type BallResult = 'rest' | 'holed' | 'out';

/** The match, decided by the server. */
export type GameState = {
  phase: 'lobby' | 'playing' | 'hole_end' | 'game_end';
  /** Current hole, counting from 0 within this game's course. */
  hole: number;
  holeCount: number;
  /** The holes this game plays, in order: indexes into the host's HOLES (a 3-hole game picks 3 at random). */
  course: number[];
  /** The player who may start the game from their phone (the first connected one). */
  leaderId: string | null;
  /** Whose turn it is (null when nobody's). */
  current: string | null;
  /** Goes up by one at every new turn, so pages can tell a new turn from a repeat. */
  turn: number;
  /**
   * Players taking part, in turn order. strokes/done/score are for the current hole (done: holed out or
   * picked up after too many strokes). holeScores has the finished holes; total is the score so far.
   */
  players: {
    id: string;
    strokes: number;
    done: 'holed' | 'picked_up' | null;
    score: number;
    holeScores: number[];
    total: number;
  }[];
};

/** Why the server refused a phone. */
export type JoinError =
  | 'wrong_room' // a mistyped code, or an old QR code from a previous game
  | 'not_joined' // this phone has no seat yet, so show the join form
  | 'game_full'
  | 'colour_taken'
  | 'invalid'
  | 'replaced' // the same player opened the game in another tab
  | 'kicked' // the big screen removed this player (they may join again)
  | 'room_reset'; // the big screen started a new room: scan the new QR code or type the new code

/** Sent by the host page or a phone. */
export type ClientMessage =
  | { type: 'host_hello' }
  /** Sent by a phone on every (re)connect, to get its seat back if it has one. */
  | { type: 'rejoin'; room: string; playerId: string }
  | {
      type: 'join';
      room: string;
      playerId: string;
      name: string;
      colour: string;
      skinTone: string;
      handedness: Handedness;
      sensitivity: number;
      /** The rest of the character (shared/avatar.ts). Optional: older phones do not send it. */
      look?: AvatarLook;
    }
  /**
   * From a joined phone in the lobby: the player's new look while they edit it (at most ~10 per second).
   * saved = they pressed Save & play (the character waves on the big screen).
   */
  | { type: 'set_look'; colour: string; skinTone: string; handedness: Handedness; look: AvatarLook; saved?: boolean }
  /** Live aim while dragging, about 20 per second. */
  | { type: 'aim'; angle: number }
  | ({ type: 'stroke' } & Stroke)
  /** A practice swing: measured like a stroke, but the ball does not move. */
  | ({ type: 'practice' } & Stroke)
  | ({ type: 'swing_progress' } & SwingProgress)
  /** From the host, or from the leader's phone. */
  /** firstHole (0-based) is a testing shortcut: start the game at that hole (the host page's ?hole=N). */
  /** course: which course from TUNING.rules.courses (default: the one chosen last). firstHole: testing shortcut (full course). */
  | { type: 'start_game'; firstHole?: number; course?: CourseId }
  /** From the host, or from the leader's phone, after a hole's scoreboard. */
  | { type: 'next_hole' }
  /** From the host: back to the lobby. */
  | { type: 'end_game' }
  /** From the host: the current player's ball stopped, dropped in or went out of bounds. */
  | { type: 'ball_result'; result: BallResult }
  /** From the host: the current player hit with the Mac keyboard (for testing without a phone). */
  | { type: 'host_stroke' }
  /** From the host, in the lobby: remove this player (their phone is told and may join again). */
  | { type: 'kick_player'; playerId: string }
  /** From the host: start a new room (new code, everyone joins again; the network address is looked up again). */
  | { type: 'reset_room' }
  /** From the host: open or close the Badminton Swing Lab (phones switch to the swing test). */
  | { type: 'lab_mode'; on: boolean }
  /** From the host: open or close Curling (phones then show the swing screen, and any phone may throw). */
  | { type: 'curling_mode'; on: boolean }
  /** From the host: open or close Skiing (phones then show the steering-wheel screen). */
  | { type: 'ski_mode'; on: boolean }
  | ({ type: 'ski_steer' } & SkiSteer)
  /** From a phone, after its racer finished: race again. */
  | { type: 'ski_again' }
  /** From the host: tell one player's phone something about the race (it vibrates on Android; time in ms). */
  | { type: 'ski_cue'; playerId: string; cue: SkiCue; time?: number; place?: number }
  /** From the host: open or close the Kayak stroke test (phones then show the paddle screen). */
  | { type: 'kayak_mode'; on: boolean }
  | ({ type: 'kayak_stroke' } & KayakStroke)
  | ({ type: 'kayak_paddle' } & KayakPaddle)
  /** From the host: how two strokes were judged against each other (saved to logs/kayak-strokes.jsonl). */
  | { type: 'kayak_log'; entry: Record<string, unknown> }
  /** From a phone: my blade just went into the water (the server tells the partner's phone straight away). */
  | { type: 'kayak_catch' }
  /** From the host: tell one player's phone something about the boat (it vibrates on Android). */
  | { type: 'kayak_cue'; playerId: string; cue: KayakCue }
  /** From a phone: what time is it on the server? t = the phone's clock when sent. */
  | { type: 'clock_ping'; t: number }
  | ({ type: 'badminton_swing' } & BadmintonSwing)
  /** From the host: tell one player's phone something (it shows it and vibrates on Android). */
  | { type: 'badminton_cue'; playerId: string; cue: BadmintonCue }
  /** From the host: how a badminton swing was judged (timing, the coach's corrections), saved for tuning. */
  | { type: 'badminton_outcome'; outcome: Record<string, unknown> };

/**
 * Skiing: the phone held sideways like a steering wheel, sent about 30 times a second.
 * steer: -1 (full left) .. 1 (full right), after the dead zone, curve and sensitivity.
 * roll: the tilt in degrees from the neutral position (+ = right), for the debug readout and the log.
 * ready: the player pressed Ready (the neutral position is set); before that steer is 0.
 * tuck, jump: whether the TUCK and JUMP buttons are held (letting go of JUMP is the jump).
 */
export type SkiSteer = { steer: number; roll: number; ready: boolean; tuck: boolean; jump: boolean };

/**
 * Race moments the phone shows or feels: GO, a crash, a landing, a gate, a hard carve, put back near the others
 * (respawn), the finish (with the time and the place).
 */
/**
 * Kayak moments the phone feels: the partner's blade went into the water, an in-sync pair, a bump into a rock or
 * a bank, the boost starting.
 */
export const KAYAK_CUES = ['partner', 'sync', 'bump', 'boost'] as const;
export type KayakCue = (typeof KAYAK_CUES)[number];

export const SKI_CUES = ['go', 'crash', 'land', 'land_big', 'gate', 'carve', 'respawn', 'finish'] as const;
export type SkiCue = (typeof SKI_CUES)[number];

/** Sent by the server. */
export type ServerMessage =
  /** joinUrl and qrDataUrl are null when the Mac is not on a network. */
  | { type: 'host_info'; room: string; joinUrl: string | null; qrDataUrl: string | null }
  | { type: 'lobby_state'; players: PlayerInfo[] }
  | { type: 'joined'; player: PlayerInfo }
  | { type: 'join_error'; reason: JoinError }
  /** Forwarded to the host page. */
  | { type: 'player_aim'; playerId: string; angle: number }
  /** To the host page: a player pressed Save & play in the character editor. */
  | { type: 'player_look_saved'; playerId: string }
  | ({ type: 'player_stroke'; playerId: string } & Stroke)
  | ({ type: 'player_practice'; playerId: string } & Stroke)
  | ({ type: 'player_swing_progress'; playerId: string } & SwingProgress)
  /** To everyone, whenever the match changes. */
  | ({ type: 'game_state' } & GameState)
  /** To everyone: whether the Badminton Swing Lab is open. */
  | { type: 'lab_state'; on: boolean }
  /** To everyone: whether Curling is open. */
  | { type: 'curling_state'; on: boolean }
  /** To everyone: whether Skiing is open. */
  | { type: 'ski_state'; on: boolean }
  /** Forwarded to the host page. */
  | ({ type: 'player_ski_steer'; playerId: string } & SkiSteer)
  /** Forwarded to the host page: this phone's player wants to race again. */
  | { type: 'player_ski_again'; playerId: string }
  /** To one phone, from the host. */
  | { type: 'ski_cue'; cue: SkiCue; time?: number; place?: number }
  /** To everyone: whether the Kayak stroke test is open. */
  | { type: 'kayak_state'; on: boolean }
  /** Forwarded to the host page. receivedAt = server clock when it arrived (to show the delay). */
  | ({ type: 'player_kayak_stroke'; playerId: string; receivedAt: number } & KayakStroke)
  /** Forwarded to the host page. */
  | ({ type: 'player_kayak_paddle'; playerId: string } & KayakPaddle)
  /** To one phone: from the partner's phone ('partner') or from the host. */
  | { type: 'kayak_cue'; cue: KayakCue }
  /** Answer to clock_ping: t = the phone's time it sent, server = the server's clock. */
  | { type: 'clock_pong'; t: number; server: number }
  /** Forwarded to the host page. receivedAt = server clock when it arrived (to show the delay). */
  | ({ type: 'player_badminton_swing'; playerId: string; receivedAt: number } & BadmintonSwing)
  /** To one phone, from the host. */
  | { type: 'badminton_cue'; cue: BadmintonCue };
