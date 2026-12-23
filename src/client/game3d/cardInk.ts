/** What the card drawings share: the inks, path helpers and the four suits. */
import type { Suit } from '../../shared/cards';

export type Ctx = CanvasRenderingContext2D;
export type Paint = string | CanvasGradient;
export type Stops = ReadonlyArray<readonly [number, string]>;

// ------------------------------------------------------------------ inks ---
export const RED = '#CE1C33';
export const BLACK = '#1C2244';
export const IVORY = '#FFFBF0';
export const BLUE = '#1C57A6';
export const BLUE_HI = '#3F86D6';
export const BLUE_LO = '#113E7E';
export const GOLD = '#DDA53C';
export const GOLD_HI = '#FBE3A2';
export const GOLD_LO = '#A86F1C';
export const GOLD_INK = '#5E3707';

function hexRgb(c: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mix(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  if (!x || !y) return a;
  const [r, g, bl] = x.map((v, i) => Math.round(v + (y[i]! - v) * t)) as [number, number, number];
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

export const lighten = (c: string, t: number): string => mix(c, '#ffffff', t);
export const darken = (c: string, t: number): string => mix(c, '#000000', t);

export function rgba(c: string, a: number): string {
  const x = hexRgb(c);
  return x ? `rgba(${x[0]},${x[1]},${x[2]},${a})` : c;
}

function stops(g: CanvasGradient, list: Stops): CanvasGradient {
  for (const [o, c] of list) g.addColorStop(o, c);
  return g;
}

export function linear(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, list: Stops): CanvasGradient {
  return stops(ctx.createLinearGradient(x0, y0, x1, y1), list);
}

export function radial(ctx: Ctx, x: number, y: number, r0: number, r1: number, list: Stops): CanvasGradient {
  return stops(ctx.createRadialGradient(x, y, r0, x, y, r1), list);
}

/** Gold leaf: the light runs across it in bands. */
export function foil(ctx: Ctx, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  return linear(ctx, x0, y0, x1, y1, [
    [0, '#B9822E'],
    [0.2, '#EFCB7C'],
    [0.42, '#C28B35'],
    [0.62, '#F4D892'],
    [0.82, '#BC8530'],
    [1, '#E3B75F'],
  ]);
}

// ---------------------------------------------------------- path helpers ---
export function roundRectPath(ctx: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

/** Adds a closed ellipse sub-path (no connecting line to the previous sub-path). */
export function ellipsePath(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void {
  const ax = Math.max(0.01, rx);
  const ay = Math.max(0.01, ry);
  ctx.moveTo(x + ax * Math.cos(rot), y + ax * Math.sin(rot));
  ctx.ellipse(x, y, ax, ay, rot, 0, Math.PI * 2);
  ctx.closePath();
}

export function circlePath(ctx: Ctx, x: number, y: number, r: number): void {
  ellipsePath(ctx, x, y, r, r);
}

/** Adds a star's outline with points at rot + k·360°/points, their valleys at `inner` of the radius. */
export function starPath(ctx: Ctx, x: number, y: number, r: number, points: number, inner: number, rot = -Math.PI / 2): void {
  for (let k = 0; k < points * 2; k++) {
    const a = rot + (k * Math.PI) / points;
    const d = k % 2 ? r * inner : r;
    if (k) ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    else ctx.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** Outline of the 8-pointed khatem star (union of two squares); points at rot + k·45°. */
export function khatemPath(ctx: Ctx, cx: number, cy: number, R: number, rot = 0): void {
  starPath(ctx, cx, cy, R, 8, Math.cos(Math.PI / 4) / Math.cos(Math.PI / 8), rot);
}

/** The two interlaced squares of a khatem as separate sub-paths. */
export function khatemSquaresPath(ctx: Ctx, cx: number, cy: number, R: number, rot = 0): void {
  for (let s = 0; s < 2; s++) {
    for (let k = 0; k < 4; k++) {
      const a = rot + (s * Math.PI) / 4 + (k * Math.PI) / 2;
      const x = cx + Math.cos(a) * R;
      const y = cy + Math.sin(a) * R;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }
}

/** Adds the outline of an eight-petalled jasmine flower. */
export function jasminePath(ctx: Ctx, cx: number, cy: number, r: number, rot = Math.PI / 8): void {
  for (let i = 0; i < 8; i++) {
    const a = rot + (i * Math.PI) / 4;
    ellipsePath(ctx, cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56, r * 0.46, r * 0.2, a);
  }
}

// ------------------------------------------------------------------ suits ---
export function suitColor(suit: Suit): string {
  return suit === 'H' || suit === 'D' ? RED : BLACK;
}

/** Builds the suit's outline centred on (cx, cy), as one closed line; s is the symbol's height. */
function suitPath(ctx: Ctx, suit: Suit, cx: number, cy: number, s: number): void {
  const X = (v: number): number => cx + v * s;
  const Y = (v: number): number => cy + v * s;
  const C = (a: number, b: number, c: number, d: number, e: number, f: number): void =>
    ctx.bezierCurveTo(X(a), Y(b), X(c), Y(d), X(e), Y(f));
  ctx.beginPath();
  switch (suit) {
    case 'H':
      ctx.moveTo(X(0), Y(-0.29));
      C(-0.06, -0.44, -0.18, -0.5, -0.29, -0.5);
      C(-0.45, -0.5, -0.545, -0.37, -0.545, -0.2);
      C(-0.545, 0.04, -0.33, 0.22, 0, 0.5);
      C(0.33, 0.22, 0.545, 0.04, 0.545, -0.2);
      C(0.545, -0.37, 0.45, -0.5, 0.29, -0.5);
      C(0.18, -0.5, 0.06, -0.44, 0, -0.29);
      break;
    case 'D':
      ctx.moveTo(X(0), Y(-0.52));
      ctx.quadraticCurveTo(X(0.17), Y(-0.2), X(0.42), Y(0));
      ctx.quadraticCurveTo(X(0.17), Y(0.2), X(0), Y(0.52));
      ctx.quadraticCurveTo(X(-0.17), Y(0.2), X(-0.42), Y(0));
      ctx.quadraticCurveTo(X(-0.17), Y(-0.2), X(0), Y(-0.52));
      break;
    case 'C':
      // Three lobes, each drawn from where it meets its neighbour, and the stem between them.
      ctx.arc(X(0.255), Y(0.06), 0.225 * s, -1.82, 2.472);
      C(0.088, 0.33, 0.14, 0.44, 0.23, 0.5);
      ctx.lineTo(X(-0.23), Y(0.5));
      C(-0.14, 0.44, -0.088, 0.33, -0.077, 0.2);
      ctx.arc(X(-0.255), Y(0.06), 0.225 * s, 0.67, 4.961);
      ctx.arc(X(0), Y(-0.262), 0.225 * s, 2.662, 6.763);
      break;
    case 'S':
      ctx.moveTo(X(0), Y(-0.5));
      C(0.12, -0.33, 0.5, -0.15, 0.5, 0.08);
      C(0.5, 0.26, 0.38, 0.35, 0.25, 0.35);
      C(0.14, 0.35, 0.065, 0.3, 0.035, 0.22);
      C(0.05, 0.36, 0.11, 0.45, 0.23, 0.5);
      ctx.lineTo(X(-0.23), Y(0.5));
      C(-0.11, 0.45, -0.05, 0.36, -0.035, 0.22);
      C(-0.065, 0.3, -0.14, 0.35, -0.25, 0.35);
      C(-0.38, 0.35, -0.5, 0.26, -0.5, 0.08);
      C(-0.5, -0.15, -0.12, -0.33, 0, -0.5);
      break;
  }
  ctx.closePath();
}

/**
 * Draws a suit symbol centred on (cx, cy), `size` pixels high: solid ink with a fine line let into it
 * along its edge (left out where it would only blur). `rim` adds a gold edge of that share of the size.
 */
export function drawSuit(ctx: Ctx, suit: Suit, cx: number, cy: number, size: number, opts: { rim?: number } = {}): void {
  if (!(size > 0)) return;
  const base = suitColor(suit);
  const ink = linear(ctx, cx, cy - size * 0.5, cx, cy + size * 0.5, [
    [0, lighten(base, 0.17)],
    [0.5, base],
    [1, darken(base, 0.16)],
  ]);
  ctx.save();
  ctx.lineJoin = 'round';
  suitPath(ctx, suit, cx, cy, size);
  if (opts.rim) {
    ctx.lineWidth = size * opts.rim * 2;
    ctx.strokeStyle = foil(ctx, cx - size * 0.5, cy - size * 0.5, cx + size * 0.5, cy + size * 0.5);
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.fill();
  if (size > 26) {
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = size * 0.2;
    ctx.stroke();
    ctx.strokeStyle = ink;
    ctx.lineWidth = size * 0.152;
    ctx.stroke();
  }
  ctx.restore();
}
