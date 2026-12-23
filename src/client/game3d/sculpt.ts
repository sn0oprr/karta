/** Smooth shapes for the characters: surfaces given by a function, and locks of hair (or cloth) along a path. */
import * as THREE from 'three';

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A bell curve: 1 at 0, fading out over about `width`. */
export const bell = (x: number, width: number): number => Math.exp(-(x * x) / (width * width));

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
  const index: number[] = [];
  let volume = 0;
  const at = (k: number, o: THREE.Vector3) => o.fromArray(pos, k * 3);
  const [q, r, s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * w + j;
      const b = a + w;
      index.push(a, a + 1, b, b, a + 1, b + 1);
      volume += at(a, q).dot(at(a + 1, r).cross(at(b, s))) + at(b, q).dot(at(a + 1, r).cross(at(b + 1, s)));
    }
  }
  if (volume < 0) for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const nor = geo.attributes.normal!;
  const share = (ks: number[]) => {
    p.set(0, 0, 0);
    for (const k of ks) p.add(q.fromBufferAttribute(nor, k));
    p.normalize();
    for (const k of ks) nor.setXYZ(k, p.x, p.y, p.z);
  };
  if (closed) for (let i = 0; i <= rows; i++) share([i * w, i * w + cols]);
  for (const i of [0, rows]) {
    if (at(i * w, q).distanceToSquared(at(i * w + (cols >> 1), r)) < 1e-9) share(Array.from({ length: w }, (_, j) => i * w + j));
  }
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
  const steps = o.steps ?? 10;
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
  return grid(o.sides ?? 7, steps, true, (u, v, p, tint) => {
    const f = frames[Math.round(v * steps)]!;
    const a = u * Math.PI * 2;
    const up = Math.sin(a);
    p.copy(f.c)
      .addScaledVector(f.across, Math.cos(a) * o.width * f.k)
      .addScaledVector(f.out, up * o.depth * f.k);
    tint.multiplyScalar(mix(root, tip, v) * mix(0.5, 1, smoothstep(-0.7, 0.75, up)));
  });
}
