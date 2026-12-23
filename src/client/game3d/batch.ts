/** Static scenery is made of many small parts, merged here so that each material costs one draw call. */
import * as THREE from 'three';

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
    this.parts.push({ geo, matrix: this.base.clone().multiply(local), color: new THREE.Color(color) });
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
    for (const { geo, matrix, color } of this.parts) {
      const p = geo.attributes.position!;
      const n = geo.attributes.normal!;
      const t = geo.attributes.uv;
      const own = geo.attributes.color;
      nm.getNormalMatrix(matrix);
      const flipped = matrix.determinant() < 0;
      for (let i = 0; i < p.count; i++) {
        const k = at + i;
        v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(pos, k * 3);
        s.fromBufferAttribute(n, i).applyMatrix3(nm).normalize().toArray(nor, k * 3);
        color.toArray(col, k * 3);
        if (own) {
          col[k * 3]! *= own.getX(i);
          col[k * 3 + 1]! *= own.getY(i);
          col[k * 3 + 2]! *= own.getZ(i);
        }
        if (tile > 0) {
          const ax = Math.abs(s.x);
          const ay = Math.abs(s.y);
          const az = Math.abs(s.z);
          uv[k * 2] = (ay > ax && ay > az ? v.x : az > ax ? v.x : v.z) / tile;
          uv[k * 2 + 1] = (ay > ax && ay > az ? v.z : v.y) / tile;
        } else if (t) {
          uv[k * 2] = t.getX(i);
          uv[k * 2 + 1] = t.getY(i);
        }
      }
      const m = geo.index ? geo.index.count : p.count;
      for (let i = 0; i < m; i += 3) {
        const a = geo.index ? geo.index.getX(i) : i;
        const b = geo.index ? geo.index.getX(i + 1) : i + 1;
        const c = geo.index ? geo.index.getX(i + 2) : i + 2;
        index[ix++] = at + a;
        index[ix++] = at + (flipped ? c : b);
        index[ix++] = at + (flipped ? b : c);
      }
      at += p.count;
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
