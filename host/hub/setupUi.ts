import type { PlayerInfo } from '../../shared/protocol.ts';

// The setup screen between the cube and a game (like the "before the match" screen in console party sports).
// Play on a game's card opens it: the cube zooms in a little and blurs behind it. Left: where to play and how
// hard the computer is; middle: the game's other settings; bottom: who plays (phones, then the computer filling
// the empty seats). Each game only describes its rows (a SetupInfo); this file draws them and handles the keys.
// Styles are in host/ui/lobby.css (#setup).

/** One choice in a row. A locked choice shows but cannot be picked yet ("Coming soon"). */
export type SetupOption = { id: string; label: string; detail?: string; locked?: boolean };

/** One setting: a label and its choices, in the left or the middle column. */
export type SetupRow = { id: string; label: string; column: 'left' | 'middle'; options: SetupOption[]; value: string };

/** What a game shows on its setup screen. */
export type SetupInfo = {
  game: string;
  title: string;
  accent: string;
  rows: SetupRow[];
  /** How many seats there are; the computer fills the ones no phone takes. */
  seats: number;
  /** A short line under the players, e.g. how the phones are held. */
  note: string;
  /** What an empty seat says; default: the computer fills it. */
  emptySeat?: { name: string; detail: string };
};

export class SetupUi {
  /** Start (Enter or the button): the chosen values, by row id. */
  onStart: (values: Record<string, string>) => void = () => {};
  /** Back (Esc or the button). */
  onBack: () => void = () => {};
  /** A value changed (for a click sound). */
  onChange: () => void = () => {};

  private readonly root = document.getElementById('setup')!;
  private info: SetupInfo | null = null;
  private players: PlayerInfo[] = [];
  /** The row the arrow keys change. */
  private row = 0;

  get open(): boolean {
    return this.info !== null;
  }

  get game(): string | null {
    return this.info?.game ?? null;
  }

  constructor() {
    document.getElementById('setup-start')!.addEventListener('click', () => this.start());
    document.getElementById('setup-back')!.addEventListener('click', () => this.onBack());
  }

  show(info: SetupInfo, players: PlayerInfo[]): void {
    this.info = info;
    this.players = players;
    this.row = 0;
    this.root.style.setProperty('--accent', info.accent);
    document.getElementById('setup-title')!.textContent = info.title;
    document.getElementById('setup-note')!.textContent = info.note;
    this.root.hidden = false;
    void this.root.offsetWidth; // so the slide-in starts from the hidden look
    this.root.classList.add('is-open');
    this.render();
  }

  hide(): void {
    this.info = null;
    this.root.classList.remove('is-open');
    this.root.hidden = true;
  }

  setPlayers(players: PlayerInfo[]): void {
    this.players = players;
    if (this.info) this.renderPlayers();
  }

  /** The current values, by row id. */
  values(): Record<string, string> {
    return Object.fromEntries((this.info?.rows ?? []).map((r) => [r.id, r.value]));
  }

  /** Keys while the screen is open: ↑ ↓ choose a row, ← → change it, Enter starts, Esc goes back. */
  handleKey(e: KeyboardEvent): void {
    const rows = this.info?.rows ?? [];
    if (e.key === 'Escape') this.onBack();
    else if (e.key === 'Enter') this.start();
    else if (e.key === 'ArrowUp' && rows.length) this.row = (this.row + rows.length - 1) % rows.length;
    else if (e.key === 'ArrowDown' && rows.length) this.row = (this.row + 1) % rows.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.step(rows[this.row], e.key === 'ArrowLeft' ? -1 : 1);
    else return;
    e.preventDefault();
    this.render();
  }

  private start(): void {
    if (this.info) this.onStart(this.values());
  }

  /** The next choice in a row that is not locked. */
  private step(row: SetupRow | undefined, by: number): void {
    if (!row) return;
    const open = row.options.filter((o) => !o.locked);
    const at = open.findIndex((o) => o.id === row.value);
    const next = open[(at + by + open.length) % open.length];
    if (next && next.id !== row.value) {
      row.value = next.id;
      this.onChange();
    }
  }

  private render(): void {
    const info = this.info;
    if (!info) return;
    for (const column of ['left', 'middle'] as const) {
      const box = document.getElementById(`setup-${column}`)!;
      box.replaceChildren(
        ...info.rows
          .map((row, index) => ({ row, index }))
          .filter(({ row }) => row.column === column)
          .map(({ row, index }) => this.renderRow(row, index)),
      );
    }
    this.renderPlayers();
  }

  private renderRow(row: SetupRow, index: number): HTMLElement {
    const box = el('div', index === this.row ? 'setup-row is-focus' : 'setup-row');
    box.append(el('span', 'cw-label', row.label));
    const options = el('div', 'setup-options');
    options.setAttribute('role', 'radiogroup');
    options.setAttribute('aria-label', row.label);
    for (const option of row.options) {
      const on = option.id === row.value;
      const button = el('button', `setup-option${on ? ' is-on' : ''}${option.locked ? ' is-locked' : ''}`) as HTMLButtonElement;
      button.type = 'button';
      button.disabled = !!option.locked;
      button.setAttribute('role', 'radio');
      button.setAttribute('aria-checked', String(on));
      button.append(el('b', '', option.label));
      const detail = option.locked ? 'Coming soon' : option.detail;
      if (detail) button.append(el('span', '', detail));
      button.addEventListener('click', () => {
        this.row = index;
        if (row.value !== option.id) {
          row.value = option.id;
          this.onChange();
        }
        this.render();
      });
      options.append(button);
    }
    box.append(options);
    box.addEventListener('pointerenter', () => {
      if (this.row === index) return;
      this.row = index;
      this.render();
    });
    return box;
  }

  /** One card per seat: the phones in join order, then the computer. */
  private renderPlayers(): void {
    const info = this.info;
    if (!info) return;
    const phones = this.players.filter((p) => p.connected).slice(0, info.seats);
    const cards: HTMLElement[] = [];
    for (let seat = 0; seat < info.seats; seat++) {
      const player = phones[seat];
      const empty = info.emptySeat ?? { name: 'Computer', detail: 'Fills the empty seat' };
      const card = el('div', player ? 'setup-seat' : 'setup-seat is-cpu');
      const face = el('span', 'cw-avatar');
      if (player) {
        face.style.setProperty('--shirt', player.colour);
        face.style.setProperty('--skin', player.skinTone);
        card.style.setProperty('--seat', player.colour);
      }
      const text = el('div', 'setup-seat-text');
      text.append(el('b', '', player ? player.name : empty.name));
      text.append(el('span', '', player ? (player.handedness === 'left' ? 'Left-handed' : 'Right-handed') : empty.detail));
      card.append(face, text);
      cards.push(card);
    }
    document.getElementById('setup-players')!.replaceChildren(...cards);
  }
}

function el(tag: string, className: string, text = ''): HTMLElement {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}
