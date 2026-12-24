/**
 * Heads: a toy-like skull with a face sculpted on it, glossy eyes under lids that blink, ears, and a
 * mouth.
 *
 * Head space: the origin is the middle of the skull, the face looks down −Z, and +X is the
 * character's right.
 */
import * as THREE from 'three';
import { Batch, bent, tapered } from './batch';
import { canvasTexture, glazed, makeCanvas, surface } from './materials';
import { bell, facets, grid, lock, mix, smoothstep, spindle } from './sculpt';

/** The direction at azimuth `a` (0 is the face, + the character's right) and latitude `lat`. */
export function direction(a: number, lat: number, out = new THREE.Vector3()): THREE.Vector3 {
  const c = Math.cos(lat);
  return out.set(Math.sin(a) * c, Math.sin(lat), -Math.cos(a) * c);
}

/** The shape of one character's head. `jaw` 1 is square, 0 slender; `nose` 1 is of normal size. */
export class HeadShape {
  constructor(
    readonly jaw = 1,
    readonly nose = 1,
  ) {}

  /** Distance from the middle of the head to the skin in the direction `d` (a unit vector), leaving out eyes and nose. */
  skull(d: THREE.Vector3): number {
    const ax = Math.abs(d.x);
    // An egg, a little squarer than a real one, its chin lower than a ball's.
    const tall = d.y > 0 ? 1.13 : mix(1.17, 1.23, this.jaw);
    let r = Math.pow(Math.pow(ax / 1.09, 2.3) + Math.pow(Math.abs(d.y) / tall, 2.3) + Math.pow(Math.abs(d.z) / (d.z > 0 ? 1.14 : 1.1), 2.3), -1 / 2.3);
    r -= mix(0.15, 0.06, this.jaw) * smoothstep(-0.12, -0.72, d.y) * smoothstep(0.1, 0.7, ax);
    r -= 0.14 * smoothstep(0, 0.6, d.z) * smoothstep(-0.2, -0.85, d.y);
    const front = smoothstep(0.1, -0.35, d.z);
    r += front * (0.04 * bell(ax - 0.5, 0.24) * bell(d.y + 0.25, 0.2) + 0.045 * bell(d.x, 0.26) * bell(d.y + 0.8, 0.16));
    return r;
  }

  face(d: THREE.Vector3): number {
    let r = this.skull(d);
    if (d.z > 0) return r;
    const ax = Math.abs(d.x);
    r -= 0.05 * bell(ax - 0.36, 0.17) * bell(d.y - 0.12, 0.19);
    r += 0.028 * bell(ax - 0.31, 0.2) * bell(d.y - 0.42, 0.1);
    r += 0.1 * this.nose * bell(d.x, 0.1) * bell(d.y + 0.03, 0.19);
    r += 0.032 * bell(d.x, 0.3) * bell(d.y + 0.43, 0.13);
    r -= 0.03 * bell(d.x, 0.17) * bell(d.y + 0.61, 0.05);
    return r;
  }

  /** The point `lift` above the skin of the face, at (x, y) seen from the front. */
  at(x: number, y: number, lift = 0, out = new THREE.Vector3()): THREE.Vector3 {
    let r = 1.13;
    for (let i = 0; i < 5; i++) {
      const [dx, dy] = [x / r, y / r];
      out.set(dx, dy, -Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy)));
      r = this.face(out) + lift;
    }
    return out.multiplyScalar(r);
  }

  /** The point `lift` above the skull in the direction `d`. */
  over(d: THREE.Vector3, lift = 0, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(d).multiplyScalar(this.skull(d) + lift);
  }
}

/** Colours the skin in the direction `d` (stubble, a shaved scalp). */
export type SkinPaint = (d: THREE.Vector3, tint: THREE.Color) => void;

const BLUSH = new THREE.Color(1.06, 0.56, 0.56);

/** Cheeks, nose and ears are a little redder than the rest, as on real skin. */
function complexion(d: THREE.Vector3, tint: THREE.Color) {
  const ax = Math.abs(d.x);
  if (d.z < 0) {
    tint.lerp(BLUSH, 0.62 * bell(ax - 0.57, 0.15) * bell(d.y + 0.2, 0.12));
    // Shade under the brows and the lower lip.
    tint.multiplyScalar(1 - 0.2 * bell(ax - 0.34, 0.15) * bell(d.y - 0.27, 0.09) - 0.14 * bell(d.x, 0.14) * bell(d.y + 0.6, 0.05));
  }
  tint.multiplyScalar(1 - 0.28 * smoothstep(-0.74, -0.99, d.y));
}

/** Stubble along the jaw and over the lip, `strength` 0…1. */
export function stubble(color: string, strength: number): SkinPaint {
  const c = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.12);
  return (d, tint) => {
    if (d.z > 0.35) return;
    const ax = Math.abs(d.x);
    const line = mix(-0.28, 0.06, smoothstep(0.3, 0.95, ax));
    const lips = bell(d.x, 0.22) * bell(d.y + 0.44, 0.06);
    const k = strength * smoothstep(line + 0.1, line - 0.18, d.y) * smoothstep(0.3, 0.02, d.z) * (1 - lips);
    tint.setRGB(tint.r * mix(1, c.r, k), tint.g * mix(1, c.g, k), tint.b * mix(1, c.b, k));
  };
}

/** Adds the head to the skin: skull and face, nose, ears, and the lower lids (`eyes`: where those sit). */
export function addHead(b: Batch, shape: HeadShape, skin: string, o: { ears?: number; paint?: SkinPaint; eyes?: THREE.Matrix4[] } = {}) {
  // The rings run round the nose, closest together there: that is where the detail is.
  const axis = new THREE.Vector3(0, -0.07, -1).normalize();
  const up = new THREE.Vector3(0, 1, -0.07).normalize();
  const d = new THREE.Vector3();
  b.add(
    grid(facets(56), facets(42), true, (u, v, p, tint) => {
      const a = u * Math.PI * 2;
      const th = Math.PI * Math.pow(v, 1.4);
      const s = Math.sin(th);
      d.copy(axis).multiplyScalar(Math.cos(th)).addScaledVector(up, Math.sin(a) * s);
      d.x += Math.cos(a) * s;
      d.normalize();
      p.copy(d).multiplyScalar(shape.face(d));
      complexion(d, tint);
      o.paint?.(d, tint);
    }),
    {},
    skin,
  );

  const n = shape.nose;
  const tip = shape.at(0, -0.1, 0.015);
  b.add(
    grid(facets(22), facets(14), true, (u, v, p, tint) => {
      const a = u * Math.PI * 2;
      const t = v * Math.PI;
      p.set(Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t));
      // Rounder at the tip, with the nostrils' wings at its sides.
      const wing = 0.3 * bell(Math.abs(p.x) - 0.92, 0.4) * bell(p.y + 0.42, 0.34);
      tint.setRGB(1, mix(0.95, 0.83, smoothstep(0.2, -0.9, p.z)), mix(0.95, 0.8, smoothstep(0.2, -0.9, p.z))).multiplyScalar(1 - 0.25 * smoothstep(-0.5, -1, p.y));
      p.multiplyScalar(0.155 * n);
      p.x *= 1.04 + wing;
      p.y *= 0.92;
    }),
    { at: [0, tip.y, tip.z] },
    skin,
  );

  const size = 1.16 * (o.ears ?? 1);
  // An ear in section, from the hollow over the rim to the back: [radius, outwards].
  const shell = [[0, 0.088], [0.08, 0.082], [0.135, 0.092], [0.175, 0.13], [0.215, 0.15], [0.25, 0.122], [0.262, 0.04], [0.21, -0.06], [0.1, -0.09]] as const;
  for (const s of [-1, 1]) {
    b.add(
      grid(facets(22), shell.length - 1, true, (u, v, p, tint) => {
        const i = Math.round(v * (shell.length - 1));
        const [r, out] = shell[i]!;
        const a = u * Math.PI * 2;
        const lobe = 1 - 0.16 * smoothstep(0, -1, Math.cos(a));
        p.set(s * out, Math.cos(a) * r * 1.13, Math.sin(a) * r * 0.82 * lobe).multiplyScalar(size);
        const deep = i < 3 ? 1 : i === 3 ? 0.4 : 0;
        tint.setRGB(1, 0.76, 0.7).lerp(new THREE.Color(0.72, 0.36, 0.3), deep * (1 - 0.35 * smoothstep(0, 1, Math.abs(Math.cos(a)))));
      }),
      // Turned forwards, so that they show from the front.
      { at: [s * 1.055, -0.05, 0.02], turn: [0.1, s * 0.42, 0] },
      skin,
    );
  }
  for (const m of o.eyes ?? []) b.add(lidGeometry(-1), new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeRotationX(-0.95)), skin);
}

// ─────────────────────────────── eyes ───────────────────────────────

const EYE_R = 0.217;

/** How far the upper lid is raised (radians): shut, half shut, wide open. */
export const LID = { shut: -0.86, sleepy: 0.12, open: 0.64 } as const;

const irises = new Map<string, { map: THREE.Texture; glow: THREE.Texture }>();

function irisTextures(color: string) {
  let known = irises.get(color);
  if (known) return known;
  const S = 256;
  const m = S / 2;
  const [c, ctx] = makeCanvas(S, S);
  const white = ctx.createRadialGradient(m, m * 1.1, S * 0.12, m, m, m);
  white.addColorStop(0, '#ffffff');
  white.addColorStop(0.72, '#f7f2f2');
  white.addColorStop(1, '#cdbcc0');
  ctx.fillStyle = white;
  ctx.fillRect(0, 0, S, S);
  const disc = (r: number, fill: string | CanvasGradient, y = m) => {
    ctx.beginPath();
    ctx.arc(m, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const R = S * 0.335;
  disc(R + 3, 'rgba(20, 10, 12, 0.55)');
  const base = new THREE.Color(color);
  const css = (k: number) => `#${base.clone().multiplyScalar(k).getHexString()}`;
  const iris = ctx.createLinearGradient(0, m - R, 0, m + R);
  iris.addColorStop(0, css(0.12));
  iris.addColorStop(0.5, css(0.55));
  iris.addColorStop(1, css(1.7));
  disc(R, iris);
  ctx.save();
  ctx.beginPath();
  ctx.arc(m, m, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    ctx.strokeStyle = i % 2 ? 'rgba(255, 214, 160, 0.16)' : 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.moveTo(m + Math.cos(a) * R * 0.5, m + Math.sin(a) * R * 0.5);
    ctx.lineTo(m + Math.cos(a) * R, m + Math.sin(a) * R);
    ctx.stroke();
  }
  ctx.restore();
  disc(R * 0.62, '#0a0608');

  // The light in the eyes shines in the shade too.
  const [g, gtx] = makeCanvas(S, S);
  gtx.fillStyle = '#000';
  gtx.fillRect(0, 0, S, S);
  const spark = (x: number, y: number, rx: number, ry: number, a: number) => {
    gtx.beginPath();
    gtx.ellipse(x, y, rx, ry, -0.5, 0, Math.PI * 2);
    gtx.fillStyle = `rgba(255, 255, 255, ${a})`;
    gtx.fill();
  };
  spark(m + S * 0.115, m - S * 0.125, S * 0.082, S * 0.068, 1);
  spark(m - S * 0.12, m + S * 0.13, S * 0.034, S * 0.03, 0.6);
  known = { map: canvasTexture(c), glow: canvasTexture(g) };
  irises.set(color, known);
  return known;
}

let ball: THREE.BufferGeometry | null = null;

/** An eyeball whose picture is projected from the front. */
function ballGeometry(): THREE.BufferGeometry {
  if (ball) return ball;
  ball = new THREE.SphereGeometry(EYE_R, 28, 20);
  const p = ball.attributes.position!;
  const uv = ball.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * EYE_R), 0.5 + p.getY(i) / (2 * EYE_R));
  ball.userData.shared = true;
  return ball;
}

/** Half a shell round the eyeball: the upper lid (`half` 1) or the lower one (−1). */
function lidGeometry(half: 1 | -1): THREE.BufferGeometry {
  return grid(24, 8, true, (u, v, p, tint) => {
    const a = u * Math.PI * 2;
    const lat = (v * Math.PI) / 2;
    p.set(Math.sin(a) * Math.cos(lat), half * Math.sin(lat), -Math.cos(a) * Math.cos(lat)).multiplyScalar(EYE_R * (1.055 + 0.03 * bell(v, 0.12)));
    // A crease runs along the lid, a little above its edge.
    tint.setRGB(1, 0.86, 0.82).multiplyScalar(half > 0 ? 1 - 0.22 * bell(v - 0.42, 0.12) : 0.96);
  });
}

export interface Eye {
  /** Sits in the socket; scaled, which makes the ball an upright oval. */
  root: THREE.Group;
  ball: THREE.Mesh;
  lid: THREE.Mesh;
}

export interface EyeOptions {
  skin: string;
  iris: string;
  lashes: boolean;
}

/** One pair of eyes: `eyes[0]` is the left one. */
export function makeEyes(shape: HeadShape, skinMat: THREE.Material, o: EyeOptions): Eye[] {
  const tex = irisTextures(o.iris);
  const mat = glazed('#ffffff', { map: tex.map, emissive: '#ffffff', emissiveMap: tex.glow, emissiveIntensity: 1.25, roughness: 0.32, clearcoat: 0.85, clearcoatRoughness: 0.04 });
  mat.userData.shared = true; // (its textures are)
  return [-1, 1].map((s) => {
    const root = new THREE.Group();
    shape.at(s * 0.4, 0.15, -0.032, root.position);
    root.rotation.y = -s * 0.2;
    root.scale.set(0.93, 1.13, 0.5);
    const eyeball = new THREE.Mesh(ballGeometry(), mat);
    // The eyes look straight ahead, though they sit on a round face.
    eyeball.rotation.y = s * 0.14;
    eyeball.receiveShadow = true;

    const b = new Batch();
    b.add(lidGeometry(1), {}, o.skin);
    const edge = (deg: number, out = 1.09, y = 0): [number, number, number] => {
      const a = THREE.MathUtils.degToRad(deg) * s;
      return [Math.sin(a) * EYE_R * out, y, -Math.cos(a) * EYE_R * out];
    };
    b.add(tapered([-86, -55, -25, 0, 25, 55, 86].map((deg) => edge(deg)), (t) => (o.lashes ? 0.012 + 0.016 * t : 0.013), 24, 6), {}, '#1c1013');
    if (o.lashes) {
      for (const [deg, len] of [[40, 0.1], [58, 0.14], [76, 0.17]] as const) {
        b.add(tapered([edge(deg, 1.07), edge(deg + 7, 1.12 + len * 1.6, 0.02), edge(deg + 14, 1.12 + len * 3.4, 0.09)], (t) => 0.02 * (1 - t) + 0.002, 6, 5), {}, '#1c1013');
      }
    }
    const lid = b.mesh(skinMat, { cast: false });
    lid.rotation.x = LID.open;
    root.add(eyeball, lid);
    root.updateMatrix();
    return { root, ball: eyeball, lid };
  });
}

/** Eyebrows, thick at the nose and thin at the temples. (Hair: add them to a hair batch.) */
export function addBrows(b: Batch, shape: HeadShape, color: string, size: number) {
  const taper = (t: number) => Math.sqrt(Math.min(1, t / 0.12)) * Math.pow(1 - t, 0.38);
  const lift = 0.012;
  const y = 0.02 * (size - 1);
  for (const s of [-1, 1]) {
    const path = [
      [0.185, 0.475],
      [0.33, 0.535],
      [0.5, 0.54],
      [0.67, 0.45],
    ].map(([x, h]) => shape.at(s * x!, h! + y, lift));
    b.add(lock(path, { width: 0.06 * size, depth: 0.05 + 0.012 * size, steps: 12, sides: 8, taper, shade: [1, 1] }), {}, color);
  }
}

// ─────────────────────────────── mouths ───────────────────────────────

/** Height of the lips. */
const MOUTH = -0.5;
/** Just in front of the lips: where a cup's rim touches. */
export const LIPS: readonly [x: number, y: number, z: number] = [0, MOUTH + 0.03, -1.2];

/** A closed smile; `lips` painted in a colour of their own have some body. */
export function smile(shape: HeadShape, lips: string, painted: boolean): THREE.Mesh {
  const b = new Batch();
  const w = painted ? 0.2 : 0.25;
  const path = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((x) => {
    const p = shape.at(x * w, MOUTH + 0.11 * x * x, 0.01);
    return [p.x, p.y, p.z] as [number, number, number];
  });
  b.add(tapered(path, (t) => 0.011 + (painted ? 0.008 : 0.013) * Math.pow(Math.sin(Math.PI * t), 0.6), 26, 8), {}, painted ? '#5b1220' : lips);
  if (painted) {
    const full = { sides: 9, steps: 14, taper: spindle, shade: [1, 1] as const };
    for (const s of [-1, 1]) b.add(lock([[0.205, 0.105], [0.1, 0.085], [0.03, 0.06], [-0.02, 0.038]].map(([x, y]) => shape.at(s * x!, MOUTH + y!, 0.004)), { ...full, width: 0.038, depth: 0.038 }), {}, lips);
    b.add(lock([[-0.18, 0.072], [-0.075, -0.01], [0.075, -0.01], [0.18, 0.072]].map(([x, y]) => shape.at(x!, MOUTH + y!, 0.004)), { ...full, width: 0.045, depth: 0.044 }), {}, lips);
  } else {
    // Dimples close the smile.
    for (const s of [-1, 1]) {
      const [p, q] = [shape.at(s * (w - 0.012), MOUTH + 0.14, 0.006), shape.at(s * (w + 0.022), MOUTH + 0.08, 0.006)];
      b.add(tapered([[p.x, p.y, p.z], [(p.x + q.x) / 2 + s * 0.014, (p.y + q.y) / 2, (p.z + q.z) / 2 - 0.004], [q.x, q.y, q.z]], (t) => 0.004 + 0.009 * Math.sin(Math.PI * t), 8, 6), {}, lips);
    }
  }
  return b.mesh(surface('#ffffff', { roughness: painted ? 0.34 : 0.6 }), { cast: false });
}

const mouths = new Map<string, THREE.Texture>();

/** A mouth seen from the front: `w` × `h` of the picture, teeth above and tongue below. */
function paintMouth(ctx: CanvasRenderingContext2D, S: number, outline: () => void) {
  outline();
  ctx.save();
  ctx.clip();
  const deep = ctx.createLinearGradient(0, S * 0.2, 0, S * 0.9);
  deep.addColorStop(0, '#2a060d');
  deep.addColorStop(1, '#7a1a28');
  ctx.fillStyle = deep;
  ctx.fillRect(0, 0, S, S);
  ctx.beginPath();
  ctx.ellipse(S / 2, S * 0.93, S * 0.25, S * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e06c74';
  ctx.fill();
  ctx.restore();
}

function talkingTexture(lips: string): THREE.Texture {
  const known = mouths.get(lips);
  if (known) return known;
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = lips;
  ctx.fillRect(0, 0, S, S);
  paintMouth(ctx, S, () => {
    ctx.beginPath();
    ctx.ellipse(S / 2, S / 2, S * 0.4, S * 0.4, 0, 0, Math.PI * 2);
  });
  ctx.beginPath();
  ctx.ellipse(S / 2, S * 0.13, S * 0.27, S * 0.16, 0, 0, Math.PI);
  ctx.fillStyle = '#fffaf2';
  ctx.fill();
  const tex = canvasTexture(c);
  mouths.set(lips, tex);
  return tex;
}

/** The open mouth, for talking: scale its height with the voice. */
export function talkingMouth(shape: HeadShape, lips: string): THREE.Mesh {
  const geo = grid(26, 7, true, (u, v, p) => {
    const a = u * Math.PI * 2;
    p.set(Math.cos(a) * v * 0.2, Math.sin(a) * v * 0.2, 0);
    // Follows the curve of the face, with a rounded lip.
    p.z = p.x * p.x * 0.45 - 0.03 * bell(v - 0.88, 0.11);
  });
  const p = geo.attributes.position!;
  const uv = geo.attributes.uv!;
  const nor = geo.attributes.normal!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / 0.4, 0.5 + p.getY(i) / 0.4);
  if (nor.getZ(0) > 0) {
    geo.index!.array.reverse();
    geo.computeVertexNormals();
  }
  const mat = surface('#ffffff', { map: talkingTexture(lips), roughness: 0.45 });
  mat.userData.shared = true;
  const m = new THREE.Mesh(geo, mat);
  shape.at(0, MOUTH + 0.005, 0.02, m.position);
  m.rotation.x = -0.32;
  return m;
}

let grinMap: THREE.Texture | null = null;

/** A wide-open smile with teeth, for those who never stop smiling. */
export function grin(shape: HeadShape): THREE.Mesh {
  if (!grinMap) {
    const S = 256;
    const [c, ctx] = makeCanvas(S, S);
    const outline = (grow: number) => {
      ctx.beginPath();
      ctx.moveTo(26 - grow, 70 - grow * 0.6);
      ctx.quadraticCurveTo(128, 98 - grow * 1.6, 230 + grow, 70 - grow * 0.6);
      ctx.bezierCurveTo(222 + grow, 178 + grow, 166, 232 + grow, 128, 232 + grow);
      ctx.bezierCurveTo(90, 232 + grow, 34 - grow, 178 + grow, 26 - grow, 70 - grow * 0.6);
      ctx.closePath();
    };
    outline(9);
    ctx.fillStyle = '#6d2a24';
    ctx.fill();
    paintMouth(ctx, S, () => outline(0));
    ctx.save();
    outline(-3);
    ctx.clip();
    // One row of teeth, only just parted.
    ctx.beginPath();
    ctx.moveTo(20, 60);
    ctx.quadraticCurveTo(128, 92, 236, 60);
    ctx.lineTo(222, 126);
    ctx.quadraticCurveTo(128, 160, 34, 126);
    ctx.closePath();
    const enamel = ctx.createLinearGradient(0, 80, 0, 150);
    enamel.addColorStop(0, '#e9e2da');
    enamel.addColorStop(0.25, '#ffffff');
    enamel.addColorStop(1, '#f3efe8');
    ctx.fillStyle = enamel;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120, 90, 90, 0.2)';
    ctx.lineWidth = 2;
    for (const x of [62, 94, 128, 162, 194]) {
      ctx.beginPath();
      ctx.moveTo(x, 74);
      ctx.lineTo(128 + (x - 128) * 0.95, 146);
      ctx.stroke();
    }
    ctx.restore();
    grinMap = canvasTexture(c);
  }
  const geo = grid(20, 14, false, (u, v, p) => shape.at((u - 0.5) * 0.7, MOUTH + 0.165 - (1 - v) * 0.4, 0.014, p));
  const mat = surface('#ffffff', { map: grinMap, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  mat.userData.shared = true;
  const uv = geo.attributes.uv!;
  // (Seen from the front, +X is on the left.)
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return new THREE.Mesh(geo, mat);
}

/** A short neck from the shoulders into the head (body space: the head's middle is at `headY`). */
export function addNeck(b: Batch, skin: string, headY: number) {
  b.add(
    grid(24, 5, true, (u, v, p, tint) => {
      const a = u * Math.PI * 2;
      const r = mix(0.5, 0.42, smoothstep(0, 0.5, v));
      p.set(Math.sin(a) * r, mix(0.82, headY - 0.75, v), -Math.cos(a) * r * 0.92 + 0.04);
      tint.multiplyScalar(mix(0.9, 0.6, smoothstep(0.2, 0.8, v)));
    }),
    {},
    skin,
  );
}

/** (Kept with the head: an earring hangs from the lobe.) */
export function addEarrings(b: Batch, kind: 'gold' | 'hoop' | 'stud', gold: string) {
  for (const s of [-1, 1]) {
    if (kind === 'stud') b.add(new THREE.SphereGeometry(0.062, 14, 10), { at: [s * 1.165, -0.3, -0.07] }, gold);
    else if (kind === 'hoop') b.add(new THREE.TorusGeometry(0.18, 0.028, 8, 28), { at: [s * 1.15, -0.5, -0.06], turn: [0, Math.PI / 2 - s * 0.35, 0] }, gold);
    else {
      b.add(new THREE.SphereGeometry(0.05, 12, 8), { at: [s * 1.165, -0.31, -0.07] }, gold);
      b.add(bent([[s * 1.17, -0.33, -0.07], [s * 1.175, -0.42, -0.07]], 0.012, 2, 5), {}, gold);
      b.add(new THREE.SphereGeometry(0.075, 14, 10), { at: [s * 1.175, -0.49, -0.07], scale: [0.7, 1.25, 0.9] }, gold);
    }
  }
}
