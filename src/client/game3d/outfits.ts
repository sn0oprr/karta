/**
 * Clothes. The regulars wear the colour their player picked: an embroidered jebba, a shirt with
 * braces, a tracksuit, a blouse… The crew have clothes of their own: a puffer jacket or vest, a
 * hoodie, a polo with a crossbody bag, sweaters, a leafy holiday shirt, a sports jersey, or no shirt
 * at all.
 *
 * Patterns are painted on see-through paper laid over the dyed cloth; collars, hoods, quilting and
 * the like are sculpted on top.
 */
import * as THREE from 'three';
import { type Batch, tapered } from './batch';
import { type Figure, armRing, limb, sleeveWidth } from './body';
import { canvasTexture, makeCanvas, noiseField, normalMap, sequence } from './materials';
import { bell, grid, mix, smoothstep } from './sculpt';

export type Outfit =
  // In the player's colour:
  | { kind: 'jebba' }
  | { kind: 'striped' }
  | { kind: 'shirt'; braces: string }
  | { kind: 'tracksuit' }
  | { kind: 'blouse' }
  | { kind: 'cardigan' }
  | { kind: 'schoolgirl' }
  | { kind: 'vneck' }
  // In their own:
  | { kind: 'tee'; color: string }
  | { kind: 'sweater'; color: string; neck: 'crew' | 'turtle' }
  | { kind: 'hoodie'; color: string; inner: string }
  | { kind: 'polo'; color: string; band: string; strap: string }
  | { kind: 'puffer'; color: string; inner: string }
  | { kind: 'vest'; color: string; stripes: readonly [string, string]; sleeves: string }
  | { kind: 'hawaiian'; color: string; print: string }
  | { kind: 'jersey'; color: string; panel: string; mark: string }
  | { kind: 'bare' };

export interface Sleeves {
  /** How far down the arm they reach (0…1). */
  to: number;
  loose?: number;
  puffs?: number;
  /** A colour laid over the shirt's own. */
  color?: string;
  /** Cut from the same printed cloth as the torso. */
  print?: boolean;
}

export interface Dressed {
  /** Colour of the cloth; null is the player's own. */
  color: string | null;
  /** The drawing over it. */
  art: THREE.Texture | null;
  sleeves: Sleeves | null;
  knit: boolean;
  /** Pieces cut from the shirt's own cloth. */
  sewn(fig: Figure, b: Batch): void;
  /** Pieces in other colours. */
  trims(fig: Figure, b: Batch): void;
  /** On each arm. */
  arm(curve: THREE.Curve<THREE.Vector3>, b: Batch): void;
}

// ─────────────────────────────── painting ───────────────────────────────

/** Paper size, in the units everything below is drawn in: the torso, and a strip for the sleeves. */
const W = 512;
const TORSO_H = 384;
const STRIP = 64;
const H = TORSO_H + STRIP;
const SCALE = 2;

/** Lays a torso's texture coordinates over its part of the paper. */
export function torsoUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (STRIP + uv.getY(i) * TORSO_H) / H);
  return geo;
}

/** For pieces without a pattern: a spot that is never painted. */
export function plainUV(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 1 / H);
  return geo;
}

/** A sleeve runs along the strip, or is cut from the torso's print. */
export function sleeveUV(geo: THREE.BufferGeometry, s: Sleeves): THREE.BufferGeometry {
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; i++) {
    const [around, along] = [uv.getX(i), uv.getY(i)];
    if (s.print) uv.setXY(i, 0.02 + along * 0.27 * s.to, 0.36 + around * 0.38);
    else uv.setXY(i, along, (4 + 56 * around) / H);
  }
  return geo;
}

function tone(color: string, k: number): string {
  const c = new THREE.Color(color).lerp(new THREE.Color(k < 0 ? '#000000' : '#ffffff'), Math.abs(k));
  return `#${c.getHexString()}`;
}

type Point = [x: number, y: number];

class Paper {
  readonly ctx: CanvasRenderingContext2D;
  private readonly canvas: HTMLCanvasElement;

  constructor(private readonly fig: Figure) {
    [this.canvas, this.ctx] = makeCanvas(W * SCALE, H * SCALE);
    this.ctx.scale(SCALE, SCALE);
    this.ctx.lineJoin = 'round';
  }

  /** Across: an angle round the torso, 0 at the chest, + towards the character's left. */
  x(a: number): number {
    return ((((0.75 + a / (2 * Math.PI)) % 1) + 1) % 1) * W;
  }

  /** Down: a height in body space. */
  y(h: number): number {
    return (1 - this.fig.along(h)) * TORSO_H;
  }

  at(a: number, h: number): Point {
    return [this.x(a), this.y(h)];
  }

  fill(color: string, x = 0, y = 0, w = W, h = TORSO_H) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, y, w, h);
  }

  line(points: Point[], color: string, width: number, dash: number[] = []) {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  shape(points: Point[], color: string) {
    const { ctx } = this;
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  dot(x: number, y: number, r: number, color: string) {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }

  /** Draws three times, a full turn apart, so shapes crossing the seam (the left side) wrap around. */
  wrapped(draw: () => void) {
    for (const dx of [-W, 0, W]) {
      this.ctx.save();
      this.ctx.translate(dx, 0);
      draw();
      this.ctx.restore();
    }
  }

  /** Skin shows above the neckline. */
  neck(line: Neckline, skin: string) {
    const points: Point[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96 - 0.5) * Math.PI * 2;
      points.push([(0.75 + a / (2 * Math.PI)) * W, this.y(line(a))]);
    }
    this.wrapped(() => {
      this.shape([[0.25 * W, -20], ...points, [1.25 * W, -20]], skin);
      this.line(points, 'rgba(0, 0, 0, 0.22)', 5);
    });
  }

  /** Along the sleeves: x runs from the shoulder to the end, y = 0 is the top of the arm. */
  sleeve(draw: (ctx: CanvasRenderingContext2D) => void) {
    this.ctx.save();
    this.ctx.beginPath();
    this.ctx.rect(0, TORSO_H + 3, W, STRIP - 7);
    this.ctx.clip();
    this.ctx.translate(0, TORSO_H + 46);
    draw(this.ctx);
    this.ctx.restore();
  }

  texture(): THREE.Texture {
    const tex = canvasTexture(this.canvas);
    tex.wrapS = THREE.RepeatWrapping;
    return tex;
  }
}

/** A sprig of leaves fanning out from a stem (holiday shirt print). */
function sprig(p: Paper, x: number, y: number, size: number, turn: number, color: string) {
  const { ctx } = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.scale(size, size);
  ctx.lineCap = 'round';
  p.line([[0, 22], [0, -6]], color, 3);
  ctx.fillStyle = color;
  for (const [a, len, base] of [[0, 30, -4], [-0.75, 26, 2], [0.75, 26, 2], [-1.3, 20, 12], [1.3, 20, 12]] as const) {
    ctx.save();
    ctx.translate(0, base);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(7, -len * 0.55, 0, -len);
    ctx.quadraticCurveTo(-7, -len * 0.55, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

/** A small embroidered flower with two leaves. */
function flower(p: Paper, x: number, y: number, r: number, petals: string, heart: string) {
  const { ctx } = p;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#5b9a4e';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * r * 1.5, r * 0.9, r * 0.8, r * 0.36, s * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = petals;
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.72, r * 0.5, r * 0.66, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  p.dot(x, y, r * 0.36, heart);
}

let knit: THREE.DataTexture | null = null;

/** Rows of knitted stitches. */
export function knitNormal(): THREE.DataTexture {
  if (knit) return knit;
  const S = 64;
  const h = new Float32Array(S * S);
  const rough = noiseField(S, 16, 1, 3);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x / S) * 2;
      const half = u % 1;
      // Each stitch is a V: two fat threads leaning together.
      const lean = half < 0.5 ? half * 2 : 2 - half * 2;
      const v = ((y / S) * 2 + lean * 0.55) % 1;
      h[y * S + x] = Math.sqrt(Math.sin(Math.PI * v)) * Math.sqrt(Math.sin(Math.PI * Math.min(1, lean * 0.92 + 0.04))) + rough[y * S + x]! * 0.25;
    }
  }
  knit = normalMap(h, [S, S], 2.4, [26, 22]);
  return knit;
}

// ─────────────────────────────── sewing ───────────────────────────────

/** Height of a neckline at each angle (0 is the chest, ±π the back). */
type Neckline = (a: number) => number;

const turnOf = (a: number): number => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
/** Round, a little lower in front. */
const crew = (front = 0.9): Neckline => (a) => mix(1.03, front, Math.pow(Math.cos(a / 2) ** 2, 1.6));
/** Pointed, `half` as wide as it is open, down to `low`. */
const vee = (half: number, low: number): Neckline => (a) => {
  const x = turnOf(a);
  return x < half ? mix(low, 0.96, x / half) : mix(0.96, 1.03, smoothstep(half, 1.7, x));
};
/** A wide curve. */
const scoop = (half: number, low: number): Neckline => (a) => {
  const x = turnOf(a);
  return x < half ? mix(low, 0.96, Math.pow(x / half, 1.9)) : mix(0.96, 1.03, smoothstep(half, 1.7, x));
};

/** The band sewn along a neckline. */
function neckband(fig: Figure, line: Neckline = crew(), radius = 0.045): THREE.BufferGeometry {
  return fig.bar(line, radius, { lift: 0.006, steps: 96, sides: 8 });
}

/** A ribbed hem at the waist. */
function hem(fig: Figure): THREE.BufferGeometry {
  return fig.panel(0, Math.PI * 2, () => -2.4, () => -2.14, (a, t, tint) => {
    const rib = Math.sin(a * 60);
    tint.multiplyScalar(0.92 + 0.1 * rib);
    return 0.02 + 0.03 * Math.sin(Math.PI * t) + 0.006 * rib;
  }, 120, 4);
}

function button(b: Batch, fig: Figure, a: number, y: number, color: string, r = 0.036, lift = 0.02) {
  const p = fig.at(a, y, lift);
  b.add(new THREE.SphereGeometry(r, 12, 8), { at: p.toArray(), turn: [0, a, 0], scale: [1, 1, 0.45] }, color);
}

/** A turned-down collar. `gap` is open at the throat, `point` how far its corners reach down. */
function collar(fig: Figure, o: { gap: number; point: number; edge?: number; stand?: number; spread?: number }): THREE.BufferGeometry {
  const { gap, point, edge = 0.8, stand = 1.12, spread = 0.055 } = o;
  const [inner, fold, end, mid] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return grid(56, 9, false, (u, v, p, tint) => {
    const a = mix(gap / 2, Math.PI * 2 - gap / 2, u);
    const near = Math.min(a, Math.PI * 2 - a) - gap / 2;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    inner.set(-s * 0.5, 0.9, -c * 0.45);
    fold.set(-s * 0.55, stand, -c * 0.5);
    if (v < 0.34) p.lerpVectors(inner, fold, v / 0.34);
    else {
      const t = (v - 0.34) / 0.66;
      fig.at(a, edge - point * bell(near, 0.22), spread, end);
      mid.copy(fold).lerp(end, 0.35).multiplyScalar(1.1).setY(fold.y + 0.02);
      p.copy(fold).multiplyScalar((1 - t) ** 2).addScaledVector(mid, 2 * t * (1 - t)).addScaledVector(end, t * t);
    }
    tint.multiplyScalar(v < 0.34 ? 0.75 : mix(1.02, 0.96, v));
  });
}

/** Quilted panels from hem to neck, open in front by `gap`. */
function quilt(fig: Figure, gap: number, rows: number): THREE.BufferGeometry {
  return fig.panel(gap / 2, Math.PI * 2 - gap / 2, () => -2.34, () => 0.95, (a, t, tint) => {
    const k = Math.abs(Math.sin(Math.PI * rows * t));
    const near = Math.min(a, Math.PI * 2 - a) - gap / 2;
    const end = Math.sqrt(1 - (1 - Math.min(1, near / 0.16)) ** 2);
    // The cloth gathers along the seams.
    const gather = Math.sin(a * 34 + rows * t * 5) * bell(k, 0.4);
    tint.multiplyScalar(mix(0.62, 1.04, Math.sqrt(k)) * (1 + 0.06 * gather));
    return 0.014 + (0.046 + 0.12 * Math.sqrt(k) + 0.012 * gather) * end;
  }, 64, rows * 6);
}

/** The standing collar of a quilted jacket: two padded rings, falling open towards the top. */
function puffCollar(fig: Figure, gap: number, open: number): THREE.BufferGeometry {
  const [foot, brim] = [new THREE.Vector3(), new THREE.Vector3()];
  return grid(64, 22, false, (u, v, p, tint) => {
    // Up the outside, over the brim, and down the inside to the neck.
    const outside = v < 0.7;
    const t = outside ? v / 0.7 : 1 - (v - 0.7) / 0.3;
    const half = mix(gap, open, t) / 2;
    const a = mix(half, Math.PI * 2 - half, u);
    const near = Math.min(u, 1 - u) * (Math.PI * 2 - half * 2);
    const end = Math.sqrt(1 - (1 - Math.min(1, near / 0.2)) ** 2);
    const back = 0.5 - 0.5 * Math.cos(a);
    fig.at(a, 0.74, 0.05, foot);
    brim.set(-Math.sin(a) * 0.72, mix(1.16, 1.34, back), -Math.cos(a) * 0.68);
    p.lerpVectors(foot, brim, t);
    const k = Math.abs(Math.sin(Math.PI * 2 * t));
    const gather = Math.sin(a * 30 + t * 4) * bell(k, 0.4);
    const thick = outside ? (0.1 * Math.sqrt(k) + 0.012 * gather) * end : -0.13 * Math.sin(Math.PI * Math.min(1, (1 - t) * 1.4 + 0.12));
    p.x -= Math.sin(a) * thick;
    p.z -= Math.cos(a) * thick;
    tint.multiplyScalar(outside ? mix(0.62, 1.04, Math.sqrt(k)) * (1 + 0.06 * gather) : mix(0.5, 0.86, t));
  });
}

function hood(fig: Figure): THREE.BufferGeometry {
  const points: [number, number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const a = mix(0.62, Math.PI * 2 - 0.62, i / 12);
    const back = Math.sin((i / 12) * Math.PI);
    points.push(fig.at(a, mix(0.74, 0.98, back), 0.03 + 0.12 * back).toArray());
  }
  const geo = tapered(points, (t) => 0.06 + 0.2 * Math.pow(Math.sin(Math.PI * t), 0.8), 44, 12);
  return geo;
}

/** A bag strap from the left shoulder across the chest to the right hip and up the back. */
function strap(fig: Figure, b: Batch, color: string) {
  // Its height at each angle: highest over the shoulder (a = 1.45), lowest at the hip opposite.
  const y = (a: number) => mix(-1.25, 0.72, Math.pow(Math.cos((a - 1.45) / 2) ** 2, 0.85));
  const band = fig.panel(0, Math.PI * 2, (a) => y(a) - 0.13, (a) => y(a) + 0.13, (_, t, tint) => {
    tint.multiplyScalar(1 - 0.3 * bell(t - 0.14, 0.05) - 0.3 * bell(t - 0.86, 0.05));
    return 0.035 + 0.02 * Math.sqrt(Math.sin(Math.PI * t));
  }, 72, 6);
  b.add(band, {}, color);
  // The bag on the hip.
  const at = fig.at(1.45 - Math.PI, -1.35, 0.1);
  const bag = grid(24, 12, true, (u, v, p, tint) => {
    const a = u * Math.PI * 2;
    const t = v * Math.PI;
    const q = (k: number) => Math.sign(k) * Math.pow(Math.abs(k), 0.45);
    p.set(q(Math.cos(a)) * q(Math.sin(t)) * 0.14, q(Math.cos(t)) * 0.27, q(Math.sin(a)) * q(Math.sin(t)) * 0.36);
    tint.multiplyScalar(1 - 0.4 * bell(p.y - 0.13, 0.03));
  });
  b.add(bag, { at: at.toArray(), turn: [0, 1.45 - Math.PI + Math.PI / 2, 0] }, tone(color, 0.06));
}

const none = () => {};

/** A band sewn round the end of a sleeve. */
function edging(curve: THREE.Curve<THREE.Vector3>, s: Sleeves, width: number, thick = 0.016): THREE.BufferGeometry {
  const t = s.to - width / 3.8;
  return armRing(curve, t, sleeveWidth(t, s.to, s.loose) + 0.008, width, thick);
}

/** Buttons down the front. */
function buttons(fig: Figure, b: Batch, color: string, heights: number[], a = 0) {
  for (const y of heights) button(b, fig, a, y, color);
}

const isDark = (color: string): boolean => {
  const c = new THREE.Color(color);
  return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 < 0.08;
};

// ─────────────────────────────── the wardrobe ───────────────────────────────

export function dress(outfit: Outfit, fig: Figure, skin: string): Dressed {
  const base: Dressed = { color: null, art: null, sleeves: { to: 0.9 }, knit: false, sewn: none, trims: none, arm: none };
  const paint = (draw: (p: Paper) => void) => {
    const p = new Paper(fig);
    draw(p);
    return p.texture();
  };
  switch (outfit.kind) {
    case 'jebba': {
      // The striped tunic of Tunisian feast days, its neck and front embroidered in silk.
      const silk = '#f7ead0';
      const gold = '#e7b04c';
      return {
        ...base,
        art: paint((p) => {
          for (let x = 0; x < W; x += 8) p.fill('rgba(255, 246, 222, 0.13)', x, 0, 2, TORSO_H);
          p.neck(crew(0.88), skin);
          const [l, r] = [p.x(-0.2), p.x(0.2)];
          p.fill(silk, l, p.y(0.88), r - l, p.y(-0.55) - p.y(0.88));
          p.shape([[l, p.y(-0.55)], [r, p.y(-0.55)], [p.x(0), p.y(-0.85)]], silk);
          for (const s of [-1, 1]) {
            p.line([p.at(s * 0.165, 0.86), p.at(s * 0.165, -0.55), p.at(0, -0.79)], gold, 2.4);
            // Loops of braid on both sides.
            for (let y = 0.62; y > -0.6; y -= 0.2) {
              const c = p.ctx;
              c.beginPath();
              c.ellipse(p.x(s * 0.29), p.y(y), 7, 5.4, 0, 0, Math.PI * 2);
              c.strokeStyle = silk;
              c.lineWidth = 3;
              c.stroke();
              p.dot(p.x(s * 0.29), p.y(y), 2, gold);
            }
          }
          for (let y = 0.55; y > -0.55; y -= 0.2) {
            const [x, h] = p.at(0, y);
            p.shape([[x - 6, h], [x, h - 6], [x + 6, h], [x, h + 6]], '#1f4f9e');
            p.dot(x, h, 1.7, gold);
          }
          p.sleeve((c) => {
            for (const [x, w, k] of [[474, 38, silk], [482, 4, gold], [500, 4, gold]] as const) {
              c.fillStyle = k;
              c.fillRect(x, -64, w, 128);
            }
          });
        }),
        sleeves: { to: 0.8, loose: 0.11 },
        trims: (f, b) => {
          b.add(neckband(f, crew(0.88), 0.045), {}, silk);
          b.add(f.bar((a) => crew(0.88)(a) - 0.075, 0.016, { lift: 0.012, steps: 64, sides: 5 }), {}, gold);
        },
      };
    }
    case 'striped':
      // A football-terrace T-shirt with a band across the chest.
      return {
        ...base,
        art: paint((p) => {
          const band = (y0: number, y1: number, color: string) => p.fill(color, 0, p.y(y0), W, p.y(y1) - p.y(y0));
          p.neck(crew(), skin);
          band(0.12, -0.36, '#fffaf0');
          band(0.03, -0.27, '#1f2547');
          p.sleeve((c) => {
            c.fillStyle = '#fffaf0';
            c.fillRect(438, -64, 30, 128);
          });
        }),
        sleeves: { to: 0.42, loose: 0.05 },
        trims: (f, b) => void b.add(neckband(f), {}, '#fffaf0'),
      };
    case 'shirt':
      return {
        ...base,
        art: paint((p) => {
          p.neck(vee(0.46, 0.4), skin);
          const x = p.x(0);
          p.fill('rgba(0, 0, 0, 0.09)', x + 7, p.y(0.44), 2, TORSO_H);
          p.fill('rgba(255, 255, 255, 0.12)', x - 8, p.y(0.44), 15, TORSO_H);
          // A breast pocket with a handkerchief.
          const [l, t] = p.at(0.42, 0.18);
          p.line([[l, t], [l, t + 34], [l + 17, t + 42], [l + 34, t + 34], [l + 34, t]], 'rgba(0, 0, 0, 0.22)', 1.6);
          p.shape([[l + 5, t + 1], [l + 10, t - 9], [l + 17, t - 3], [l + 24, t - 10], [l + 29, t + 1]], '#fffaf0');
        }),
        sleeves: { to: 0.87 },
        trims: (f, b) => {
          b.add(collar(f, { gap: 0.62, point: 0.13 }), {}, '#fffaf0');
          buttons(f, b, '#fffaf0', [0.2, -0.25, -0.7, -1.15]);
          for (const s of [-1, 1]) {
            const brace = (y: number) => s * mix(0.62, 0.5, smoothstep(-1.9, 0.6, y));
            b.add(
              grid(4, 30, false, (u, v, p, tint) => {
                const y = mix(-2.2, 0.82, v);
                f.at(brace(y) + (u - 0.5) * 0.17, y, 0.028 + 0.012 * Math.sin(Math.PI * u), p);
                tint.multiplyScalar(1 - 0.22 * bell(u - 0.5, 0.2));
              }),
              {},
              outfit.braces,
            );
            b.add(
              grid(4, 30, false, (u, v, p) => {
                const y = mix(-2.2, 0.82, v);
                f.at(Math.PI + s * mix(0.12, 0.52, smoothstep(-1, 0.8, y)) + (u - 0.5) * 0.17, y, 0.03, p);
              }),
              {},
              outfit.braces,
            );
            b.add(new THREE.BoxGeometry(0.2, 0.09, 0.05), { at: f.at(brace(-1.75), -1.75, 0.045).toArray(), turn: [0, brace(-1.75), 0] }, '#e0b24f');
          }
        },
        arm: (curve, b) => {
          b.add(armRing(curve, 0.86, 0.215, 0.24, 0.025), {}, '#fffaf0');
        },
      };
    case 'tracksuit':
      return {
        ...base,
        art: paint((p) => {
          const x = p.x(0);
          const yoke = p.y(0.36);
          // White yoke over the shoulders, piping, and the zip.
          p.fill('#fdfbf5', 0, 0, W, yoke);
          p.fill('rgba(20, 24, 44, 0.85)', 0, yoke, W, 5);
          p.fill('rgba(0, 0, 0, 0.35)', x - 3, 0, 6, TORSO_H);
          p.line([[x, 0], [x, TORSO_H]], '#dfe3ea', 3, [2, 1.6]);
          const [bx, by] = p.at(0.5, 0.02);
          p.ctx.save();
          p.ctx.translate(bx, by);
          for (let i = 0; i < 5; i++) {
            p.ctx.rotate((Math.PI * 2) / 5);
            p.shape([[0, -11], [3.4, -3.6], [-3.4, -3.6]], '#fdfbf5');
          }
          p.ctx.restore();
          p.dot(bx, by, 4.4, '#fdfbf5');
          p.sleeve((c) => {
            c.fillStyle = '#fdfbf5';
            for (const y of [-9, -1.6, 5.8]) c.fillRect(0, y, W, 4);
          });
        }),
        sleeves: { to: 0.87, loose: 0.01 },
        sewn: (f, b) => {
          b.add(plainUV(f.bar(() => 0.98, 0.09, { lift: 0.03, gap: 0.42, steps: 44, sides: 8 })));
          b.add(plainUV(hem(f)));
        },
        trims: (f, b) => {
          b.add(f.bar(() => 1.075, 0.024, { lift: 0.03, gap: 0.46, steps: 44, sides: 6 }), {}, '#fdfbf5');
          b.add(new THREE.CapsuleGeometry(0.02, 0.11, 3, 6), { at: f.at(0, 0.7, 0.05).toArray() }, '#f4d06a');
        },
        arm: (curve, b) => void b.add(armRing(curve, 0.88, 0.2, 0.18), {}, '#fdfbf5'),
      };
    case 'blouse':
      return {
        ...base,
        art: paint((p) => {
          const line = scoop(0.95, 0.5);
          p.neck(line, skin);
          // Embroidery follows the neckline: gold thread, small flowers.
          const curve: Point[] = [];
          for (let a = -0.95; a <= 0.951; a += 0.05) curve.push(p.at(a, line(a) - 0.12));
          p.line(curve, '#f0c56a', 3);
          p.line(curve.map(([x, y]): Point => [x, y + 20]), '#f0c56a', 1.8, [3, 3]);
          for (const [i, a] of [-0.72, -0.48, -0.24, 0, 0.24, 0.48, 0.72].entries()) {
            const [x, y] = p.at(a, line(a) - 0.12);
            flower(p, x, y + 10, i === 3 ? 7 : 5, '#fff6e6', '#f0a93c');
          }
          const [, wy] = p.at(0, -1.5);
          p.fill('#f0c56a', 0, wy, W, 3);
          p.fill('#fff6e6', 0, wy + 5, W, 2);
        }),
        sleeves: { to: 0.72, loose: 0.1 },
        trims: (f, b) => void b.add(neckband(f, scoop(0.95, 0.5), 0.028), {}, '#fff6e6'),
        arm: (curve, b) => void b.add(edging(curve, { to: 0.72, loose: 0.1 }, 0.07), {}, '#fff6e6'),
      };
    case 'cardigan':
      return {
        ...base,
        knit: true,
        art: paint((p) => {
          const x = p.x(0);
          p.fill('rgba(0, 0, 0, 0.16)', x - 11, 0, 22, TORSO_H);
          p.fill('rgba(0, 0, 0, 0.3)', x - 1, 0, 2, TORSO_H);
        }),
        sleeves: { to: 0.88, print: true },
        sewn: (f, b) => void b.add(plainUV(hem(f))),
        trims: (f, b) => buttons(f, b, '#f3dca4', [-0.3, -0.75, -1.2, -1.65]),
        arm: (curve, b) => void b.add(armRing(curve, 0.88, 0.2, 0.14), {}, '#f3dca4'),
      };
    case 'schoolgirl':
      return {
        ...base,
        knit: true,
        art: paint((p) => {
          p.neck(crew(0.92), skin);
          const [x, y] = p.at(0.42, 0.12);
          flower(p, x, y, 8, '#fff6e6', '#f0a93c');
        }),
        sleeves: { to: 0.88, print: true },
        sewn: (f, b) => void b.add(plainUV(hem(f))),
        trims: (f, b) => {
          b.add(collar(f, { gap: 0.2, point: 0.02, edge: 0.66, stand: 1.04, spread: 0.05 }), {}, '#fffaf0');
          button(b, f, 0, 0.82, '#e9b44c', 0.045, 0.05);
        },
        arm: (curve, b) => void b.add(armRing(curve, 0.88, 0.2, 0.13), {}, '#fffaf0'),
      };
    case 'vneck':
      return {
        ...base,
        art: paint((p) => p.neck(vee(0.62, 0.24), skin)),
        sleeves: { to: 0.4, loose: 0.05 },
        sewn: (f, b) => void b.add(plainUV(neckband(f, vee(0.62, 0.24), 0.032))),
        arm: (curve, b) => void b.add(edging(curve, { to: 0.4, loose: 0.05 }, 0.05), {}, '#fff6e6'),
      };
    case 'tee':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => p.neck(crew(), skin)),
        sleeves: { to: 0.44, loose: 0.03 },
        sewn: (f, b) => void b.add(plainUV(neckband(f)), {}, '#d9d9d9'),
      };
    case 'sweater': {
      const lift = isDark(outfit.color) ? 1.5 : 0.86;
      return {
        ...base,
        color: outfit.color,
        art: outfit.neck === 'crew' ? paint((p) => p.neck(crew(0.88), skin)) : null,
        knit: true,
        sleeves: { to: 0.88, print: true },
        sewn: (f, b) => {
          b.add(plainUV(hem(f)));
          if (outfit.neck === 'crew') {
            b.add(plainUV(neckband(f, crew(0.88), 0.065)), {}, new THREE.Color(lift, lift, lift));
            return;
          }
          // A ribbed roll-neck up to the chin, folded once.
          b.add(
            plainUV(
              grid(120, 12, true, (u, v, p, tint) => {
                const a = u * Math.PI * 2;
                const rib = Math.sin(a * 40);
                const [r, y] = v < 0.5 ? [mix(0.62, 0.54, v * 2), mix(0.84, 1.24, v * 2)] : [mix(0.56, 0.665, smoothstep(0, 1, v * 2 - 1)), mix(1.26, 0.97, v * 2 - 1)];
                const k = r + 0.05 * Math.sin(Math.PI * v) + 0.008 * rib;
                p.set(Math.sin(a) * k, y, -Math.cos(a) * k * 0.92);
                tint.multiplyScalar(lift * (0.9 + 0.14 * rib));
              }),
            ),
          );
        },
        arm: (curve, b) => void b.add(armRing(curve, 0.88, 0.2, 0.15), {}, tone(outfit.color, isDark(outfit.color) ? 0.05 : -0.1)),
      };
    }
    case 'hoodie':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => {
          // Unzipped: the T-shirt shows down the front, wider at the neck.
          const open: Point[] = [p.at(-0.62, 1.1), p.at(0.62, 1.1), p.at(0.34, 0.3), p.at(0.27, -2.42), p.at(-0.27, -2.42), p.at(-0.34, 0.3)];
          p.shape(open, outfit.inner);
          p.neck(crew(0.88), skin);
          const zip = tone(outfit.color, -0.45);
          for (const side of [[open[0]!, open[5]!, open[4]!], [open[1]!, open[2]!, open[3]!]]) {
            p.line(side, zip, 6);
            p.line(side, '#e8e8ec', 2, [2, 2]);
          }
          for (const s of [-1, 1]) p.line([p.at(s * 0.36, -0.75), p.at(s * 0.8, -1.0), p.at(s * 0.9, -1.75), p.at(s * 0.33, -1.75)], 'rgba(0, 0, 0, 0.24)', 3);
        }),
        sleeves: { to: 0.87, loose: 0.03 },
        sewn: (f, b) => {
          b.add(plainUV(hood(f)));
          b.add(plainUV(hem(f)));
        },
        trims: (f, b) => {
          b.add(neckband(f, crew(0.88), 0.036), {}, tone(outfit.inner, -0.08));
          for (const s of [-1, 1]) {
            const top = f.at(s * 0.42, 0.72, 0.09);
            const low = f.at(s * 0.4, 0.12, 0.07);
            b.add(tapered([top.toArray(), top.clone().lerp(low, 0.5).toArray(), low.toArray()], () => 0.024, 10, 6), {}, '#f4f1ea');
            b.add(new THREE.CapsuleGeometry(0.032, 0.08, 3, 8), { at: low.toArray() }, '#8b8b93');
          }
        },
        arm: (curve, b) => void b.add(armRing(curve, 0.88, 0.2, 0.17), {}, tone(outfit.color, -0.12)),
      };
    case 'polo':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => {
          const [, y0] = p.at(0, -0.3);
          const [, y1] = p.at(0, -0.95);
          p.fill(outfit.band, 0, y0, W, y1 - y0);
          p.neck(vee(0.34, 0.6), skin);
          const x = p.x(0);
          p.line([[x - 9, p.y(0.68)], [x - 9, p.y(0.3)], [x + 9, p.y(0.3)], [x + 9, p.y(0.68)]], 'rgba(40, 40, 60, 0.28)', 1.6);
          // A little tree on the chest.
          const [tx, ty] = p.at(0.5, 0.3);
          for (const [dx, dy] of [[0, -6], [-5, -1], [5, -1], [0, 1]] as const) p.dot(tx + dx, ty + dy, 4, outfit.band);
          p.fill(outfit.band, tx - 1, ty + 3, 2, 6);
        }),
        sleeves: { to: 0.44, loose: 0.03 },
        sewn: (f, b) => void b.add(plainUV(collar(f, { gap: 0.5, point: 0.1 }))),
        trims: (f, b) => {
          buttons(f, b, '#d9d4c8', [0.5, 0.36]);
          strap(f, b, outfit.strap);
        },
        arm: (curve, b) => void b.add(edging(curve, { to: 0.44, loose: 0.03 }, 0.1), {}, outfit.band),
      };
    case 'puffer':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => {
          p.fill(outfit.inner, p.x(-0.75), 0, p.x(0.75) - p.x(-0.75), TORSO_H);
          p.neck(crew(0.86), skin);
        }),
        sleeves: { to: 0.9, loose: 0.02, puffs: 6 },
        sewn: (f, b) => {
          b.add(plainUV(quilt(f, 0.5, 7)));
          b.add(plainUV(puffCollar(f, 0.5, 1.5)));
        },
        trims: (f, b) => {
          b.add(neckband(f, crew(0.86), 0.045), {}, tone(outfit.inner, 0.05));
          // The two halves of the zip.
          for (const s of [-1, 1]) {
            const run = [-2.3, -1.6, -0.9, -0.2, 0.4, 0.86].map((y) => f.at(s * 0.262, y, 0.06).toArray());
            b.add(tapered(run, () => 0.022, 24, 6), {}, '#aab0c0');
          }
        },
      };
    case 'vest':
      return {
        ...base,
        color: '#ffffff',
        art: paint((p) => {
          // A striped football shirt with black shoulders and a black V-neck.
          const [a, b] = outfit.stripes;
          const w = 0.44;
          p.fill(a);
          p.wrapped(() => {
            for (let k = -7; k <= 7; k += 2) p.fill(b, (0.75 + (k * w - w / 2) / (2 * Math.PI)) * W, 0, (w / (2 * Math.PI)) * W, TORSO_H);
          });
          p.neck((a) => (turnOf(a) < 0.5 ? mix(0.34, 0.82, turnOf(a) / 0.5) : mix(0.82, 0.5, smoothstep(0.5, 1.3, turnOf(a)))), outfit.sleeves);
          p.neck(vee(0.42, 0.5), skin);
        }),
        sleeves: { to: 0.44, loose: 0.03, color: outfit.sleeves },
        trims: (f, b) => {
          b.add(quilt(f, 1.15, 7), {}, outfit.color);
          b.add(puffCollar(f, 1.15, 1.9), {}, outfit.color);
        },
        arm: (curve, b) => void b.add(edging(curve, { to: 0.44, loose: 0.03 }, 0.09), {}, outfit.stripes[0]),
      };
    case 'hawaiian':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => {
          const rnd = sequence(11);
          for (let row = 0; row < 7; row++) {
            for (let k = 0; k < 9; k++) {
              const x = ((k + (row % 2) * 0.5 + (rnd() - 0.5) * 0.3) / 9) * W;
              const y = 26 + row * 54 + (rnd() - 0.5) * 12;
              const [size, turn] = [0.62 + rnd() * 0.24, (rnd() - 0.5) * 2.4];
              const pick = rnd();
              p.wrapped(() => (pick < 0.24 ? flower(p, x, y, 11, '#ffd9c2', '#e4573d') : sprig(p, x, y, size, turn, pick < 0.5 ? tone(outfit.color, -0.4) : outfit.print)));
            }
          }
          p.neck(vee(0.46, 0.34), skin);
          p.line([p.at(0, 0.36), p.at(0, -2.42)], 'rgba(0, 0, 0, 0.28)', 2.4);
        }),
        sleeves: { to: 0.46, loose: 0.08, print: true },
        sewn: (f, b) => void b.add(plainUV(collar(f, { gap: 0.72, point: 0.24, edge: 0.78, stand: 1.06 }))),
        trims: (f, b) => buttons(f, b, '#f6efdc', [0.12, -0.35, -0.82, -1.3], 0.06),
      };
    case 'jersey':
      return {
        ...base,
        color: outfit.color,
        art: paint((p) => {
          // A dark slanted panel across the chest, a dark yoke at the back, and a white bar for a badge.
          p.shape([p.at(-0.95, 0.0), p.at(-0.2, 0.62), p.at(0.95, 0.62), p.at(0.95, 0.1), p.at(0.2, -0.55), p.at(-0.95, -0.55)], outfit.panel);
          p.wrapped(() => p.fill(outfit.panel, (0.25 - 1.15 / (2 * Math.PI)) * W, 0, (2.3 / (2 * Math.PI)) * W, p.y(0.35)));
          p.shape([p.at(-0.48, -0.27), p.at(0.1, -0.27), p.at(0.48, 0.34), p.at(-0.1, 0.34)], outfit.mark);
          p.neck(crew(), skin);
          p.sleeve((c) => {
            c.fillStyle = outfit.mark;
            c.fillRect(400, -64, 12, 128);
            c.fillStyle = outfit.panel;
            c.fillRect(420, -64, 92, 128);
          });
        }),
        sleeves: { to: 0.46, loose: 0.06 },
        trims: (f, b) => void b.add(neckband(f), {}, outfit.panel),
      };
    case 'bare':
      return { ...base, sleeves: null };
  }
}

/** Muscles for a bare torso (how far out they stand at each point). */
export function physique(a: number, y: number, tint: THREE.Color): number {
  const front = smoothstep(0.1, 0.5, Math.cos(a));
  const x = Math.abs(Math.sin(a));
  const chest = 0.12 * bell(x - 0.4, 0.27) * bell(y - 0.24, 0.3) - 0.035 * bell(x, 0.07) * bell(y - 0.25, 0.42);
  const under = bell(y + 0.12 + 0.12 * bell(x - 0.4, 0.3), 0.05) * bell(x - 0.4, 0.3);
  const abs = bell(x, 0.05) * smoothstep(-1.7, -1.4, y) * smoothstep(0, -0.2, y);
  const rows = (bell(y + 0.42, 0.045) + bell(y + 0.78, 0.045) + bell(y + 1.14, 0.045)) * bell(x - 0.19, 0.19);
  const flank = bell(x - 0.47, 0.06) * bell(y + 0.85, 0.55);
  const lines = under + 0.8 * abs + rows + 0.7 * flank;
  tint.multiplyScalar(1 - front * (0.16 * lines + 0.1 * bell(x, 0.32) * bell(y - 0.42, 0.22)));
  // Shoulder blades and spine.
  const back = smoothstep(0.1, 0.5, -Math.cos(a));
  return front * (chest - 0.024 * lines) + back * (0.05 * bell(x - 0.45, 0.25) * bell(y - 0.2, 0.35) - 0.04 * bell(x, 0.08) * bell(y + 0.3, 1.2));
}

/** A necklace (metal): a chain, with a khomsa or a pearl hanging from it. */
export function addNecklace(b: Batch, fig: Figure, kind: 'khomsa' | 'pearl' | 'chain', gold: string) {
  const low = kind === 'chain' ? 0.5 : 0.44;
  b.add(fig.bar((a) => mix(1.0, low, Math.pow(Math.cos(a / 2) ** 2, 2.6)), kind === 'chain' ? 0.032 : 0.017, { lift: 0.03, steps: 80, sides: 6 }), {}, gold);
  const p = fig.at(0, low, 0.045);
  if (kind === 'pearl') b.add(new THREE.SphereGeometry(0.06, 16, 12), { at: [p.x, p.y - 0.07, p.z] }, '#fff4e2');
  if (kind !== 'khomsa') return;
  // The hand of Fatima: three fingers, a thumb on either side.
  b.frame({ at: [p.x, p.y - 0.14, p.z], turn: [-0.22, 0, 0], scale: 1.15 });
  b.add(new THREE.SphereGeometry(0.085, 18, 12), { scale: [1, 1.05, 0.3] }, gold);
  for (const [x, y, len] of [[0, 0.12, 0.1], [-0.05, 0.1, 0.08], [0.05, 0.1, 0.08]] as const) b.add(new THREE.CapsuleGeometry(0.024, len, 3, 8), { at: [x, y, 0], scale: [1, 1, 0.7] }, gold);
  for (const s of [-1, 1]) b.add(new THREE.CapsuleGeometry(0.022, 0.06, 3, 8), { at: [s * 0.098, 0.03, 0], turn: [0, 0, -s * 0.75], scale: [1, 1, 0.7] }, gold);
  b.add(new THREE.SphereGeometry(0.03, 12, 8), { at: [0, 0, -0.022] }, '#2f7fd0');
  b.frame(null);
}

/** A wristwatch, on the arm between cuff and hand (metal). */
export function addWatch(b: Batch, curve: THREE.Curve<THREE.Vector3>, kind: 'gold' | 'smart') {
  const gold = kind === 'gold';
  const t = 0.9;
  b.add(armRing(curve, t, 0.165, gold ? 0.12 : 0.15, 0.03), {}, gold ? '#e2b13c' : '#232228');
  const c = curve.getPoint(t);
  const along = curve.getTangent(t);
  const side = new THREE.Vector3(1, 0, 0).addScaledVector(along, -along.x).normalize();
  const up = new THREE.Vector3().crossVectors(along, side);
  // (Its face looks up from the back of the wrist.)
  const m = new THREE.Matrix4().makeBasis(side, up, new THREE.Vector3().crossVectors(side, up)).setPosition(c.addScaledVector(up, 0.2));
  if (gold) {
    b.add(new THREE.CylinderGeometry(0.135, 0.145, 0.05, 28), m, '#e2b13c');
    b.add(new THREE.CylinderGeometry(0.108, 0.108, 0.06, 28), m, '#20202a');
  } else {
    b.add(limb(new THREE.LineCurve3(new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, 0.035, 0)), { cols: 24, rows: 6, radius: (k, a) => 0.15 * Math.pow(Math.pow(Math.abs(Math.cos(a)), 5) + Math.pow(Math.abs(Math.sin(a)), 5), -0.2) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(k * 2 - 1), 5))) }), m, '#17171d');
  }
}
