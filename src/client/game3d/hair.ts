/**
 * Hair, beards and moustaches: sculpted in clumps and locks rather than single strands, as on a good
 * toy. Everything goes into one batch, coloured by its vertices, under one material.
 */
import * as THREE from 'three';
import { Batch } from './batch';
import { type HeadShape, direction } from './head';
import { noiseField, normalMap, sequence, surface } from './materials';
import { bell, grid, lock, mix, pointed, smoothstep } from './sculpt';

let strands: THREE.DataTexture | null = null;

/** Fine strands run along V. */
export function hairMaterial(): THREE.MeshStandardMaterial {
  strands ??= normalMap(noiseField(128, [26, 2], 3, 31), [128, 128], 2.6);
  const mat = surface('#ffffff', { normalMap: strands, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.5, fuzz: 0.4, rim: 0.12 });
  mat.userData.shared = true; // (the strands are)
  return mat;
}

/** Repeatable random numbers for a name, so every copy of a character gets the same curls. */
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) % 2147483646 || 1;
}

/** Where the hair ends. Heights are on the unit sphere: 0 at the ears, 1 at the crown. */
export interface Hairline {
  /** Over the forehead (0.55 low … 0.75 receding). */
  front: number;
  /** End of the sideburns. */
  burn: number;
  /** At the back of the neck. */
  nape: number;
  /** Over the ear. */
  ear?: number;
  /** How far the temples recede. */
  recede?: number;
  /** How much higher it is in the middle of the forehead. */
  arch?: number;
}

/** How far inside the hairline `d` is (an angle; negative: bare skin). */
export function inHair(h: Hairline, d: THREE.Vector3): number {
  const a = Math.abs(Math.atan2(d.x, -d.z));
  const edge = (at: number) => {
    let y = h.front + (h.recede ?? 0) * bell(at - 0.66, 0.24) + (h.arch ?? 0) * bell(at, 0.42);
    y = mix(y, h.burn, smoothstep(0.96, 1.2, at));
    y = mix(y, h.ear ?? 0.23, smoothstep(1.36, 1.5, at));
    return Math.asin(mix(y, h.nape, smoothstep(1.8, 2.2, at)));
  };
  const lat = Math.asin(Math.min(1, Math.max(-1, d.y)));
  const slope = (edge(a + 0.02) - edge(a - 0.02)) / 0.04 / Math.max(0.2, Math.cos(lat));
  return (lat - edge(a)) / Math.hypot(1, slope);
}

/** The profile of an edge: rises steeply, then levels off. */
const rounded = (t: number): number => {
  const k = 1 - Math.min(1, Math.max(0, t));
  return Math.sqrt(1 - k * k);
};

/** Clumps side by side: round backs, sharp partings. */
const clump = (x: number): number => Math.sqrt(1 - Math.abs((((x % 1) + 1) % 1) * 2 - 1));
/** Clumps of two sizes, one over the other, as `n` large ones across (`along` bends them a little). */
const strandy = (across: number, along: number, n: number): number =>
  0.62 * clump(across * n + 0.3 * Math.sin(along * 4 + across * 17)) + 0.38 * clump(across * n * 2.3 - 0.35 * Math.sin(along * 5 - across * 29));

/** Rounded at the root and at the tip. */
const plump = (t: number): number => Math.sqrt(Math.min(1, t / 0.12)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (t - 0.62) / 0.38), 2)));

/** The colour of one lock among others. */
const varied = (color: string, k: number): THREE.Color => new THREE.Color(color).multiplyScalar(k);

interface Cap {
  line: (d: THREE.Vector3) => number;
  /** Thickness of the hair in the direction `d`. */
  lift: (d: THREE.Vector3) => number;
  /** The strands run from here (the crown, a parting, a bun). */
  pole?: THREE.Vector3;
  /** Clumps all around, and how deep they are parted. */
  clumps?: number;
  depth?: number;
  /** Turns the clumps around the pole on their way down, like a whorl. */
  twist?: number;
  cols?: number;
  rows?: number;
}

/** Hair lying on the head, down to the hairline. */
function cap(shape: HeadShape, o: Cap): THREE.BufferGeometry {
  const pole = o.pole ?? direction(Math.PI, 1.35);
  const e1 = new THREE.Vector3(1, 0, 0);
  const e2 = new THREE.Vector3().crossVectors(pole, e1).normalize();
  e1.crossVectors(e2, pole);
  const clumps = o.clumps ?? 18;
  const depth = o.depth ?? 0.03;
  const cols = o.cols ?? 90;
  const d = new THREE.Vector3();
  const aim = (a: number, th: number) =>
    d
      .copy(pole)
      .multiplyScalar(Math.cos(th))
      .addScaledVector(e1, Math.cos(a) * Math.sin(th))
      .addScaledVector(e2, Math.sin(a) * Math.sin(th));
  // How far down the hair reaches in each column.
  const ends = Array.from({ length: cols + 1 }, (_, j) => {
    const a = (j / cols) * Math.PI * 2;
    let th = 0.1;
    while (th < 2.9 && o.line(aim(a, th)) > 0) th += 0.06;
    let lo = th - 0.06;
    for (let i = 0; i < 7; i++) {
      const m = (lo + th) / 2;
      if (o.line(aim(a, m)) > 0) lo = m;
      else th = m;
    }
    return th;
  });
  const geo = grid(cols, o.rows ?? 20, true, (u, v, p, tint) => {
    const a = u * Math.PI * 2;
    // Rows gather at the edge, where the hair curves down to the skin.
    const th = ends[Math.round(u * cols)]! * (1 - Math.pow(1 - v, 1.5));
    aim(a, th);
    const inside = o.line(d);
    const ridge = clump((a / (Math.PI * 2)) * clumps + (o.twist ?? 0.6) * th + 0.12 * Math.sin(a * 5 + th * 4));
    const body = rounded(inside / 0.15);
    const spread = smoothstep(0.05, 0.5, th);
    p.copy(d).multiplyScalar(shape.skull(d) - 0.014 + body * (o.lift(d) + depth * spread * (ridge - 0.5)));
    tint.multiplyScalar(mix(1, mix(0.62, 1.1, ridge), spread) * mix(0.72, 1, body));
  });
  stretch(geo, clumps / 3, 1.4);
  return geo;
}

function stretch(geo: THREE.BufferGeometry, across: number, along: number) {
  const uv = geo.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * across, uv.getY(i) * along);
}

/** The same path, swinging from side to side and in and out. */
function wavy(path: readonly THREE.Vector3[], depth: number, waves: number, phase: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(path as THREE.Vector3[], false, 'centripetal');
  const n = Math.max(8, Math.round(waves * 9));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const p = curve.getPoint(t);
    const along = curve.getTangent(t);
    const up = p.clone().normalize();
    up.addScaledVector(along, -up.dot(along)).normalize();
    const across = along.cross(up);
    const k = depth * smoothstep(0, 0.22, t);
    const turn = t * waves * Math.PI * 2 + phase;
    return p.addScaledVector(across, Math.sin(turn) * k).addScaledVector(up, Math.cos(turn) * k * 0.6);
  });
}

interface Sweep {
  front: number;
  height: number;
  /** Combed to one side (+ the character's right). */
  side: number;
  count: number;
  width: number;
  rows?: number;
  /** How much the locks curl. */
  wave?: number;
}

const RIGHT = new THREE.Vector3(1, 0, 0);

/** Locks swept up from the forehead and back over the head. */
function sweep(b: Batch, shape: HeadShape, color: string, rand: () => number, o: Sweep) {
  const wave = o.wave ?? 0;
  const rows = o.rows ?? 1;
  for (let row = rows - 1; row >= 0; row--) {
    const lat = Math.asin(o.front) + row * 0.26;
    const count = o.count - row;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const a = mix(-0.88, 0.88, t) * (1 + 0.1 * row);
      const middle = 1 - (2 * t - 1) ** 2;
      const h = o.height * mix(0.5, 1, middle) * (0.88 + rand() * 0.24 + wave * 3 * (rand() - 0.4)) * (1 - 0.12 * row);
      const wide = o.width * (0.88 + rand() * 0.26);
      let path = ([[-0.02, 0], [0.12, 0.62], [0.42, 1], [0.8, 0.72], [1.15, 0.34], [1.45, 0.02]] as const).map(([up, k], n) => {
        // Side by side straight back, each a little further to the side as it goes.
        const d = direction(a, lat).applyAxisAngle(RIGHT, up);
        d.x += o.side * 0.05 * n * (0.8 + rand() * 0.4);
        return shape.over(d.normalize(), h * k + 0.02 + 0.03 * row);
      });
      if (wave) path = wavy(path, wave, 1.3 + rand() * 0.5, rand() * 6);
      b.add(lock(path, { width: wide, depth: wide * 0.62, steps: wave ? 20 : 14, sides: 9, shade: [0.72, 1.12] }), {}, varied(color, 0.94 + rand() * 0.16));
    }
  }
}

export interface Crop {
  /** Height of the hairline at the forehead, on the unit sphere. */
  front: number;
  /** Extra height on top. */
  volume: number;
  /** Size of a wave swept up over the forehead (0 = none). */
  wave?: number;
}

export function cropLine(c: { front: number }, bearded: boolean): Hairline {
  return { front: c.front, burn: bearded ? -0.16 : -0.02, nape: -0.56, recede: 0.03 };
}

interface Tufts {
  line: Hairline;
  count: number;
  /** Reach of a tuft (an angle), its half-width, and how far its tip stands off the head. */
  length: number;
  width: number;
  lift: number;
  /** Thickness of the hair they grow from. */
  base: (d: THREE.Vector3) => number;
  /** Lowest place they grow, on the unit sphere. */
  from: number;
  /** Combed to one side (− left). */
  side: number;
  /** 0 is neatly combed. */
  mess: number;
}

/** Tufts that lie over each other like shingles, growing away from the crown. */
function tufts(b: Batch, shape: HeadShape, color: string, rand: () => number, o: Tufts) {
  const crown = direction(Math.PI, 1.05);
  const d = new THREE.Vector3();
  const flow = new THREE.Vector3();
  const across = new THREE.Vector3();
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < o.count; i++) {
    const y = mix(0.995, o.from, (i + 0.5) / o.count);
    const ring = Math.sqrt(1 - y * y);
    d.set(Math.cos(i * golden) * ring, y, Math.sin(i * golden) * ring);
    const inside = inHair(o.line, d);
    if (inside < 0.005) continue;
    flow.copy(d).sub(crown);
    flow.x += o.side * (0.5 + 0.5 * Math.max(0, -d.z));
    flow.addScaledVector(d, -flow.dot(d)).normalize();
    across.crossVectors(flow, d).normalize();
    flow.addScaledVector(across, (rand() - 0.5) * 1.5 * o.mess).normalize();
    // Those along the forehead grow up and back from it.
    const edge = smoothstep(0.36, 0.1, inside) * smoothstep(-0.2, -0.45, d.z);
    if (edge > 0.5) flow.multiplyScalar(-1).addScaledVector(across, o.side + (rand() - 0.5) * 0.8).normalize();
    const len = o.length * (0.82 + rand() * 0.36) * (1 - 0.25 * edge);
    const up = o.lift * (0.75 + rand() * 0.5 * (1 + o.mess)) * (1 + 0.55 * edge);
    const base = o.base(d);
    const at = (t: number, lift: number) => shape.over(new THREE.Vector3().copy(d).multiplyScalar(Math.cos(t * len)).addScaledVector(flow, Math.sin(t * len)), lift);
    const path = [at(0, base * 0.4), at(0.38, base + up * 0.62), at(0.74, base + up), at(1.02, base + up * mix(0.72, 1.3, edge))];
    b.add(lock(path, { width: o.width * (0.85 + rand() * 0.35), depth: o.width * 0.5, steps: 8, sides: 7, taper: (t) => Math.sqrt(Math.min(1, t / 0.2)) * Math.pow(1 - t, 0.42), shade: [0.62, 1.16] }), {}, varied(color, 0.92 + rand() * 0.2));
  }
}

/** Short hair: tousled tufts, or (with `wave`) long enough on top to be swept up and curl. */
export function cropHair(b: Batch, shape: HeadShape, color: string, c: Crop, line: Hairline, seed: number) {
  const rand = sequence(seed);
  const wave = c.wave ?? 0;
  // Thin towards the forehead, where the locks begin.
  const lift = (d: THREE.Vector3) => 0.02 + (0.035 + c.volume * 0.75 * Math.pow(Math.max(0, d.y), 1.3)) * smoothstep(0, 0.4, inHair(line, d) + 0.25 * smoothstep(-0.4, 0, d.z));
  const inset = wave ? 0.03 : 0.05;
  b.add(cap(shape, { line: (d) => inHair(line, d) - inset * smoothstep(0, -0.4, d.z) * smoothstep(0.3, 0.5, d.y), lift, clumps: 24, depth: 0.03, twist: 1.1 }), {}, varied(color, 0.92));
  if (wave) {
    sweep(b, shape, color, rand, { front: c.front + 0.03, height: 0.1 + 0.2 * wave, side: 0.75, count: 9, width: 0.15 + 0.03 * wave, rows: 3, wave: 0.03 + 0.045 * wave });
    return;
  }
  tufts(b, shape, color, rand, { line, count: 130, length: 0.33, width: 0.105, lift: 0.055 + c.volume * 0.25, base: lift, from: 0.34, side: 0.3, mess: 0.35 });
}

/** The café regular's quiff: short at the sides, a big soft wave on top. */
export function quiffHair(b: Batch, shape: HeadShape, color: string, line: Hairline, seed: number) {
  b.add(cap(shape, { line: (d) => inHair(line, d), lift: (d) => 0.055 + 0.1 * Math.max(0, d.y), clumps: 26, depth: 0.022, twist: 0.8 }), {}, color);
  sweep(b, shape, color, sequence(seed), { front: line.front + 0.03, height: 0.4, side: 1.3, count: 9, width: 0.225 });
}

export interface Curly {
  /** Curl radius. */
  size: number;
  /** Extra height on top of the head. */
  lift: number;
  /** Height of the hairline at the forehead, on the unit sphere (0.55 low … 0.75 receding). */
  front: number;
}

/** One curl wound like a snail shell, its axis along +Y. (There are many: only big ones are fine-grained.) */
function ringlet(r: number, rand: () => number): THREE.BufferGeometry {
  const start = rand() * Math.PI * 2;
  const turns = (r < 0.2 ? 1.2 : 1.45) * (rand() < 0.5 ? -1 : 1);
  const [sides, rows] = r > 0.26 ? [9, 22] : r > 0.2 ? [7, 16] : [6, 12];
  const steps = 13;
  const path = Array.from({ length: steps }, (_, i) => {
    const s = i / (steps - 1);
    const a = start + turns * s * Math.PI * 2;
    const out = r * (0.92 - 0.78 * s);
    return new THREE.Vector3(Math.cos(a) * out, r * (0.02 + 0.52 * s), Math.sin(a) * out);
  });
  const curve = new THREE.CatmullRomCurve3(path);
  const c = new THREE.Vector3();
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const n = new THREE.Vector3();
  return grid(sides, rows, true, (u, v, p, tint) => {
    curve.getPoint(v, c);
    curve.getTangent(v, along);
    side.crossVectors(along, up).normalize();
    n.crossVectors(side, along).normalize();
    const a = u * Math.PI * 2;
    const k = r * mix(0.45, 0.28, v) * Math.sqrt(Math.min(1, v / 0.1)) * Math.sqrt(Math.max(0, Math.min(1, (1 - v) / 0.12)));
    p.copy(c).addScaledVector(side, Math.cos(a) * k).addScaledVector(n, Math.sin(a) * k);
    tint.multiplyScalar(mix(0.5, 1.12, smoothstep(-0.25 * r, 0.75 * r, p.y)));
  });
}

const UP = new THREE.Vector3(0, 1, 0);

/** Curls all over the hair, evenly spread. */
function curls(b: Batch, shape: HeadShape, color: string, rand: () => number, o: { size: number; line: Hairline; lift: (d: THREE.Vector3) => number }) {
  const shell = 1.14 + o.size * 0.4;
  const n = Math.round(((4 * shell * shell) / (o.size * o.size)) * 1.12);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const d = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const ring = Math.sqrt(1 - y * y);
    d.set(Math.cos(i * golden) * ring, y, Math.sin(i * golden) * ring);
    const size = o.size * (0.86 + rand() * 0.3);
    const inside = inHair(o.line, d);
    if (inside < 0.02) continue;
    // Smaller and flatter along the edge.
    const near = smoothstep(0.28, 0.02, inside);
    const p = shape.over(d, o.lift(d) * (1 - 0.6 * near) + o.size * 0.1);
    q.setFromUnitVectors(UP, d);
    m.compose(p, q, new THREE.Vector3(1, 1, 1).multiplyScalar(1 - 0.24 * near));
    b.add(ringlet(size * 1.16, rand), m, varied(color, 0.9 + rand() * 0.22));
  }
}

/** Curly hair, taller on top with `lift`. */
export function curlyHair(b: Batch, shape: HeadShape, color: string, c: Curly, line: Hairline, seed: number) {
  const lift = (d: THREE.Vector3) => 0.03 + c.lift * 0.85 * Math.pow(Math.max(0, d.y), 1.5);
  // (What is underneath fills the gaps between curls, and stays behind them at the edge.)
  b.add(cap(shape, { line: (d) => inHair(line, d) - 0.05, lift, clumps: 14, depth: 0.02, cols: 56, rows: 14 }), {}, varied(color, 0.6));
  curls(b, shape, color, sequence(seed), { size: c.size, line, lift });
}

/** A cloud of big curls round the face and down to the jaw. */
export function cloudHair(b: Batch, shape: HeadShape, color: string, seed: number) {
  const line: Hairline = { front: 0.6, burn: -0.32, nape: -0.75, ear: -0.45, arch: 0.06 };
  const lift = (d: THREE.Vector3) => 0.1 + 0.16 * Math.max(0, d.y) + 0.12 * smoothstep(0.4, -0.4, d.y);
  b.add(cap(shape, { line: (d) => inHair(line, d) - 0.06, lift, clumps: 12, depth: 0.03, cols: 60, rows: 16 }), {}, varied(color, 0.55));
  curls(b, shape, color, sequence(seed), { size: 0.27, line, lift });
}

interface Falling {
  /** The locks start this far round from the face on the left and on the right. */
  from: readonly [number, number];
  count: number;
  layers: number;
  /** Height where they end, from the middle of the head. */
  end: number;
  width: number;
  /** Depth and number of the waves. */
  wave: number;
  waves: number;
  /** Extra volume beside the jaw. */
  puff: number;
}

/** Long hair: wide locks fall over the head, then hang in waves, neighbours nearly in step. */
function falling(b: Batch, shape: HeadShape, color: string, rand: () => number, o: Falling) {
  const [left, right] = o.from;
  for (let layer = 0; layer < o.layers; layer++) {
    for (let i = 0; i < o.count; i++) {
      const a = mix(right, Math.PI * 2 - left, (i + (layer % 2) * 0.5) / (o.count - 1 + (layer % 2)));
      const phase = a * 1.7 + layer * 1.3 + rand() * 0.9;
      const lift = 0.06 + 0.06 * layer;
      const path = [1.15, 0.8, 0.42].map((lat) => shape.over(direction(a, lat), lift + o.puff * 0.45 * smoothstep(1.1, 0.3, lat)));
      const r = shape.skull(direction(a, 0)) + lift;
      // The upper layers end first.
      const end = o.end * (1 - 0.13 * layer) * (0.94 + rand() * 0.1);
      const steps = 8;
      for (let k = 1; k <= steps; k++) {
        const t = k / steps;
        const y = mix(0.2, end, t);
        const out = r + o.puff * Math.sin(Math.PI * smoothstep(0.75, -1.7, y)) - 0.1 * t * t;
        const sway = o.wave * smoothstep(0, 0.3, t) * Math.sin(t * o.waves * Math.PI * 2 + phase);
        const swell = o.wave * 0.7 * smoothstep(0, 0.3, t) * Math.cos(t * o.waves * Math.PI * 2 + phase);
        path.push(new THREE.Vector3(Math.sin(a) * (out + swell) + Math.cos(a) * sway, y, -Math.cos(a) * (out + swell) + Math.sin(a) * sway));
      }
      const wide = o.width * (0.9 + rand() * 0.25);
      b.add(lock(path, { width: wide, depth: wide * 0.56, steps: 26, sides: 9, taper: plump, shade: [0.8, 1.1] }), {}, varied(color, 0.88 + rand() * 0.24));
    }
  }
}

/** Long wavy hair to the shoulders, parted in the middle. */
export function maneHair(b: Batch, shape: HeadShape, color: string, seed: number) {
  const line: Hairline = { front: 0.66, burn: 0.12, nape: -0.7, ear: 0.24, arch: 0.05 };
  b.add(cap(shape, { line: (d) => inHair(line, d) - 0.03, lift: (d) => 0.08 + 0.1 * Math.max(0, d.y), pole: direction(0, 1.25), clumps: 18, depth: 0.05, twist: 0.2 }), {}, varied(color, 0.85));
  const rand = sequence(seed);
  falling(b, shape, color, rand, { from: [1.5, 1.5], count: 9, layers: 3, end: -1.45, width: 0.29, wave: 0.15, waves: 1.7, puff: 0.32 });
  // Waves sweep off the forehead on both sides of the parting, then down past the cheeks.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      const out = 0.03 * k;
      const path = [
        shape.over(direction(s * 0.03, 0.82 + k * 0.2), 0.05),
        shape.over(direction(s * (0.3 + 0.04 * k), 0.92 + k * 0.17), 0.24 - 0.02 * k),
        shape.over(direction(s * (0.8 + 0.05 * k), 0.74 + k * 0.13), 0.25 + out),
        shape.over(direction(s * (1.12 + 0.08 * k), 0.38 + k * 0.08), 0.2 + out),
        shape.over(direction(s * (1.2 + 0.12 * k), 0.02), 0.3 + out),
        shape.over(direction(s * (1.3 + 0.12 * k), -0.32), 0.24 + out),
        shape.over(direction(s * (1.27 + 0.12 * k), -0.6), 0.42 + out),
        shape.over(direction(s * (1.38 + 0.12 * k), -0.82), 0.42 + out),
      ];
      b.add(lock(wavy(path, 0.085, 2.1, 2.2 + 1.1 * k + (s > 0 ? 0.7 : 0)), { width: 0.21 - 0.012 * k, depth: 0.14, steps: 34, sides: 9, taper: plump, shade: [0.92, 1.08] }), {}, varied(color, 0.92 + rand() * 0.2));
    }
  }
}

/** Long smooth hair: a side parting, a fringe swept across, tucked behind one ear. */
export function longHair(b: Batch, shape: HeadShape, color: string, seed: number) {
  const line: Hairline = { front: 0.6, burn: 0.02, nape: -0.75, ear: 0.22, arch: 0.06 };
  const parting = direction(0.42, 1.12);
  b.add(cap(shape, { line: (d) => inHair(line, d), lift: (d) => 0.08 + 0.07 * Math.max(0, d.y), pole: parting, clumps: 22, depth: 0.034, twist: 0.1 }), {}, varied(color, 0.9));
  const rand = sequence(seed);
  falling(b, shape, color, rand, { from: [1.3, 1.62], count: 10, layers: 3, end: -1.62, width: 0.27, wave: 0.07, waves: 1.2, puff: 0.16 });
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const path = [
      shape.over(direction(0.44 - 0.05 * i, 1.02 + 0.06 * i), 0.06),
      shape.over(direction(0.12 - 0.12 * i, 0.94 + 0.02 * i), 0.17 + 0.02 * i),
      shape.over(direction(-0.42 - 0.12 * i, 0.78 - 0.02 * i), 0.2),
      shape.over(direction(-0.9 - 0.08 * i, 0.48), 0.19),
      shape.over(direction(-1.16 - 0.07 * i, 0.1 - 0.05 * t), 0.17),
      shape.over(direction(-1.28 - 0.07 * i, -0.3 - 0.05 * t), 0.2),
      shape.over(direction(-1.3 - 0.07 * i, -0.62 - 0.05 * t), 0.34),
      shape.over(direction(-1.4 - 0.07 * i, -0.86), 0.42),
    ];
    b.add(lock(path, { width: 0.17, depth: 0.1, steps: 26, sides: 9, taper: plump, shade: [0.9, 1.08] }), {}, varied(color, 0.94 + rand() * 0.18));
  }
}

/** Hair combed back into a bun, with a loose curl at each temple. */
export function bunHair(b: Batch, shape: HeadShape, color: string) {
  const line: Hairline = { front: 0.55, burn: 0.1, nape: -0.55, ear: 0.23, arch: 0.09 };
  const at = direction(Math.PI, 1.2);
  b.add(cap(shape, { line: (d) => inHair(line, d), lift: () => 0.075, pole: at, clumps: 26, depth: 0.032, twist: 0 }), {}, color);
  const m = new THREE.Matrix4().compose(shape.over(at, 0.3), new THREE.Quaternion().setFromUnitVectors(UP, at), new THREE.Vector3(1, 1, 1));
  // Wound round itself.
  const bun = grid(60, 22, true, (u, v, p, tint) => {
    const a = u * Math.PI * 2;
    const t = v * Math.PI;
    const ridge = clump((a / (Math.PI * 2)) * 5 + v * 2.6);
    const r = 0.45 * (1 + 0.1 * (ridge - 0.5) * Math.sin(t));
    p.set(Math.cos(a) * Math.sin(t) * r, Math.cos(t) * r * 0.86, Math.sin(a) * Math.sin(t) * r);
    tint.multiplyScalar(mix(0.6, 1.1, ridge) * mix(0.6, 1, smoothstep(-0.9, 0, Math.cos(t))));
  });
  stretch(bun, 9, 1.5);
  b.add(bun, m, color);
  for (const s of [-1, 1]) {
    const path = [shape.over(direction(s * 1.06, 0.42), 0.05), shape.over(direction(s * 1.14, 0.12), 0.07), shape.over(direction(s * 1.12, -0.18), 0.07), shape.over(direction(s * 1.04, -0.4), 0.05), shape.over(direction(s * 1.1, -0.55), 0.06)];
    b.add(lock(path, { width: 0.05, depth: 0.04, steps: 14, sides: 6 }), {}, color);
  }
}

/** Short hair pressed flat, to show from under a hat. */
export function underHat(b: Batch, shape: HeadShape, color: string, line: Hairline) {
  b.add(cap(shape, { line: (d) => inHair(line, d), lift: () => 0.05, clumps: 26, depth: 0.026, twist: 0.5, rows: 16 }), {}, color);
}

interface Patch {
  /** Azimuths where it begins and ends. */
  from: number;
  to: number;
  /** Its upper and lower edge, as angles from the crown. */
  top: (a: number) => number;
  bottom: (a: number) => number;
  lift: (a: number, t: number) => number;
  clumps: number;
  cols: number;
  rows: number;
  /** Rounded off at both ends too. */
  ends?: boolean;
}

function patch(shape: HeadShape, o: Patch): THREE.BufferGeometry {
  const d = new THREE.Vector3();
  const geo = grid(o.cols, o.rows, false, (u, v, p, tint) => {
    const a = mix(o.from, o.to, u);
    const t = 0.5 - 0.5 * Math.cos(v * Math.PI);
    const ridge = strandy(u, v, o.clumps);
    // Clumps end one by one along the lower edge.
    const bottom = o.bottom(a) + 0.05 * (ridge - 0.45);
    const th = mix(o.top(a), bottom, t);
    d.set(Math.sin(a) * Math.sin(th), Math.cos(th), -Math.cos(a) * Math.sin(th));
    let edge = rounded(t / 0.2) * rounded((1 - t) / 0.14);
    if (o.ends) edge *= rounded(Math.min(u, 1 - u) / 0.12);
    p.copy(d).multiplyScalar(shape.skull(d) - 0.014 + edge * (o.lift(a, t) + 0.03 * (ridge - 0.5)));
    tint.multiplyScalar(mix(0.66, 1.1, ridge) * mix(0.7, 1, edge));
  });
  stretch(geo, o.clumps / 3, 0.8);
  return geo;
}

/** A horseshoe of hair around a bald head. */
export function horseshoeHair(b: Batch, shape: HeadShape, color: string) {
  // (`k` runs from the back of the head, 0, to the temples.)
  const bottom = (a: number) => {
    const k = Math.abs(a - Math.PI);
    return Math.acos(mix(mix(-0.58, 0.24, smoothstep(0.9, 1.3, k)), -0.08, smoothstep(1.66, 1.8, k)));
  };
  const top = (a: number) => Math.acos(mix(0.62, 0.2, Math.pow(Math.min(1, Math.abs(a - Math.PI) / 2.1), 2.4)));
  const thick = (a: number) => mix(0.025, 0.11, smoothstep(2.1, 1.45, Math.abs(a - Math.PI)));
  b.add(patch(shape, { from: 1.02, to: Math.PI * 2 - 1.02, top, bottom, lift: thick, clumps: 26, cols: 120, rows: 14, ends: true }), {}, color);
}

export interface Beard {
  color: string;
  /** full: cheeks, jaw and chin; short: the same, trimmed close; goatee: the chin only. */
  style: 'full' | 'short' | 'goatee';
  /** Thickness (1 = normal). */
  size?: number;
}

/** A beard along the jaw, from sideburn to sideburn, joining the moustache around the mouth. */
export function addBeard(b: Batch, shape: HeadShape, o: Beard) {
  const k = o.size ?? 1;
  const P = Math.PI;
  if (o.style === 'goatee') {
    // An oval tuft on the chin, and a touch under the lip.
    const half = (a: number) => 0.062 * P * Math.sqrt(Math.max(0, 1 - (a / 0.25) ** 2));
    b.add(
      patch(shape, {
        from: -0.25,
        to: 0.25,
        top: (a) => P * 0.79 - half(a),
        bottom: (a) => P * 0.79 + half(a),
        lift: (a, t) => (0.05 + 0.1 * bell(a, 0.16) * smoothstep(0.05, 0.7, t)) * k,
        clumps: 6,
        cols: 40,
        rows: 14,
      }),
      {},
      o.color,
    );
    b.add(lock([-0.655, -0.7, -0.76].map((y) => shape.at(0, y, 0.004)), { width: 0.05, depth: 0.03, steps: 6, sides: 7 }), {}, o.color);
    return;
  }
  const short = o.style === 'short';
  const reach = 1.42;
  const thick = (short ? 0.04 : 0.1) * k;
  const chin = (short ? 0.02 : 0.085) * k;
  b.add(
    patch(shape, {
      from: -reach,
      to: reach,
      top: (a) => {
        const x = Math.abs(a);
        // Under the lip, round the corner of the mouth, up the cheek to the ear.
        const lip = P * (0.712 - 0.05 * Math.min(1, x / 0.3) ** 2);
        const cheek = P * mix(0.6 - 0.012 * k, 0.55, smoothstep(0.4, 0.95, x));
        return mix(mix(lip, cheek, smoothstep(0.24, 0.46, x)), P * 0.44, smoothstep(1.0, 1.34, x));
      },
      // Full under the chin: it is the head's own outline, not the edge, that rounds it off.
      bottom: (a) => P * mix(0.915, 0.66, smoothstep(0.62, reach, Math.abs(a))),
      lift: (a, t) => 0.018 + thick * mix(0.45, 1, smoothstep(0, 0.4, t)) + chin * bell(a, 0.75) * smoothstep(0.15, 0.75, t),
      clumps: 26,
      cols: 170,
      rows: 18,
      ends: true,
    }),
    {},
    o.color,
  );
}

export type MoustacheShape = 'droopy' | 'handlebar' | 'full' | 'bushy' | 'thin';

/** One half of each moustache, from the middle outwards: [x, y, lift] over the face. */
const MOUSTACHES: Record<MoustacheShape, { path: [number, number, number][]; width: number; depth: number; taper?: (t: number) => number }> = {
  droopy: { path: [[-0.03, -0.275, 0.05], [0.15, -0.28, 0.075], [0.33, -0.36, 0.07], [0.43, -0.5, 0.05], [0.46, -0.63, 0.04]], width: 0.105, depth: 0.1 },
  handlebar: { path: [[-0.03, -0.28, 0.05], [0.14, -0.31, 0.075], [0.32, -0.33, 0.08], [0.47, -0.26, 0.1], [0.52, -0.14, 0.12], [0.45, -0.07, 0.13]], width: 0.1, depth: 0.09, taper: (t) => pointed(t) * mix(1, 0.62, t) },
  // (It grows into a beard at the corners of the mouth.)
  full: { path: [[-0.04, -0.285, 0.03], [0.14, -0.3, 0.05], [0.3, -0.37, 0.048], [0.385, -0.48, 0.035], [0.41, -0.6, 0.015]], width: 0.096, depth: 0.064, taper: (t) => Math.sqrt(Math.min(1, t / 0.12)) * mix(1, 0.62, t) },
  bushy: { path: [[-0.05, -0.285, 0.05], [0.13, -0.3, 0.085], [0.32, -0.365, 0.08], [0.47, -0.43, 0.05]], width: 0.13, depth: 0.12 },
  thin: { path: [[0.02, -0.31, 0.012], [0.11, -0.31, 0.018], [0.23, -0.36, 0.016], [0.3, -0.43, 0.01]], width: 0.042, depth: 0.028 },
};

export function addMoustache(b: Batch, shape: HeadShape, color: string, kind: MoustacheShape) {
  const m = MOUSTACHES[kind];
  const taper = m.taper ?? pointed;
  if (kind === 'thin') {
    for (const s of [-1, 1]) b.add(lock(m.path.map(([x, y, lift]) => shape.at(s * x, y, lift)), { width: m.width, depth: m.depth, steps: 12, sides: 7 }), {}, color);
    return;
  }
  // Combed out from the middle: a long lock on top, shorter ones below and above it.
  for (const s of [-1, 1]) {
    for (const [reach, drop, wide, out] of [[1, 0, 1, 0], [0.86, -0.036, 0.72, 0.004], [0.62, 0.03, 0.7, 0.012]] as const) {
      const curve = new THREE.CatmullRomCurve3(m.path.map(([x, y, lift]) => new THREE.Vector3(x, y, lift)));
      const path = Array.from({ length: 6 }, (_, i) => {
        const p = curve.getPoint((i / 5) * reach);
        return shape.at(s * p.x, p.y + drop * smoothstep(0, 0.3, i / 5), p.z + out);
      });
      b.add(lock(path, { width: m.width * wide * 0.86, depth: m.depth * wide, steps: 16, sides: 9, taper: reach < 1 ? pointed : taper, shade: [0.8, 1.08] }), {}, varied(color, reach < 1 ? 1.1 : 0.96));
    }
  }
}
