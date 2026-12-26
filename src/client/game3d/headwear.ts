/** What the characters wear on their heads: chechia, cap, headscarf, straw hat, glasses, jasmine. (In head space.) */
import * as THREE from 'three';
import { Batch, bent, tapered, turned } from './batch';
import { type HeadShape, direction } from './head';
import { canvasTexture, cloth, dyed, glass, glazed, heightOf, makeCanvas, normalMap, sequence, surface } from './materials';
import { bell, grid, lock, mix, smoothstep } from './sculpt';

/** The red felt chechia of Tunis, its silk tassel falling to one side. */
export function chechia(): THREE.Mesh {
  const b = new Batch();
  const profile = [[0.83, -0.42], [0.872, -0.4], [0.878, -0.34], [0.862, -0.3], [0.856, -0.26], [0.846, 0], [0.818, 0.26], [0.788, 0.36], [0.72, 0.415], [0.58, 0.44], [0.3, 0.448], [0, 0.45]] as const;
  const felt = grid(52, profile.length - 1, true, (u, v, p, tint) => {
    const i = Math.round(v * (profile.length - 1));
    const [r, y] = profile[i]!;
    const a = u * Math.PI * 2;
    // Worn soft: not quite round, and a little dented on top.
    const soft = 1 + 0.012 * Math.sin(a * 2 + 0.6) + 0.008 * Math.sin(a * 3 + y * 4);
    p.set(Math.sin(a) * r * soft, y - 0.045 * bell(r, 0.45) * (y > 0.3 ? 1 : 0), Math.cos(a) * r * soft);
    tint.multiplyScalar(i === 3 ? 0.62 : i < 3 ? 0.92 : mix(0.95, 1.06, v));
  });
  const red = '#c5162b';
  b.frame({ at: [0, 0.95, 0.05], turn: [0.05, 0, 0.08] });
  b.add(felt, {}, red);
  const silk = '#1d2140';
  b.add(turned([[0, 0.4], [0.07, 0.4], [0.06, 0.47], [0.03, 0.51], [0, 0.515]], 14), {}, silk);
  b.add(bent([[0, 0.5, 0], [0.24, 0.52, 0.12], [0.52, 0.49, 0.26], [0.76, 0.4, 0.38], [0.84, 0.16, 0.42]], 0.026, 22, 6), {}, silk);
  const knot = new THREE.Vector3(0.845, 0.1, 0.425);
  b.add(new THREE.SphereGeometry(0.072, 14, 10), { at: knot.toArray(), scale: [1, 1.15, 1] }, silk);
  const rnd = sequence(5);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const out = 0.05 + 0.05 * rnd();
    const len = 0.5 + rnd() * 0.12;
    const path = [0, 0.3, 0.7, 1].map((t) => new THREE.Vector3(knot.x + Math.cos(a) * mix(0.03, out * 1.5, t), knot.y - len * t, knot.z + Math.sin(a) * mix(0.03, out * 1.5, t)));
    b.add(lock(path, { width: 0.03, depth: 0.022, steps: 5, sides: 5, from: new THREE.Vector3(knot.x, knot.y - 0.3, knot.z), taper: (t) => 0.75 + 0.35 * t, shade: [0.9, 1.5] }), {}, silk);
  }
  return b.mesh(cloth('#ffffff', { roughness: 0.92, fuzz: 0.85, rim: 0.14 }));
}

function star(r: number, inner: number, points = 8): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points + Math.PI / 2;
    const d = i % 2 ? r * inner : r;
    if (i) s.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    else s.moveTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  s.closePath();
  return s;
}

/** A baseball cap worn backwards: hair shows through the opening over the strap. */
export function ballCap(color: string, hair: string): THREE.Mesh {
  const b = new Batch();
  b.frame({ at: [0, 0.54, 0.06], turn: [-0.05, 0, 0] });
  const point = (a: number, lat: number, lift: number, p: THREE.Vector3) => {
    const panel = Math.abs(Math.sin(a * 3));
    const r = 1.2 + lift + 0.022 * Math.sqrt(panel) * smoothstep(1.5, 1.1, lat);
    return p.set(Math.sin(a) * Math.cos(lat) * r, Math.sin(lat) * r * 0.8, -Math.cos(a) * Math.cos(lat) * r * 1.02);
  };
  b.add(
    grid(96, 14, true, (u, v, p, tint) => {
      const a = u * Math.PI * 2;
      const lat = mix(-0.06, Math.PI / 2, v);
      point(a, lat, 0, p);
      tint.multiplyScalar((1 - 0.42 * bell(Math.sin(a * 3), 0.07) * smoothstep(1.5, 1.2, lat)) * mix(0.8, 1.04, smoothstep(-0.06, 0.1, lat)));
    }),
    {},
    color,
  );
  // The half-moon opening, its bound edge, and the strap below.
  const half = 0.46;
  const arch = (a: number) => 0.1 + 0.4 * Math.sqrt(Math.max(0, 1 - (a / half) ** 2));
  b.add(grid(20, 5, false, (u, v, p, tint) => {
    const a = mix(-half, half, u);
    point(a, mix(0.06, arch(a), v), 0.006, p);
    tint.multiplyScalar(0.75 + 0.35 * Math.abs(Math.sin(u * 40)));
  }), {}, hair);
  const edge: [number, number, number][] = [];
  const q = new THREE.Vector3();
  for (let i = 0; i <= 16; i++) {
    const a = mix(-half, half, i / 16);
    edge.push(point(a, arch(a), 0.012, q).toArray());
  }
  b.add(bent(edge, 0.03, 34, 7), {}, new THREE.Color(color).multiplyScalar(0.72).getStyle());
  b.add(grid(20, 3, false, (u, v, p) => point(mix(-0.56, 0.56, u), mix(-0.05, 0.11, v), 0.02 + 0.008 * Math.sin(v * Math.PI), p)), {}, new THREE.Color(color).multiplyScalar(0.6).getStyle());
  for (let i = -3; i <= 3; i++) b.add(new THREE.SphereGeometry(0.02, 8, 6), { at: point(i * 0.1, 0.03, 0.03, q).toArray() }, '#f4f1ea');
  // The peak, arched, with its underside.
  b.add(
    grid(26, 12, false, (u, v, p, tint) => {
      const a = Math.PI + mix(-1.02, 1.02, u);
      const top = v <= 0.5;
      const out = top ? v * 2 : 2 - v * 2;
      const side = Math.abs(u - 0.5) * 2;
      point(a, 0.02, 0, p);
      const reach = 0.86 * Math.sqrt(Math.max(0, 1 - Math.pow(side, 2.4))) * out;
      p.z += reach;
      p.x *= 1 - 0.1 * out;
      p.y += -0.16 * out * out - 0.16 * side * side * out + (top ? 0.022 : -0.022) * Math.sqrt(Math.max(0, 1 - Math.pow(out, 6)));
      tint.multiplyScalar(top ? 1 - 0.28 * bell(out - 0.86, 0.03) - 0.2 * bell(out - 0.72, 0.03) : 0.55);
    }),
    {},
    color,
  );
  b.add(new THREE.SphereGeometry(0.1, 16, 10), { at: [0, 0.965, 0], scale: [1, 0.6, 1] }, '#fbf7ef');
  // The badge (at the back of the head, this way round).
  const badge = new THREE.ExtrudeGeometry(star(0.23, 0.66), { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2 });
  point(Math.PI, 0.5, 0.012, q);
  b.add(badge, { at: q.toArray(), turn: [-0.42, 0, 0] }, '#fbf7ef');
  return b.mesh(cloth('#ffffff', { fuzz: 0.4 }));
}

/** Small flowers scattered over a scarf, inside a woven border. Rows match the scarf's narrowing towards the nape. */
function scarfArt(around: (v: number) => number): THREE.CanvasTexture {
  const [W, H] = [1024, 384];
  const [c, ctx] = makeCanvas(W, H);
  const rows = 9;
  for (let i = 0; i < rows; i++) {
    const v = 0.13 + (i / rows) * 0.87;
    const wide = Math.max(0.16, around(v));
    const n = Math.max(4, Math.round(22 * wide));
    for (let k = 0; k < n; k++) {
      const x = ((k + (i % 2) * 0.5) / n) * W;
      ctx.save();
      ctx.translate(x, (1 - v) * H);
      ctx.scale(1 / wide, 1);
      if ((k + i) % 2) {
        ctx.fillStyle = '#f5c14a';
        ctx.beginPath();
        ctx.arc(0, 0, 3.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#fbeedd';
        for (let j = 0; j < 5; j++) {
          ctx.rotate((Math.PI * 2) / 5);
          ctx.beginPath();
          ctx.ellipse(0, -6.6, 3.7, 5.6, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#e4573d';
        ctx.beginPath();
        ctx.arc(0, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.fillStyle = '#f0bc4b';
  ctx.fillRect(0, H - 9, W, 9);
  ctx.fillRect(0, H - 28, W, 4);
  ctx.fillStyle = '#fbeedd';
  for (let x = 0; x < W; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, H - 10);
    ctx.lineTo(x + 8, H - 23);
    ctx.lineTo(x + 16, H - 10);
    ctx.fill();
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** A headscarf wrapped close round the face. The second mesh is its fall over the shoulders (body space). */
export function headscarf(shape: HeadShape, color: string, headY: number): [scarf: THREE.Mesh, fall: THREE.Mesh] {
  const scarf = new Batch();
  // Rows run from the edge round the face to the nape, where the folds gather.
  const from = new THREE.Vector3(0, -0.06, -1).normalize();
  const to = new THREE.Vector3(0, -0.62, 0.78).normalize();
  const side = new THREE.Vector3(1, 0, 0);
  const d = new THREE.Vector3();
  const up = new THREE.Vector3();
  const e = new THREE.Vector3();
  const opening = (a: number) => {
    // An upright oval; `a` runs from the forehead round the cheek to the chin.
    const [w, h] = [0.78, a > Math.PI / 2 && a < Math.PI * 1.5 ? 1.02 : 0.9];
    return 1 / Math.hypot(Math.sin(a) / w, Math.cos(a) / h);
  };
  up.set(0, 1, 0).addScaledVector(from, -from.y).normalize();
  const spot = (u: number, v: number, lift: number, p: THREE.Vector3) => {
    const a = u * Math.PI * 2;
    const th = opening(a);
    e.copy(from).multiplyScalar(Math.cos(th)).addScaledVector(up, Math.cos(a) * Math.sin(th)).addScaledVector(side, Math.sin(a) * Math.sin(th));
    // Over the head from the edge to the nape, the long way round.
    const angle = e.angleTo(to);
    const s = Math.sin(angle);
    d.copy(e)
      .multiplyScalar(Math.sin((1 - v) * angle) / s)
      .addScaledVector(to, Math.sin(v * angle) / s)
      .normalize();
    return p.copy(d).multiplyScalar(shape.skull(d) + lift);
  };
  const fold = (u: number, v: number) => {
    const a = u * Math.PI * 2;
    return Math.sin(a * 9 + 2.5 * Math.sin(a + 1) + v * 2) * smoothstep(0.25, 0.85, v) + 0.6 * Math.sin(a * 5 - v * 6 + 1) * smoothstep(0.05, 0.3, v);
  };
  scarf.add(
    grid(96, 26, true, (u, v, p, tint) => {
      const f = fold(u, v);
      spot(u, v, 0.075 + 0.045 * smoothstep(0, 0.16, v) + 0.024 * f + 0.03 * bell(v, 0.05), p);
      tint.multiplyScalar(0.92 + 0.14 * f);
    }),
  );
  // A band underneath frames the face.
  const band: [number, number, number][] = [];
  for (let i = 0; i < 40; i++) band.push(spot(i / 40, -0.012, 0.055, new THREE.Vector3()).toArray());
  const ring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(band.map((q) => new THREE.Vector3(...q)), true), 72, 0.045, 7, true);
  const uv = ring.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.008); // (the border's gold thread)
  scarf.add(ring);

  const art = scarfArt((v) => Math.sin(mix(0.86, Math.PI, v)));
  const mat = dyed(color, art, { side: THREE.DoubleSide, roughness: 0.78, fuzz: 0.5 });

  // Crossed under the chin, it falls over the shoulders, longest in front.
  const fall = new Batch();
  const drop = (u: number, v: number, p: THREE.Vector3, tint: THREE.Color) => {
    const a = u * Math.PI * 2;
    const front = Math.max(0, Math.cos(a));
    const f = Math.sin(a * 11 + 2 * Math.sin(a * 2) + v * 2.2) * smoothstep(0.02, 0.4, v);
    const low = mix(0.42, -0.42, Math.pow(front, 3));
    const y = mix(headY - 0.95, low, Math.pow(v, 1.15));
    const spread = smoothstep(0, 0.75, v);
    const rx = mix(0.78, 1.2, spread) + 0.03 * f;
    const rz = mix(0.8, 0.98, spread) + 0.03 * f;
    p.set(Math.sin(a) * rx, y, -Math.cos(a) * rz);
    tint.multiplyScalar(mix(0.62, 1, smoothstep(0, 0.3, v)) * (0.92 + 0.12 * f));
  };
  const skirt = grid(88, 14, true, drop);
  const suv = skirt.attributes.uv!;
  for (let i = 0; i < suv.count; i++) suv.setY(i, (1 - suv.getY(i)) * 0.62);
  fall.add(skirt);
  return [scarf.mesh(mat), fall.mesh(mat)];
}

let straw: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;

/** Plaited straw sewn round and round. */
function strawTextures() {
  if (straw) return straw;
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, h] = makeCanvas(S, S);
  h.fillStyle = '#000';
  h.fillRect(0, 0, S, S);
  const rnd = sequence(23);
  const rows = 8;
  const n = 16;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < n; x++) {
      const [w, t] = [S / n, S / rows];
      const l = 70 + rnd() * 16;
      const lean = (x + y) % 2 ? 1 : -1;
      for (const [k, fill] of [[ctx, `hsl(${36 + rnd() * 6} 62% ${l}%)`], [h, `hsl(0 0% ${70 + rnd() * 30}%)`]] as const) {
        k.save();
        k.translate((x + 0.5) * w, (y + 0.5) * t);
        k.rotate(lean * 0.5);
        k.beginPath();
        k.ellipse(0, 0, w * 0.62, t * 0.3, 0, 0, Math.PI * 2);
        k.fillStyle = fill;
        k.fill();
        k.restore();
      }
    }
    ctx.fillStyle = 'rgba(96, 58, 18, 0.5)';
    ctx.fillRect(0, (y + 1) * (S / rows) - 3, S, 3);
  }
  // (Behind the plait: its own shade.)
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#b98a45';
  ctx.fillRect(0, 0, S, S);
  straw = { map: canvasTexture(c, { repeat: [7, 2.6] }), normalMap: normalMap(heightOf(hc), [S, S], 2.2, [7, 2.6]) };
  return straw;
}

/** A straw sun hat, tipped back: a round crown and a wide brim that shades the ears. */
export function strawHat(color: string): THREE.Mesh {
  const profile = [[0.0, 1.17], [0.45, 1.14], [0.8, 1.02], [1.05, 0.77], [1.16, 0.42], [1.185, 0.14], [1.3, 0.05], [1.68, -0.02], [1.98, -0.07], [2.07, -0.13], [2.0, -0.18], [1.66, -0.13], [1.28, -0.07], [1.1, -0.02]] as const;
  const b = new Batch();
  b.frame({ at: [0, 0.52, 0.16], turn: [0.3, 0, 0] });
  b.add(
    grid(56, profile.length - 1, true, (u, v, p, tint) => {
      const i = Math.round(v * (profile.length - 1));
      const [r, y] = profile[i]!;
      const a = u * Math.PI * 2;
      // The brim has a life of its own.
      const wave = 0.05 * Math.sin(a * 2 + 0.7) * smoothstep(1.2, 2, r);
      p.set(Math.sin(a) * r, y + wave, Math.cos(a) * r);
      tint.multiplyScalar(i > 9 ? 0.62 : i === 5 ? 0.8 : 1);
    }),
    {},
    new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35).getStyle(),
  );
  b.add(turned([[1.172, 0.1], [1.205, 0.12], [1.19, 0.31], [1.165, 0.32]], 48), {}, '#7a3f1f');
  const mat = surface('#ffffff', { ...strawTextures(), roughness: 0.8, fuzz: 0.25, rim: 0.12 });
  mat.userData.shared = true;
  return b.mesh(mat);
}

// ─────────────────────────────── glasses ───────────────────────────────

export type GlassesKind = 'round' | 'big' | 'wire' | 'rect' | 'wayfarer' | 'shades';

/** Outline of the right-hand lens, centred on the eye; the outer corner is at +x. */
function lens(kind: GlassesKind): THREE.Shape {
  const s = new THREE.Shape();
  switch (kind) {
    case 'round':
    case 'wire':
      return s.absarc(0, 0, kind === 'wire' ? 0.262 : 0.275, 0, Math.PI * 2, false) as THREE.Shape;
    case 'big':
      return s.absellipse(0, 0, 0.32, 0.3, 0, Math.PI * 2, false) as THREE.Shape;
    case 'rect': {
      const [w, h, r] = [0.295, 0.225, 0.12];
      s.moveTo(-w + r, -h);
      s.lineTo(w - r, -h);
      s.quadraticCurveTo(w, -h, w + 0.005, -h + r);
      s.lineTo(w + 0.012, h - r * 0.6);
      s.quadraticCurveTo(w + 0.012, h, w - r * 0.6, h);
      s.lineTo(-w + r * 0.6, h);
      s.quadraticCurveTo(-w, h, -w, h - r * 0.6);
      s.lineTo(-w, -h + r);
      s.quadraticCurveTo(-w, -h, -w + r, -h);
      return s;
    }
    case 'wayfarer':
      // Flat on top, wider there than below, the outer corner highest.
      s.moveTo(-0.29, 0.17);
      s.quadraticCurveTo(-0.29, 0.215, -0.24, 0.215);
      s.lineTo(0.31, 0.25);
      s.quadraticCurveTo(0.375, 0.25, 0.365, 0.18);
      s.lineTo(0.335, 0.0);
      s.quadraticCurveTo(0.3, -0.225, 0.09, -0.225);
      s.lineTo(-0.1, -0.215);
      s.quadraticCurveTo(-0.27, -0.2, -0.285, 0.0);
      s.lineTo(-0.29, 0.17);
      return s;
    case 'shades':
      // Aviators: a drop, fuller at the outside.
      s.moveTo(-0.27, 0.12);
      s.quadraticCurveTo(-0.24, 0.215, -0.1, 0.215);
      s.lineTo(0.17, 0.21);
      s.quadraticCurveTo(0.33, 0.2, 0.33, 0.06);
      s.bezierCurveTo(0.33, -0.16, 0.18, -0.27, 0.05, -0.265);
      s.bezierCurveTo(-0.14, -0.26, -0.27, -0.08, -0.27, 0.12);
      return s;
  }
}

/** Edge thickness, depth, where the arms join ([x, y] on the lens), and the bridge: its height and half-thickness. */
const FRAMES: Record<GlassesKind, { edge: number; depth: number; hinge: [number, number]; bridge: [number, number] }> = {
  round: { edge: 0.034, depth: 0.028, hinge: [0.295, 0.06], bridge: [0.07, 0.019] },
  wire: { edge: 0.018, depth: 0.018, hinge: [0.27, 0.06], bridge: [0.07, 0.014] },
  big: { edge: 0.042, depth: 0.034, hinge: [0.335, 0.09], bridge: [0.07, 0.024] },
  rect: { edge: 0.04, depth: 0.036, hinge: [0.315, 0.14], bridge: [0.085, 0.028] },
  wayfarer: { edge: 0.045, depth: 0.055, hinge: [0.36, 0.18], bridge: [0.15, 0.05] },
  shades: { edge: 0.02, depth: 0.022, hinge: [0.32, 0.12], bridge: [0.15, 0.017] },
};

/** Height and distance of the eyes from the middle of the head. */
const EYES = { x: 0.405, y: 0.15 };
const DARK = '#0b0b12';

/** A lens, a little larger than its opening. Its normals bend like a real lens', so that it mirrors a stretch of sky. */
function pane(outline: THREE.Vector2[]): THREE.BufferGeometry {
  const geo = grid(outline.length - 1, 5, false, (u, v, p) => {
    const q = outline[Math.round(u * (outline.length - 1))]!;
    p.set(q.x * 1.05 * v, q.y * 1.05 * v, 0);
  });
  const pos = geo.attributes.position!;
  const nor = geo.attributes.normal!;
  const n = new THREE.Vector3();
  // (A flat surface has no outside of its own: this one faces forwards.)
  if (nor.getZ(outline.length * 2) > 0) geo.index!.array.reverse();
  for (let i = 0; i < pos.count; i++) {
    n.set(pos.getX(i) * 1.5, pos.getY(i) * 1.7, -1).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

/**
 * A pair of glasses, in front of the eyes. Frames and lenses go into batches of their own (varnish and
 * glass); `arms` false leaves off the arms, for a pair that hangs on a shirt.
 */
export function addGlasses(frames: Batch, lenses: Batch, kind: GlassesKind, color: string, arms = true) {
  const f = FRAMES[kind];
  const z = -1.225;
  const turn = 0.17;
  const dark = kind === 'wayfarer' || kind === 'shades';
  for (const s of [-1, 1]) {
    // Each lens turns a little to follow the face.
    const at = new THREE.Matrix4()
      .makeTranslation(s * EYES.x, EYES.y, z)
      .multiply(new THREE.Matrix4().makeRotationY(-s * turn))
      .multiply(new THREE.Matrix4().makeScale(s, 1, 1));
    const inner = lens(kind).getPoints(12);
    if (!inner[0]!.equals(inner[inner.length - 1]!)) inner.push(inner[0]!.clone());
    const loop = inner.slice(0, -1);
    const outer = loop.map((p, i) => {
      const [a, c] = [loop[(i + loop.length - 1) % loop.length]!, loop[(i + 1) % loop.length]!];
      const n = new THREE.Vector2(c.y - a.y, a.x - c.x).normalize();
      if (n.dot(p) < 0) n.negate();
      return p.clone().addScaledVector(n, f.edge);
    });
    const rim = new THREE.Shape(outer);
    rim.holes.push(new THREE.Path(loop));
    const bevel = f.edge * 0.3;
    frames.add(new THREE.ExtrudeGeometry(rim, { depth: f.depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 }), at, color);
    lenses.add(pane(inner), at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, f.depth * 0.3)), dark ? DARK : '#ffffff');
    if (!arms) continue;
    // Straight back from the hinge, then down behind the ear.
    const hinge = new THREE.Vector3(f.hinge[0], f.hinge[1], f.depth * 0.5).applyMatrix4(at);
    const path = [hinge, new THREE.Vector3(s * 0.98, 0.21, -0.74), new THREE.Vector3(s * 1.115, 0.17, -0.2), new THREE.Vector3(s * 1.12, 0.05, 0.16)];
    const thin = kind === 'wire' || kind === 'shades' || kind === 'round';
    const [w, d] = thin ? [0.016, 0.016] : kind === 'wayfarer' ? [0.052, 0.024] : [0.034, 0.02];
    frames.add(lock(path, { width: w, depth: d, steps: 16, sides: 8, taper: () => 1, shade: [1, 1] }), {}, color);
  }
  // The bridge runs from the inside of one frame to the other.
  const [up, thick] = f.bridge;
  const y = EYES.y + up;
  const inside = Math.min(...lens(kind).getPoints(12).map((p) => p.x)) - f.edge * 0.6;
  const [ex, ez] = [EYES.x + inside * Math.cos(turn), z + f.depth * 0.5 + inside * Math.sin(turn)];
  frames.add(tapered([[-ex, y, ez], [-ex * 0.45, y + 0.02, ez - 0.02], [ex * 0.45, y + 0.02, ez - 0.02], [ex, y, ez]], () => thick, 12, 10), {}, color);
  if (kind === 'shades') frames.add(bent([[-0.24, y + 0.075, z], [0, y + 0.085, z - 0.03], [0.24, y + 0.075, z]], 0.014, 12, 6), {}, color);
}

/** Varnished acetate, or thin metal. */
export function frameMaterial(): THREE.MeshPhysicalMaterial {
  return glazed('#ffffff', { roughness: 0.35 });
}

/** Clear, tinted, or dark as night. */
export function lensMaterial(kind: GlassesKind, tint?: string): THREE.Material {
  if (kind === 'wayfarer' || kind === 'shades') {
    return glazed('#ffffff', { roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5, side: THREE.DoubleSide });
  }
  // (A lens has no far side that would have to be drawn before it.)
  return glass(tint ?? '#cfe0ee', { side: THREE.DoubleSide, forceSinglePass: true, body: tint ? 0.34 : 0.03, edge: tint ? 0.5 : 0.12, envMapIntensity: 0.8 });
}

/** A sprig of jasmine tucked behind the ear. */
export function jasmine(): THREE.Mesh {
  const b = new Batch();
  const petal = new THREE.Shape();
  petal.moveTo(0, 0);
  petal.bezierCurveTo(0.075, 0.05, 0.07, 0.17, 0, 0.2);
  petal.bezierCurveTo(-0.07, 0.17, -0.075, 0.05, 0, 0);
  const flat = new THREE.ShapeGeometry(petal, 5);
  const out = direction(-1.3, 0.3);
  for (const [dx, dy, dz, size, tilt] of [[0, 0, 0, 1, 0], [-0.02, 0.2, 0.12, 0.8, 0.5], [0.02, -0.16, 0.12, 0.72, -0.4]] as const) {
    b.frame({ at: [out.x * 1.2 + dx, 0.38 + dy, out.z * 1.2 + dz], turn: [tilt, 1.12, 0], scale: size });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const m = new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeRotationX(0.42));
      b.add(flat, m, '#fffaf0');
    }
    b.add(new THREE.SphereGeometry(0.034, 8, 6), { at: [0, 0, -0.012] }, '#f5c542');
  }
  b.frame({ at: [out.x * 1.16, 0.36, out.z * 1.16 + 0.05], turn: [0, 1.12, 0] });
  for (const [a, k] of [[2.3, 1.35], [-0.9, 1.15], [0.9, 1.1]] as const) b.add(flat, new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeScale(k, k * 1.3, 1)), '#4f8f3c');
  return b.mesh(surface('#ffffff', { side: THREE.DoubleSide, roughness: 0.6, seep: '#8a7a60' }));
}
