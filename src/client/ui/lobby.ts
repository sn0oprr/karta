import { teamOf } from '../../shared/chkobba';
import {
  AVATAR_COLORS,
  BOT_LEVELS,
  GAMES,
  GAME_INFO,
  type GameKind,
  type PlayerInfo,
  ROOM_PRIVACY,
  type RoomSettings,
  type RoomView,
  TURN_TIMERS,
  isCrew,
} from '../../shared/protocol';
import type { Rect } from '../game3d/viewFit';
import { sfx } from '../sfx';
import { copyText, h, initials, toast } from './dom';
import { icon } from './icons';

export interface LobbyActions {
  sit: (seat: number) => void;
  stand: () => void;
  addBot: (seat: number) => void;
  removeBot: (seat: number) => void;
  kick: (playerId: string) => void;
  settings: (patch: Partial<RoomSettings>) => void;
  start: () => void;
  leave: () => void;
}

export function roomLink(code: string, spectate = false): string {
  return `${location.origin}/room/${code}${spectate ? '?watch=1' : ''}`;
}

export async function shareRoom(code: string, game: GameKind = 'chkobba') {
  const url = roomLink(code);
  const name = GAME_INFO[game].name;
  const text = `Join my ${name} table on Karta! Code ${code}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ title: `Karta · ${name}`, text, url });
      return;
    } catch {
      /* cancelled → fall back to copy */
    }
  }
  if (await copyText(url)) toast('Invite link copied — send it to your friends', 'done');
  else toast(url);
}

/** A player's round badge: their character's portrait when available, else initials. */
export function avatarDot(
  p: (Pick<PlayerInfo, 'name' | 'color' | 'character'> & { bot?: boolean }) | null,
  size = 34,
  portrait: HTMLImageElement | null = null,
): HTMLElement {
  return h(
    'span',
    {
      // (The crew's portraits are pictures, already framed on the face.)
      class: `avatar-dot ${p ? '' : 'nobody'} ${portrait ? 'portrait' : ''} ${portrait && isCrew(p?.character) ? 'photo' : ''}`,
      style: { backgroundColor: p ? (AVATAR_COLORS[p.color] ?? '#ccc') : '', width: `${size}px`, height: `${size}px` },
    },
    portrait ?? (p ? (p.bot ? icon('bot') : initials(p.name)) : icon('chair')),
  );
}

export interface LobbyParts {
  /** The café order card (kept alive across updates). */
  cafe: HTMLElement;
  /** Portrait image of a player's character, if one can be drawn. */
  portrait: (p: PlayerInfo) => HTMLImageElement | null;
}

export class Lobby {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private cafeCard: HTMLElement;

  private footer: HTMLElement;

  constructor(
    private readonly actions: LobbyActions,
    private readonly parts: LobbyParts,
  ) {
    this.cafeCard = h('div', { class: 'panel cafe-card' }, h('div', { class: 'title' }, icon('cup'), 'At the café'));
    this.body = h('div', { class: 'lobby-scroll' });
    this.footer = h('div', { class: 'lobby-footer' });
    this.el = h('div', { class: 'lobby' }, this.body, this.footer);
  }

  /** The screen box it takes, null while it is hidden. (Not getBoundingClientRect: that moves as it slides in.) */
  panelRect(): Rect | null {
    const { offsetLeft: left, offsetTop: top, offsetWidth: w, offsetHeight: hgt } = this.el;
    return w && hgt ? { left, top, right: left + w, bottom: top + hgt } : null;
  }

  update(room: RoomView) {
    const me = room.you.id;
    const isHost = room.hostId === me;
    const n = room.seats.length;
    const full = room.seats.every(Boolean);
    const mySeat = room.you.seat;

    const isPrivate = room.settings.privacy === 'private';
    const codeCard = h(
      'div',
      { class: 'panel room-card' },
      h(
        'div',
        { class: 'room-head' },
        h('div', { class: 'title' }, icon('cards'), `${GAME_INFO[room.settings.game].name} table`),
        h('span', { class: 'badge' }, icon(isPrivate ? 'lock' : 'globe'), isPrivate ? 'private' : 'public'),
      ),
      h(
        'div',
        { class: 'room-code' },
        h('div', { class: 'code', 'aria-label': `Table code ${room.code}` }, ...[...room.code].map((c) => h('span', null, c))),
        h(
          'div',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn small blue',
              onclick: () => {
                sfx.play('click');
                void shareRoom(room.code, room.settings.game);
              },
            },
            icon('link'),
            'Invite',
          ),
          h(
            'button',
            {
              class: 'btn small ghost icon-btn',
              title: 'Copy code',
              onclick: async () => {
                sfx.play('click');
                if (await copyText(room.code)) toast(`Code ${room.code} copied`, 'done');
              },
            },
            icon('copy'),
          ),
        ),
      ),
      h(
        'div',
        { class: 'muted room-note' },
        isPrivate
          ? 'Listed without its code: friends join with the link or the code. Extra people watch as spectators.'
          : 'Anyone can sit down from the list of tables, or with the link or the code. Extra people watch as spectators.',
      ),
    );

    const seatRow = (seat: number) => {
      const p = room.seats[seat] ?? null;
      const isMe = p?.id === me;
      const actions: HTMLElement[] = [];
      if (!p) {
        if (mySeat === null || mySeat !== seat) {
          actions.push(h('button', { class: 'btn small', onclick: () => this.actions.sit(seat) }, mySeat === null ? 'Sit' : 'Move'));
        }
        if (isHost) actions.push(h('button', { class: 'btn small ghost', title: 'Add a computer player', onclick: () => this.actions.addBot(seat) }, icon('bot'), 'Add bot'));
      } else if (isHost && !isMe) {
        actions.push(
          h(
            'button',
            {
              class: 'btn small ghost icon-btn',
              title: p.bot ? 'Remove bot' : 'Remove player',
              onclick: () => (p.bot ? this.actions.removeBot(seat) : this.actions.kick(p.id)),
            },
            icon('close'),
          ),
        );
      }
      const meta: (string | HTMLElement)[] = [];
      if (p) {
        if (isMe) meta.push(h('span', { class: 'badge' }, 'you'));
        if (p.id === room.hostId) meta.push(h('span', { class: 'badge host' }, 'host'));
        if (p.bot) meta.push(h('span', { class: 'badge bot' }, `bot · ${room.settings.botLevel}`));
        if (!p.connected) meta.push(h('span', { class: 'badge away' }, 'offline'));
      }
      return h(
        'div',
        { class: `seat ${p ? '' : 'empty'} ${isMe ? 'me' : ''}` },
        avatarDot(p, 44, p ? this.parts.portrait(p) : null),
        h(
          'div',
          { class: 'grow' },
          h('div', { class: 'name' }, p ? p.name : 'Empty seat'),
          h('div', { class: 'meta' }, ...(p ? meta : ['Waiting for a player…'])),
        ),
        ...actions,
      );
    };

    const seats = h('div', { class: 'seat-list' });
    if (n === 4) {
      for (const team of [0, 1] as const) {
        seats.appendChild(
          h(
            'div',
            { class: 'team-head' },
            h('span', { class: 'team-dot', style: { background: team === 0 ? 'var(--team-a)' : 'var(--team-b)' } }),
            team === 0 ? 'Team A' : 'Team B',
            h('span', { class: 'muted' }, 'partners sit opposite'),
          ),
        );
        for (let s = 0; s < n; s++) if (teamOf(s) === team) seats.appendChild(seatRow(s));
      }
    } else {
      for (let s = 0; s < n; s++) seats.appendChild(seatRow(s));
    }

    const spectators = room.spectators.length
      ? h(
          'div',
          null,
          h('div', { class: 'label spectators-head' }, icon('eye'), `Spectators (${room.spectators.length})`),
          h(
            'div',
            { class: 'spectators' },
            ...room.spectators.map((p) =>
              h('span', { class: 'chip' }, avatarDot(p, 22, this.parts.portrait(p)), p.name, p.id === me ? h('span', { class: 'badge' }, 'you') : null),
            ),
          ),
        )
      : null;

    const seatsCard = h(
      'div',
      { class: 'panel' },
      h(
        'div',
        { class: 'seats-head' },
        h('div', { class: 'title' }, icon('users'), `Players ${room.seats.filter(Boolean).length}/${n}`),
        mySeat !== null ? h('button', { class: 'btn small ghost', onclick: () => this.actions.stand() }, icon('eye'), 'Just watch') : null,
      ),
      seats,
      spectators,
    );

    const seg = <T extends string | number | boolean>(values: readonly T[], current: T, label: (v: T) => string, onPick: (v: T) => void) =>
      h(
        'div',
        { class: 'seg' },
        ...values.map((v) =>
          h(
            'button',
            {
              class: v === current ? 'on' : '',
              disabled: !isHost,
              onclick: () => {
                if (!isHost || v === current) return;
                sfx.play('click');
                onPick(v);
              },
            },
            label(v),
          ),
        ),
      );

    const s = room.settings;
    const info = GAME_INFO[s.game];
    const settingsCard = h(
      'div',
      { class: 'panel' },
      h('div', { class: 'title' }, icon('settings'), 'Table settings', isHost ? null : h('span', { class: 'muted' }, 'the host decides')),
      h(
        'div',
        { class: 'settings-grid' },
        h('span', { class: 'label' }, 'Game'),
        seg(GAMES, s.game, (v) => GAME_INFO[v].name, (v) => this.actions.settings({ game: v })),
        h('span', { class: 'label' }, 'Mode'),
        info.modes.length > 1
          ? seg(['1v1', '2v2'] as const, s.mode, (v) => (v === '1v1' ? '1 vs 1' : '2 vs 2'), (v) => this.actions.settings({ mode: v }))
          : h('div', { class: 'seg' }, h('button', { class: 'on', disabled: true, title: `${info.name} is played by four, in two teams` }, '2 vs 2')),
        h('span', { class: 'label' }, 'Play to'),
        seg(info.targets, s.targetScore, (v) => String(v), (v) => this.actions.settings({ targetScore: v })),
        h('span', { class: 'label' }, 'Turn timer'),
        seg(TURN_TIMERS, s.turnSeconds, (v) => (v === 0 ? 'Off' : `${v}s`), (v) => this.actions.settings({ turnSeconds: v })),
        h('span', { class: 'label' }, 'Bots'),
        seg(BOT_LEVELS, s.botLevel, (v) => v[0]!.toUpperCase() + v.slice(1), (v) => this.actions.settings({ botLevel: v })),
        h('span', { class: 'label' }, 'Table'),
        seg(ROOM_PRIVACY, s.privacy, (v) => (v === 'public' ? 'Public' : 'Private'), (v) => this.actions.settings({ privacy: v })),
      ),
    );

    const startBtn = isHost
      ? h(
          'button',
          {
            class: 'btn big',
            disabled: !full,
            onclick: () => {
              sfx.play('click');
              this.actions.start();
            },
          },
          ...(full ? [icon('play'), 'Start the game'] : [`Waiting for ${room.seats.filter((x) => !x).length} more…`]),
        )
      : h('div', { class: 'lobby-wait' }, full ? 'Waiting for the host to start…' : 'Waiting for players…');

    const actionsRow = h(
      'div',
      { class: 'lobby-actions' },
      h('button', { class: 'btn big glass leave', title: 'Leave the table', onclick: () => this.actions.leave() }, icon('back')),
      startBtn,
    );

    // The café card is the same element every time (its live preview keeps running).
    if (this.parts.cafe.parentElement !== this.cafeCard) this.cafeCard.appendChild(this.parts.cafe);
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(codeCard, seatsCard, this.cafeCard, settingsCard);
    this.body.scrollTop = scroll;
    this.footer.replaceChildren(actionsRow);
  }
}
