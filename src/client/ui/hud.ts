import { suitName } from '../../shared/cards';
import { teamOf } from '../../shared/chkobba';
import { contractLabel } from '../../shared/belote';
import type { BeloteView, RoomView } from '../../shared/protocol';
import type { Rect } from '../game3d/viewFit';
import { sfx } from '../sfx';
import { copyText, h, toast } from './dom';
import { icon, suitIcon } from './icons';
import { miniCard } from './miniCard';

export interface HudActions {
  leave: () => void;
  rules: () => void;
  toggleChat: () => void;
  toggleEmotes: () => void;
  toggleCafe: () => void;
  toggleVoice: () => void;
  toggleMic: () => void;
  rotateView: (step: number) => void;
  takeSeat: (seat: number) => void;
}

export function teamNames(room: RoomView, team: number): string {
  return room.seats
    .map((p, i) => ({ p, i }))
    .filter(({ i }) => teamOf(i) === team)
    .sort((a, b) => (a.i === room.you.seat ? -1 : b.i === room.you.seat ? 1 : 0))
    .map(({ p, i }) => (i === room.you.seat ? 'You' : (p?.name ?? '—')))
    .join(' & ');
}

/** The stylesheet's phone layouts: a narrow screen, or a short one held sideways. */
const COMPACT = '(max-width: 720px), (max-height: 500px) and (orientation: landscape)';

/** In-game heads-up display: scoreboard, turn banner, buttons. */
export class Hud {
  readonly el: HTMLElement;
  private scoreA = h('div', { class: 'pts' }, '0');
  private scoreB = h('div', { class: 'pts' }, '0');
  private namesA = h('div', { class: 'names' });
  private namesB = h('div', { class: 'names' });
  private teamA = h('div', { class: 'score-team a' }, this.namesA, this.scoreA);
  private teamB = h('div', { class: 'score-team b' }, this.namesB, this.scoreB);
  private mid = h('div', { class: 'score-mid' });
  private bannerWords = h('span', { class: 'txt' });
  private bannerSeconds = h('span');
  private bannerClock = h('span', { class: 'clock hidden' }, icon('clock'), this.bannerSeconds);
  private banner = h('div', { class: 'turn-banner hidden-soft' }, this.bannerWords, this.bannerClock);
  /** Fixed place reserved for the banner, so the camera keeps the cards out of it whatever it says. */
  private bannerSlot = h('div', { class: 'banner-slot' }, this.banner);
  /** Measures what the banner may say, to check it fits in its slot. */
  private probeWords = h('span', { class: 'txt' });
  private probeClock = h('span', { class: 'clock' }, icon('clock'), h('span', null, '60s'));
  private bannerProbe = h('div', { class: 'turn-banner banner-probe', 'aria-hidden': 'true' }, this.probeWords, this.probeClock);
  /** Everything the banner can say in this game, in its short (phone) wording. */
  private bannerTexts: { words: string; timed: boolean }[] = [];
  private bannerFitKey = '';
  private top: HTMLElement;
  private bottom: HTMLElement;
  private seated = false;
  private codeChip = h('button', { class: 'chip code-chip', title: 'Copy invite link' });
  private chatBtn: HTMLButtonElement;
  private chatCount = h('span', { class: 'counter-dot hidden' }, '0');
  private cafeBtn: HTMLButtonElement;
  private voiceBtn: HTMLButtonElement;
  private micBtn: HTMLButtonElement;
  private soundBtn: HTMLButtonElement;
  private spectatorBar = h('div', { class: 'spectator-bar hidden' });
  /** Belote: everyone may look at the last trick. */
  private lastTrickBtn: HTMLButtonElement;
  private lastTrickPanel = h('div', { class: 'panel last-trick hidden' });
  private lastTrickOpen = false;
  private lastTrickKey = '';
  private lastScores: [number, number] = [0, 0];
  private seatMenuOpen = false;
  private lastTurnKey = '';
  private code = '';
  private micRing = '0';

  constructor(private readonly actions: HudActions) {
    setInterval(() => this.tickCountdown(), 250);
    this.codeChip.addEventListener('click', async () => {
      if (await copyText(`${location.origin}/room/${this.code}`)) toast('Invite link copied', 'done');
    });
    this.lastTrickBtn = h(
      'button',
      { class: 'btn glass icon-btn small hidden', title: 'Look at the last trick', onclick: () => this.toggleLastTrick() },
      icon('cards'),
    );
    this.soundBtn = h(
      'button',
      {
        class: 'btn glass icon-btn small',
        title: 'Sound effects',
        onclick: () => {
          sfx.unlock();
          sfx.setMuted(!sfx.muted);
          this.soundBtn.replaceChildren(icon(sfx.muted ? 'mute' : 'sound'));
        },
      },
      icon(sfx.muted ? 'mute' : 'sound'),
    );
    const top = h(
      'div',
      { class: 'hud-top' },
      h(
        'div',
        { class: 'hud-left' },
        h('button', { class: 'btn glass icon-btn small', title: 'Leave table', onclick: () => actions.leave() }, icon('back')),
        h(
          'div',
          { class: 'scoreboard' },
          this.teamA,
          this.mid,
          this.teamB,
        ),
      ),
      h(
        'div',
        { class: 'hud-right' },
        this.codeChip,
        this.lastTrickBtn,
        this.soundBtn,
        h('button', { class: 'btn glass icon-btn small', title: 'How to play', onclick: () => actions.rules() }, icon('help')),
      ),
    );
    this.chatBtn = h('button', { class: 'btn glass icon-btn', title: 'Chat', onclick: () => actions.toggleChat() }, icon('chat'), this.chatCount);
    this.cafeBtn = h('button', {
      class: 'btn glass icon-btn cafe-btn',
      title: 'Café: your order and your character',
      onclick: () => actions.toggleCafe(),
    });
    this.voiceBtn = h('button', { class: 'btn teal icon-btn voice-btn', title: 'Join voice chat', onclick: () => actions.toggleVoice() }, icon('headset'));
    this.micBtn = h('button', { class: 'btn icon-btn mic-btn hidden', title: 'Microphone (hold V to talk)', onclick: () => actions.toggleMic() }, icon('mic'));
    const bottom = h(
      'div',
      { class: 'hud-bottom' },
      h(
        'div',
        { class: 'dock' },
        this.chatBtn,
        h('button', { class: 'btn glass icon-btn', title: 'Reactions', onclick: () => actions.toggleEmotes() }, icon('smile')),
        this.cafeBtn,
      ),
      h('div', { class: 'dock' }, this.micBtn, this.voiceBtn),
    );
    this.top = top;
    this.bottom = bottom;
    this.el = h('div', { class: 'hud' }, top, this.bannerSlot, bottom, this.spectatorBar, this.lastTrickPanel, this.bannerProbe);
    window.addEventListener('resize', () => this.fitBanner());
    void document.fonts?.ready.then(() => {
      this.bannerFitKey = '';
      this.fitBanner();
    });
  }

  /**
   * On phones the banner sits between the docks (or right of the hand on a phone held sideways).
   * When what it may say does not fit there (voice chat's second button, a turn timer's countdown,
   * a long name), it gets a row of its own instead, for the whole game so the camera framing stays.
   */
  private fitBanner() {
    const key = `${window.innerWidth}x${window.innerHeight}|${this.el.classList.contains('voice-on')}|${this.bannerTexts.map((t) => `${t.words}${t.timed}`).join('|')}`;
    if (key === this.bannerFitKey) return;
    if (!this.bannerTexts.length) {
      // Spectating: no banner.
      this.bannerFitKey = key;
      this.el.classList.remove('banner-row');
      return;
    }
    let need = 0;
    for (const t of this.bannerTexts) {
      this.probeWords.textContent = t.words;
      this.probeClock.classList.toggle('hidden', !t.timed);
      need = Math.max(need, this.bannerProbe.offsetWidth);
    }
    if (need === 0) return; // not on screen yet
    this.bannerFitKey = key;
    this.el.style.setProperty('--banner-need', `${Math.ceil(need) + 4}px`);
    this.el.classList.remove('banner-row');
    // (A slot squeezed to nothing measures 0 wide.)
    this.el.classList.toggle('banner-row', this.bannerSlot.getBoundingClientRect().width < need);
  }

  /** Screen boxes the HUD covers, which the 3D view keeps the table cards and faces out of. */
  overlayRects(): Rect[] {
    const els = [
      ...this.top.querySelectorAll<HTMLElement>('.hud-left, .hud-right'),
      ...this.bottom.querySelectorAll<HTMLElement>('.dock'),
      this.spectatorBar,
      ...(this.seated ? [this.bannerSlot] : []),
    ];
    const out: Rect[] = [];
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      out.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    return out;
  }

  private deadline: number | null = null;
  private turnSeconds = 0;

  private tickCountdown() {
    this.bannerClock.classList.toggle('hidden', this.deadline === null);
    if (this.deadline === null) return;
    // The server starts the clock once the table has finished animating; until then, show the full time.
    const left = Math.max(0, Math.min(this.turnSeconds, Math.ceil((this.deadline - Date.now()) / 1000)));
    this.bannerSeconds.textContent = `${left}s`;
    this.banner.classList.toggle('urgent', left <= 5);
  }

  private toggleLastTrick(force?: boolean) {
    this.lastTrickOpen = force ?? !this.lastTrickOpen;
    this.lastTrickPanel.classList.toggle('hidden', !this.lastTrickOpen);
    if (this.lastTrickOpen) sfx.play('click');
  }

  /** Belote: the last-trick button stays for the whole game (so the HUD keeps its shape); it opens once a trick is in. */
  private syncLastTrick(room: RoomView) {
    const g = room.game;
    const belote = g?.kind === 'belote' && room.phase !== 'lobby';
    this.lastTrickBtn.classList.toggle('hidden', !belote);
    this.el.classList.toggle('belote', belote);
    const last = belote && room.phase === 'playing' ? (g as BeloteView).lastTrick : null;
    this.lastTrickBtn.disabled = !last;
    if (!last) {
      this.lastTrickKey = '';
      this.toggleLastTrick(false);
      return;
    }
    const key = last.plays.map((p) => p.card.id).join();
    if (key === this.lastTrickKey) return;
    this.lastTrickKey = key;
    const name = (seat: number) => (seat === room.you.seat ? 'You' : (room.seats[seat]?.name ?? '?'));
    this.lastTrickPanel.replaceChildren(
      h('div', { class: 'label' }, icon('cards'), 'Last trick'),
      h(
        'div',
        { class: 'last-trick-cards' },
        ...last.plays.map((p) => h('div', { class: `lt-card ${p.seat === last.winner ? 'win' : ''}` }, miniCard(p.card.id, 40), h('span', null, name(p.seat)))),
      ),
    );
  }

  /** The café button shows what you are drinking (its picture, when one can be drawn). */
  setDrink(picture: HTMLImageElement | null) {
    this.cafeBtn.replaceChildren(picture ?? icon('cup'));
  }

  setUnread(n: number) {
    this.chatCount.textContent = String(n);
    this.chatCount.classList.toggle('hidden', n === 0);
  }

  setMicLevel(level: number) {
    // A ring round the button swells with the voice.
    const ring = level > 0.06 ? (0.25 + level * 0.75).toFixed(2) : '0';
    if (ring === this.micRing) return;
    this.micRing = ring;
    this.micBtn.style.setProperty('--level', ring);
  }

  setVoice(joined: boolean, muted: boolean, hasMic: boolean) {
    this.voiceBtn.replaceChildren(icon(joined ? 'voice' : 'headset'));
    this.voiceBtn.title = joined ? 'Voice chat (connected)' : 'Join voice chat';
    this.voiceBtn.classList.toggle('teal', !joined);
    this.voiceBtn.classList.toggle('glass', joined);
    this.micBtn.classList.toggle('hidden', !joined);
    this.el.classList.toggle('voice-on', joined);
    this.fitBanner();
    this.micBtn.classList.toggle('mic-on', joined && !muted);
    this.micBtn.classList.toggle('mic-off', joined && muted);
    this.micBtn.replaceChildren(icon(hasMic && !muted ? 'mic' : 'micOff'));
  }

  /** Updates scores / banner from the room as displayed on the board. */
  update(room: RoomView, opts: { myTurnReady: boolean; busy: boolean; clockOffset: number }) {
    this.code = room.code;
    this.codeChip.replaceChildren(icon(room.settings.privacy === 'private' ? 'lock' : 'link'), room.code);
    this.syncLastTrick(room);
    const g = room.game;
    const n = room.seats.length;
    const my = room.you.seat;
    this.seated = my !== null;
    const myTeam = my === null ? 0 : teamOf(my);
    const scores = g?.scores ?? [0, 0];
    const label = (t: number) => (n === 2 ? (t === my ? 'You' : (room.seats[t]?.name ?? '—')) : teamNames(room, t));
    this.namesA.textContent = label(0);
    this.namesB.textContent = label(1);
    void myTeam;
    for (const t of [0, 1] as const) {
      const el = t === 0 ? this.scoreA : this.scoreB;
      el.textContent = String(scores[t]);
      if (scores[t] !== this.lastScores[t]) {
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
      }
    }
    this.lastScores = [scores[0], scores[1]];
    // Belote: the contract in the middle (the best bid during the auction), and a ring on the team that took.
    const contract = g?.kind === 'belote' ? g.contract : null;
    const coinche = g?.kind === 'belote' ? g.coinche : 1;
    const takers = contract && g?.kind === 'belote' && g.stage !== 'bidding' ? teamOf(contract.seat) : null;
    const target = room.settings.targetScore;
    if (contract) {
      this.mid.title = `${takers === null ? 'Best bid' : 'Contract'}: ${contractLabel(contract)}${coinche > 1 ? `, doubled ×${coinche}` : ''} — ${suitName(contract.suit)} as trumps`;
      this.mid.replaceChildren(
        h(
          'div',
          { class: 'main' },
          contract.value === 'kabbout' ? 'Kabbout' : String(contract.value),
          suitIcon(contract.suit),
          coinche > 1 ? h('span', { class: 'coinche' }, `×${coinche}`) : null,
        ),
        h('div', { class: 'sub' }, `to ${target}`),
      );
    } else {
      this.mid.title = `The first to ${target} wins`;
      this.mid.replaceChildren(h('div', { class: 'main' }, h('small', null, 'to'), String(target)), g ? h('div', { class: 'sub' }, `hand ${g.round}`) : '');
    }
    for (const [t, el] of [[0, this.teamA], [1, this.teamB]] as const) {
      el.classList.toggle('taker', takers === t);
      el.title =
        takers === t && contract
          ? contract.value === 'kabbout'
            ? 'They bid Kabbout: they must take every trick'
            : `They bid ${contract.value}: they need that much, and more than the other team`
          : '';
    }

    // Turn banner.
    let text = '';
    let mine = false;
    if (room.phase === 'playing' && g) {
      const p = room.seats[g.turn];
      const narrow = matchMedia(COMPACT).matches;
      const bidding = g.kind === 'belote' && g.stage === 'bidding';
      if (g.turn === my) {
        mine = true;
        if (g.kind === 'belote' && bidding) {
          if (g.coinche > 1) text = narrow ? 'Surcontre?' : 'Contré! — surcontre or pass?';
          else text = narrow ? 'Your bid?' : g.contract ? `Your call — over ${contractLabel(g.contract)}, or pass?` : 'Your call — bid or pass?';
        } else text = narrow ? 'Your turn!' : opts.myTurnReady ? 'Your turn — pick a card!' : 'Your turn…';
      } else if (p) text = narrow ? `${p.name}…` : p.bot ? `${p.name} is thinking…` : `${p.name}'s turn`;
      if (g.kind === 'chkobba' && g.deckCount > 0 && mine && !narrow) text += `  ·  deck ${g.deckCount}`;
    }
    const key = `${text}|${mine}`;
    if (key !== this.lastTurnKey) {
      this.lastTurnKey = key;
      this.bannerWords.textContent = text;
      this.banner.classList.toggle('mine', mine);
      this.banner.classList.toggle('hidden-soft', !text);
    }
    this.deadline = mine && g?.turnDeadline ? g.turnDeadline + opts.clockOffset : null;
    this.turnSeconds = room.settings.turnSeconds;
    this.tickCountdown();
    // The short wordings above (with the longest countdown), for checking where the banner fits.
    const timed = room.settings.turnSeconds > 0;
    this.bannerTexts =
      my === null
        ? []
        : [
            { words: 'Your turn!', timed },
            ...(room.settings.game === 'belote' ? ['Your bid?', 'Surcontre?'].map((words) => ({ words, timed })) : []),
            ...room.seats.flatMap((p, i) => (p && i !== my ? [{ words: `${p.name}…`, timed: false }] : [])),
          ];
    this.fitBanner();

    // Spectator controls.
    if (my === null && room.phase !== 'lobby') {
      this.banner.classList.add('hidden-soft');
      const takeable = room.seats
        .map((p, i) => ({ p, i }))
        .filter(({ p }) => p && (p.bot || !p.connected || p.autopilot));
      const menu = h(
        'div',
        { class: `panel seat-menu ${this.seatMenuOpen ? '' : 'hidden'}` },
        h('div', { class: 'label' }, 'Take over a seat'),
        ...takeable.map(({ p, i }) =>
          h(
            'button',
            {
              class: 'btn small ghost',
              onclick: () => {
                this.seatMenuOpen = false;
                this.actions.takeSeat(i);
              },
            },
            icon(p!.bot ? 'bot' : 'moon'),
            p!.name,
          ),
        ),
      );
      this.spectatorBar.replaceChildren(
        h('button', { class: 'btn small glass icon-btn', title: 'Rotate view', onclick: () => this.actions.rotateView(-1) }, icon('turnLeft')),
        h('span', { class: 'chip' }, icon('eye'), 'Spectating'),
        h('button', { class: 'btn small glass icon-btn', title: 'Rotate view', onclick: () => this.actions.rotateView(1) }, icon('turnRight')),
        ...(takeable.length
          ? [
              h(
                'button',
                {
                  class: 'btn small',
                  title: 'Play instead of a bot or an away player',
                  onclick: () => {
                    this.seatMenuOpen = !this.seatMenuOpen;
                    menu.classList.toggle('hidden', !this.seatMenuOpen);
                  },
                },
                icon('chair'),
                'Take a seat',
              ),
            ]
          : []),
        menu,
      );
      this.spectatorBar.classList.remove('hidden');
    } else this.spectatorBar.classList.add('hidden');
    void opts.busy;
  }
}
