import { teamOf } from '../../shared/chkobba';
import { AVATAR_COLORS, EMOTES, type RoomView } from '../../shared/protocol';
import type { Board } from '../game3d/board';
import type { Stage } from '../game3d/stage';
import { type Pt2, type Rect, overlapArea, polygonRectOverlap } from '../game3d/viewFit';
import { type Child, h } from './dom';
import { type IconName, icon } from './icons';

interface Tag {
  el: HTMLElement;
  pill: HTMLElement;
  nameEl: HTMLElement;
  icons: HTMLElement;
  /** Which icons those are. */
  signs: string;
  dot: HTMLElement;
  flag: HTMLElement;
  timer: SVGSVGElement;
  timerCircle: SVGCircleElement;
  bubble: HTMLElement | null;
  bubbleTimer: ReturnType<typeof setTimeout> | null;
  thinking: HTMLElement;
  spot: Spot;
}

/** Where a floating label sits: its measured size, the spot it chose and where it is drawn. */
interface Spot {
  w: number;
  h: number;
  dirty: boolean;
  choice: number;
  x: number;
  y: number;
  shown: boolean;
}

/** A place a label could go, with how far it is from its home spot (px) and a style cost. */
interface Candidate {
  x: number;
  y: number;
  away: number;
  cost: number;
}

const SVGNS = 'http://www.w3.org/2000/svg';
/** Length of the turn timer's ring. */
const RING = 2 * Math.PI * 9;
const GAP = 4;
const EDGE = 4;

const newSpot = (): Spot => ({ w: 0, h: 0, dirty: true, choice: -1, x: 0, y: 0, shown: false });

/** Name tags floating by each player's avatar, with speaking/timer/emote indicators. */
export class SeatTags {
  readonly el = h('div', { class: 'tags' });
  private tags: Tag[] = [];
  private myBubbleHost = h('div', { class: 'tag my-bubble' });
  private mySpot = newSpot();
  private room: RoomView | null = null;
  private clockOffset = 0;
  private measuredAt = 0;
  private lastFrame = performance.now();
  /** What the labels were last placed around, and whether they have all come to rest there. */
  private around: unknown[] = [];
  private atRest = false;
  levels = new Map<string, number>();
  voiceMembers = new Map<string, boolean>();

  constructor(
    private readonly stage: Stage,
    private readonly board: Board,
  ) {
    this.el.appendChild(this.myBubbleHost);
    stage.onFrame(() => this.frame());
    stage.onResize(() => {
      for (const t of this.tags) t.spot.dirty = true;
      this.mySpot.dirty = true;
    });
  }

  private makeTag(): Tag {
    const dot = h('span', { class: 'mini-dot' });
    const flag = h('span', { class: 'team-flag hidden' });
    const nameEl = h('span', { class: 'nm' });
    const icons = h('span', { class: 'icons' });
    const timer = document.createElementNS(SVGNS, 'svg');
    timer.setAttribute('viewBox', '0 0 24 24');
    timer.classList.add('timer-ring');
    const [track, left] = [0, 1].map(() => {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('cx', '12');
      c.setAttribute('cy', '12');
      c.setAttribute('r', '9');
      return c;
    }) as [SVGCircleElement, SVGCircleElement];
    left.classList.add('left');
    left.setAttribute('transform', 'rotate(-90 12 12)');
    left.setAttribute('stroke-dasharray', String(RING));
    timer.append(track, left);
    timer.style.display = 'none';
    const thinking = h('span', { class: 'thinking hidden' }, h('i'), h('i'), h('i'));
    const pill = h('div', { class: 'tag-pill' }, dot, flag, nameEl, thinking, icons, timer);
    const el = h('div', { class: 'tag' }, pill);
    this.el.appendChild(el);
    return {
      el,
      pill,
      nameEl,
      icons,
      signs: '',
      dot,
      flag,
      timer,
      timerCircle: left,
      bubble: null,
      bubbleTimer: null,
      thinking,
      spot: newSpot(),
    };
  }

  /** Call as each view arrives: its serverTime is stale by the time the board has animated it. */
  syncClock(serverTime: number) {
    this.clockOffset = Date.now() - serverTime;
  }

  update(room: RoomView) {
    this.room = room;
    this.voiceMembers = new Map(room.voice.map((v) => [v.id, v.muted]));
    const n = room.seats.length;
    while (this.tags.length < n) this.tags.push(this.makeTag());
    while (this.tags.length > n) this.tags.pop()!.el.remove();
    for (let s = 0; s < n; s++) {
      const tag = this.tags[s]!;
      const p = room.seats[s];
      if (!p || s === room.you.seat) {
        tag.el.style.display = 'none';
        continue;
      }
      // Anything that changes the label's size has it measured again.
      const sizeKey = () =>
        `${tag.el.style.display}|${tag.nameEl.textContent}|${tag.signs}|${tag.thinking.classList.contains('hidden')}`;
      const before = sizeKey();
      tag.el.style.display = '';
      tag.nameEl.textContent = p.name;
      tag.dot.style.background = AVATAR_COLORS[p.color] ?? '#ccc';
      if (n === 4) {
        tag.flag.classList.remove('hidden');
        tag.flag.style.background = teamOf(s) === 0 ? 'var(--team-a)' : 'var(--team-b)';
      } else tag.flag.classList.add('hidden');
      const signs: IconName[] = [];
      if (p.bot) signs.push('bot');
      if (!p.connected) signs.push(p.autopilot ? 'moon' : 'offline');
      const v = this.voiceMembers.get(p.id);
      if (v !== undefined) signs.push(v ? 'micOff' : 'mic');
      if (signs.join() !== tag.signs) {
        tag.signs = signs.join();
        tag.icons.replaceChildren(...signs.map(icon));
      }
      const g = room.game;
      const isTurn = !!g && room.phase === 'playing' && g.turn === s;
      tag.el.classList.toggle('turn', isTurn);
      tag.thinking.classList.toggle('hidden', !(isTurn && (p.bot || p.autopilot)));
      if (before !== sizeKey()) tag.spot.dirty = true;
    }
  }

  /** Shows a speech bubble over a player (or over the hand for the local player). */
  bubble(playerId: string, ...content: Child[]) {
    const room = this.room;
    if (!room) return;
    const seat = room.seats.findIndex((p) => p?.id === playerId);
    let host: HTMLElement;
    let spot: Spot;
    let tag: Tag | null = null;
    if (seat >= 0 && seat !== room.you.seat) {
      tag = this.tags[seat] ?? null;
      if (!tag) return;
      host = tag.el;
      spot = tag.spot;
      if (tag.bubble) tag.bubble.remove();
      if (tag.bubbleTimer) clearTimeout(tag.bubbleTimer);
    } else if (playerId === room.you.id) {
      host = this.myBubbleHost;
      spot = this.mySpot;
      host.replaceChildren();
    } else return; // spectators' emotes only show in chat
    const b = h('div', { class: 'bubble' }, ...content);
    host.prepend(b);
    spot.dirty = true;
    const timer = setTimeout(() => {
      b.classList.add('out');
      setTimeout(() => {
        b.remove();
        spot.dirty = true;
      }, 300);
    }, 2600);
    if (tag) {
      tag.bubble = b;
      tag.bubbleTimer = timer;
    }
  }

  emoteText(id: string): string {
    const e = EMOTES.find((x) => x.id === id);
    return e ? `${e.icon} ${e.text}` : id;
  }

  private measure(el: HTMLElement, spot: Spot, force: boolean) {
    if (!spot.dirty && !force) return;
    spot.dirty = false;
    const { offsetWidth: w, offsetHeight: hgt } = el;
    if (w === spot.w && hgt === spot.h) return;
    spot.w = w;
    spot.h = hgt;
    this.atRest = false;
  }

  /**
   * Scores a spot: covering table cards, the hand or the HUD costs most, then other labels, then
   * faces; straying from home costs a little, so labels stay by their player when they can.
   */
  private cost(r: Rect, away: number, style: number, avoid: Avoid): number {
    let s = style + away * 22;
    if (avoid.cards) s += 12 * polygonRectOverlap(avoid.cards, r);
    if (avoid.hand) s += 12 * overlapArea(r, avoid.hand);
    for (const k of avoid.hud) s += 9 * overlapArea(r, k);
    for (const k of avoid.labels) s += 7 * overlapArea(r, k);
    for (const k of avoid.heads) s += 4 * overlapArea(r, k);
    return s;
  }

  /** Picks the cheapest candidate (keeping the current one unless another is clearly better). */
  private place(el: HTMLElement, spot: Spot, cands: Candidate[], avoid: Avoid, dt: number): Rect {
    const W = this.stage.width;
    const H = this.stage.height;
    let best = -1;
    let bestScore = Infinity;
    let bestX = 0;
    let bestY = 0;
    cands.forEach((c, i) => {
      // Keep inside the screen; being pushed back in costs like straying.
      const x = Math.max(EDGE, Math.min(W - EDGE - spot.w, c.x));
      const y = Math.max(EDGE, Math.min(H - EDGE - spot.h, c.y));
      const r = { left: x, top: y, right: x + spot.w, bottom: y + spot.h };
      let s = this.cost(r, c.away + Math.abs(x - c.x) + Math.abs(y - c.y), c.cost, avoid);
      if (i === spot.choice) s = s * 0.85 - 400;
      if (s < bestScore) {
        bestScore = s;
        best = i;
        bestX = x;
        bestY = y;
      }
    });
    spot.choice = best;
    // Glide between spots rather than jumping (but snap when appearing or after a big move).
    const way = Math.abs(bestX - spot.x) + Math.abs(bestY - spot.y);
    if (!spot.shown || way > 260 || way < 0.5) {
      spot.x = bestX;
      spot.y = bestY;
    } else {
      const k = 1 - Math.exp(-dt * 14);
      spot.x += (bestX - spot.x) * k;
      spot.y += (bestY - spot.y) * k;
      this.atRest = false;
    }
    spot.shown = true;
    el.style.transform = `translate(${Math.round(spot.x)}px, ${Math.round(spot.y)}px)`;
    return { left: spot.x, top: spot.y, right: spot.x + spot.w, bottom: spot.y + spot.h };
  }

  /** Spots around a head: above (home), beside, below, each also pushed further out. */
  private aroundHead(head: Rect, w: number, hgt: number): Candidate[] {
    const cx = (head.left + head.right) / 2;
    const cy = (head.top + head.bottom) / 2;
    const out: Candidate[] = [];
    for (let k = 0; k < 4; k++) {
      const dy = k * hgt * 0.75;
      const dx = k * w * 0.35;
      out.push({ x: cx - w / 2, y: head.top - hgt - GAP - dy, away: dy, cost: 0 });
      out.push({ x: head.right + GAP + dx, y: cy - hgt / 2, away: dx, cost: 250 });
      out.push({ x: head.left - GAP - w - dx, y: cy - hgt / 2, away: dx, cost: 250 });
      out.push({ x: head.right - w * 0.3 + dx, y: head.top - hgt - GAP - dy, away: dx + dy, cost: 150 });
      out.push({ x: head.left - w * 0.7 - dx, y: head.top - hgt - GAP - dy, away: dx + dy, cost: 150 });
      out.push({ x: cx - w / 2, y: head.bottom + GAP + dy, away: dy, cost: 600 });
    }
    return out;
  }

  /** Spots for the local player's own speech bubble: just above the hand, else beside it. */
  private aroundHand(hand: Rect | null, w: number, hgt: number): Candidate[] {
    const W = this.stage.width;
    const H = this.stage.height;
    const top = hand ? hand.top : H - 70;
    const out: Candidate[] = [];
    for (let k = 0; k < 4; k++) {
      const dy = k * hgt * 0.6;
      out.push({ x: W / 2 - w / 2, y: top - hgt - GAP - dy, away: dy, cost: 0 });
      if (hand) {
        out.push({ x: hand.left - w - GAP, y: H - hgt - 70 - dy, away: dy, cost: 200 });
        out.push({ x: hand.right + GAP, y: H - hgt - 70 - dy, away: dy, cost: 200 });
      }
    }
    return out;
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    const room = this.room;
    if (!room) return;
    // Sizes only change with content; re-measure now and then anyway (fonts, CSS breakpoints).
    const remeasure = now - this.measuredAt > 500;
    if (remeasure) this.measuredAt = now;

    const heads = new Map<number, Rect>();
    for (let s = 0; s < this.tags.length; s++) {
      const tag = this.tags[s]!;
      const head = tag.el.style.display === 'none' ? null : this.board.seatHeadRect(s);
      if (head) {
        heads.set(s, head);
        this.showState(room, s, tag);
        this.measure(tag.el, tag.spot, remeasure);
      } else tag.spot.shown = false;
      const visibility = head ? '' : 'hidden';
      if (tag.el.style.visibility !== visibility) tag.el.style.visibility = visibility;
    }
    const mine = this.myBubbleHost.childElementCount > 0;
    if (mine) this.measure(this.myBubbleHost, this.mySpot, remeasure);
    else this.mySpot.shown = false;

    // Finding everyone a place takes a while. Most of the time nothing they are placed around has moved.
    const hand = this.board.handOnScreen();
    const { width, height, overlay, panel } = this.stage;
    const around = [room, width, height, overlay, panel, mine, ...(hand ? Object.values(hand) : []), ...[...heads].flatMap(([s, r]) => [s, ...Object.values(r)])];
    if (around.length !== this.around.length || around.some((x, i) => x !== this.around[i])) this.atRest = false;
    this.around = around;
    if (this.atRest) return;
    this.atRest = true; // (unless one of them is still on its way)

    const avoid: Avoid = {
      cards: this.board.cardAreaOnScreen(),
      hand,
      hud: panel ? [...overlay, panel] : overlay,
      labels: [],
      heads: [...heads.values()],
    };
    // Busiest first: the far player (often squeezed under the HUD), then the others.
    const order = [...heads.keys()].sort((a, b) => heads.get(a)!.top - heads.get(b)!.top);
    for (const s of order) {
      const { el, spot } = this.tags[s]!;
      avoid.labels.push(this.place(el, spot, this.aroundHead(heads.get(s)!, spot.w, spot.h), avoid, dt));
    }
    // The local player's own speech bubble.
    const own = this.mySpot;
    if (mine) this.place(this.myBubbleHost, own, this.aroundHand(hand, own.w, own.h), avoid, dt);
    if (!this.atRest) this.stage.wake(100);
  }

  /** What a label shows that goes on all the time: the turn's timer, and who is speaking. */
  private showState(room: RoomView, seat: number, tag: Tag) {
    const g = room.game;
    const timed = !!g && !!g.turnDeadline && g.turn === seat && room.phase === 'playing';
    if (timed !== (tag.timer.style.display !== 'none')) {
      tag.timer.style.display = timed ? '' : 'none';
      tag.spot.dirty = true; // (the label's width has changed)
    }
    if (timed) {
      const total = room.settings.turnSeconds * 1000;
      const left = g.turnDeadline! + this.clockOffset - Date.now();
      const frac = Math.max(0, Math.min(1, left / total));
      tag.timerCircle.setAttribute('stroke-dashoffset', String(RING * (1 - frac)));
      tag.timer.classList.toggle('urgent', frac < 0.25);
    }
    const p = room.seats[seat];
    const level = p ? (this.levels.get(p.id) ?? 0) : 0;
    tag.el.classList.toggle('speaking', level > 0.08);
  }

  get offset() {
    return this.clockOffset;
  }
}

interface Avoid {
  cards: Pt2[] | null;
  hand: Rect | null;
  hud: Rect[];
  labels: Rect[];
  heads: Rect[];
}
