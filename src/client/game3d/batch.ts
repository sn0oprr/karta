/** Static scenery is made of many small parts, merged here so that each material costs one draw call. */
import * as THREE from 'three';
import { detail } from './quality';

export interface Placement {
  at?: [x: number, y: number, z: number];
  turn?: [x: number, y: number, z: number];
  scale?: number | [x: number, y: number, z: number];
}

const e = new THREE.Euler();
const q = new THREE.Quaternion();
const v = new THREE.Vector3();
const s = new THREE.Vector3();

export function placement(p: Placement, out = new THREE.Matrix4()): THREE.Matrix4 {
  const [x, y, z] = p.at ?? [0, 0, 0];
  const [a, b, c] = p.turn ?? [0, 0, 0];
  if (typeof p.scale === 'number') s.setScalar(p.scale);
  else if (p.scale) s.set(...p.scale);
  else s.setScalar(1);
  return out.compose(v.set(x, y, z), q.setFromEuler(e.set(a, b, c, 'YXZ')), s);
}

/** A turned shape: `profile` is [radius, height] from bottom to top along the outside. */
export function turned(profile: readonly (readonly [number, number])[], segments = 24, start = 0, length = Math.PI * 2): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
    start,
    length,
  );
}

/** Turned wood and cast metal: like `turned`, with the beads and hollows running into each other in curves. */
export function turnery(profile: readonly (readonly [number, number])[], segments = 24): THREE.LatheGeometry {
  const at = profile.map(([r, y]) => new THREE.Vector3(r, y, 0));
  const curve = new THREE.CatmullRomCurve3(at, false, 'centripetal');
  const steps = detail.shape < 1 ? 2 : 3;
  const points: [number, number][] = [];
  const chord = new THREE.Line3();
  for (let i = 0; i < at.length; i++) {
    points.push([at[i]!.x, at[i]!.y]);
    if (i === at.length - 1) break;
    chord.set(at[i]!, at[i + 1]!);
    for (let k = 1; k < steps; k++) {
      const p = curve.getPoint((i + k / steps) / (at.length - 1), new THREE.Vector3());
      // (Straight stretches need no more points.)
      if (chord.closestPointToPoint(p, true, v).distanceTo(p) > 0.004) points.push([Math.max(0, p.x), p.y]);
    }
  }
  return turned(points, segments);
}

/** A round bar bent through the given points. */
export function bent(points: readonly (readonly [number, number, number])[], radius: number, steps = points.length * 4, sides = 6): THREE.TubeGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps, radius, sides);
}

/** Like `bent`, with a radius that changes along the way (`t` 0…1): spouts, handles, tails, branches. */
export function tapered(points: readonly (readonly [number, number, number])[], radius: (t: number) => number, steps = points.length * 4, sides = 8): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, steps, 1, sides);
  const pos = geo.attributes.position!;
  const nor = geo.attributes.normal!;
  const c = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPointAt(i / steps, c);
    const r = radius(i / steps);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      pos.setXYZ(k, c.x + nor.getX(k) * r, c.y + nor.getY(k) * r, c.z + nor.getZ(k) * r);
    }
  }
  return geo;
}

/** A box with rounded edges. (three.js has one that keeps the corners of every triangle apart: four times the points.) */
export function roundedBox(width: number, height: number, depth: number, radius: number, segments = 2): THREE.BufferGeometry {
  const n = segments * 2 + 1;
  const geo = new THREE.BoxGeometry(1, 1, 1, n, n, n);
  const r = Math.min(width / 2, height / 2, depth / 2, radius);
  const flat = [width / 2 - r, height / 2 - r, depth / 2 - r];
  const pos = geo.attributes.position!.array;
  const nor = geo.attributes.normal!.array;
  for (let i = 0; i < pos.length; i += 3) {
    // The grid round each corner of the box becomes an eighth of a ball, and the last strip the flat side.
    v.fromArray(pos, i);
    s.set(Math.sign(v.x), Math.sign(v.y), Math.sign(v.z));
    v.addScaledVector(s, -0.5 / n).normalize();
    for (let k = 0; k < 3; k++) {
      nor[i + k] = v.getComponent(k);
      pos[i + k] = flat[k]! * s.getComponent(k) + v.getComponent(k) * r;
    }
  }
  return geo;
}

/** A ball of radius 1 made of even triangles, which share their points. */
export function orb(detail: number): THREE.BufferGeometry {
  const loose = new THREE.IcosahedronGeometry(1, detail).attributes.position!.array;
  const known = new Map<string, number>();
  const points: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < loose.length; i += 3) {
    const p = [loose[i]!, loose[i + 1]!, loose[i + 2]!];
    const key = p.map((x) => Math.round(x * 1000)).join();
    if (!known.has(key)) {
      known.set(key, points.length / 3);
      points.push(...p);
    }
    index.push(known.get(key)!);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(index);
  return geo;
}

/** Colours read so far (the same few come up thousands of times). */
const colors = new Map<string, THREE.Color>();

function toColor(c: THREE.ColorRepresentation): THREE.Color {
  if (typeof c !== 'string') return new THREE.Color(c);
  let known = colors.get(c);
  if (!known) colors.set(c, (known = new THREE.Color(c)));
  return known;
}

interface Part {
  geo: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  color: THREE.Color;
}

export class Batch {
  private parts: Part[] = [];
  private base = new THREE.Matrix4();

  /** Everything added from now on is placed in this frame. */
  frame(p: Placement | null): this {
    if (p) placement(p, this.base);
    else this.base.identity();
    return this;
  }

  add(geo: THREE.BufferGeometry, p: Placement | THREE.Matrix4 = {}, color: THREE.ColorRepresentation = '#ffffff'): this {
    const local = p instanceof THREE.Matrix4 ? p : placement(p);
    this.parts.push({ geo, matrix: this.base.clone().multiply(local), color: toColor(color) });
    return this;
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  /**
   * One geometry with positions, normals, colours and texture coordinates. (A part's own vertex colours
   * are multiplied by the colour it was added with.) With `tile`, those come from
   * where each point is in the world (one repeat every `tile` units), so a texture has the same scale
   * on every part.
   */
  geometry(tile = 0): THREE.BufferGeometry {
    let count = 0;
    let indices = 0;
    for (const { geo } of this.parts) {
      count += geo.attributes.position!.count;
      indices += geo.index ? geo.index.count : geo.attributes.position!.count;
    }
    const pos = new Float32Array(count * 3);
    const nor = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const index = new Uint32Array(indices);
    const nm = new THREE.Matrix3();
    let at = 0;
    let ix = 0;
    // (Plain sums on the arrays: the terrace has some hundred thousand of these points to place at start-up.)
    for (const { geo, matrix, color } of this.parts) {
      const p = geo.attributes.position!.array;
      const n = geo.attributes.normal!.array;
      const t = geo.attributes.uv?.array;
      const own = geo.attributes.color?.array;
      const points = p.length / 3;
      const m = matrix.elements;
      const w = nm.getNormalMatrix(matrix).elements;
      for (let i = 0; i < points; i++) {
        const a = i * 3;
        const k = (at + i) * 3;
        const x = m[0]! * p[a]! + m[4]! * p[a + 1]! + m[8]! * p[a + 2]! + m[12]!;
        const y = m[1]! * p[a]! + m[5]! * p[a + 1]! + m[9]! * p[a + 2]! + m[13]!;
        const z = m[2]! * p[a]! + m[6]! * p[a + 1]! + m[10]! * p[a + 2]! + m[14]!;
        pos[k] = x;
        pos[k + 1] = y;
        pos[k + 2] = z;
        const nx = w[0]! * n[a]! + w[3]! * n[a + 1]! + w[6]! * n[a + 2]!;
        const ny = w[1]! * n[a]! + w[4]! * n[a + 1]! + w[7]! * n[a + 2]!;
        const nz = w[2]! * n[a]! + w[5]! * n[a + 1]! + w[8]! * n[a + 2]!;
        const unit = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        nor[k] = nx * unit;
        nor[k + 1] = ny * unit;
        nor[k + 2] = nz * unit;
        col[k] = own ? color.r * own[a]! : color.r;
        col[k + 1] = own ? color.g * own[a + 1]! : color.g;
        col[k + 2] = own ? color.b * own[a + 2]! : color.b;
        const u = (at + i) * 2;
        if (tile > 0) {
          const ax = Math.abs(nx);
          const ay = Math.abs(ny);
          const az = Math.abs(nz);
          const level = ay > ax && ay > az;
          uv[u] = (level || az > ax ? x : z) / tile;
          uv[u + 1] = (level ? z : y) / tile;
        } else if (t) {
          uv[u] = t[i * 2]!;
          uv[u + 1] = t[i * 2 + 1]!;
        }
      }
      // Mirrored parts have their triangles turned back over.
      const [second, third] = matrix.determinant() < 0 ? [2, 1] : [1, 2];
      const own3 = geo.index?.array;
      const corners = own3 ? own3.length : points;
      for (let i = 0; i < corners; i += 3) {
        index[ix++] = at + (own3 ? own3[i]! : i);
        index[ix++] = at + (own3 ? own3[i + second]! : i + second);
        index[ix++] = at + (own3 ? own3[i + third]! : i + third);
      }
      at += points;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setIndex(new THREE.BufferAttribute(index, 1));
    for (const g of new Set(this.parts.map((x) => x.geo))) g.dispose();
    this.parts = [];
    return out;
  }

  mesh(material: THREE.Material, opts: { cast?: boolean; receive?: boolean; tile?: number } = {}): THREE.Mesh {
    (material as THREE.MeshStandardMaterial).vertexColors = true;
    const m = new THREE.Mesh(this.geometry(opts.tile), material);
    m.castShadow = opts.cast ?? true;
    m.receiveShadow = opts.receive ?? true;
    return m;
  }
}
