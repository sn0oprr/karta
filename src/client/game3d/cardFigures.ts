/**
 * The figures of the deck: the King, the Queen and the Jack, each in the blue doorway of a house above
 * the bay, dressed in their suit's colour.
 */
import type { Suit } from '../../shared/cards';
import {
  BLUE,
  BLUE_HI,
  BLUE_LO,
  type Ctx,
  GOLD,
  GOLD_HI,
  GOLD_LO,
  IVORY,
  type Paint,
  RED,
  type Stops,
  circlePath,
  drawSuit,
  ellipsePath,
  foil,
  jasminePath,
  khatemPath,
  linear,
  radial,
  rgba,
} from './cardInk';

// ------------------------------------------------------------------ inks ---
/** Contours: a warm dark plum, softer than black. */
const LINE = '#432338';
const SKIN = '#F2BC92';
const SKIN_HI = '#FFE0C2';
const SKIN_LO = '#D98F62';
const EYE = '#2B1722';
const HAIR = '#2E1A28';
const HAIR_HI = '#6B3F58';
const MOUTH = '#7E2333';

interface Cloth {
  main: string;
  dark: string;
  light: string;
}

const CLOTH: Readonly<Record<Suit, Cloth>> = {
  H: { main: '#CB2F50', dark: '#861634', light: '#EE6C85' },
  D: { main: '#E4811C', dark: '#A84E08', light: '#FFB457' },
  C: { main: '#1F9160', dark: '#0C5637', light: '#5CC491' },
  S: { main: '#4C43B6', dark: '#282070', light: '#877EE4' },
};

/** Draws in "head units": the origin is the head's centre, 1 its half width. */
class Pen {
  constructor(
    readonly ctx: Ctx,
    readonly ox: number,
    readonly oy: number,
    readonly u: number,
    readonly lw: number,
  ) {}
  x(v: number): number {
    return this.ox + v * this.u;
  }
  y(v: number): number {
    return this.oy + v * this.u;
  }
  begin(): this {
    this.ctx.beginPath();
    return this;
  }
  M(x: number, y: number): this {
    this.ctx.moveTo(this.x(x), this.y(y));
    return this;
  }
  L(x: number, y: number): this {
    this.ctx.lineTo(this.x(x), this.y(y));
    return this;
  }
  Q(cx: number, cy: number, x: number, y: number): this {
    this.ctx.quadraticCurveTo(this.x(cx), this.y(cy), this.x(x), this.y(y));
    return this;
  }
  C(ax: number, ay: number, bx: number, by: number, x: number, y: number): this {
    this.ctx.bezierCurveTo(this.x(ax), this.y(ay), this.x(bx), this.y(by), this.x(x), this.y(y));
    return this;
  }
  Z(): this {
    this.ctx.closePath();
    return this;
  }
  E(x: number, y: number, rx: number, ry: number, rot = 0): this {
    ellipsePath(this.ctx, this.x(x), this.y(y), rx * this.u, ry * this.u, rot);
    return this;
  }
  O(x: number, y: number, r: number): this {
    circlePath(this.ctx, this.x(x), this.y(y), r * this.u);
    return this;
  }
  fill(style: Paint): this {
    this.ctx.fillStyle = style;
    this.ctx.fill();
    return this;
  }
  stroke(k = 1, style: Paint = LINE): this {
    this.ctx.lineWidth = Math.max(0.4, k * this.lw);
    this.ctx.strokeStyle = style;
    this.ctx.stroke();
    return this;
  }
  /** A stroke whose width is given in head units: folds, sheen, locks of hair. */
  brush(width: number, style: Paint): this {
    this.ctx.lineWidth = width * this.u;
    this.ctx.strokeStyle = style;
    this.ctx.stroke();
    return this;
  }
  paint(style: Paint, k = 1): this {
    return this.fill(style).stroke(k);
  }
  /** Outline only outside the shape: right for unions of overlapping sub-paths. */
  sticker(style: Paint, k = 1): this {
    return this.stroke(2 * k).fill(style);
  }
  /** An outlined band along the current path (width in head units). */
  band(width: number, style: Paint, k = 1): this {
    return this.brush(width + (2 * k * this.lw) / this.u, LINE).brush(width, style);
  }
  /** Paints only inside the current path. */
  inside(draw: () => void): this {
    this.ctx.save();
    this.ctx.clip();
    draw();
    this.ctx.restore();
    return this;
  }
  lin(x0: number, y0: number, x1: number, y1: number, stops: Stops): CanvasGradient {
    return linear(this.ctx, this.x(x0), this.y(y0), this.x(x1), this.y(y1), stops);
  }
  rad(x: number, y: number, r: number, stops: Stops): CanvasGradient {
    return radial(this.ctx, this.x(x), this.y(y), 0, r * this.u, stops);
  }
  /** A soft spot of colour. */
  spot(x: number, y: number, rx: number, ry: number, color: string, a: number): this {
    const { ctx } = this;
    ctx.save();
    ctx.translate(this.x(x), this.y(y));
    ctx.scale(1, ry / rx);
    ctx.fillStyle = radial(ctx, 0, 0, 0, rx * this.u, [[0, rgba(color, a)], [0.5, rgba(color, a * 0.6)], [1, rgba(color, 0)]]);
    ctx.fillRect(-rx * this.u, -rx * this.u, 2 * rx * this.u, 2 * rx * this.u);
    ctx.restore();
    return this;
  }
  gold(x0: number, y0: number, x1: number, y1: number): CanvasGradient {
    return this.lin(x0, y0, x1, y1, [[0, GOLD_HI], [0.45, GOLD], [1, GOLD_LO]]);
  }
}

// --------------------------------------------------------------- doorway ---
interface Door {
  cx: number;
  /** Inner apex, inner bottom, inner half width of the jambs. */
  top: number;
  bottom: number;
  halfW: number;
  /** The horseshoe: inner radius and centre. */
  r: number;
  arcCy: number;
  /** Width of the frame around the opening. */
  frame: number;
}

function doorway(w: number, h: number): Door {
  const frame = 0.04 * w;
  const halfW = 0.274 * w - frame;
  const r = halfW * 1.07;
  const top = 0.045 * h + frame;
  return { cx: w / 2, top, bottom: 0.955 * h - frame, halfW, r, arcCy: top + r, frame };
}

/** Horseshoe arch: a circle of radius r on jambs of half width halfW. */
function archPath(ctx: Ctx, d: Door, grow = 0): void {
  const r = d.r + grow;
  const halfW = d.halfW + grow;
  const bottom = d.bottom + grow;
  const dy = Math.sqrt(Math.max(0, r * r - halfW * halfW));
  ctx.beginPath();
  ctx.moveTo(d.cx - halfW, bottom);
  ctx.lineTo(d.cx - halfW, d.arcCy + dy);
  ctx.arc(d.cx, d.arcCy, r, Math.atan2(dy, -halfW), Math.atan2(dy, halfW) + Math.PI * 2);
  ctx.lineTo(d.cx + halfW, bottom);
  ctx.closePath();
}

/** Through the doorway: the bay in the evening, white houses, the sun behind the figure's head. */
function drawView(p: Pen, d: Door): void {
  const { ctx } = p;
  const sea = 1.12;
  ctx.fillStyle = linear(ctx, 0, d.top, 0, p.y(sea), [
    [0, '#4C97CF'],
    [0.42, '#A4D3E4'],
    [0.78, '#FBE6BF'],
    [1, '#F8C98F'],
  ]);
  ctx.fillRect(d.cx - d.r, d.top, d.r * 2, d.bottom - d.top);
  // The sun: a pale disc with long soft rays.
  p.spot(0, -0.1, 2.7, 2.7, '#FFF7DC', 0.95);
  p.begin();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + 0.08;
    p.M(Math.cos(a) * 1.2, -0.1 + Math.sin(a) * 1.2)
      .L(Math.cos(a - 0.05) * 4, -0.1 + Math.sin(a - 0.05) * 4)
      .L(Math.cos(a + 0.05) * 4, -0.1 + Math.sin(a + 0.05) * 4)
      .Z();
  }
  p.fill('rgba(255, 252, 236, 0.34)');
  ctx.fillStyle = linear(ctx, 0, p.y(sea), 0, p.y(sea + 1.4), [[0, '#4FA6CC'], [0.25, '#2B7FB8'], [1, '#17568F']]);
  ctx.fillRect(d.cx - d.r, p.y(sea), d.r * 2, 3 * p.u);
  // Houses on both sides, a dome on one and a minaret on the other.
  const wall = p.lin(-1.6, 0, -0.9, 0, [[0, '#FFFFFF'], [1, '#D9E4F2']]);
  p.begin().M(-1.34, 0.62).C(-1.34, 0.3, -0.92, 0.3, -0.92, 0.62).Z().fill(p.lin(-1.34, 0, -0.92, 0, [[0, BLUE_HI], [1, BLUE_LO]]));
  p.begin().M(-1.7, 0.6).L(-0.84, 0.6).L(-0.84, 2.4).L(-1.7, 2.4).Z().fill(wall);
  p.begin().M(-1.2, 1.3).L(-1.2, 1.02).Q(-1.1, 0.86, -1.0, 1.02).L(-1.0, 1.3).Z().fill(BLUE);
  const tower = p.lin(0.98, 0, 1.4, 0, [[0, '#FFFFFF'], [1, '#CFDCEE']]);
  p.begin().M(1.06, -0.1).L(1.21, -0.36).L(1.36, -0.1).Z().fill(BLUE);
  p.begin().M(1.02, -0.1).L(1.4, -0.1).L(1.4, 2.4).L(1.02, 2.4).Z().fill(tower);
  p.begin().M(1.13, 0.34).L(1.13, 0.16).Q(1.21, 0.04, 1.29, 0.16).L(1.29, 0.34).Z().fill(BLUE);
  p.begin().M(0.86, 1.02).L(1.7, 1.02).L(1.7, 2.4).L(0.86, 2.4).Z().fill('#EDF3FB');
}

function drawDoor(ctx: Ctx, d: Door, w: number, h: number): void {
  // The frame: painted wood between two lines of gold.
  archPath(ctx, d, d.frame);
  ctx.fillStyle = linear(ctx, 0, d.top, 0, d.bottom, [[0, BLUE_HI], [0.3, BLUE], [1, BLUE_LO]]);
  ctx.fill();
  const gold = foil(ctx, w * 0.2, 0, w * 0.8, h);
  ctx.lineWidth = w * 0.0085;
  ctx.strokeStyle = gold;
  ctx.stroke();
}

function drawDoorTrim(ctx: Ctx, d: Door, w: number, h: number, suit: Suit): void {
  // The opening's own shade, then its gold line.
  archPath(ctx, d);
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(28, 22, 60, 0.2)';
  ctx.lineWidth = w * 0.036;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(28, 22, 60, 0.26)';
  ctx.lineWidth = w * 0.016;
  ctx.stroke();
  ctx.restore();
  ctx.lineWidth = w * 0.0085;
  ctx.strokeStyle = foil(ctx, w * 0.8, 0, w * 0.2, h);
  ctx.stroke();

  // Studs along the frame.
  const rc = d.r + d.frame / 2;
  const hc = d.halfW + d.frame / 2;
  const dy = Math.sqrt(Math.max(0, rc * rc - hc * hc));
  const a0 = Math.atan2(dy, -hc);
  const a1 = Math.atan2(dy, hc) + Math.PI * 2;
  const stud = w * 0.0092;
  ctx.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = a0 + ((a1 - a0) * i) / 14;
    if (Math.abs(a - Math.PI * 1.5) < 0.24) continue; // the keystone sits there
    circlePath(ctx, d.cx + Math.cos(a) * rc, d.arcCy + Math.sin(a) * rc, stud);
  }
  const from = d.arcCy + dy;
  const to = d.bottom + d.frame / 2;
  const n = Math.max(2, Math.round((to - from) / (w * 0.088)));
  for (let i = 1; i <= n; i++) {
    const y = from + ((to - from) * i) / n;
    circlePath(ctx, d.cx - hc, y, stud);
    circlePath(ctx, d.cx + hc, y, stud);
  }
  for (let i = 1; i < 5; i++) circlePath(ctx, d.cx - hc + (2 * hc * i) / 5, to, stud);
  ctx.fillStyle = '#F6E3B4';
  ctx.fill();

  // The keystone carries the suit.
  const kr = w * 0.056;
  const ky = d.top - d.frame / 2 + w * 0.004;
  ctx.beginPath();
  circlePath(ctx, d.cx, ky, kr);
  ctx.fillStyle = IVORY;
  ctx.fill();
  ctx.lineWidth = w * 0.011;
  ctx.strokeStyle = foil(ctx, d.cx - kr, ky - kr, d.cx + kr, ky + kr);
  ctx.stroke();
  drawSuit(ctx, suit, d.cx, ky, kr * 1.2);
}

/** Draws a figure card's picture (all but the stock and the corners). */
export function drawFigure(ctx: Ctx, rank: 'J' | 'Q' | 'K', suit: Suit, w: number, h: number): void {
  const d = doorway(w, h);
  drawDoor(ctx, d, w, h);
  const p = new Pen(ctx, d.cx, h * 0.396, w * 0.176, w * 0.0062);
  ctx.save();
  archPath(ctx, d);
  ctx.clip();
  drawView(p, d);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const cloth = CLOTH[suit];
  if (rank === 'K') drawKing(p, cloth, suit);
  else if (rank === 'Q') drawQueen(p, cloth, suit);
  else drawJack(p, cloth, suit);
  ctx.restore();
  drawDoorTrim(ctx, d, w, h, suit);
}

// ------------------------------------------------------------ shared parts ---
function drawNeck(p: Pen, half: number): void {
  p.begin().M(-half, 0.5).L(half, 0.5).L(half + 0.06, 1.7).L(-half - 0.06, 1.7).Z();
  p.paint(p.lin(0, 0.7, 0, 1.5, [[0, '#C0744C'], [0.45, SKIN_LO], [1, SKIN]]), 0.8);
}

/** Torso silhouette, deliberately wider than the doorway so the jambs crop it. */
function torsoPath(p: Pen, sh: number, top: number): Pen {
  return p
    .begin()
    .M(-sh - 0.6, 5.6)
    .L(-sh - 0.3, top + 1.0)
    .C(-sh - 0.2, top + 0.3, -sh + 0.35, top - 0.02, -0.5, top - 0.06)
    .L(0.5, top - 0.06)
    .C(sh - 0.35, top - 0.02, sh + 0.2, top + 0.3, sh + 0.3, top + 1.0)
    .L(sh + 0.6, 5.6)
    .Z();
}

/** A garment: lit from the upper left, with folds falling from the shoulders. */
function drawGarment(p: Pen, sh: number, top: number, cl: Cloth): void {
  torsoPath(p, sh, top);
  p.paint(p.lin(-1.4, 1.1, 1.3, 4.6, [[0, cl.light], [0.3, cl.main], [0.7, cl.main], [1, cl.dark]]));
  torsoPath(p, sh, top).inside(() => {
    for (const [x0, y0, x1, width, a] of [
      [-1.16, 1.7, -0.98, 0.17, 0.5],
      [-0.66, 2.5, -0.54, 0.11, 0.4],
      [0.72, 2.4, 0.6, 0.12, 0.45],
      [1.2, 1.66, 1.02, 0.19, 0.55],
    ] as const) {
      const lit = width * 0.6;
      p.begin().M(x0, y0).Q(x0 + width * 0.5, 3, x1 + width, 5).L(x1 - width, 5).Q(x0 - width * 0.4, 3, x0, y0).Z().fill(rgba(cl.dark, a));
      p.begin().M(x0 - 0.02, y0 + 0.1).Q(x0 - width * 0.5, 3, x1 - width, 5).L(x1 - width - lit, 5).Q(x0 - width * 0.4 - lit, 3, x0 - 0.02, y0 + 0.1).Z().fill(rgba(cl.light, a * 0.6));
    }
    // The chin's shade on the chest.
    p.spot(0.1, 1.05, 1.25, 0.72, '#2A1030', 0.42);
  });
}

function drawEars(p: Pen, y: number): void {
  for (const s of [-1, 1]) {
    p.begin().E(s * 0.96, y, 0.2, 0.25).paint(p.lin(s * 0.8, 0, s * 1.16, 0, [[0, SKIN_LO], [1, SKIN]]), 0.9);
    p.begin().E(s * 0.99, y + 0.02, 0.085, 0.13).fill('#CC7F58');
  }
}

/** The head, shaded under whatever covers its top. */
function drawHead(p: Pen, rx: number, ry: number, shadeTo = -0.42): void {
  p.begin().E(0, 0, rx, ry);
  p.paint(p.rad(-0.26, -0.18, 1.32, [[0, SKIN_HI], [0.45, SKIN], [0.82, '#E9A97C'], [1, SKIN_LO]]));
  p.begin().E(0, 0, rx, ry).inside(() => {
    p.begin().E(0, shadeTo - 0.72, 1.35, 0.92).fill('rgba(140, 58, 46, 0.24)');
    p.spot(0.85, 0.35, 0.6, 0.9, '#C2643F', 0.3);
  });
}

function drawEye(p: Pen, x: number, y: number, r = 0.108): void {
  p.begin().E(x, y, r * 0.88, r * 1.12).fill(EYE);
  p.begin().O(x + r * 0.3, y - r * 0.45, r * 0.34).fill('#FFFFFF');
  p.begin().O(x - r * 0.28, y + r * 0.42, r * 0.16).fill('rgba(255,255,255,0.6)');
}

function drawCheeks(p: Pen, y: number, dx: number): void {
  for (const s of [-1, 1]) p.spot(s * dx, y, 0.3, 0.22, '#EF5B5E', 0.55);
}

/** The chechia: a red felt cap with its black silk tassel. */
function drawChechia(p: Pen, opts: { tilt: number; emblem: boolean; tall: number }): void {
  const { ctx } = p;
  const { tall } = opts;
  ctx.save();
  ctx.translate(p.x(0), p.y(-0.62));
  ctx.rotate(opts.tilt);
  ctx.translate(-p.x(0), -p.y(-0.62));
  const yb = -0.58; // the brim at the sides; it dips towards the viewer in front
  const yt = yb - 0.78 * tall;
  const cap = () =>
    p
      .begin()
      .M(-1.0, yb)
      .C(-1.05, yb - 0.34 * tall, -0.99, yt + 0.2, -0.72, yt + 0.04)
      .C(-0.4, yt - 0.08, 0.4, yt - 0.08, 0.72, yt + 0.04)
      .C(0.99, yt + 0.2, 1.05, yb - 0.34 * tall, 1.0, yb)
      .C(0.56, yb + 0.22, -0.56, yb + 0.22, -1.0, yb)
      .Z();
  cap().paint(p.lin(-1, yt, 1, yb, [[0, '#F2574A'], [0.4, '#D22A2C'], [0.75, '#AE1A22'], [1, '#8A1019']]));
  cap().inside(() => {
    p.begin().E(-0.04, yt + 0.06, 0.6, 0.1).fill('rgba(255, 160, 138, 0.34)');
    p.begin().M(-0.72, yb - 0.02).C(-0.8, yb - 0.3, -0.74, yt + 0.34, -0.58, yt + 0.2).brush(0.13, 'rgba(255, 214, 200, 0.4)');
    p.begin().M(-1.02, yb + 0.02).C(-0.56, yb + 0.2, 0.56, yb + 0.2, 1.02, yb + 0.02).brush(0.09, 'rgba(92, 8, 16, 0.45)');
  });
  if (opts.emblem) {
    const ex = p.x(0);
    const ey = p.y((yb + yt) / 2 + 0.05);
    const R = 0.21 * p.u;
    ctx.beginPath();
    khatemPath(ctx, ex, ey, R, -Math.PI / 2);
    p.paint(p.gold(-0.2, -1.1, 0.2, -0.7), 0.7);
    p.begin();
    circlePath(ctx, ex, ey, R * 0.36);
    p.fill(IVORY);
  }
  // The tassel, from the crown down one side.
  p.begin().M(0.05, yt - 0.02).Q(0.5, yt - 0.18, 0.78, yt + 0.06).band(0.07, '#2C2838', 0.6);
  p.begin()
    .M(0.74, yt)
    .C(0.98, yt + 0.08, 1.12, yt + 0.42, 1.14, yt + 0.82)
    .C(1.07, yt + 0.9, 0.96, yt + 0.9, 0.88, yt + 0.84)
    .C(0.9, yt + 0.52, 0.84, yt + 0.26, 0.66, yt + 0.08)
    .Z();
  p.paint(p.lin(0.74, 0, 1.14, 0, [[0, '#5C5674'], [0.5, '#2C2838'], [1, '#1B1826']]), 0.7);
  p.begin().M(0.95, yt + 0.24).Q(1.03, yt + 0.52, 1.03, yt + 0.78).M(0.86, yt + 0.26).Q(0.93, yt + 0.52, 0.94, yt + 0.76);
  p.stroke(0.7, 'rgba(255,255,255,0.26)');
  p.begin().E(0.8, yt + 0.12, 0.1, 0.07, 0.7).paint(p.gold(0.7, yt, 0.9, yt + 0.2), 0.5);
  ctx.restore();
}

// ------------------------------------------------------------------ king ---
function drawKing(p: Pen, cl: Cloth, suit: Suit): void {
  drawNeck(p, 0.36);
  drawGarment(p, 1.75, 1.18, cl);
  // The shirt, and the braid down the front of the jebba.
  p.begin().M(-0.64, 1.06).L(0.64, 1.06).L(0, 2.5).Z().paint(p.lin(0, 1.1, 0, 2.5, [[0, '#D9CDBE'], [0.5, '#FFFDF7'], [1, '#FFFDF7']]), 0.8);
  for (const s of [-1, 1]) {
    p.begin().M(s * 0.6, 1.04).L(s * 1.04, 1.1).L(s * 0.21, 2.94).L(0, 2.52).Z().paint(p.gold(-0.6, 1, 0.8, 3), 0.9);
    // Embroidery: a zigzag between two threads.
    p.begin().M(s * 0.92, 1.14).L(s * 0.17, 2.76).M(s * 0.7, 1.12).L(s * 0.05, 2.56).stroke(0.6, GOLD_LO);
    p.begin().M(s * 0.8, 1.14);
    for (let i = 1; i <= 9; i++) {
      const t = i / 9;
      const wide = i % 2 ? 0.075 : -0.075;
      p.L(s * (0.81 - 0.7 * t + wide), 1.14 + 1.5 * t + wide * 0.4);
    }
    p.stroke(0.8, '#8C5510');
  }
  p.begin().M(-0.16, 2.74).L(0.16, 2.74).L(0.22, 5.6).L(-0.22, 5.6).Z().paint(p.gold(-0.2, 2.7, 0.2, 4.8), 0.9);
  for (const y of [3.12, 3.56, 4.0, 4.44]) {
    p.begin().M(-0.34, y).L(0.34, y).brush(0.05, GOLD_LO);
    p.begin().O(0, y, 0.09).paint(p.rad(-0.03, y - 0.03, 0.13, [[0, '#FFF6D6'], [1, GOLD]]), 0.6);
  }
  // The order of merit: a red and white ribbon, the suit on the medal.
  const mx = 0.96;
  const my = 2.46;
  p.begin().M(mx - 0.17, 1.86).L(mx + 0.17, 1.86).L(mx + 0.17, 2.22).L(mx, 2.12).L(mx - 0.17, 2.22).Z();
  p.paint(p.lin(mx - 0.17, 0, mx + 0.17, 0, [[0, '#FFFFFF'], [0.33, '#FFFFFF'], [0.34, RED], [0.66, RED], [0.67, '#FFFFFF']]), 0.7);
  p.begin();
  khatemPath(p.ctx, p.x(mx), p.y(my), 0.37 * p.u);
  p.paint(p.gold(mx - 0.3, my - 0.3, mx + 0.3, my + 0.3), 0.8);
  p.begin().O(mx, my, 0.225).paint(IVORY, 0.5);
  drawSuit(p.ctx, suit, p.x(mx), p.y(my), 0.29 * p.u);

  drawEars(p, 0.08);
  drawHead(p, 1.0, 0.97);
  drawCheeks(p, 0.2, 0.58);
  drawEye(p, -0.35, -0.03);
  drawEye(p, 0.35, -0.03);
  for (const s of [-1, 1]) {
    p.begin().M(s * 0.16, -0.24).Q(s * 0.38, -0.43, s * 0.62, -0.25).band(0.13, '#FBFAFF', 0.7);
  }

  // The beard: a cloud from sideburn to sideburn, combed in locks.
  const a0 = Math.PI + 0.55;
  const a1 = -0.55;
  const beard = () => {
    p.begin().M(1.1 * Math.cos(a0), 0.28 + 1.3 * Math.sin(a0));
    for (let i = 1; i <= 8; i++) {
      const a = a0 + ((a1 - a0) * i) / 8;
      const am = a0 + ((a1 - a0) * (i - 0.5)) / 8;
      p.Q(1.243 * Math.cos(am), 0.28 + 1.43 * Math.sin(am), 1.1 * Math.cos(a), 0.28 + 1.3 * Math.sin(a));
    }
    const ex = 1.1 * Math.cos(a1);
    const ey = 0.28 + 1.3 * Math.sin(a1);
    return p.C(ex - 0.08, ey + 0.4, 0.72, 0.42, 0.45, 0.44).C(0.2, 0.47, -0.2, 0.47, -0.45, 0.44).C(-0.72, 0.42, -ex + 0.08, ey + 0.4, -ex, ey).Z();
  };
  beard().paint(p.lin(-0.6, 0.2, 0.6, 1.7, [[0, '#FFFFFF'], [0.5, '#F4F2F8'], [1, '#C3BFD6']]));
  beard().inside(() => {
    for (const s of [-1, 1]) {
      for (const [x, y0, y1, bend] of [
        [0.2, 0.86, 1.5, 0.05],
        [0.48, 0.72, 1.36, 0.1],
        [0.74, 0.56, 1.12, 0.14],
        [0.94, 0.22, 0.8, 0.1],
      ] as const) {
        p.begin().M(s * x, y0).Q(s * (x + bend), (y0 + y1) / 2, s * (x - bend * 0.7), y1).brush(0.045, 'rgba(140, 132, 172, 0.4)');
      }
    }
    p.spot(0, 0.78, 0.6, 0.3, '#8B84A8', 0.35);
  });
  p.begin().M(-0.27, 0.62).Q(0, 0.98, 0.27, 0.62).Q(0, 0.7, -0.27, 0.62).Z().paint(MOUTH, 0.7);
  p.begin().E(0, 0.8, 0.12, 0.055).fill('#EE7B86');
  for (const s of [-1, 1]) {
    p.begin()
      .M(0, 0.36)
      .C(s * 0.2, 0.24, s * 0.5, 0.26, s * 0.68, 0.37)
      .C(s * 0.77, 0.43, s * 0.87, 0.39, s * 0.9, 0.25)
      .C(s * 0.97, 0.5, s * 0.75, 0.66, s * 0.5, 0.63)
      .C(s * 0.3, 0.61, s * 0.12, 0.56, 0, 0.5)
      .Z();
    p.paint(p.lin(0, 0.26, 0, 0.64, [[0, '#FFFFFF'], [0.6, '#F1EFF7'], [1, '#CBC7DB']]), 0.8);
    p.begin().M(s * 0.14, 0.42).Q(s * 0.44, 0.4, s * 0.7, 0.5).brush(0.03, 'rgba(140, 132, 172, 0.45)');
  }
  p.begin().E(0, 0.23, 0.175, 0.145).paint(p.rad(-0.05, 0.17, 0.24, [[0, '#FFD3B4'], [1, '#DF8C68']]), 0.7);
  p.begin().E(-0.06, 0.18, 0.055, 0.032, -0.5).fill('rgba(255,255,255,0.7)');

  drawChechia(p, { tilt: 0, emblem: true, tall: 1.05 });
}

// ----------------------------------------------------------------- queen ---
function drawQueen(p: Pen, cl: Cloth, suit: Suit): void {
  // Her hair: the bun, then the mass behind the face.
  p.begin().O(0, -1.2, 0.48).paint(p.rad(-0.16, -1.38, 0.62, [[0, HAIR_HI], [0.55, HAIR], [1, '#1D0F1A']]), 0.8);
  p.begin().M(-0.34, -1.3).Q(-0.05, -1.52, 0.3, -1.38).M(-0.36, -1.1).Q(0, -1.34, 0.36, -1.18).brush(0.035, 'rgba(214, 150, 178, 0.4)');
  p.begin()
    .M(-0.96, 0.6)
    .C(-1.26, 0.2, -1.24, -0.58, -0.84, -0.94)
    .C(-0.5, -1.22, 0.5, -1.22, 0.84, -0.94)
    .C(1.24, -0.58, 1.26, 0.2, 0.96, 0.6)
    .Q(0, 0.84, -0.96, 0.6)
    .Z();
  p.paint(p.lin(0, -1.1, 0, 0.6, [[0, HAIR_HI], [0.4, HAIR], [1, '#1D0F1A']]), 0.8);

  drawNeck(p, 0.3);
  drawGarment(p, 1.55, 1.24, cl);
  // The neckline, with its band of gold.
  p.begin().M(-0.66, 1.16).C(-0.58, 1.95, 0.58, 1.95, 0.66, 1.16).Z().fill(p.lin(0, 1.05, 0, 1.8, [[0, '#C57A52'], [0.4, SKIN_LO], [1, SKIN]]));
  p.begin().M(-0.7, 1.15).C(-0.62, 2.02, 0.62, 2.02, 0.7, 1.15).band(0.12, p.gold(-0.7, 1.1, 0.7, 2), 0.7);
  // Sequins fall in rows of small stars.
  p.begin();
  for (const [x, y] of [
    [-1.05, 2.0], [1.05, 2.0], [-0.72, 2.45], [0.72, 2.45], [-1.15, 2.9], [1.15, 2.9], [-0.4, 2.88], [0.4, 2.88],
    [-0.82, 3.36], [0.82, 3.36], [0, 3.3], [-0.4, 3.82], [0.4, 3.82], [-1.2, 3.84], [1.2, 3.84], [0, 4.3], [-0.82, 4.3], [0.82, 4.3],
  ] as const) {
    khatemPath(p.ctx, p.x(x), p.y(y), 0.075 * p.u, 0);
  }
  p.fill(GOLD_HI);

  // A necklace of gold beads, and the khlel brooch carrying the suit.
  p.begin();
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    p.O(-0.52 + 1.04 * t, 1.2 + 1.5 * t * (1 - t), 0.062);
  }
  p.paint(p.gold(-0.5, 1.1, 0.5, 1.7), 0.5);
  p.begin().O(0, 1.7, 0.1).paint(GOLD, 0.6);
  p.begin().M(-0.36, 1.8).L(0.36, 1.8).Q(0.32, 2.08, 0, 2.46).Q(-0.32, 2.08, -0.36, 1.8).Z().paint(p.gold(-0.3, 1.8, 0.3, 2.4), 0.8);
  p.begin().M(-0.25, 1.86).L(0.25, 1.86).Q(0.22, 2.06, 0, 2.32).Q(-0.22, 2.06, -0.25, 1.86).Z().fill(IVORY);
  drawSuit(p.ctx, suit, p.x(0), p.y(2.02), 0.24 * p.u);
  p.begin().O(-0.2, 2.44, 0.05).O(0, 2.56, 0.055).O(0.2, 2.44, 0.05).paint(GOLD, 0.45);

  drawHead(p, 0.97, 0.97, -0.5);
  // The front of her hair, parted in the middle.
  const front = () =>
    p
      .begin()
      .M(-1.06, 0.24)
      .C(-1.14, -0.58, -0.62, -1.08, 0, -1.08)
      .C(0.62, -1.08, 1.14, -0.58, 1.06, 0.24)
      .C(0.98, -0.12, 0.78, -0.42, 0.4, -0.56)
      .C(0.2, -0.62, 0.06, -0.6, 0, -0.5)
      .C(-0.06, -0.6, -0.2, -0.62, -0.4, -0.56)
      .C(-0.78, -0.42, -0.98, -0.12, -1.06, 0.24)
      .Z();
  front().paint(p.lin(-0.6, -1.1, 0.7, 0.2, [[0, HAIR_HI], [0.45, HAIR], [1, '#1D0F1A']]), 0.8);
  front().inside(() => {
    for (const s of [-1, 1]) {
      for (const k of [0, 1, 2]) {
        p.begin()
          .M(s * 0.06, -0.72 - k * 0.12)
          .C(s * (0.5 + k * 0.06), -0.8 - k * 0.1, s * (0.9 + k * 0.05), -0.46 - k * 0.14, s * (0.98 + k * 0.05), 0.1)
          .brush(0.026, s < 0 ? 'rgba(226, 166, 192, 0.36)' : 'rgba(226, 166, 192, 0.2)');
      }
    }
  });

  // A tiara with a turquoise.
  p.begin()
    .M(-0.66, -0.7)
    .L(-0.52, -0.94)
    .L(-0.36, -0.84)
    .L(-0.2, -1.14)
    .L(0, -0.94)
    .L(0.2, -1.14)
    .L(0.36, -0.84)
    .L(0.52, -0.94)
    .L(0.66, -0.7)
    .Q(0, -0.92, -0.66, -0.7)
    .Z();
  p.paint(p.gold(-0.4, -1.1, 0.4, -0.7), 0.7);
  p.begin().O(-0.52, -0.95, 0.04).O(-0.2, -1.15, 0.045).O(0.2, -1.15, 0.045).O(0.52, -0.95, 0.04).paint('#FFF6E0', 0.4);
  p.begin().O(0, -0.86, 0.09).paint(p.rad(-0.03, -0.89, 0.13, [[0, '#A8F0E4'], [1, '#1B9A95']]), 0.5);

  drawCheeks(p, 0.24, 0.56);
  for (const s of [-1, 1]) {
    drawEye(p, s * 0.36, -0.02);
    // Kohl: the upper lid, drawn out to a point.
    p.begin().M(s * 0.24, -0.09).Q(s * 0.38, -0.2, s * 0.56, -0.13).stroke(1.25, EYE);
    p.begin().M(s * 0.2, -0.27).Q(s * 0.38, -0.38, s * 0.56, -0.28).stroke(1.5, HAIR);
  }
  p.begin().M(-0.03, 0.2).Q(0.06, 0.27, 0.0, 0.31).stroke(1.1, '#C27550');
  p.begin().M(-0.26, 0.45).C(-0.14, 0.46, -0.06, 0.44, 0, 0.48).C(0.06, 0.44, 0.14, 0.46, 0.26, 0.45).Q(0, 0.86, -0.26, 0.45).Z();
  p.paint(p.lin(0, 0.44, 0, 0.68, [[0, '#C22D49'], [1, '#E4566C']]), 0.5);
  p.begin().M(-0.2, 0.495).Q(0, 0.565, 0.2, 0.495).Q(0, 0.68, -0.2, 0.495).Z().fill('#FFFFFF');
  p.begin().M(-0.31, 0.43).Q(-0.28, 0.45, -0.25, 0.46).M(0.31, 0.43).Q(0.28, 0.45, 0.25, 0.46).stroke(0.9, '#B9583F');

  for (const s of [-1, 1]) {
    p.begin().O(s * 1.0, 0.38, 0.06).paint(GOLD, 0.5);
    p.begin().M(s * 1.0, 0.44).C(s * 1.11, 0.54, s * 1.09, 0.7, s * 1.0, 0.72).C(s * 0.91, 0.7, s * 0.89, 0.54, s * 1.0, 0.44).Z();
    p.paint(p.gold(s - 0.1, 0.44, s + 0.1, 0.72), 0.5);
  }
  // Jasmine behind the ear.
  p.begin().E(-1.13, -0.1, 0.14, 0.06, 0.9).paint('#4C9A56', 0.5);
  p.begin();
  jasminePath(p.ctx, p.x(-0.98), p.y(-0.34), 0.28 * p.u);
  p.sticker('#FFFFFF', 0.5);
  p.begin().O(-0.98, -0.34, 0.06).fill('#F3C142');
}

// ------------------------------------------------------------------ jack ---
function drawJack(p: Pen, cl: Cloth, suit: Suit): void {
  drawNeck(p, 0.32);
  drawGarment(p, 1.62, 1.2, { main: '#FBF6EA', dark: '#CDBFB4', light: '#FFFFFF' });
  // The farmla: an embroidered waistcoat, open over the shirt.
  for (const s of [-1, 1]) {
    const vest = () =>
      p
        .begin()
        .M(s * 0.45, 1.12)
        .C(s * 1.0, 1.12, s * 1.55, 1.22, s * 1.9, 1.62)
        .L(s * 2.35, 5.6)
        .L(s * 0.26, 5.6)
        .L(s * 0.26, 2.75)
        .Z();
    vest().paint(p.lin(-1.4, 1.1, 1.3, 4.6, [[0, cl.light], [0.3, cl.main], [0.7, cl.main], [1, cl.dark]]));
    vest().inside(() => {
      p.begin();
      for (let x = -2.4; x <= 2.4; x += 0.3) p.M(x, 1.0).L(x + 0.12, 5.6);
      p.brush(0.075, rgba(cl.dark, 0.5));
      p.spot(0.1, 1.05, 1.25, 0.72, '#2A1030', 0.36);
      p.begin().M(s * 1.24, 1.7).Q(s * 1.3, 3, s * 1.24, 5).L(s * 0.92, 5).Q(s * 1.1, 3, s * 1.24, 1.7).Z().fill(rgba(cl.dark, 0.4));
    });
    p.begin().M(s * 0.45, 1.12).L(s * 0.26, 2.75).L(s * 0.26, 5.6).band(0.09, p.gold(-0.4, 1.1, 0.4, 4.8), 0.5);
    p.begin();
    for (let i = 0; i < 9; i++) p.O(s * (i < 5 ? 0.43 - i * 0.042 : 0.26), 1.4 + i * 0.36, 0.022);
    p.fill('#8C5510');
  }
  for (const y of [3.15, 3.65, 4.15]) p.begin().O(-0.46, y, 0.08).paint(p.rad(-0.49, y - 0.03, 0.12, [[0, '#FFF6D6'], [1, GOLD]]), 0.5);
  for (const s of [-1, 1]) p.begin().M(s * 0.05, 1.3).L(s * 0.5, 1.06).L(s * 0.46, 1.6).Z().paint('#FFFFFF', 0.7);
  p.begin();
  khatemPath(p.ctx, p.x(0.97), p.y(2.36), 0.36 * p.u);
  p.paint(p.gold(0.7, 2.1, 1.3, 2.7), 0.7);
  p.begin().O(0.97, 2.36, 0.235).fill(IVORY);
  drawSuit(p.ctx, suit, p.x(0.97), p.y(2.36), 0.3 * p.u);

  drawEars(p, 0.1);
  drawHead(p, 0.98, 0.96);
  for (const s of [-1, 1]) {
    p.begin().M(s * 0.98, -0.42).C(s * 1.04, -0.2, s * 0.98, 0.02, s * 0.9, 0.14).C(s * 0.84, -0.05, s * 0.8, -0.25, s * 0.78, -0.42).Z().paint(HAIR, 0.6);
  }

  // A cheeky wink.
  drawCheeks(p, 0.24, 0.57);
  drawEye(p, -0.36, -0.02);
  p.begin().M(0.23, -0.01).Q(0.36, -0.14, 0.5, -0.01).stroke(1.7, EYE);
  p.begin().M(-0.56, -0.29).Q(-0.38, -0.41, -0.19, -0.31).stroke(2, HAIR);
  p.begin().M(0.2, -0.24).Q(0.37, -0.31, 0.56, -0.21).stroke(2, HAIR);
  p.begin().E(0, 0.22, 0.13, 0.105).fill(p.rad(-0.04, 0.17, 0.2, [[0, '#FFD3B4'], [1, '#DF8C68']]));
  p.begin().E(-0.04, 0.18, 0.045, 0.026, -0.4).fill('rgba(255,255,255,0.7)');
  p.begin().M(-0.28, 0.52).Q(0.02, 0.9, 0.32, 0.46).Q(0.02, 0.62, -0.28, 0.52).Z().paint(MOUTH, 0.7);
  p.begin().M(-0.2, 0.555).Q(0.03, 0.62, 0.25, 0.51).L(0.22, 0.585).Q(0.02, 0.675, -0.17, 0.61).Z().fill('#FFFFFF');
  for (const s of [-1, 1]) {
    p.begin()
      .M(0, 0.35)
      .C(s * 0.18, 0.26, s * 0.42, 0.28, s * 0.56, 0.36)
      .C(s * 0.66, 0.4, s * 0.74, 0.32, s * 0.7, 0.24)
      .C(s * 0.68, 0.2, s * 0.62, 0.2, s * 0.62, 0.25)
      .C(s * 0.62, 0.17, s * 0.74, 0.14, s * 0.78, 0.24)
      .C(s * 0.84, 0.4, s * 0.62, 0.49, s * 0.46, 0.47)
      .C(s * 0.3, 0.45, s * 0.12, 0.43, 0, 0.47)
      .Z();
    p.paint(HAIR, 0.5);
    p.begin().M(s * 0.12, 0.36).Q(s * 0.34, 0.31, s * 0.52, 0.38).brush(0.026, 'rgba(226, 166, 192, 0.4)');
  }

  // The machmoum: a sprig of jasmine tucked behind the ear.
  p.begin().M(-0.98, 0.02).Q(-1.06, -0.25, -1.1, -0.48).M(-0.94, 0.04).Q(-0.98, -0.3, -0.96, -0.5).stroke(1.3, '#5C8A3A');
  p.begin();
  for (const [x, y, rot] of [
    [-1.2, -0.5, -0.4], [-1.05, -0.6, 0], [-0.9, -0.52, 0.4], [-1.13, -0.7, -0.2], [-0.97, -0.72, 0.2], [-1.06, -0.82, 0],
  ] as const) {
    p.E(x, y, 0.078, 0.115, rot);
  }
  p.sticker('#FFFFFF', 0.45);

  drawChechia(p, { tilt: 0.2, emblem: false, tall: 0.95 });
}
