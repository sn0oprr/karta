import type { RoundResult, Team } from '../../shared/chkobba';
import type { BeloteRoundResult } from '../../shared/belote';
import type { RoomView } from '../../shared/protocol';
import { teamOf } from '../../shared/teams';
import { sfx } from '../sfx';
import { contractText } from './bid';
import { type Child, h, modal, type ModalHandle } from './dom';
import { teamNames } from './hud';
import { type IconName, icon, suitIcon } from './icons';
import { miniCard } from './miniCard';

export { miniCard };

function sideLabel(room: RoomView, team: number): string {
  if (room.seats.length === 2) return room.seats[team]?.name ?? (team === 0 ? 'A' : 'B');
  return teamNames(room, team);
}

function seatName(room: RoomView, seat: number): string {
  return seat === room.you.seat ? 'You' : (room.seats[seat]?.name ?? '?');
}

export interface ResultsActions {
  continue: () => void;
  rematch: () => void;
  toLobby: () => void;
  leave: () => void;
}

export class ResultsView {
  private handle: ModalHandle | null = null;
  private shownFor = '';
  private countdownEl: HTMLElement | null = null;
  private continueBtn: HTMLButtonElement | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private room: RoomView | null = null;
  private clockOffset = 0;

  constructor(private readonly actions: ResultsActions) {}

  close() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.handle?.close();
    this.handle = null;
    this.shownFor = '';
  }

  get isOpen() {
    return !!this.handle;
  }

  /** Opens (or refreshes) the results for the current room state. */
  sync(room: RoomView, clockOffset: number) {
    this.room = room;
    this.clockOffset = clockOffset;
    const g = room.game;
    if (!g || !g.lastRound || (room.phase !== 'roundOver' && room.phase !== 'gameOver')) {
      if (this.handle) this.close();
      return;
    }
    const key = `${room.phase}:${g.lastRound.round}:${g.round}`;
    if (key !== this.shownFor) {
      this.close();
      this.shownFor = key;
      this.open(room);
    }
    this.refreshReady();
  }

  private open(room: RoomView) {
    const g = room.game!;
    const r = g.lastRound!;
    const over = room.phase === 'gameOver';
    const my = room.you.seat;
    const myTeam: Team | null = my === null ? null : teamOf(my);
    const isHost = room.hostId === room.you.id;

    // Stacked, or the table beside the rest on a phone held sideways.
    const head = h('div', { class: 'round-head' });
    const table = h('div', { class: 'round-table' });
    const side = h('div', { class: 'round-side' });
    if (over && r.winner !== null) {
      const won = myTeam === r.winner;
      const title = myTeam === null ? `${sideLabel(room, r.winner)} win${room.seats.length === 2 ? 's' : ''}!` : won ? 'Mabrouk! You win!' : 'Hard luck — next time!';
      head.append(
        h(
          'div',
          { class: 'winner' },
          won || myTeam === null ? h('div', { class: 'medal' }, icon('trophy')) : null,
          h('div', { class: 'winner-title' }, title),
          h('div', { class: 'muted' }, `Final score ${r.totals[0]} – ${r.totals[1]}`),
        ),
      );
      sfx.play(won || myTeam === null ? 'win' : 'lose');
    } else if (g.kind === 'belote' && g.lastRound) {
      const { contract, coinche } = g.lastRound;
      head.append(
        h(
          'h2',
          null,
          `Hand ${r.round} — ${seatName(room, contract.seat)} bid `,
          ...contractText(contract),
          coinche > 1 ? ` ×${coinche}` : '',
        ),
      );
    } else head.append(h('h2', null, `Hand ${r.round} — results`));

    if (g.kind === 'belote' && g.lastRound) table.append(...this.beloteBody(room, g.lastRound));
    else if (g.kind === 'chkobba' && g.lastRound) table.append(...this.chkobbaBody(room, g.lastRound));

    const target = room.settings.targetScore;
    const total = (t: Team) =>
      h(
        'div',
        { class: `t ${t === 0 ? 'a' : 'b'}` },
        h('div', { class: 'line' }, h('span', { class: 'n' }, r.totals[t]), h('span', { class: `plus ${r.points[t] ? '' : 'none'}` }, `+${r.points[t]}`)),
        h('div', { class: 'bar' }, h('i', { style: { width: `${Math.max(0, Math.min(100, (r.totals[t] / target) * 100))}%` } })),
      );
    side.append(h('div', { class: 'totals' }, total(0), h('div', { class: 'vs' }, `of ${target}`), total(1)));
    if (g.kind === 'chkobba' && g.lastRound && g.lastRound.leftoverTo !== null && g.lastRound.leftover.length) {
      const c = g.lastRound;
      side.append(
        h(
          'div',
          { class: 'muted', style: 'text-align:center' },
          `${seatName(room, c.leftoverTo!)} took ${c.leftover.length > 1 ? `the last ${c.leftover.length} cards` : 'the last card'} left on the table.`,
        ),
      );
    }

    const actions = h('div', { class: 'modal-actions' });
    if (over) {
      if (isHost) {
        actions.append(
          h('button', { class: 'btn big', onclick: () => this.actions.rematch() }, icon('rematch'), 'Rematch'),
          h('button', { class: 'btn big ghost', onclick: () => this.actions.toLobby() }, 'Back to lobby'),
        );
      } else actions.append(h('div', { class: 'chip' }, 'Waiting for the host…'));
      actions.append(h('button', { class: 'btn big ghost', onclick: () => this.actions.leave() }, 'Leave'));
    } else if (my !== null) {
      this.continueBtn = h(
        'button',
        {
          class: 'btn big',
          onclick: () => {
            sfx.play('click');
            this.actions.continue();
            this.markReady();
          },
        },
        'Next hand',
        icon('next'),
      );
      actions.append(this.continueBtn);
    }
    side.append(actions);
    this.countdownEl = over ? null : h('div', { class: 'countdown' });
    if (this.countdownEl) side.append(this.countdownEl);

    this.handle = modal(h('div', { class: 'round-body' }, head, table, side), { dismissable: false, className: 'round' });
    if (!over) this.timer = setInterval(() => this.refreshReady(), 250);
  }

  private markReady() {
    if (!this.continueBtn || this.continueBtn.disabled) return;
    this.continueBtn.disabled = true;
    this.continueBtn.replaceChildren(icon('check'), 'Ready');
  }

  /** Rows are revealed one after the other. */
  private rows() {
    let delay = 0;
    return (cat: string, sub: Child, cells: HTMLElement[]) => {
      const tr = h('tr', null, h('td', null, h('div', { class: 'cat' }, cat, h('small', null, sub))), ...cells);
      for (const td of Array.from(tr.children) as HTMLElement[]) td.style.animationDelay = `${delay}ms`;
      delay += 140;
      return tr;
    };
  }

  private table(room: RoomView, rows: HTMLElement[]): HTMLElement {
    return h(
      'table',
      { class: 'results' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null, ''),
          h('th', { class: 'a' }, sideLabel(room, 0)),
          h('th', { class: 'b' }, sideLabel(room, 1)),
        ),
      ),
      h('tbody', null, ...rows),
    );
  }

  private chkobbaBody(room: RoomView, r: RoundResult): HTMLElement[] {
    const cell = (points: number, ...content: Child[]) =>
      h('td', { class: points ? 'win' : '' }, h('span', { class: 'cell' }, ...content, points ? h('span', { class: 'point' }, `+${points}`) : null));
    const winCell = (t: Team | null, team: Team, content: Child[]) => cell(t === team ? 1 : 0, ...content);
    const row = this.rows();
    const s = r.stats;
    const haya = (t: Team) => (s[t].haya ? [miniCard('7D', 26)] : ['—']);
    return [
      this.table(room, [
        row('Karta', 'most cards', [winCell(r.karta, 0, [String(s[0].cards)]), winCell(r.karta, 1, [String(s[1].cards)])]),
        row('Dinari', ['most diamonds ', suitIcon('D')], [winCell(r.dinari, 0, [String(s[0].diamonds)]), winCell(r.dinari, 1, [String(s[1].diamonds)])]),
        row('Bermila', 'most 7s (then 6s)', [
          winCell(r.bermila, 0, [`${s[0].sevens}×7 · ${s[0].sixes}×6`]),
          winCell(r.bermila, 1, [`${s[1].sevens}×7 · ${s[1].sixes}×6`]),
        ]),
        row("Sab'a el Haya", 'the 7 of diamonds', [winCell(r.haya, 0, haya(0)), winCell(r.haya, 1, haya(1))]),
        row('Chkobba', 'table sweeps', [
          cell(s[0].chkobbas, String(s[0].chkobbas)),
          cell(s[1].chkobbas, String(s[1].chkobbas)),
        ]),
      ]),
    ];
  }

  private beloteBody(room: RoomView, r: BeloteRoundResult): HTMLElement[] {
    const row = this.rows();
    const takers = teamOf(r.contract.seat);
    const defence: Team = takers === 0 ? 1 : 0;
    const winners = r.outcome === 'made' ? takers : defence;
    const kabbout = r.contract.value === 'kabbout';
    const cell = (text: string, win = false) => h('td', { class: win ? 'win' : '' }, h('span', { class: 'cell' }, text));
    const cards = (t: Team) => {
      const tricks = `${r.tricks[t]} trick${r.tricks[t] === 1 ? '' : 's'}`;
      return h('td', { class: r.capot === t ? 'win' : '' }, h('span', { class: 'cell stack' }, String(r.cardPoints[t]), h('small', { class: 'cell-sub' }, r.capot === t ? 'capot!' : tricks)));
    };
    const played = r.tricks[0] + r.tricks[1];
    const rows = [
      row('Cards', r.early ? `thrown in after ${played} trick${played === 1 ? '' : 's'}` : 'trick points · 10 for the last', [cards(0), cards(1)]),
      row('Rounded', 'to the nearest ten', [cell(String(r.rounded[0])), cell(String(r.rounded[1]))]),
      row('Belote', 'king & queen of trumps', [cell(r.belote === 0 ? '20' : '—', r.belote === 0), cell(r.belote === 1 ? '20' : '—', r.belote === 1)]),
      row('Made', kabbout ? 'Kabbout: every trick' : `${r.contract.value} needed, and more than the others`, [
        cell(String(r.made[0]), winners === 0),
        cell(String(r.made[1]), winners === 1),
      ]),
    ];

    const verdict = h('div');
    let sign: IconName = r.outcome === 'made' ? 'check' : 'alert';
    const taker = seatName(room, r.contract.seat);
    const label = [...contractText(r.contract), r.coinche > 1 ? ` ×${r.coinche}` : ''];
    const defenders = sideLabel(room, defence);
    const scores = (t: Team) => `${sideLabel(room, t)} +${r.points[t]}`;
    const value = r.contract.value;
    if (value === 'kabbout') {
      if (r.outcome === 'made') sign = 'trophy';
      verdict.append(r.outcome === 'made' ? `Kabbout! ${taker} took every trick: ${scores(takers)}.` : `Kabbout lost — ${defenders} won a trick: ${scores(defence)}.`);
    } else if (r.outcome === 'failed') {
      const why = r.early ? 'and could no longer make it' : r.made[takers] >= value ? `but not more than ${r.made[defence]}` : `but made ${r.made[takers]}`;
      verdict.append(`Chute! ${taker} bid `, ...label, ` ${why}: ${scores(defence)}.`);
      verdict.append(h('div', { class: 'muted' }, `A failed contract gives the other team 160${r.coinche > 1 ? ` × ${r.coinche}` : ''}${r.belote !== null ? ', and the belote' : ''}.`));
    } else if (r.capot === takers && r.coinche === 1) {
      sign = 'trophy';
      verdict.append(`Capot! ${taker} bid `, ...label, ` and took every trick: ${scores(takers)}.`);
    } else if (r.coinche > 1) {
      verdict.append(`${taker} made `, ...label, `, ${r.made[takers]} to ${r.made[defence]}: ${scores(takers)}.`);
      verdict.append(h('div', { class: 'muted' }, `A contract made after a contre scores ${r.capot === takers ? 250 : 160} × ${r.coinche}${r.belote !== null ? ', and the belote' : ''}.`));
    } else {
      verdict.append(`${taker} made `, ...label, `: ${r.made[takers]} to ${r.made[defence]}.`);
      verdict.append(h('div', { class: 'muted' }, 'Each team scores what it made.'));
    }
    return [this.table(room, rows), h('div', { class: `verdict ${r.outcome}` }, icon(sign), verdict)];
  }

  private refreshReady() {
    const room = this.room;
    if (!room?.game || !this.countdownEl) return;
    const g = room.game;
    const waiting = room.seats
      .filter((p) => p && !p.bot && p.connected && !p.autopilot && !g.ready.includes(p.id))
      .map((p) => (p!.id === room.you.id ? 'you' : p!.name));
    let txt = '';
    if (g.nextRoundAt) {
      const left = Math.max(0, Math.ceil((g.nextRoundAt + this.clockOffset - Date.now()) / 1000));
      txt = `Next hand in ${left}s`;
    }
    if (waiting.length) txt += `${txt ? ' · ' : ''}waiting for ${waiting.join(', ')}`;
    this.countdownEl.textContent = txt;
    if (room.game.ready.includes(room.you.id)) this.markReady();
  }
}
