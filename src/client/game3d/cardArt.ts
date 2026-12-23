/**
 * Karta card artwork: the 40-card Tunisian deck (Chkobba), the 32-card Belote deck (7 to Ace) and the
 * back, drawn on a 2D canvas. Every measurement is relative to the card's size, so the same code makes
 * the textures of the 3D table and tiny thumbnails for the interface.
 *
 * The style of a printed deck: white stock with a fine gold line whose notched corners echo the
 * table's felt, solid inks, the khatem (8-pointed star) on aces and backs, and figures in chechia and
 * jebba (see cardFigures.ts).
 */
import { type Card, type Suit, parseCard } from '../../shared/cards';
import { type BCard, isBeloteCardId, parseBeloteCard } from '../../shared/belote';
import { drawFigure } from './cardFigures';
import {
  BLUE,
  BLUE_HI,
  BLUE_LO,
  type Ctx,
  GOLD,
  GOLD_HI,
  GOLD_INK,
  GOLD_LO,
  IVORY,
  circlePath,
  drawSuit,
  foil,
  jasminePath,
  khatemPath,
  khatemSquaresPath,
  linear,
  radial,
  rgba,
  roundRectPath,
  starPath,
  suitColor,
} from './cardInk';

// ------------------------------------------------------------------ faces ---
export type FaceRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

/** What a card face shows. Both games' cards map onto it. */
export interface CardFace {
  suit: Suit;
  rank: FaceRank;
  /** Chkobba figures carry their value (Q 8, J 9, K 10) on a gold coin under the index. */
  coin?: number;
  /** Chkobba's golden 7♦, Sab'a el Haya. */
  golden?: boolean;
}

export function chkobbaFace(card: Card): CardFace {
  const figures: Partial<Record<number, FaceRank>> = { 1: 'A', 8: 'Q', 9: 'J', 10: 'K' };
  return {
    suit: card.suit,
    rank: figures[card.rank] ?? (String(card.rank) as FaceRank),
    coin: card.rank >= 8 ? card.rank : undefined,
    golden: card.rank === 7 && card.suit === 'D',
  };
}

export function beloteFace(card: BCard): CardFace {
  return { suit: card.suit, rank: card.rank };
}

/** The face of a card of either game, from its id (Chkobba's "7D", Belote's "D7"). */
export function faceOf(id: string): CardFace {
  return isBeloteCardId(id) ? beloteFace(parseBeloteCard(id)) : chkobbaFace(parseCard(id));
}

/** Pips on a number card (0 for the ace and the figures). */
function pipCount(face: CardFace): number {
  const n = Number(face.rank);
  return Number.isInteger(n) && n >= 2 ? n : 0;
}

/** Card width / height. */
export const CARD_ASPECT = 2 / 3;
/** Corner radius as a fraction of the card WIDTH. */
export const CARD_CORNER = 0.07;

// ------------------------------------------------------------------ fonts ---
function fontFaceLoaded(family: string): boolean {
  if (typeof document === 'undefined' || !document.fonts) return false;
  let found = false;
  try {
    document.fonts.forEach((face) => {
      if (!found && face.status === 'loaded' && face.family.replace(/["']/g, '').trim() === family) {
        found = true;
      }
    });
  } catch {
    return false;
  }
  return found;
}

const FONT_STACK = '"Lilita One", "Fredoka", system-ui, sans-serif';

/** Font for indices / numerals. Lilita One is a single (bold) weight; if it is not
 *  available we ask the fallbacks for a bold weight so numbers stay chunky. */
function numberFont(px: number): string {
  const size = Math.max(1, Math.round(px * 100) / 100);
  return `${fontFaceLoaded('Lilita One') ? 400 : 700} ${size}px ${FONT_STACK}`;
}

/**
 * Resolves once the card fonts are loaded (or after ~2.5 s, or immediately when the
 * Font Loading API is unavailable). Never rejects. Draw card textures after this.
 */
export function ensureCardFonts(): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve();
  let loads: Promise<unknown>;
  try {
    const set = document.fonts;
    const sample = 'AJQK0123456789';
    loads = Promise.all([
      set.load('400 64px "Lilita One"', sample),
      set.load('400 64px "Fredoka"', sample),
      set.load('700 64px "Fredoka"', sample),
    ]);
  } catch {
    return Promise.resolve();
  }
  const settled = loads.then(
    () => undefined,
    () => undefined,
  );
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
  return Promise.race([settled, timeout]);
}

interface FittedText {
  font: string;
  asc: number;
  desc: number;
  left: number;
  right: number;
}

/** Picks a font size so the glyphs' ascent equals capH (shrunk to fit maxW if given). */
function fitText(ctx: Ctx, text: string, capH: number, maxW = 0): FittedText {
  ctx.font = numberFont(100);
  const m0 = ctx.measureText(text);
  const asc0 = m0.actualBoundingBoxAscent > 0 ? m0.actualBoundingBoxAscent : 72;
  let px = (100 * capH) / asc0;
  const w0 = ((m0.actualBoundingBoxLeft + m0.actualBoundingBoxRight) * px) / 100;
  if (maxW > 0 && w0 > maxW) px *= maxW / w0;
  const font = numberFont(px);
  ctx.font = font;
  const m = ctx.measureText(text);
  return {
    font,
    asc: m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent : (asc0 * px) / 100,
    desc: Math.max(0, m.actualBoundingBoxDescent || 0),
    left: m.actualBoundingBoxLeft,
    right: m.actualBoundingBoxRight,
  };
}

// ---------------------------------------------------------------- layout ---
// Fractions of the card width unless noted.
const INSET = 0.034;
const NOTCH = 0.088;
const IDX_X = 0.132;
const IDX_TOP = 0.07;
const IDX_CAP = 0.182;
const IDX_MAXW = 0.166;
const IDX_GAP = 0.036;
const IDX_PIP = 0.122;
const COIN_GAP = 0.03;
const COIN_R = 0.064;

// pip columns (fractions of w) and rows (fractions of h)
const PL = 0.345;
const PC = 0.5;
const PR = 0.655;
const RT = 0.205;
const RU = 0.3525;
const RM = 0.5;
const RB = 0.795;
// Belote's 8, 9 and 10: columns a little wider apart, four rows of pips, the centre ones in between.
const WL = 0.325;
const WR = 0.675;
const R4 = (RB - RT) / 3;
const R2 = RT + R4;
const R3 = RB - R4;
const RC1 = RT + R4 / 2;
const RC2 = RB - R4 / 2;
const PIP_LAYOUTS: Readonly<Record<number, ReadonlyArray<readonly [number, number]>>> = {
  2: [[PC, RT], [PC, RB]],
  3: [[PC, RT], [PC, RM], [PC, RB]],
  4: [[PL, RT], [PR, RT], [PL, RB], [PR, RB]],
  5: [[PL, RT], [PR, RT], [PC, RM], [PL, RB], [PR, RB]],
  6: [[PL, RT], [PR, RT], [PL, RM], [PR, RM], [PL, RB], [PR, RB]],
  7: [[PL, RT], [PR, RT], [PC, RU], [PL, RM], [PR, RM], [PL, RB], [PR, RB]],
  8: [[WL, RT], [WR, RT], [PC, RU], [WL, RM], [WR, RM], [PC, 1 - RU], [WL, RB], [WR, RB]],
  9: [[WL, RT], [WR, RT], [WL, R2], [WR, R2], [PC, RM], [WL, R3], [WR, R3], [WL, RB], [WR, RB]],
  10: [[WL, RT], [WR, RT], [PC, RC1], [WL, R2], [WR, R2], [WL, R3], [WR, R3], [PC, RC2], [WL, RB], [WR, RB]],
};
/** Pip size per count (fractions of w): the crowded cards get slightly smaller pips. */
function pipSize(count: number): number {
  return count >= 9 ? 0.174 : count === 8 ? 0.186 : 0.204;
}

// ------------------------------------------------------------ stock & index ---
/** The line around the face: round where the indices are, notched in the two other corners. */
function framePath(ctx: Ctx, w: number, h: number, inset: number, r: number, notch: number): void {
  const right = w - inset;
  const bottom = h - inset;
  ctx.beginPath();
  ctx.moveTo(inset + r, inset);
  ctx.lineTo(right - notch, inset);
  ctx.arc(right, inset, notch, Math.PI, Math.PI / 2, true);
  ctx.lineTo(right, bottom - r);
  ctx.arcTo(right, bottom, right - r, bottom, r);
  ctx.lineTo(inset + notch, bottom);
  ctx.arc(inset, bottom, notch, 0, -Math.PI / 2, true);
  ctx.lineTo(inset, inset + r);
  ctx.arcTo(inset, inset, inset + r, inset, r);
  ctx.closePath();
}

function drawStock(ctx: Ctx, w: number, h: number, golden: boolean): void {
  ctx.fillStyle = radial(ctx, w * 0.5, h * 0.46, w * 0.2, h * 0.64, golden ? [[0, '#FFF7DC'], [1, '#F6D88C']] : [[0, '#FFFFFF'], [1, '#F7F3EA']]);
  ctx.fillRect(0, 0, w, h);
  if (golden) drawGlory(ctx, w, h);
  const gold = foil(ctx, 0, 0, w, h);
  framePath(ctx, w, h, INSET * w, 0.046 * w, NOTCH * w);
  ctx.lineWidth = w * (golden ? 0.0105 : 0.0062);
  ctx.strokeStyle = gold;
  ctx.stroke();
  framePath(ctx, w, h, (INSET + 0.0135) * w, 0.034 * w, (NOTCH - 0.002) * w);
  ctx.lineWidth = w * 0.0028;
  ctx.globalAlpha = golden ? 0.9 : 0.6;
  ctx.stroke();
  ctx.globalAlpha = 1;
  const at = 0.057 * w;
  ctx.beginPath();
  for (const [x, y] of [[w - at, at], [at, h - at]] as const) starPath(ctx, x, y, w * 0.027, 8, 0.56, 0);
  ctx.fillStyle = gold;
  ctx.fill();
}

/** Behind the golden seven: a glory of rays, and the khatem pressed into it. */
function drawGlory(ctx: Ctx, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.beginPath();
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, h, a, a + Math.PI / 32);
    ctx.closePath();
  }
  ctx.fillStyle = radial(ctx, cx, cy, w * 0.1, h * 0.6, [[0, 'rgba(255, 255, 255, 0.1)'], [0.35, 'rgba(255, 255, 255, 0.6)'], [1, 'rgba(255, 246, 214, 0.3)']]);
  ctx.fill();
  ctx.lineJoin = 'miter';
  for (const [r, width, a] of [[0.4, 0.006, 0.75], [0.372, 0.003, 0.6]] as const) {
    ctx.beginPath();
    khatemPath(ctx, cx, cy, w * r, -Math.PI / 2);
    ctx.lineWidth = w * width;
    ctx.strokeStyle = `rgba(190, 132, 36, ${a})`;
    ctx.stroke();
  }
}

/** A gold coin with a value on it. */
function drawCoin(ctx: Ctx, cx: number, cy: number, r: number, text: string): void {
  ctx.beginPath();
  circlePath(ctx, cx, cy, r);
  ctx.fillStyle = radial(ctx, cx - r * 0.3, cy - r * 0.35, r * 0.1, r * 1.5, [[0, GOLD_HI], [0.55, GOLD], [1, '#B87E22']]);
  ctx.fill();
  ctx.lineWidth = r * 0.12;
  ctx.strokeStyle = GOLD_LO;
  ctx.stroke();
  ctx.beginPath();
  circlePath(ctx, cx, cy, r * 0.8);
  ctx.lineWidth = r * 0.06;
  ctx.strokeStyle = 'rgba(255, 244, 208, 0.9)';
  ctx.stroke();
  const t = fitText(ctx, text, r * 0.92, r * 1.24);
  ctx.font = t.font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD_INK;
  ctx.fillText(text, cx - (t.right - t.left) / 2, cy + t.asc / 2);
}

function drawIndex(ctx: Ctx, card: CardFace, w: number): void {
  const label = card.rank;
  const cx = IDX_X * w;
  const base = (IDX_TOP + IDX_CAP) * w;
  const t = fitText(ctx, label, IDX_CAP * w, IDX_MAXW * w);
  ctx.font = t.font;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = suitColor(card.suit);
  ctx.fillText(label, cx - (t.right - t.left) / 2, base);

  const pip = IDX_PIP * w;
  // Clear of descenders (the tail of the Q).
  const pipY = base + Math.max(IDX_GAP * w, t.desc + w * 0.016) + pip / 2;
  drawSuit(ctx, card.suit, cx, pipY, pip);
  const below = pipY + pip / 2 + COIN_GAP * w;
  if (card.coin !== undefined) drawCoin(ctx, cx, below + COIN_R * w, COIN_R * w, String(card.coin));
  else if (card.golden) drawSparkle(ctx, cx, below + w * 0.05, w * 0.052);
}

/** A four-pointed glint of gold. */
function drawSparkle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  for (const [px, py] of [[r, 0], [0, r], [-r, 0], [0, -r]] as const) ctx.quadraticCurveTo(x + px * 0.1, y + py * 0.1, x + px, y + py);
  ctx.closePath();
  ctx.fillStyle = radial(ctx, x, y, 0, r, [[0, '#FFFFFF'], [0.25, GOLD_HI], [0.7, GOLD], [1, GOLD_LO]]);
  ctx.fill();
}

// ------------------------------------------------------------- pip cards ---
function drawPipCard(ctx: Ctx, card: CardFace, w: number, h: number): void {
  const count = pipCount(card);
  const size = pipSize(count) * w;
  for (const [fx, fy] of PIP_LAYOUTS[count] ?? []) {
    ctx.save();
    ctx.translate(fx * w, fy * h);
    if (fy > 0.5 + 1e-6) ctx.rotate(Math.PI);
    drawSuit(ctx, card.suit, 0, 0, size, { rim: card.golden ? 0.05 : 0 });
    ctx.restore();
  }
  if (card.golden) {
    for (const [fy, r] of [[RT, 0.062], [RB, 0.062], [1 - RU, 0.05]] as const) drawSparkle(ctx, w * 0.5, h * fy, w * r);
  }
}

// ------------------------------------------------------------------ aces ---
/** Fine crossing waves around a circle, as engraved on banknotes. */
function drawGuilloche(ctx: Ctx, cx: number, cy: number, r0: number, r1: number, waves: number, lines: number, width: number, style: string): void {
  const mid = (r0 + r1) / 2;
  const amp = (r1 - r0) / 2;
  ctx.beginPath();
  for (let k = 0; k < lines; k++) {
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const r = mid + amp * Math.cos(a * waves + (k / lines) * Math.PI * 2);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  }
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.stroke();
}

function drawAce(ctx: Ctx, card: CardFace, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const R = w * 0.35;
  const gold = foil(ctx, cx - R, cy - R, cx + R, cy + R);
  const ring = (r: number, width: number, style: string | CanvasGradient) => {
    ctx.beginPath();
    circlePath(ctx, cx, cy, r);
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.stroke();
  };
  const disc = (r: number, style: string | CanvasGradient) => {
    ctx.beginPath();
    circlePath(ctx, cx, cy, r);
    ctx.fillStyle = style;
    ctx.fill();
  };

  drawGuilloche(ctx, cx, cy, R * 0.98, R * 1.21, 16, 6, w * 0.0032, 'rgba(196, 144, 56, 0.62)');

  // The blue band, set with beads of ivory and gold.
  disc(R, linear(ctx, cx, cy - R, cx, cy + R, [[0, BLUE_HI], [0.45, BLUE], [1, BLUE_LO]]));
  ring(R, w * 0.0105, gold);
  const inner = R * 0.84;
  for (const gilt of [false, true]) {
    ctx.beginPath();
    for (let i = gilt ? 1 : 0; i < 32; i += 2) {
      const a = (i / 32) * Math.PI * 2;
      circlePath(ctx, cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92, w * (gilt ? 0.0062 : 0.0098));
    }
    ctx.fillStyle = gilt ? '#EFCB7C' : IVORY;
    ctx.fill();
  }

  // The khatem on its white field.
  disc(inner, radial(ctx, cx, cy, inner * 0.4, inner, [[0, '#FFFFFF'], [1, '#F3E9D2']]));
  ring(inner, w * 0.006, gold);
  const S = inner * 0.965;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    starPath(ctx, cx + Math.cos(a) * inner * 0.875, cy + Math.sin(a) * inner * 0.875, w * 0.019, 4, 0.42, a);
  }
  ctx.fillStyle = gold;
  ctx.fill();
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  khatemPath(ctx, cx, cy, S, -Math.PI / 2);
  ctx.fillStyle = radial(ctx, cx, cy, S * 0.4, S, [[0, BLUE_HI], [0.55, BLUE], [1, BLUE_LO]]);
  ctx.fill();
  ctx.lineWidth = w * 0.0072;
  ctx.strokeStyle = gold;
  ctx.stroke();
  ctx.beginPath();
  khatemSquaresPath(ctx, cx, cy, S * 0.86, -Math.PI / 2);
  ctx.lineWidth = w * 0.0052;
  ctx.strokeStyle = 'rgba(255, 251, 240, 0.9)';
  ctx.stroke();

  const D = S * 0.61;
  disc(D, radial(ctx, cx, cy, D * 0.3, D, [[0, '#FFFFFF'], [1, '#F8F0DD']]));
  ring(D, w * 0.0125, gold);
  drawSuit(ctx, card.suit, cx, cy + w * 0.003, w * 0.245);
}

// ------------------------------------------------------------- public API ---
export { drawSuit, suitColor };

/** Draws a card face into (0,0)–(w,h) of the current transform. Corners stay transparent. */
export function drawCardFace(ctx: Ctx, card: CardFace, w: number, h: number): void {
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  roundRectPath(ctx, 0, 0, w, h, CARD_CORNER * w);
  ctx.clip();
  drawStock(ctx, w, h, !!card.golden);
  if (card.rank === 'A') drawAce(ctx, card, w, h);
  else if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') drawFigure(ctx, card.rank, card.suit, w, h);
  else drawPipCard(ctx, card, w, h);

  drawIndex(ctx, card, w);
  ctx.save();
  ctx.translate(w, h);
  ctx.rotate(Math.PI);
  drawIndex(ctx, card, w);
  ctx.restore();
  drawCut(ctx, w, h, 'rgba(110, 92, 70, 0.3)');
  ctx.restore();
}

/** The card's cut edge, a touch darker than its face. */
function drawCut(ctx: Ctx, w: number, h: number, style: string): void {
  roundRectPath(ctx, 0, 0, w, h, CARD_CORNER * w);
  ctx.lineWidth = Math.max(1, w * 0.01);
  ctx.strokeStyle = style;
  ctx.stroke();
}

/** Draws the back: blue tiles with a medallion, in a white margin. Turned by 180°, it looks the same. */
export function drawCardBack(ctx: Ctx, w: number, h: number): void {
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  roundRectPath(ctx, 0, 0, w, h, CARD_CORNER * w);
  ctx.clip();
  ctx.fillStyle = '#FDFBF5';
  ctx.fillRect(0, 0, w, h);

  // Gold leaf that shines alike from both ends.
  const gold = linear(ctx, 0, 0, w, h, [
    [0, '#C08A34'],
    [0.18, '#EFCB7C'],
    [0.34, '#C18A35'],
    [0.5, '#F5DB98'],
    [0.66, '#C18A35'],
    [0.82, '#EFCB7C'],
    [1, '#C08A34'],
  ]);
  const panel = (inset: number, r: number) => roundRectPath(ctx, inset * w, inset * w, w - 2 * inset * w, h - 2 * inset * w, r * w);

  panel(0.052, 0.036);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = radial(ctx, cx, cy, w * 0.1, h * 0.58, [[0, '#2B74C9'], [0.6, BLUE], [1, '#123F81']]);
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  // The tiles, inside a border of small stars.
  const field = 0.128;
  panel(field, 0.012);
  ctx.save();
  ctx.clip();
  drawStarCrossTiles(ctx, cx, cy, w * 0.186, w, h);
  ctx.restore();
  for (const [inset, r, width] of [[0.068, 0.026, 0.006], [field, 0.012, 0.0085]] as const) {
    panel(inset, r);
    ctx.lineWidth = w * width;
    ctx.strokeStyle = gold;
    ctx.stroke();
  }
  const mid = ((0.068 + field) / 2) * w;
  const stars = (gilt: boolean) => {
    ctx.beginPath();
    const nx = 10;
    const ny = Math.round((nx * (h - 2 * mid)) / (w - 2 * mid) / 2) * 2;
    for (let i = 0; i < 2 * (nx + ny); i++) {
      if ((i % 2 === 0) !== gilt) continue;
      const side = i < nx ? 0 : i < nx + ny ? 1 : i < 2 * nx + ny ? 2 : 3;
      const t = side === 0 ? i / nx : side === 1 ? (i - nx) / ny : side === 2 ? (i - nx - ny) / nx : (i - 2 * nx - ny) / ny;
      const x = side === 0 ? t : side === 1 ? 1 : side === 2 ? 1 - t : 0;
      const y = side === 1 ? t : side === 2 ? 1 : side === 3 ? 1 - t : 0;
      starPath(ctx, mid + x * (w - 2 * mid), mid + y * (h - 2 * mid), w * (gilt ? 0.0205 : 0.0105), 8, 0.6, 0);
    }
    ctx.fillStyle = gilt ? '#F0CF85' : IVORY;
    ctx.fill();
  };
  stars(true);
  stars(false);

  // The medallion.
  const R = w * 0.25;
  ctx.beginPath();
  circlePath(ctx, cx, cy, R * 1.2);
  ctx.fillStyle = radial(ctx, cx, cy, R * 0.9, R * 1.2, [[0, 'rgba(6, 24, 58, 0.55)'], [1, 'rgba(6, 24, 58, 0)']]);
  ctx.fill();
  ctx.beginPath();
  circlePath(ctx, cx, cy, R);
  ctx.fillStyle = radial(ctx, cx, cy, R * 0.3, R, [[0, '#2866B4'], [1, '#0F3870']]);
  ctx.fill();
  ctx.lineWidth = w * 0.0145;
  ctx.strokeStyle = gold;
  ctx.stroke();
  drawGuilloche(ctx, cx, cy, R * 0.8, R * 0.95, 16, 4, w * 0.0036, 'rgba(255, 251, 240, 0.72)');
  ctx.lineJoin = 'miter';
  const S = R * 0.79;
  ctx.beginPath();
  khatemPath(ctx, cx, cy, S, 0);
  ctx.fillStyle = IVORY;
  ctx.fill();
  ctx.lineWidth = w * 0.006;
  ctx.strokeStyle = gold;
  ctx.stroke();
  ctx.beginPath();
  khatemPath(ctx, cx, cy, S * 0.82, 0);
  ctx.fillStyle = radial(ctx, cx, cy, S * 0.2, S * 0.82, [[0, BLUE_HI], [1, BLUE_LO]]);
  ctx.fill();
  ctx.beginPath();
  jasminePath(ctx, cx, cy, S * 0.55);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.beginPath();
  circlePath(ctx, cx, cy, S * 0.105);
  ctx.fillStyle = GOLD;
  ctx.fill();
  drawCut(ctx, w, h, 'rgba(70, 80, 110, 0.32)');
  ctx.restore();
}

/** Classic star-and-cross tiling: 8-pointed stars on a square lattice, crosses between. */
function drawStarCrossTiles(ctx: Ctx, cx: number, cy: number, L: number, w: number, h: number): void {
  const nx = Math.ceil(w / 2 / L) + 1;
  const ny = Math.ceil(h / 2 / L) + 1;
  const each = (offset: number, add: (x: number, y: number) => void) => {
    ctx.beginPath();
    for (let i = -nx; i <= nx; i++) for (let j = -ny; j <= ny; j++) add(cx + (i + offset) * L, cy + (j + offset) * L);
  };
  ctx.lineJoin = 'miter';
  each(0, (x, y) => khatemPath(ctx, x, y, L / 2, 0));
  ctx.fillStyle = 'rgba(9, 38, 86, 0.42)';
  ctx.fill();
  ctx.lineWidth = w * 0.0066;
  ctx.strokeStyle = 'rgba(238, 244, 255, 0.88)';
  ctx.stroke();
  each(0, (x, y) => khatemPath(ctx, x, y, L * 0.29, Math.PI / 8));
  ctx.fillStyle = 'rgba(160, 200, 244, 0.95)';
  ctx.fill();
  each(0, (x, y) => circlePath(ctx, x, y, L * 0.085));
  ctx.fillStyle = BLUE_LO;
  ctx.fill();
  each(0.5, (x, y) => starPath(ctx, x, y, L * 0.12, 4, 0.5, 0));
  ctx.fillStyle = rgba('#F0CF85', 0.95);
  ctx.fill();
}

/** Creates a canvas with the card drawn on it (height = width / CARD_ASPECT). */
export function makeCardCanvas(card: CardFace | 'back', width = 320): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(1, Math.round(width)));
  const h = (canvas.height = Math.max(1, Math.round(w / CARD_ASPECT)));
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (card === 'back') drawCardBack(ctx, w, h);
    else drawCardFace(ctx, card, w, h);
  }
  return canvas;
}
