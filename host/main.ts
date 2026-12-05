import { WS_PATH, type ClientMessage, type GameState, type PlayerInfo, type ServerMessage } from '../shared/protocol.ts';
import { TUNING } from '../shared/tuning.ts';
import { Game } from './game/Game.ts';
import { Hub } from './hub/Hub.ts';
import { LobbyUi, type CourseId, type CpuLevel, type MatchLength } from './hub/lobbyUi.ts';
import { SetupUi, type SetupInfo } from './hub/setupUi.ts';
import { Badminton } from './badminton/Badminton.ts';
import { Curling } from './curling/Curling.ts';
import { Ski } from './ski/Ski.ts';
import { Lab } from './lab/Lab.ts';
import { StrokeLab } from './kayak/StrokeLab.ts';
import { Kayak } from './kayak/Kayak.ts';
import type { CourseName } from './kayak/river.ts';
import { Flash } from './ui/transition.ts';
import { sound, type MusicName } from './audio/sound.ts';
import { Podium, type PodiumShow } from './results/Podium.ts';
import { lookOf } from './game/character.ts';

// The big screen. The lobby is Cube World: a cube floating in space with one game on each side,
// the QR code to join, and the players' characters standing on top. "Play" asks the server to start
// a match; the server's game_state then switches between lobby, playing and the scoreboard.

const offlineBanner = document.getElementById('offline-banner')!;
const lobbyScreen = document.getElementById('lobby-screen')!;
const gameScreen = document.getElementById('game-screen')!;
const startButton = document.getElementById('start') as HTMLButtonElement;
const lobbyUi = new LobbyUi();

// The title menu: the spinning cube behind frosted glass, with Play and How to Play.
const titleScreen = document.getElementById('title-screen')!;
const titleMenu = document.getElementById('title-menu')!;
const howTo = document.getElementById('how-to')!;
let onTitle = true;

function showTitle(on: boolean): void {
  onTitle = on;
  titleScreen.classList.toggle('away', !on);
  lobbyScreen.classList.toggle('on-title', on);
  if (hub) hub.showcase = on;
  if (on) {
    hub?.select(null);
    showHowTo(false);
  } else {
    (document.activeElement as HTMLElement | null)?.blur();
  }
}

function showHowTo(on: boolean): void {
  howTo.hidden = !on;
  titleMenu.hidden = on;
  document.getElementById(on ? 'how-close' : 'title-play')!.focus();
}

document.getElementById('title-play')!.addEventListener('click', () => showTitle(false));
document.getElementById('title-how')!.addEventListener('click', () => showHowTo(true));
document.getElementById('how-close')!.addEventListener('click', () => showHowTo(false));
for (const id of ['title-play', 'title-how', 'how-close']) {
  document.getElementById(id)!.addEventListener('click', () => sound.play('ui-click'));
}

// M mutes all sound (remembered on this computer); a small badge shows it.
const muteBadge = document.createElement('div');
muteBadge.id = 'mute-badge';
muteBadge.textContent = '🔇 Sound off · M';
document.body.append(muteBadge);
muteBadge.hidden = !sound.muted;
sound.playMusic('lobby');
lobbyScreen.classList.add('on-title');

const scoresEl = document.getElementById('hud-scores')!;
const scoreboardEl = document.getElementById('scoreboard')!;
const scoreboardRows = document.getElementById('scoreboard-rows')!;
const scoreboardTitle = document.getElementById('scoreboard-title')!;
const scoreboardHint = document.getElementById('scoreboard-hint')!;

let game: Game | null = null;
let gameLoading: Promise<Game> | null = null;
let playing = false;
let players: PlayerInfo[] = [];
let lastState: GameState | null = null;

let hub: Hub | null = null;

// Cube <-> game: the camera dives into the game's side, a soft flash hides the switch, and the game's camera
// glides down; after the match the flash comes back and the cube's camera pulls out of the side.
// The steps run one after another (a quick Esc during the dive waits for it), and keys wait meanwhile.
const flash = new Flash();
let transitions = Promise.resolve();
let transitioning = 0;

function transition(steps: () => Promise<void>): void {
  transitioning++;
  transitions = transitions
    .then(steps)
    .catch((error: unknown) => console.error(error))
    .finally(() => transitioning--);
}

/** Flies into the side of `id`, then `show` swaps the screens behind the flash. */
function enterGame(id: string, show: () => void | Promise<void>): void {
  transition(async () => {
    hub?.select(id);
    sound.play('ui-play');
    sound.playMusic(id === 'curling' || id === 'ski' || id === 'kayak' ? 'lobby' : (id as MusicName)); // (no curling, ski or kayak music yet)
    lobbyScreen.classList.add('diving');
    const dive = hub?.diveIn();
    // The flash starts while the camera is still flying, so the dive ends in white without stopping.
    const t = TUNING.transition;
    await new Promise((done) => setTimeout(done, Math.max(0, t.diveSeconds * 1000 - t.flashInMs)));
    await flash.cover();
    await dive;
    hub?.stop();
    lobbyScreen.classList.remove('diving');
    await show();
    flash.reveal();
  });
}

/** Behind the flash `hide` closes the game, then the cube's camera pulls back out of the side of `id`. */
function leaveGame(id: string, hide: () => void): void {
  transition(async () => {
    await flash.cover();
    hide();
    podium.hide();
    podiumGame = null;
    sound.playMusic('lobby');
    lobbyScreen.hidden = false;
    hub?.start();
    showTitle(false);
    hub?.pullOut(id);
    flash.reveal();
  });
}

// The podium after a match (both games): Enter plays again, Esc goes back to the cube.
const podium = new Podium();
if (import.meta.env.DEV) Object.assign(window, { podium }); // for debugging in the browser console
let podiumGame: 'minigolf' | 'badminton' | 'ski' | null = null;

/** Behind the flash: `stop` pauses the game underneath, then the podium shows. */
function showPodium(show: PodiumShow, stop: () => void): void {
  transition(async () => {
    await flash.cover();
    stop();
    podiumGame = show.game;
    podium.show(show);
    flash.reveal();
  });
}

/** Behind the flash: the podium goes and `start` starts the next match, whose camera glides in. */
function leavePodium(start: () => void): void {
  transition(async () => {
    await flash.cover();
    podium.hide();
    podiumGame = null;
    start();
    flash.reveal();
  });
}

podium.onPlayAgain = () => {
  if (transitioning) return;
  if (podiumGame === 'minigolf') send({ type: 'start_game', firstHole: firstHoleForTesting(), course: lobbyUi.course });
  else if (podiumGame === 'badminton') {
    leavePodium(() => {
      badminton?.start(badmintonPlayers(), lobbyUi.cpuLevel, lobbyUi.matchLength, badmintonDoubles);
      badminton?.swoopIn();
    });
  } else if (podiumGame === 'ski') {
    leavePodium(() => {
      ski?.start(skiPlayers(), lobbyUi.cpuLevel);
      ski?.swoopIn();
    });
  }
};
podium.onBack = () => {
  if (transitioning) return;
  if (podiumGame === 'minigolf') send({ type: 'end_game' });
  else if (podiumGame === 'badminton') send({ type: 'lab_mode', on: false });
  else if (podiumGame === 'ski') send({ type: 'ski_mode', on: false });
};

/** Minigolf's podium: ranked by total strokes (fewest wins; equal totals share a place). */
function minigolfPodium(state: GameState): PodiumShow {
  const ranked = [...state.players].sort((a, b) => a.total - b.total);
  const entries = ranked.map((entry) => {
    const player = players.find((p) => p.id === entry.id);
    return {
      name: nameOf(entry.id),
      look: player ? lookOf(player) : { shirt: colourOf(entry.id), skin: '#f3c79a', handedness: 'right' as const },
      place: 1 + ranked.filter((other) => other.total < entry.total).length,
      detail: `${entry.total} stroke${entry.total === 1 ? '' : 's'}`,
    };
  });
  const winners = entries.filter((e) => e.place === 1);
  return {
    game: 'minigolf',
    title: winners.length === 1 ? `${winners[0].name} wins!` : "It's a tie!",
    subtitle: `Minigolf · ${state.holeCount} holes`,
    entries,
  };
}

// Badminton: the prototype game (Badminton side of the cube → Enter) and the Swing Lab (L).
// Both put the phones into the badminton swing screen (the server's lab mode); Esc goes back to the cube.
const labScreen = document.getElementById('lab-screen')!;
const labEmpty = document.getElementById('lab-empty')!;
const lab = new Lab(document.getElementById('lab-drill') as HTMLCanvasElement, document.getElementById('lab-cards')!);
const badmintonScreen = document.getElementById('badminton-screen')!;
let badminton: Badminton | null = null;
/** Which badminton screen to show when the server confirms (or null while on the cube). */
let badmintonWanted: 'game' | 'lab' = 'lab';
let labOpen = false;
/**
 * The phones that play badminton, by seat: 1st connected player near side, 2nd far side (else the computer);
 * with 3 or 4 phones it is 2 v 2: the 3rd joins the near side, the 4th the far side (else the computer).
 */
let badmintonIds: (string | null)[] = [null, null];
/** Whether the current badminton match is 2 v 2 (for Play again on the podium). */
let badmintonDoubles = false;

function badmintonPlayers(): (PlayerInfo | null)[] {
  return badmintonIds.map((id) => players.find((p) => p.id === id) ?? null);
}

function openBadminton(view: 'game' | 'lab'): void {
  badmintonWanted = view;
  send({ type: 'lab_mode', on: true });
}

function showLab(on: boolean): void {
  if (on === labOpen) return;
  labOpen = on;
  const game = on && badmintonWanted === 'game';
  if (on && !game) {
    // The Swing Lab opens straight away, without the dive.
    labScreen.hidden = false;
    lobbyScreen.hidden = true;
    hub?.stop();
    lab.start();
  } else if (game) {
    enterGame('badminton', () => {
      lobbyScreen.hidden = true;
      badmintonScreen.hidden = false;
      const connected = players.filter((p) => p.connected);
      const doubles = connected.length >= 3;
      badmintonDoubles = doubles;
      badmintonIds = [0, 1, 2, 3].slice(0, doubles ? 4 : 2).map((seat) => connected[seat]?.id ?? null);
      badminton ??= new Badminton(document.getElementById('badminton-canvas')!, {
        screen: badmintonScreen,
        score: document.getElementById('badminton-score')!,
        message: document.getElementById('badminton-message')!,
        feedbackNear: document.getElementById('badminton-feedback-near')!,
        feedbackFar: document.getElementById('badminton-feedback-far')!,
        flash: document.getElementById('badminton-flash')!,
        popNear: document.getElementById('badminton-pop-near')!,
        popFar: document.getElementById('badminton-pop-far')!,
        level: document.getElementById('badminton-level')!,
        rallyNear: document.getElementById('badminton-rally-near')!,
        rallyFar: document.getElementById('badminton-rally-far')!,
      });
      badminton.onCue = (seat, cue) => {
        const playerId = badmintonIds[seat];
        if (playerId) send({ type: 'badminton_cue', playerId, cue });
      };
      badminton.onOutcome = (outcome) => send({ type: 'badminton_outcome', outcome });
      // After the last point the reactions play a moment, then the podium comes (unless a new match began).
      badminton.onMatchOver = () => {
        window.setTimeout(() => {
          if (badminton?.matchOver && !badmintonScreen.hidden && !podium.visible) showPodium(badminton.podium(), () => badminton?.stop());
        }, TUNING.podium.badmintonDelayMs);
      };
      if (import.meta.env.DEV) Object.assign(window, { badminton }); // for debugging in the browser console
      badminton.start(badmintonPlayers(), lobbyUi.cpuLevel, lobbyUi.matchLength, doubles);
      badminton.swoopIn();
    });
  } else if (!badmintonScreen.hidden || badmintonWanted === 'game') {
    // Back from a badminton match: through the flash, out of the Badminton side.
    badmintonWanted = 'lab';
    leaveGame('badminton', () => {
      badminton?.stop();
      badmintonScreen.hidden = true;
    });
  } else {
    lab.stop();
    labScreen.hidden = true;
    lobbyScreen.hidden = false;
    hub?.start();
  }
}

// Curling (phase C1): the Curling side of the cube → Enter. Phones show the swing screen (the server's curling
// mode) and any phone throws the next stone; Esc goes back to the cube.
const curlingScreen = document.getElementById('curling-screen')!;
let curling: Curling | null = null;
let curlingOpen = false;

function showCurling(on: boolean): void {
  if (on === curlingOpen) return;
  curlingOpen = on;
  if (on) {
    enterGame('curling', () => {
      lobbyScreen.hidden = true;
      curlingScreen.hidden = false;
      curling ??= new Curling(document.getElementById('curling-canvas')!, {
        info: document.getElementById('curling-info')!,
        power: document.getElementById('curling-power')!,
        powerFill: document.getElementById('curling-power-fill')!,
      });
      if (import.meta.env.DEV) Object.assign(window, { curling }); // for debugging in the browser console
      curling.stonesPerEnd = curlingStones;
      curling.start();
      curling.swoopIn();
    });
  } else {
    leaveGame('curling', () => {
      curling?.stop();
      curlingScreen.hidden = true;
    });
  }
}

// Skiing (SKI.md, phase S1): the Skiing side of the cube → Enter. Phones become steering wheels (the server's
// ski mode); Esc goes back to the cube.
const skiScreen = document.getElementById('ski-screen')!;
let ski: Ski | null = null;
let skiOpen = false;

/** The phones that race: every connected player, in join order (the computer fills the rest). */
function skiPlayers(): PlayerInfo[] {
  return players.filter((p) => p.connected);
}

function showSki(on: boolean): void {
  if (on === skiOpen) return;
  skiOpen = on;
  if (on) {
    if (setup.open) closeSetup();
    enterGame('ski', () => {
      lobbyScreen.hidden = true;
      skiScreen.hidden = false;
      ski ??= new Ski(document.getElementById('ski-canvas')!, {
        info: document.getElementById('ski-info')!,
        debug: document.getElementById('ski-debug')!,
        timer: document.getElementById('ski-timer')!,
        big: document.getElementById('ski-big')!,
        standings: document.getElementById('ski-standings')!,
        tags: document.getElementById('ski-tags')!,
      });
      ski.onCue = (playerId, cue, time, place) => send({ type: 'ski_cue', playerId, cue, time, place });
      ski.onRaceOver = () => {
        if (!skiScreen.hidden && !podium.visible) showPodium(ski!.podium(), () => ski?.stop());
      };
      if (import.meta.env.DEV) Object.assign(window, { ski }); // for debugging in the browser console
      ski.setLook(skiChoice.light);
      ski.setTracks(skiChoice.tracks);
      ski.start(skiPlayers(), lobbyUi.cpuLevel);
      ski.swoopIn();
    });
  } else {
    leaveGame('ski', () => {
      ski?.stop();
      skiScreen.hidden = true;
    });
  }
}

// The setup screen between the cube and a game: Play on the card opens it (the cube zooms in and blurs behind),
// Start goes into the game, Back returns to the card. For now only Skiing has one (the other games start
// straight from their card as before).
const setup = new SetupUi();
document.getElementById('setup')!.style.setProperty('--setup-blur', `${TUNING.setup.blurPx}px`);
type SkiLight = keyof typeof TUNING.ski.look.presets;
/** The skiing choices, kept while the page is open (the next setup screen starts from them). */
const skiChoice: { run: string; light: SkiLight; tracks: boolean } = {
  run: 'red',
  light: TUNING.ski.look.preset,
  tracks: (() => {
    try {
      return localStorage.getItem('cubeworld.ski.tracks') !== '0';
    } catch {
      return true; // storage blocked: tracks on
    }
  })(),
};

function skiSetup(): SetupInfo {
  return {
    game: 'ski',
    title: 'Skiing',
    accent: '#7fb4ff',
    seats: 4,
    note: 'Hold the phone sideways like a steering wheel. Each phone presses Ready on the mountain.',
    rows: [
      {
        id: 'run',
        label: 'Ski run',
        column: 'left',
        value: skiChoice.run,
        options: [
          { id: 'blue', label: 'Blue run', detail: 'Short and gentle', locked: true },
          { id: 'red', label: 'Red run', detail: 'Bends, forks, roads, kickers' },
          { id: 'black', label: 'Black run', detail: 'Steep, jumps over gaps', locked: true },
        ],
      },
      {
        id: 'level',
        label: 'Computer racers',
        column: 'left',
        value: lobbyUi.cpuLevel,
        options: [
          { id: 'easy', label: 'Easy', detail: 'Takes it slowly' },
          { id: 'normal', label: 'Normal', detail: 'A fair race' },
          { id: 'pro', label: 'Pro', detail: 'Hardly makes mistakes' },
        ],
      },
      {
        id: 'light',
        label: 'Time of day',
        column: 'middle',
        value: skiChoice.light,
        options: (Object.keys(TUNING.ski.look.presets) as SkiLight[]).map((id) => ({
          id,
          label: TUNING.ski.look.presets[id].label.replace(/^[A-Z] · /, ''),
        })),
      },
      {
        id: 'tracks',
        label: 'Ski tracks in the snow',
        column: 'middle',
        value: skiChoice.tracks ? 'on' : 'off',
        options: [
          { id: 'on', label: 'On' },
          { id: 'off', label: 'Off', detail: 'A little smoother on a slow Mac' },
        ],
      },
    ],
  };
}

function openSetup(info: SetupInfo): void {
  setup.show(info, players);
  lobbyScreen.classList.add('in-setup');
  hub?.focus(true);
  sound.play('ui-select');
}

function closeSetup(): void {
  setup.hide();
  lobbyScreen.classList.remove('in-setup');
  hub?.focus(false);
}

setup.onChange = () => sound.play('ui-click');
setup.onBack = () => {
  sound.play('ui-back');
  closeSetup();
};
setup.onStart = (values) => {
  const game = setup.game;
  closeSetup();
  if (game === 'ski') {
    skiChoice.run = values.run;
    skiChoice.light = values.light as SkiLight;
    skiChoice.tracks = values.tracks === 'on';
    lobbyUi.setCpuLevel(values.level as CpuLevel);
    send({ type: 'ski_mode', on: true });
  } else if (game === 'minigolf') {
    lobbyUi.course = values.course as CourseId;
    send({ type: 'start_game', firstHole: firstHoleForTesting(), course: lobbyUi.course });
  } else if (game === 'badminton') {
    lobbyUi.setCpuLevel(values.level as CpuLevel);
    lobbyUi.matchLength = values.length as MatchLength;
    openBadminton('game');
  } else if (game === 'curling') {
    curlingStones = Number(values.stones);
    send({ type: 'curling_mode', on: true });
  } else if (game === 'kayak') {
    kayakChoice.course = values.course as CourseName;
    kayakChoice.rivals = Number(values.rivals);
    lobbyUi.setCpuLevel(values.level as CpuLevel);
    send({ type: 'kayak_mode', on: true });
  }
};

// Minigolf, Badminton and Curling setup screens (the same screen as Skiing and Kayak).
function minigolfSetup(): SetupInfo {
  return {
    game: 'minigolf',
    title: 'Minigolf',
    accent: '#3ddc84',
    seats: 4,
    note: 'Hold the phone like a putter and swing. Players take turns; the lowest total wins.',
    emptySeat: { name: 'Free seat', detail: 'Join with a phone' },
    rows: [
      {
        id: 'course',
        label: 'Course',
        column: 'left',
        value: lobbyUi.course,
        options: (Object.keys(TUNING.rules.courses) as CourseId[]).map((id) => ({
          id,
          label: TUNING.rules.courses[id].label,
          detail: TUNING.rules.courses[id].detail,
        })),
      },
    ],
  };
}

function badmintonSetup(): SetupInfo {
  const phones = players.filter((p) => p.connected).length;
  return {
    game: 'badminton',
    title: 'Badminton',
    accent: '#ff7a59',
    seats: phones >= 3 ? 4 : 2,
    note:
      phones >= 3
        ? 'Two against two: first and third phone on one side, second and fourth on the other. Swing like a racket.'
        : phones === 2
          ? 'One against one on a split screen. Swing like a racket when the shuttle reaches you.'
          : 'You against the computer. Swing like a racket when the shuttle reaches you.',
    rows: [
      {
        id: 'level',
        label: 'Computer player',
        column: 'left',
        value: lobbyUi.cpuLevel,
        options: [
          { id: 'easy', label: 'Easy', detail: 'Gentle, easy shots' },
          { id: 'normal', label: 'Normal', detail: 'A fair match' },
          { id: 'pro', label: 'Pro', detail: 'Fast, aims for the corners' },
        ],
      },
      {
        id: 'length',
        label: 'Match length',
        column: 'middle',
        value: lobbyUi.matchLength,
        options: (Object.keys(TUNING.badminton.matchLengths) as MatchLength[]).map((id) => {
          const m = TUNING.badminton.matchLengths[id];
          return { id, label: m.label, detail: `First to ${m.to}, win by ${m.winBy}` };
        }),
      },
    ],
  };
}

/** Stones per end, chosen on the curling setup screen. */
let curlingStones: number = TUNING.curling.stonesPerEnd;

function curlingSetup(): SetupInfo {
  return {
    game: 'curling',
    title: 'Curling',
    accent: '#5cc8ff',
    seats: 4,
    note: 'Swing the phone like a putter to throw. Any phone throws the next stone.',
    emptySeat: { name: 'Free seat', detail: 'Join with a phone' },
    rows: [
      {
        id: 'stones',
        label: 'Stones per end',
        column: 'left',
        value: String(curlingStones),
        options: [
          { id: '4', label: '4 stones', detail: 'A quick end' },
          { id: '8', label: '8 stones', detail: 'The real thing' },
        ],
      },
      {
        id: 'mode',
        label: 'Mode',
        column: 'middle',
        value: 'practice',
        options: [
          { id: 'practice', label: 'Practice', detail: 'Throw and learn the ice' },
          { id: 'match', label: 'Red vs Yellow', detail: 'Teams and scoring', locked: true },
        ],
      },
    ],
  };
}

// Kayak (KAYAK.md): the Kayak side of the cube → Play opens its setup screen (course, computer boats, their
// level) → Start. K in the lobby is a shortcut straight into the river with the last choices. In the river T
// switches to the stroke test (two paddles and a timeline) and back. Phones become paddles (the server's kayak
// mode); Esc or K goes back to the cube.
/** The kayak choices, kept while the page is open. */
const kayakChoice: { course: CourseName; rivals: number } = { course: 'short', rivals: 3 };

function kayakSetup(): SetupInfo {
  return {
    game: 'kayak',
    title: 'Kayak',
    accent: '#ff9d3c',
    seats: 2,
    note: 'Hold the phone like the middle of a paddle. The first phone paddles on the left, the second on the right.',
    rows: [
      {
        id: 'course',
        label: 'River',
        column: 'left',
        value: kayakChoice.course,
        options: [
          { id: 'short', label: 'Short river', detail: '300 m · gates, rocks, rapids' },
          { id: 'medium', label: 'Medium river', detail: '560 m · forks FAST / SAFE, the kraken' },
        ],
      },
      {
        id: 'level',
        label: 'Computer boats',
        column: 'left',
        value: lobbyUi.cpuLevel,
        options: [
          { id: 'easy', label: 'Easy', detail: 'Paddle slowly, often out of sync' },
          { id: 'normal', label: 'Normal', detail: 'A fair race' },
          { id: 'pro', label: 'Pro', detail: 'Fast and nearly always in sync' },
        ],
      },
      {
        id: 'rivals',
        label: 'Boats to race',
        column: 'middle',
        value: String(kayakChoice.rivals),
        options: [
          { id: '3', label: '3 boats' },
          { id: '2', label: '2 boats' },
          { id: '1', label: '1 boat' },
          { id: '0', label: 'None', detail: 'Just you and the clock' },
        ],
      },
    ],
  };
}

const kayakLab = new StrokeLab();
kayakLab.onPair = (entry) => send({ type: 'kayak_log', entry });
let kayak: Kayak | null = null;
let kayakOpen = false;
let kayakView: 'river' | 'lab' = 'river';

function showKayakView(view: 'river' | 'lab'): void {
  kayakView = view;
  if (view === 'river') {
    kayakLab.stop();
    if (!kayak) {
      kayak = new Kayak();
      kayak.onPair = (entry) => send({ type: 'kayak_log', entry });
      kayak.onCue = (playerId, cue) => send({ type: 'kayak_cue', playerId, cue });
      if (import.meta.env.DEV) Object.assign(window, { kayak }); // for debugging in the browser console
    }
    kayak.setPlayers(players);
    kayak.setRace(kayakChoice.course, kayakChoice.rivals, lobbyUi.cpuLevel);
    kayak.start();
  } else {
    kayak?.stop();
    kayakLab.setPlayers(players);
    kayakLab.start();
  }
}

function showKayak(on: boolean): void {
  if (on === kayakOpen) return;
  kayakOpen = on;
  if (on) {
    if (setup.open) closeSetup();
    enterGame('kayak', () => {
      lobbyScreen.hidden = true;
      showKayakView('river');
    });
  } else {
    leaveGame('kayak', () => {
      kayakLab.stop();
      kayak?.stop();
    });
  }
}

function showHostInfo(msg: Extract<ServerMessage, { type: 'host_info' }>): void {
  kayakLab.setRoom(msg.room);
  lobbyUi.setRoom(msg.room, msg.qrDataUrl, msg.joinUrl);
  document.getElementById('lab-room')!.textContent = msg.room;
}

function el(tag: string, className: string, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

function startSelected(): void {
  if (!lobbyUi.playState(hub?.selected).enabled) return;
  lobbyUi.pressPlay();
  if (hub?.selected?.id === 'badminton') {
    openSetup(badmintonSetup());
    return;
  }
  if (hub?.selected?.id === 'curling') {
    openSetup(curlingSetup());
    return;
  }
  if (hub?.selected?.id === 'ski') {
    openSetup(skiSetup());
    return;
  }
  if (hub?.selected?.id === 'kayak') {
    openSetup(kayakSetup());
    return;
  }
  openSetup(minigolfSetup());
}

/** Testing shortcut: open the page with ?hole=4 to start the game at hole 4. */
function firstHoleForTesting(): number {
  const hole = Number(new URLSearchParams(location.search).get('hole'));
  return Number.isFinite(hole) && hole >= 1 ? hole - 1 : 0;
}

let socket: WebSocket | null = null;

function send(msg: ClientMessage): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
}

function connect(): void {
  const ws = new WebSocket(`wss://${location.host}${WS_PATH}`);
  socket = ws;
  ws.addEventListener('open', () => {
    offlineBanner.hidden = true;
    lobbyUi.setOnline(true);
    send({ type: 'host_hello' });
  });
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data) as ServerMessage;
    if (msg.type === 'host_info') showHostInfo(msg);
    else if (msg.type === 'lobby_state') {
      players = msg.players;
      hub?.setPlayers(players);
      lobbyUi.setPlayers(players);
      setup.setPlayers(players);
      game?.setPlayers(players);
      lab.setPlayers(players);
      ski?.setPlayers(players);
      kayakLab.setPlayers(players);
      kayak?.setPlayers(players);
      if (!badmintonScreen.hidden) badminton?.setPlayers(badmintonPlayers());
      labEmpty.hidden = players.length > 0;
    } else if (msg.type === 'game_state') void onGameState(msg);
    else if (msg.type === 'player_look_saved') hub?.waveHello(msg.playerId);
    else if (msg.type === 'player_aim') {
      if (playing) game?.onPhoneAim(msg.angle);
      else if (curlingOpen) curling?.onPhoneAim(msg.angle);
    } else if (msg.type === 'player_stroke') {
      if (playing) game?.onPhoneStroke(msg.power, msg.angle, msg.twist);
      else if (curlingOpen) curling?.onPhoneStroke(msg.power, msg.angle, msg.twist);
      else hub?.showHit(msg.playerId, msg.power);
    } else if (msg.type === 'player_practice') {
      if (playing) game?.onPhonePractice(msg.power, msg.angle, msg.twist);
    } else if (msg.type === 'player_swing_progress') {
      if (playing) game?.onPhoneSwingProgress(msg);
    } else if (msg.type === 'lab_state') showLab(msg.on);
    else if (msg.type === 'curling_state') showCurling(msg.on);
    else if (msg.type === 'ski_state') showSki(msg.on);
    else if (msg.type === 'kayak_state') showKayak(msg.on);
    else if (msg.type === 'player_kayak_stroke') {
      if (!kayakOpen) return;
      if (kayakView === 'river') kayak?.onStroke(msg);
      else kayakLab.onStroke(msg);
    }
    else if (msg.type === 'player_kayak_paddle') {
      if (!kayakOpen) return;
      if (kayakView === 'river') kayak?.onPaddle(msg);
      else kayakLab.onPaddle(msg);
    }
    else if (msg.type === 'player_ski_steer') {
      if (skiOpen) ski?.onPhoneSteer(msg.playerId, msg.steer, msg.roll, msg.ready, msg.tuck, msg.jump);
    } else if (msg.type === 'player_ski_again') {
      // Race again from a phone = Play again on the podium.
      if (skiOpen && podium.visible && podiumGame === 'ski' && !transitioning) podium.onPlayAgain();
    }
    else if (msg.type === 'player_badminton_swing') {
      if (!badmintonScreen.hidden) {
        const seat = badmintonIds.indexOf(msg.playerId);
        if (seat >= 0 && !msg.ignored) badminton?.onSwing(seat, msg.at, msg.power, msg.aim, msg.short, msg.receivedAt);
      } else lab.onSwing(msg);
    }
  });
  ws.addEventListener('close', () => {
    offlineBanner.hidden = false;
    lobbyUi.setOnline(false);
    setTimeout(connect, TUNING.network.reconnectDelayMs);
  });
}

// ---------- Lobby <-> game ----------

function loadGame(): Promise<Game> {
  gameLoading ??= Game.create(document.getElementById('game-canvas')!, {
    info: document.getElementById('hud-info')!,
    message: document.getElementById('hud-message')!,
    gauge: document.getElementById('gauge')!,
    gaugeFill: document.getElementById('gauge-fill')!,
    gaugeKnob: document.getElementById('gauge-knob')!,
    gaugeLabel: document.getElementById('gauge-label')!,
  }).then((created) => {
    created.onBallResult = (result) => send({ type: 'ball_result', result });
    created.onLocalStroke = () => send({ type: 'host_stroke' });
    if (import.meta.env.DEV) Object.assign(window, { game: created }); // for debugging in the browser console
    game = created;
    return created;
  });
  return gameLoading;
}

async function onGameState(state: GameState): Promise<void> {
  const previous = lastState;
  lastState = state;
  if (state.phase === 'lobby') {
    game?.syncState(state); // so the next match starts from the tee
    if (playing) {
      playing = false;
      // Back to the cube, out of the side of the game we just played.
      leaveGame('minigolf', () => {
        game?.stop();
        gameScreen.hidden = true;
      });
    }
    return;
  }
  // Starting: the dive into the Minigolf side begins while the course loads.
  if (!playing) {
    playing = true;
    enterGame('minigolf', async () => {
      const g = await loadGame(); // the flash stays up if the course is still loading
      lobbyScreen.hidden = true;
      gameScreen.hidden = false;
      g.start();
      g.swoopIn();
    });
  }
  const g = await loadGame();
  if (lastState !== state) return; // a newer state arrived while loading
  g.setPlayers(players);
  // Tell everyone when a ball was picked up after too many strokes.
  for (const entry of state.players) {
    const before = previous?.players.find((p) => p.id === entry.id);
    if (entry.done === 'picked_up' && before?.done !== 'picked_up') {
      g.announce(`${nameOf(entry.id)} picks up\nScore ${entry.score}`);
    }
  }
  g.syncState(state);
  renderScores(state);
  // The last hole is done: the podium. A new game from the podium: back to the course, the camera gliding in.
  if (state.phase === 'game_end' && previous?.phase !== 'game_end') showPodium(minigolfPodium(state), () => g.stop());
  else if (state.phase === 'playing' && podiumGame === 'minigolf') {
    leavePodium(() => {
      g.start();
      g.swoopIn();
    });
  }
}

function nameOf(id: string): string {
  return players.find((p) => p.id === id)?.name ?? 'Player';
}

function colourOf(id: string): string {
  return players.find((p) => p.id === id)?.colour ?? '#cccccc';
}

/** Compact scores during the hole, and the big scoreboard when everyone has finished. */
function renderScores(state: GameState): void {
  scoresEl.replaceChildren();
  for (const entry of state.players) {
    const row = el('div', 'score-row');
    if (entry.id === state.current) row.classList.add('current');
    if (entry.done) row.classList.add('done');
    const dot = el('span', 'score-dot');
    dot.style.background = colourOf(entry.id);
    const status = entry.done === 'holed' ? '⛳' : entry.done === 'picked_up' ? '✋' : '';
    row.append(
      dot,
      el('span', 'score-name', nameOf(entry.id)),
      el('span', 'score-value', `${entry.strokes} ${status}`),
      el('span', 'score-total', `Σ ${entry.total}`),
    );
    scoresEl.append(row);
  }

  const finished = state.phase === 'hole_end' || state.phase === 'game_end';
  scoreboardEl.hidden = !finished || state.phase === 'game_end'; // the end of a game shows the podium instead
  if (!finished) return;
  const last = state.phase === 'game_end';
  scoreboardTitle.textContent = last ? 'Final results' : `Hole ${state.hole + 1} complete!`;
  scoreboardHint.textContent = last ? 'Enter: play again · Esc: back to the lobby' : 'Enter: next hole · Esc: back to the lobby';

  // A table: one column per hole, then the total. Ranked by total (lowest wins).
  scoreboardRows.replaceChildren();
  const header = el('div', 'board-row board-header');
  header.append(el('span', 'board-place'), el('span', 'score-dot hidden-dot'), el('span', 'board-name', ''));
  // The real hole numbers (a 3-hole game plays 3 of the 9).
  for (let h = 0; h < state.holeCount; h++) header.append(el('span', 'board-hole', `${(state.course[h] ?? h) + 1}`));
  header.append(el('span', 'board-score', 'Total'));
  scoreboardRows.append(header);
  const ranked = [...state.players].sort((a, b) => a.total - b.total);
  ranked.forEach((entry, i) => {
    const place = i > 0 && entry.total === ranked[i - 1].total ? '' : `${i + 1}.`;
    const row = el('div', 'board-row');
    const dot = el('span', 'score-dot');
    dot.style.background = colourOf(entry.id);
    row.append(el('span', 'board-place', place), dot, el('span', 'board-name', nameOf(entry.id)));
    for (let h = 0; h < state.holeCount; h++) row.append(el('span', 'board-hole', entry.holeScores[h]?.toString() ?? '–'));
    row.append(el('span', 'board-score', String(entry.total)));
    scoreboardRows.append(row);
  });
}

startButton.addEventListener('click', startSelected);
document.getElementById('turn-left')!.addEventListener('click', () => hub?.cycle(-1));
document.getElementById('turn-right')!.addEventListener('click', () => hub?.cycle(1));
lobbyUi.onChoose = (id) => hub?.select(id);
lobbyUi.onKick = (playerId) => send({ type: 'kick_player', playerId });
lobbyUi.onNewRoom = () => send({ type: 'reset_room' });
window.addEventListener('keydown', (e) => {
  // A focused button handles Enter and Space itself (keyboard users can Tab to it).
  if (e.target instanceof HTMLButtonElement && (e.key === 'Enter' || e.key === ' ')) return;
  if (transitioning) return; // keys wait while the camera dives in or pulls out
  if (e.key === 'm' || e.key === 'M') {
    muteBadge.hidden = !sound.toggleMute();
    return;
  }
  if (setup.open) {
    setup.handleKey(e);
    return;
  }
  if (lobbyUi.kickOpen) {
    lobbyUi.handleKickKey(e);
    return;
  }
  const phase = lastState?.phase ?? 'lobby';
  if (curlingOpen) {
    // The other keys (aim, throw, curl) belong to the curling game itself.
    if (e.key === 'Escape') send({ type: 'curling_mode', on: false });
    return;
  }
  if (skiOpen) {
    // The steering keys belong to the ski game itself.
    if (e.key === 'Escape') send({ type: 'ski_mode', on: false });
    return;
  }
  if (kayakOpen) {
    const key = e.key.toLowerCase();
    if (e.key === 'Escape' || key === 'k') send({ type: 'kayak_mode', on: false });
    // Strokes without phones: A = front paddler (left side), L = back paddler (right side).
    else if (e.repeat) return;
    else if (key === 't') showKayakView(kayakView === 'river' ? 'lab' : 'river');
    else if (kayakView === 'river' && (key === 'r' || e.key === 'Enter')) kayak?.restart();
    else if (kayakView === 'river' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) kayak?.switchCourse(e.key === 'ArrowRight' ? 1 : -1);
    else if (key === 'a') (kayakView === 'river' ? kayak : kayakLab)?.keyStroke(0);
    else if (key === 'l') (kayakView === 'river' ? kayak : kayakLab)?.keyStroke(1);
    return;
  }
  if (onTitle && !playing && !labOpen) {
    if (!howTo.hidden) {
      if (e.key === 'Escape' || e.key === 'Enter') showHowTo(false);
    } else if (e.key === 'Enter') {
      sound.play('ui-click');
      showTitle(false);
    }
    return;
  }
  if (labOpen) {
    const inLab = badmintonScreen.hidden;
    if (e.key === 'Escape' || (inLab && (e.key === 'l' || e.key === 'L'))) send({ type: 'lab_mode', on: false });
    return;
  }
  if (phase === 'lobby' && !playing) {
    if (lobbyUi.handleLevelKey(e)) return;
    if (e.key === 'l' || e.key === 'L') {
      openBadminton('lab');
      return;
    }
    if (e.key === 'k' || e.key === 'K') {
      send({ type: 'kayak_mode', on: true });
      return;
    }
    if (e.key === 'ArrowLeft') hub?.cycle(-1);
    else if (e.key === 'ArrowRight') hub?.cycle(1);
    else if (e.key === 'Escape') {
      // Esc lets go of the chosen game; with nothing chosen it goes back to the title menu.
      if (hub?.selected) hub.select(null);
      else {
        sound.play('ui-back');
        showTitle(true);
      }
    } else if (e.key === 'Enter') {
      if (hub?.selected) startSelected();
      else hub?.select('minigolf');
    }
    return;
  }
  if (e.key === 'Enter' && phase === 'hole_end') send({ type: 'next_hole' });
  else if (e.key === 'Enter' && phase === 'game_end') send({ type: 'start_game', firstHole: firstHoleForTesting(), course: lobbyUi.course });
  else if (e.key === 'Escape' && phase !== 'lobby') send({ type: 'end_game' });
});

void Hub.create(document.getElementById('hub-canvas')!).then((created) => {
  hub = created;
  hub.onSelect = (face) => {
    lobbyUi.showGame(face);
    if (!transitioning) sound.play(face ? 'ui-select' : 'ui-back');
  };
  hub.showcase = onTitle;
  hub.setPlayers(players);
  lobbyUi.showGame(hub.selected);
  if (!playing && !labOpen && !kayakOpen) hub.start();
  if (import.meta.env.DEV) Object.assign(window, { hub }); // for debugging in the browser console
});
connect();
