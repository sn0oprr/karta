/** Smooth shapes for the characters: surfaces given by a function, and locks of hair (or cloth) along a path. */
import * as THREE from 'three';
import { detail } from './quality';

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A bell curve: 1 at 0, fading out over about `width`. */
export const bell = (x: number, width: number): number => Math.exp(-(x * x) / (width * width));

/** How many steps a curve gets on this device, for `n` on a desktop. */
export const facets = (n: number): number => Math.max(4, Math.round(n * detail.shape));

/** Where the surface is at (u, v), both 0…1, and how the light falls on it there (white: as it is). */
export type Sculptor = (u: number, v: number, p: THREE.Vector3, tint: THREE.Color) => void;

/**
 * A surface of `cols` × `rows` quads. `closed` surfaces meet themselves again at u = 1 without a seam;
 * a first or last row gathered in one point makes a smooth pole. The surface faces away from the
 * origin (or, when it is closed on all sides, outwards).
 */
export function grid(cols: number, rows: number, closed: boolean, sculpt: Sculptor): THREE.BufferGeometry {
  const w = cols + 1;
  const n = w * (rows + 1);
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      const k = i * w + j;
      c.setRGB(1, 1, 1);
      sculpt(closed && j === cols ? 0 : j / cols, i / rows, p, c);
      p.toArray(pos, k * 3);
      c.toArray(col, k * 3);
      uv[k * 2] = j / cols;
      uv[k * 2 + 1] = i / rows;
    }
  }
  const index = new Uint16Array(cols * rows * 6);
  const nor = new Float32Array(n * 3);
  let volume = 0;
  let ix = 0;
  /** Adds a triangle: its area, along its normal, to the corners' normals, and its share of the volume within. */
  const face = (ka: number, kb: number, kc: number) => {
    index[ix++] = ka;
    index[ix++] = kb;
    index[ix++] = kc;
    const [a, b, d] = [ka * 3, kb * 3, kc * 3];
    const [ax, ay, az] = [pos[a]!, pos[a + 1]!, pos[a + 2]!];
    const [ux, uy, uz] = [pos[b]! - ax, pos[b + 1]! - ay, pos[b + 2]! - az];
    const [vx, vy, vz] = [pos[d]! - ax, pos[d + 1]! - ay, pos[d + 2]! - az];
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    volume += ax * x + ay * y + az * z;
    for (const k of [a, b, d]) {
      nor[k]! += x;
      nor[k + 1]! += y;
      nor[k + 2]! += z;
    }
  };
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * w + j;
      face(a, a + 1, a + w);
      face(a + w, a + 1, a + w + 1);
    }
  }
  const out = volume < 0 ? -1 : 1;
  if (out < 0) for (let i = 0; i < ix; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
  for (let k = 0; k < nor.length; k += 3) p.fromArray(nor, k).normalize().multiplyScalar(out).toArray(nor, k);
  /** One normal for points that lie in the same place. */
  const share = (first: number, step: number, count: number) => {
    p.set(0, 0, 0);
    for (let i = 0; i < count; i++) p.add(q.fromArray(nor, (first + i * step) * 3));
    p.normalize();
    for (let i = 0; i < count; i++) p.toArray(nor, (first + i * step) * 3);
  };
  const q = new THREE.Vector3();
  const r = new THREE.Vector3();
  if (closed) for (let i = 0; i <= rows; i++) share(i * w, cols, 2);
  for (const i of [0, rows]) {
    if (q.fromArray(pos, i * w * 3).distanceToSquared(r.fromArray(pos, (i * w + (cols >> 1)) * 3)) < 1e-9) share(i * w, 1, w);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  return geo;
}

export interface Lock {
  /** Half-width, and half-thickness away from the head. */
  width: number;
  depth: number;
  steps?: number;
  sides?: number;
  /** Size along the way (0…1). By default round at the root and pointed at the tip. */
  taper?: (t: number) => number;
  /** The broad side faces away from here (by default the middle of the head). */
  from?: THREE.Vector3;
  /** Brightness at the root and at the tip. */
  shade?: readonly [number, number];
}

const MIDDLE = new THREE.Vector3();

export const pointed = (t: number): number => Math.sqrt(Math.min(1, t / 0.16)) * Math.pow(1 - t, 0.5);
/** The same at both ends. */
export const spindle = (t: number): number => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), 0.55);

/** A lock of hair along a path: flat, darker underneath, so that neighbours part in shade. */
export function lock(path: readonly THREE.Vector3[], o: Lock): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path as THREE.Vector3[], false, 'centripetal');
  const steps = facets(o.steps ?? 10);
  const taper = o.taper ?? pointed;
  const from = o.from ?? MIDDLE;
  const [root, tip] = o.shade ?? [0.8, 1.08];
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const c = curve.getPoint(i / steps);
    const along = curve.getTangent(i / steps);
    const out = c.clone().sub(from);
    out.addScaledVector(along, -out.dot(along)).normalize();
    return { c, out, across: along.cross(out).normalize(), k: taper(i / steps) };
  });
  return grid(facets(o.sides ?? 7), steps, true, (u, v, p, tint) => {
    const f = frames[Math.round(v * steps)]!;
    const a = u * Math.PI * 2;
    const up = Math.sin(a);
    p.copy(f.c)
      .addScaledVector(f.across, Math.cos(a) * o.width * f.k)
      .addScaledVector(f.out, up * o.depth * f.k);
    tint.multiplyScalar(mix(root, tip, v) * mix(0.5, 1, smoothstep(-0.7, 0.75, up)));
  });
}
