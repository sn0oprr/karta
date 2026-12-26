import * as THREE from 'three';
import { CARD_ASPECT, CARD_CORNER, faceOf, makeCardCanvas } from './cardArt';
import { makeCanvas } from './materials';

export const CARD_W = 1.2;
export const CARD_H = CARD_W / CARD_ASPECT;
export const CARD_T = 0.016;

function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Where the back is plain card stock, in its margin: the cut edge of a card takes its colour from there. */
const PLAIN_STOCK = [0.5, 0.02] as const;

/**
 * A card's shape, in as few pieces as it takes (each is a draw call, and there are up to forty cards about):
 * 0 = front (+Z), 1 = back (−Z) and edge, which share a material. A `stack` shows backs on both sides, and has a printed
 * edge of its own: 0 = front and back, 1 = edge.
 */
function buildCardGeometry(w: number, h: number, r: number, t: number, stack = false): THREE.BufferGeometry {
  const shape = roundedRectShape(w, h, r);
  const outline = shape.getPoints(5);
  // Drop the duplicated closing point if present.
  if (outline.length > 1 && outline[0]!.distanceTo(outline[outline.length - 1]!) < 1e-6) outline.pop();
  const tris = THREE.ShapeUtils.triangulateShape(outline, []);
  // Make every triangle counter-clockwise (front-facing towards +Z).
  for (const tri of tris) {
    const [a, b, c] = [outline[tri[0]!]!, outline[tri[1]!]!, outline[tri[2]!]!];
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0) {
      const tmp = tri[1]!;
      tri[1] = tri[2]!;
      tri[2] = tmp;
    }
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Front.
  let base = 0;
  for (const p of outline) {
    positions.push(p.x, p.y, t / 2);
    normals.push(0, 0, 1);
    uvs.push((p.x + w / 2) / w, (p.y + h / 2) / h);
  }
  for (const [a, b, c] of tris) indices.push(base + a!, base + b!, base + c!);
  const front = indices.length;

  // Back (mirrored so it reads correctly when the card is turned over).
  base = positions.length / 3;
  for (const p of outline) {
    positions.push(p.x, p.y, -t / 2);
    normals.push(0, 0, -1);
    uvs.push(1 - (p.x + w / 2) / w, (p.y + h / 2) / h);
  }
  for (const [a, b, c] of tris) indices.push(base + a!, base + c!, base + b!);
  const back = indices.length;

  // Edge strip.
  base = positions.length / 3;
  const n = outline.length;
  let perimeter = 0;
  const cum: number[] = [0];
  for (let i = 0; i < n; i++) {
    perimeter += outline[i]!.distanceTo(outline[(i + 1) % n]!);
    cum.push(perimeter);
  }
  for (let i = 0; i <= n; i++) {
    const p = outline[i % n]!;
    const prev = outline[(i - 1 + n) % n]!;
    const next = outline[(i + 1) % n]!;
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    // Outward normal for a counter-clockwise outline.
    const nx = ty / len;
    const ny = -tx / len;
    const u = cum[i]! / perimeter;
    positions.push(p.x, p.y, t / 2, p.x, p.y, -t / 2);
    normals.push(nx, ny, 0, nx, ny, 0);
    if (stack) uvs.push(u, 1, u, 0);
    else uvs.push(...PLAIN_STOCK, ...PLAIN_STOCK);
  }
  for (let i = 0; i < n; i++) {
    const a = base + i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  const split = stack ? back : front;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.addGroup(0, split, 0);
  geo.addGroup(split, indices.length - split, 1);
  geo.computeBoundingSphere();
  return geo;
}

let cardGeometry: THREE.BufferGeometry | null = null;
let stackGeometry: THREE.BufferGeometry | null = null;
export function getCardGeometry(): THREE.BufferGeometry {
  return (cardGeometry ??= buildCardGeometry(CARD_W, CARD_H, CARD_CORNER * CARD_W, CARD_T));
}

// ─────────────────────────────── materials ───────────────────────────────

/** Texture filtering and the width faces are drawn at (px). */
const detail = { anisotropy: 8, width: 320 };

/** Set before the first card is made: big sharp screens show faces larger than phones do. */
export function setCardDetail(anisotropy: number, width: number) {
  detail.anisotropy = Math.max(1, anisotropy);
  detail.width = width;
}

const faceMaterials = new Map<string, THREE.MeshStandardMaterial>();
let backMaterial: THREE.MeshStandardMaterial | null = null;
const textureCanvases = new Map<string, HTMLCanvasElement>();

function makeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = detail.anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

/** The (cached) canvas used for a card face — also handy for DOM previews. */
export function cardCanvas(id: string | 'back'): HTMLCanvasElement {
  let c = textureCanvases.get(id);
  if (!c) {
    c = makeCardCanvas(id === 'back' ? 'back' : faceOf(id), detail.width);
    textureCanvases.set(id, c);
  }
  return c;
}

export function faceMaterial(id: string): THREE.MeshStandardMaterial {
  let m = faceMaterials.get(id);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: makeTexture(cardCanvas(id)), roughness: 0.5, envMapIntensity: 0.9 });
    faceMaterials.set(id, m);
  }
  return m;
}

export function getBackMaterial(): THREE.MeshStandardMaterial {
  if (!backMaterial) {
    backMaterial = new THREE.MeshStandardMaterial({ map: makeTexture(cardCanvas('back')), roughness: 0.46 });
  }
  return backMaterial;
}

function edgeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(8, 64);
  ctx.fillStyle = '#f4efe4';
  ctx.fillRect(0, 0, 8, 64);
  ctx.fillStyle = '#c4b9a6';
  for (let y = 0; y < 64; y += 8) ctx.fillRect(0, y, 8, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Creates every face texture ahead of time and uploads it to the GPU (avoids hitches mid-game). */
export function prewarmCardTextures(renderer: THREE.WebGLRenderer, ids: string[]) {
  const mats = [getBackMaterial(), ...ids.map((id) => faceMaterial(id))];
  for (const m of mats) if (m.map) renderer.initTexture(m.map);
}

// ─────────────────────────────── glow ───────────────────────────────

let glowTexture: THREE.CanvasTexture | null = null;
/** How far the light reaches beyond the card's edge (world units). */
const GLOW_MARGIN = 0.3;
/** The light is brighter than white paper, so that it blooms where the picture is post-processed. */
const GLOW_STRENGTH = 1.35;
const GLOW_W = CARD_W + GLOW_MARGIN * 2;
const GLOW_H = CARD_H + GLOW_MARGIN * 2;

/** A bright line hugging the card's edge, and the soft light it throws around it. */
function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture;
  const perUnit = 130;
  const W = Math.round(GLOW_W * perUnit);
  const H = Math.round(GLOW_H * perUnit);
  const [c, ctx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const r = CARD_CORNER * CARD_W;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      // Distance to the card's outline, in world units.
      const dx = Math.abs((x + 0.5) / perUnit - GLOW_W / 2) - (CARD_W / 2 - r);
      const dy = Math.abs((y + 0.5) / perUnit - GLOW_H / 2) - (CARD_H / 2 - r);
      const d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
      const line = 1 - THREE.MathUtils.smoothstep(d, 0.013, 0.026);
      const light = 0.55 * Math.exp(-Math.max(0, d) / 0.075) * (1 - THREE.MathUtils.smoothstep(d, GLOW_MARGIN * 0.5, GLOW_MARGIN * 0.96));
      const i = (y * W + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = 255 * Math.max(line, light);
    }
  }
  ctx.putImageData(img, 0, 0);
  glowTexture = new THREE.CanvasTexture(c);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  return glowTexture;
}

// ─────────────────────────────── objects ───────────────────────────────

let glowGeometry: THREE.PlaneGeometry | null = null;
let dimGeometry: THREE.ShapeGeometry | null = null;
let dimMaterial: THREE.MeshBasicMaterial | null = null;

export class CardObject {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly glow: THREE.Mesh;
  private glowMat: THREE.MeshBasicMaterial;
  /** A shade over the face (cards that may not be played), made on first use. */
  private dim: THREE.Mesh | null = null;
  cardId: string | null = null;
  /** Free-form tag used by the board (e.g. "hand", "table", "pile"). */
  role = '';

  constructor(cardId: string | null = null) {
    this.mesh = new THREE.Mesh(getCardGeometry(), getBackMaterial());
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.userData.card = this;
    this.root.add(this.mesh);

    this.glowMat = new THREE.MeshBasicMaterial({
      map: getGlowTexture(),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true, // (it is flat: one side shows at a time)
      toneMapped: false,
    });
    glowGeometry ??= new THREE.PlaneGeometry(GLOW_W, GLOW_H);
    this.glow = new THREE.Mesh(glowGeometry, this.glowMat);
    this.glow.position.z = -CARD_T / 2 - 0.003;
    this.glow.visible = false;
    this.glow.raycast = () => {};
    this.glow.renderOrder = 2;
    this.root.add(this.glow);
    this.setFace(cardId);
  }

  setFace(id: string | null) {
    this.cardId = id;
    // (Face down it is all one material, and drawn in one go.)
    this.mesh.material = id ? [faceMaterial(id), getBackMaterial()] : getBackMaterial();
  }

  /** Shows a coloured halo behind the card (opacity 0 hides it). */
  setGlow(opacity: number, color?: THREE.ColorRepresentation) {
    if (color !== undefined) this.glowMat.color.set(color).multiplyScalar(GLOW_STRENGTH);
    this.glowMat.opacity = opacity;
    this.glow.visible = opacity > 0.01;
  }

  get glowOpacity() {
    return this.glowMat.opacity;
  }

  get dimmed(): boolean {
    return !!this.dim?.visible;
  }

  /** Shades the face, for a card the rules do not allow right now. */
  setDim(on: boolean) {
    if (!on && !this.dim) return;
    if (!this.dim) {
      dimGeometry ??= new THREE.ShapeGeometry(roundedRectShape(CARD_W, CARD_H, CARD_CORNER * CARD_W), 5);
      dimMaterial ??= new THREE.MeshBasicMaterial({ color: '#141c3a', transparent: true, opacity: 0.46, depthWrite: false });
      this.dim = new THREE.Mesh(dimGeometry, dimMaterial);
      this.dim.position.z = CARD_T / 2 + 0.002;
      this.dim.raycast = () => {};
      this.root.add(this.dim);
    }
    this.dim.visible = on;
  }

  /** Puts the halo on the front side (for face-down cards, so it sits underneath them). */
  glowOnFront(front: boolean) {
    this.glow.position.z = front ? CARD_T / 2 + 0.003 : -CARD_T / 2 - 0.003;
  }

  setShadows(cast: boolean) {
    this.mesh.castShadow = cast;
  }

  dispose() {
    this.root.removeFromParent();
    this.glowMat.dispose();
  }
}

/** A stack of face-down cards (captured pile or stock) drawn as one stretched card. */
export class CardStack {
  readonly root = new THREE.Group();
  private mesh: THREE.Mesh;
  private edgeMat: THREE.MeshStandardMaterial;
  count = 0;

  constructor() {
    this.edgeMat = new THREE.MeshStandardMaterial({ map: edgeTexture(), roughness: 0.85 });
    stackGeometry ??= buildCardGeometry(CARD_W, CARD_H, CARD_CORNER * CARD_W, CARD_T, true);
    this.mesh = new THREE.Mesh(stackGeometry, [getBackMaterial(), this.edgeMat]);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.rotation.x = -Math.PI / 2;
    this.root.add(this.mesh);
    this.setCount(0);
  }

  /** Height of the stack's top surface above its base. */
  heightFor(count: number): number {
    return Math.max(1, count) * CARD_T * 0.95;
  }

  setCount(count: number) {
    this.count = count;
    this.root.visible = count > 0;
    const h = this.heightFor(count);
    this.mesh.scale.set(1, 1, h / CARD_T);
    this.mesh.position.y = h / 2;
    const map = this.edgeMat.map;
    if (map) map.repeat.set(1, Math.max(1, count / 4));
  }

  get topY(): number {
    return this.root.position.y + this.heightFor(this.count);
  }
}
