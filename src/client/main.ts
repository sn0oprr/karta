import '@fontsource/lilita-one';
import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './styles.css';
import { makeDeck } from '../shared/cards';
import { callLabel, contractLabel, makeBeloteDeck } from '../shared/belote';
import {
  DRINKS,
  type DrinkId,
  GAME_INFO,
  type GameKind,
  type GameMode,
  type RoomListing,
  type RoomMessage,
  type RoomPrivacy,
  type RoomView,
  normalizeRoomCode,
} from '../shared/protocol';
import { teamOf } from '../shared/teams';
import { drinkAudio } from './drinkAudio';
import { drinkPicture } from './drinkPictures';
import { Board, type SfxName } from './game3d/board';
import { ensureCardFonts } from './game3d/cardArt';
import { prewarmCardTextures, setCardDetail } from './game3d/cardMesh';
import { Environment } from './game3d/environment';
import { PortraitStudio } from './game3d/portrait';
import { Stage } from './game3d/stage';
import { Table } from './game3d/table';
import { animator } from './game3d/tween';
import { profile, saveProfile, withDefaultName } from './identity';
import { Net } from './net';
import { sfx } from './sfx';
import { BidPanel, contractText } from './ui/bid';
import { CafePicker } from './ui/cafe';
import { type Child, h, modal, toast } from './ui/dom';
import { type HomeScreen, renderHome } from './ui/home';
import { Hud } from './ui/hud';
import { icon, spinner } from './ui/icons';
import { Lobby } from './ui/lobby';
import { ChatPanel, EmotePicker, VoicePanel, chooseCapture, popHead, showRules } from './ui/panels';
import { ResultsView } from './ui/results';
import { SeatTags } from './ui/tags';
import { VoiceChat } from './voice';

const uiRoot = document.getElementById('ui')!;
const stageEl = document.getElementById('stage')!;

const drinkInfo = (id: DrinkId) => DRINKS.find((d) => d.id === id) ?? DRINKS[0];

function routeCode(): { code: string | null; spectate: boolean } {
  const m = location.pathname.match(/^\/room\/([A-Za-z0-9]{5})\/?$/);
  const params = new URLSearchParams(location.search);
  const code = m ? normalizeRoomCode(m[1]!) : params.get('room') ? normalizeRoomCode(params.get('room')!) : null;
  return { code, spectate: params.has('watch') || params.has('spectate') };
}

class App {
  stage: Stage;
  board: Board;
  net = new Net();
  voice: VoiceChat;
  hud: Hud;
  lobby: Lobby;
  tags: SeatTags;
  chat: ChatPanel;
  emotes: EmotePicker;
  voicePanel: VoicePanel;
  results: ResultsView;
  bid: BidPanel;
  studio = new PortraitStudio();
  cafe: CafePicker;
  /** In-game pop-up holding the café picker (the lobby shows it inline). */
  private cafePop: HTMLElement;
  private cafeSlot = h('div', { class: 'cafe-slot' });

  /** Latest room state from the server. */
  room: RoomView | null = null;
  /** Room state currently shown on the board (lags behind during animations). */
  displayed: RoomView | null = null;
  roomCode: string | null = null;
  private screen: 'home' | 'loading' | 'room' = 'home';
  private home: HomeScreen | null = null;
  private loadingEl: HTMLElement | null = null;
  private roomLayer = h('div', { class: 'room-layer' });
  private wasMyTurn = false;
  private env: Environment;

  constructor() {
    this.stage = new Stage(stageEl);
    setCardDetail(this.stage.renderer.capabilities.getMaxAnisotropy(), this.stage.tier === 'high' ? 448 : 320);
    this.env = new Environment(this.stage.scene);
    new Table(this.stage.scene);
    this.board = new Board(this.stage, {
      onPlay: async (move) => {
        const res = await this.net.call('play', move);
        if (!res.ok) toast(res.error, 'error');
        return res.ok;
      },
      chooseCapture: (card, options) => chooseCapture(card, options, (ids) => this.board.highlightOption(ids)),
      onChkobba: (seat) => {
        const room = this.displayed ?? this.room;
        const who = seat === room?.you.seat ? 'Bravo! You swept the table!' : `${room?.seats[seat]?.name ?? 'Someone'} swept the table!`;
        this.bigBanner('CHKOBBA!', who);
      },
      onRoundEnd: () => {},
      onDisplayed: (room) => this.onDisplayed(room),
      sfx: (name: SfxName) => sfx.play(name),
      onInvalid: (reason) => toast(reason),
      onSip: () => {
        sfx.unlock();
        this.net.socket.emit('sip');
      },
      drinkSound: (drink, pan) => drinkAudio.play(drink, { pan }),
      onBid: ({ seat, call }) => {
        sfx.play(call.type === 'pass' ? 'pop' : 'select');
        this.seatBubble(seat, ...(call.type === 'bid' ? contractText(call) : [call.type === 'pass' ? null : icon('swords'), callLabel(call)]));
      },
      onContract: (contract, coinche) => {
        if (contract.value === 'kabbout') this.bigBanner('KABBOUT!', `${this.seatName(contract.seat)} will take every trick`, 'small');
        else if (coinche > 1) this.bigBanner(coinche === 4 ? 'SURCONTRE ×4' : 'CONTRE ×2', `${contractLabel(contract)} — ${this.seatName(contract.seat)}`, 'small');
      },
      onBelote: (seat, word) => this.seatBubble(seat, icon('crown'), word === 'belote' ? 'Belote!' : 'Rebelote!'),
      onRedeal: () => toast('Everybody passed — new deal', 'info', 2600, 'cards'),
      onBeloteEnd: (r) => {
        const takers = teamOf(r.contract.seat);
        const who = this.seatName(r.contract.seat);
        if (r.contract.value === 'kabbout') {
          if (r.outcome === 'made') this.bigBanner('KABBOUT!', `${this.teamLabel(takers)} took every trick!`);
          else this.bigBanner('KABBOUT LOST', `${who} lost a trick`, 'coral');
        } else if (r.outcome === 'failed') {
          this.bigBanner('CHUTE!', r.early ? `${who} can no longer make ${r.contract.value}` : `${who} missed ${r.contract.value}`, 'coral');
        } else if (r.capot === takers) this.bigBanner('CAPOT!', `${this.teamLabel(takers)} took every trick!`);
      },
    });
    this.studio.sound = (drink) => drinkAudio.play(drink);
    this.cafe = new CafePicker(this.studio, (patch) => {
      saveProfile(withDefaultName(patch));
      this.net.updateProfile();
      this.cafe.render();
      this.hud.setDrink(profile.drink);
      drinkAudio.prefetch(profile.drink);
    });
    this.cafePop = h(
      'div',
      { class: 'panel cafe-pop hidden' },
      popHead('cup', 'At the café', () => this.toggleCafe(false)),
      this.cafeSlot,
    );
    this.stage.onFrame((dt, t) => {
      // (The menus' pictures come after the terrace's own.)
      if (!this.stage.preparing) this.studio.frame(dt, t);
      this.env.update(t);
      this.voice.updateLevels();
      this.tags.levels = this.voice.levels;
      this.voicePanel.levels(this.voice.levels);
      this.hud.setMicLevel(this.net.id ? (this.voice.levels.get(this.net.id) ?? 0) : 0);
      const room = this.displayed;
      if (room) {
        for (let s = 0; s < room.seats.length; s++) {
          const p = room.seats[s];
          if (p) this.board.setTalking(s, this.voice.levels.get(p.id) ?? 0);
        }
      }
    });

    this.voice = new VoiceChat(this.net);
    let audioBlocked = false;
    this.voice.onChange(() => {
      const v = this.voice.state;
      this.hud.setVoice(v.joined, v.muted, v.hasMic);
      // iPhones only start someone's audio from a tap when the mic is off; any tap fixes it.
      if (v.audioBlocked && !audioBlocked) toast('Tap the screen to hear voice chat', 'info', 5000, 'sound');
      audioBlocked = v.audioBlocked;
    });

    this.hud = new Hud({
      leave: () => this.leaveRoom(),
      rules: () => showRules(this.room?.settings.game ?? 'chkobba'),
      toggleChat: () => {
        this.emotes.toggle(false);
        this.toggleCafe(false);
        this.chat.toggle();
      },
      toggleEmotes: () => {
        this.chat.toggle(false);
        this.toggleCafe(false);
        this.emotes.toggle();
      },
      toggleCafe: () => {
        sfx.unlock();
        this.chat.toggle(false);
        this.emotes.toggle(false);
        this.toggleCafe();
      },
      toggleVoice: () => {
        sfx.unlock();
        this.voicePanel.toggle();
      },
      toggleMic: () => this.voice.toggleMute(),
      rotateView: (step) => this.board.rotateSpectatorView(step),
      takeSeat: (seat) => void this.act('sit', { seat }),
    });
    this.lobby = new Lobby(
      {
        sit: (seat) => void this.act('sit', { seat }),
        stand: () => void this.act('stand'),
        addBot: (seat) => void this.act('addBot', { seat }),
        removeBot: (seat) => void this.act('removeBot', { seat }),
        kick: (playerId) => void this.act('kick', { playerId }),
        settings: (patch) => void this.act('settings', patch),
        start: () => void this.act('start'),
        leave: () => this.leaveRoom(),
      },
      { cafe: this.cafe.el, portrait: (p) => this.studio.character(p.character, p.skin, p.color) },
    );
    this.tags = new SeatTags(this.stage, this.board);
    // The camera frames the table around the HUD.
    this.stage.setOverlaySource({ hud: () => this.hud.overlayRects(), panel: () => this.lobby.panelRect() });
    this.chat = new ChatPanel((text) => this.net.socket.emit('chat', { text }));
    this.chat.onUnread = (n) => this.hud.setUnread(n);
    this.emotes = new EmotePicker((id) => this.net.socket.emit('emote', { id }));
    this.voicePanel = new VoicePanel(this.voice);
    this.results = new ResultsView({
      continue: () => this.net.socket.emit('continue'),
      rematch: () => void this.act('rematch'),
      toLobby: () => void this.act('toLobby'),
      leave: () => this.leaveRoom(),
    });
    this.bid = new BidPanel(async (call) => {
      const res = await this.net.call('bid', call);
      if (!res.ok) toast(res.error, 'error');
      return res.ok;
    });
    this.roomLayer.append(this.tags.el, this.hud.el, this.bid.el, this.lobby.el, this.chat.el, this.emotes.el, this.cafePop, this.voicePanel.el);

    this.bindNet();
    // The render loop pauses in background tabs: finish animations instantly there so the
    // game state (and the "your turn" alert) keeps flowing.
    const syncSpeed = () => {
      if (document.hidden) {
        animator.speed = 0;
        animator.finishAll();
      } else animator.speed = 1;
    };
    document.addEventListener('visibilitychange', syncSpeed);
    syncSpeed();
    // Touch pointerdown is not a user gesture for audio on iPhones; pointerup and touchend are.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) {
      window.addEventListener(type, () => sfx.unlock(), { capture: true, passive: true });
    }
    window.addEventListener('popstate', () => this.route());
    this.stage.start();
    this.route();
  }

  // ───────────────────────────── networking ─────────────────────────────

  private bindNet() {
    const s = this.net.socket;
    s.on('room', (m: RoomMessage) => this.onRoomMessage(m));
    s.on('rooms', (list) => this.home?.setRooms(list));
    s.on('chat', (m) => this.chat.add(m));
    s.on('chatHistory', (list) => {
      this.chat.clear();
      for (const m of list) this.chat.add(m, true);
    });
    s.on('emote', ({ from, id }) => {
      const text = this.tags.emoteText(id);
      this.tags.bubble(from, text);
      const who = [...(this.room?.seats ?? []), ...(this.room?.spectators ?? [])].find((p) => p?.id === from);
      if (who) this.chat.add({ id: -1, from, name: who.name, color: who.color, text, ts: Date.now(), system: false }, true);
      sfx.play('pop');
      const seat = this.room?.seats.findIndex((p) => p?.id === from) ?? -1;
      if (seat >= 0) this.board.emote(seat);
    });
    s.on('sip', ({ from }) => {
      // Seats as shown on the board (it may still be catching up with the latest state).
      const seat = (this.displayed ?? this.room)?.seats.findIndex((p) => p?.id === from) ?? -1;
      if (seat >= 0) this.board.sip(seat);
    });
    s.on('left', ({ reason }) => {
      if (reason === 'elsewhere') toast('You opened this table in another tab.', 'error', 4000);
      else if (reason === 'kicked') toast('The host removed you from the table.', 'error', 4000);
      else if (reason === 'closed') toast('The table was closed.', 'error');
      this.roomCode = null;
      this.goHome();
    });
    s.on('connect', () => {
      // Re-attach to the room after a reconnect (or watch the list of tables again).
      if (this.roomCode && this.screen === 'room') void this.net.call('join', { code: this.roomCode });
      else if (this.screen === 'home') void this.watchRooms();
    });
    s.on('disconnect', () => {
      if (this.screen === 'room') toast('Connection lost — reconnecting…', 'error');
    });
    s.on('connect_error', () => {
      if (this.screen === 'loading') toast('Cannot reach the server, retrying…', 'error');
    });
  }

  private async act(event: 'sit' | 'stand' | 'addBot' | 'removeBot' | 'kick' | 'settings' | 'start' | 'rematch' | 'toLobby', payload?: unknown) {
    const res = await this.net.call(event, payload);
    if (!res.ok) toast(res.error, 'error');
  }

  private beloteWarm = false;

  /** Builds card faces in idle moments, a few at a time, so that neither this nor the first deal stutters. */
  warmCards(ids: string[]) {
    const left = [...ids];
    const warm = () => {
      prewarmCardTextures(this.stage.renderer, left.splice(0, 3));
      this.stage.settle();
      if (left.length) later(50);
    };
    // (Safari has no idle callbacks.)
    const later = (ms: number) => ('requestIdleCallback' in window ? (window as Window).requestIdleCallback(warm, { timeout: 500 }) : setTimeout(warm, ms));
    later(300);
  }

  private onRoomMessage(m: RoomMessage) {
    this.tags.syncClock(m.room.serverTime);
    if (m.room.settings.game === 'belote' && !this.beloteWarm) {
      // Belote's own card faces, built ahead of the first deal.
      this.beloteWarm = true;
      this.warmCards(makeBeloteDeck().map((c) => c.id));
    }
    const first = !this.room || this.room.code !== m.room.code;
    const before = new Map((first ? [] : this.room!.seats).flatMap((p) => (p ? [[p.id, p.drink] as const] : [])));
    this.room = m.room;
    if (first) this.enterRoomScreen();
    for (const p of m.room.seats) {
      if (!p) continue;
      drinkAudio.prefetch(p.drink);
      // A new order: they call it out to the waiter.
      const prev = before.get(p.id);
      if (prev && prev !== p.drink) {
        const d = drinkInfo(p.drink);
        this.tags.bubble(p.id, drinkPicture(p.drink), d.order);
      }
    }
    // Meta (lobby, voice, tags) reacts immediately; the board animates game events in order.
    this.voice.sync(m.room);
    this.voicePanel.update(m.room);
    const inLobby = m.room.phase === 'lobby';
    this.lobby.el.classList.toggle('hidden', !inLobby);
    if (inLobby) {
      // The lobby shows the café picker itself.
      this.toggleCafe(false);
      this.lobby.update(m.room);
    }
    else if (this.screen === 'room') this.hud.el.classList.remove('in-lobby');
    // The table takes the place the lobby leaves (or gives back).
    this.stage.refreshOverlay();
    this.board.push(m);
    if (this.displayed) {
      // Keep connection/voice indicators fresh even while animations are running.
      this.tags.update({ ...this.displayed, seats: m.room.seats, voice: m.room.voice, hostId: m.room.hostId });
    }
  }

  private onDisplayed(room: RoomView) {
    const prevPhase = this.displayed?.phase;
    this.displayed = room;
    this.tags.update({ ...room, seats: this.room?.seats ?? room.seats, voice: this.room?.voice ?? room.voice });
    const inLobby = room.phase === 'lobby' && this.room?.phase === 'lobby';
    this.lobby.el.classList.toggle('hidden', this.room?.phase !== 'lobby');
    this.hud.el.classList.toggle('in-lobby', inLobby);
    for (const el of this.hud.el.querySelectorAll<HTMLElement>('.scoreboard, .turn-banner')) el.classList.toggle('hidden', inLobby);
    if (inLobby) this.lobby.update(this.room ?? room);
    this.hud.update(room, { myTurnReady: this.board.myTurnReady, busy: this.board.isAnimating, clockOffset: this.tags.offset });
    this.bid.sync(room, this.board.bidReady);
    this.results.sync(room, this.tags.offset);
    if (room.phase === 'gameOver' && prevPhase !== 'gameOver') this.board.celebrateWinner(room);

    const myTurn = room.phase === 'playing' && room.game?.turn === room.you.seat && room.you.seat !== null;
    if (myTurn && !this.wasMyTurn) {
      sfx.play('myTurn');
      if (document.hidden) this.flashTitle();
    }
    this.wasMyTurn = myTurn;
    setTimeout(() => {
      this.hud.update(room, { myTurnReady: this.board.myTurnReady, busy: false, clockOffset: this.tags.offset });
      this.bid.sync(this.displayed === room ? room : this.displayed, this.board.bidReady);
    }, 50);
  }

  /** A speech bubble over a seat (or by the hand for the local player). */
  private seatBubble(seat: number, ...content: Child[]) {
    const room = this.displayed ?? this.room;
    const p = room?.seats[seat];
    if (p) this.tags.bubble(p.id, ...content);
  }

  /** A player's name ("You" for the local player). */
  private seatName(seat: number): string {
    const room = this.displayed ?? this.room;
    return seat === room?.you.seat ? 'You' : (room?.seats[seat]?.name ?? 'Someone');
  }

  private teamLabel(team: number): string {
    const room = this.displayed ?? this.room;
    if (!room) return '';
    return room.seats
      .map((p, i) => ({ p, i }))
      .filter(({ i }) => teamOf(i) === team)
      .map(({ p, i }) => (i === room.you.seat ? 'You' : (p?.name ?? '?')))
      .join(' & ');
  }

  private cafeOpen = false;

  /** Opens or closes the café pop-up (in game; the lobby shows the picker inline). */
  private toggleCafe(force?: boolean) {
    const open = force ?? !this.cafeOpen;
    if (open === this.cafeOpen) return;
    this.cafeOpen = open;
    if (open) {
      this.cafeSlot.appendChild(this.cafe.el);
      this.cafe.render();
    }
    this.cafePop.classList.toggle('hidden', !open);
  }

  private titleTimer: ReturnType<typeof setInterval> | null = null;
  private flashTitle() {
    if (this.titleTimer) return;
    const orig = document.title;
    let on = false;
    this.titleTimer = setInterval(() => {
      on = !on;
      document.title = on ? '🃏 Your turn!' : orig;
    }, 900);
    const stop = () => {
      if (this.titleTimer) clearInterval(this.titleTimer);
      this.titleTimer = null;
      document.title = orig;
      document.removeEventListener('visibilitychange', stop);
    };
    document.addEventListener('visibilitychange', stop);
  }

  /** A big word across the table (CHKOBBA!, CAPOT!, CHUTE!) with a line under it. */
  private bigBanner(word: string, who: string, style = '') {
    const el = h('div', { class: `big-banner ${style}` }, h('div', { class: 'band' }), h('div', { class: 'word' }, word), h('div', { class: 'who' }, who));
    uiRoot.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }

  // ───────────────────────────── screens ─────────────────────────────

  private route() {
    const { code, spectate } = routeCode();
    if (this.screen === 'room' && this.roomCode && code !== this.roomCode) {
      this.net.socket.emit('leave');
      this.roomCode = null;
    }
    if (code && code === this.roomCode && this.screen === 'room') return;
    if (code && code.length === 5) {
      if (profile.named) void this.joinRoom(code, spectate);
      else this.goHome({ prefillCode: code, spectate });
    } else this.goHome();
  }

  private clearScreens() {
    if (this.home) {
      this.home.close();
      this.home.el.remove();
      this.home = null;
      this.net.socket.emit('rooms:unwatch');
    }
    this.loadingEl?.remove();
    this.loadingEl = null;
  }

  goHome(opts: { prefillCode?: string; spectate?: boolean } = {}) {
    this.screen = 'home';
    this.clearScreens();
    this.roomLayer.remove();
    this.results.close();
    this.room = null;
    this.displayed = null;
    this.chat.toggle(false);
    this.toggleCafe(false);
    this.voicePanel.toggle(false);
    this.bid.sync(null, false);
    this.voice.leave();
    this.board.showMenu();
    if (!opts.prefillCode && location.pathname !== '/') history.pushState(null, '', '/');
    this.home = renderHome(
      {
        create: (game, mode, privacy) => this.createRoom(game, mode, privacy),
        join: (code, spectate) => this.joinRoom(code, spectate),
        joinListed: (listing, code, spectate) => this.joinListed(listing, code, spectate),
        rules: (game) => showRules(game),
        profileChanged: () => this.net.updateProfile(),
        portrait: (character, skin, color) => this.studio.character(character, skin, color),
      },
      opts,
    );
    uiRoot.appendChild(this.home.el);
    // (Not connected yet: the 'connect' handler asks for the list.)
    if (this.net.socket.connected) void this.watchRooms();
  }

  /** The list of tables for the home screen, kept up to date by the server until we leave it. */
  private async watchRooms() {
    const res = await this.net.call<{ rooms: RoomListing[] }>('rooms:watch');
    if (res.ok && this.screen === 'home') this.home?.setRooms(res.rooms);
  }

  private showLoading(text: string) {
    this.clearScreens();
    this.screen = 'loading';
    this.loadingEl = h('div', { class: 'loading' }, h('div', null, spinner(), text));
    uiRoot.appendChild(this.loadingEl);
  }

  private async createRoom(game: GameKind, mode: GameMode, privacy: RoomPrivacy) {
    saveProfile({ named: true });
    this.net.updateProfile();
    this.showLoading(`Setting the ${GAME_INFO[game].name} table…`);
    await this.net.ready();
    const res = await this.net.call<{ code: string }>('create', { settings: { game, mode, privacy } });
    if (!res.ok) {
      toast(res.error, 'error');
      this.goHome();
      return;
    }
    this.roomCode = res.code;
    history.pushState(null, '', `/room/${res.code}`);
  }

  private async joinRoom(code: string, spectate: boolean) {
    saveProfile({ named: true });
    this.net.updateProfile();
    this.showLoading(`Joining table ${code}…`);
    await this.net.ready();
    const res = await this.net.call<{ code: string }>('join', { code, spectate });
    if (!res.ok) {
      toast(res.error, 'error', 4000);
      this.goHome({ prefillCode: undefined });
      return;
    }
    this.roomCode = res.code;
    if (location.pathname !== `/room/${res.code}`) history.pushState(null, '', `/room/${res.code}`);
  }

  /** A private table picked in the list, with the code typed for it: the error, or null once in (the home screen stays up meanwhile). */
  private async joinListed(listing: RoomListing, code: string, spectate: boolean): Promise<string | null> {
    saveProfile({ named: true });
    this.net.updateProfile();
    await this.net.ready();
    const res = await this.net.call<{ code: string }>('join', { code, spectate, listId: listing.id });
    if (!res.ok) return res.error;
    this.roomCode = res.code;
    if (location.pathname !== `/room/${res.code}`) history.pushState(null, '', `/room/${res.code}`);
    return null;
  }

  private enterRoomScreen() {
    this.clearScreens();
    this.screen = 'room';
    if (!this.roomLayer.parentElement) uiRoot.appendChild(this.roomLayer);
    // The colour may have changed on the home screen.
    this.cafe.render();
    this.hud.setDrink(profile.drink);
    drinkAudio.prefetch(profile.drink);
    sfx.play('join');
  }

  private leaveRoom() {
    sfx.play('click');
    const room = this.room;
    const seated = room && room.you.seat !== null;
    const inGame = room && (room.phase === 'playing' || room.phase === 'roundOver');
    if (seated && inGame) {
      const body = h(
        'div',
        null,
        h('h2', null, 'Leave the table?'),
        h('p', { class: 'lead' }, 'A bot will take your seat so the others can keep playing. You can come back with the link and watch, or take a seat again.'),
      );
      const m = modal(body);
      body.append(
        h(
          'div',
          { class: 'modal-actions' },
          h('button', { class: 'btn', onclick: () => m.close() }, 'Keep playing'),
          h(
            'button',
            {
              class: 'btn coral',
              onclick: () => {
                m.close();
                this.doLeave();
              },
            },
            'Leave',
          ),
        ),
      );
      return;
    }
    this.doLeave();
  }

  private doLeave() {
    this.net.socket.emit('leave');
    this.roomCode = null;
    this.goHome();
  }
}

async function boot() {
  // Fonts are needed by the card art: wait (briefly) before building textures.
  await ensureCardFonts();
  const app = new App();
  app.warmCards(makeDeck().map((c) => c.id));
  (window as unknown as { karta: App }).karta = app;
  if (new URLSearchParams(location.search).has('stats')) void import('./ui/stats').then((m) => m.showStats(app.stage));
  // The splash of index.html lifts once the terrace has been drawn.
  await app.stage.prepare();
  requestAnimationFrame(() => requestAnimationFrame(() => splash?.classList.add('gone')));
  setTimeout(() => splash?.remove(), 1600);
}

const splash = document.getElementById('splash');

boot().catch((e: unknown) => {
  console.error(e);
  splash?.replaceChildren(h('p', null, 'Karta could not start. It needs a browser with 3D graphics (WebGL) turned on.'));
});
