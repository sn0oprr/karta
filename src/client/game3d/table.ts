/** The card table: a varnished walnut frame with a brass line let into it, around an embroidered green felt. */
import * as THREE from 'three';
import { Batch, tapered, turned, turnery } from './batch';
import { FLOOR_Y } from './environment';
import { BRASS, canvasTexture, cloth, glazed, makeCanvas, metal, noiseField, normalMap, sequence, surface } from './materials';
import { detail } from './quality';
import { facets, mix } from './sculpt';

/** Half the side of the green felt (the playing surface), as seen inside the frame. */
export const FELT_HALF = 5.0;
/** Half the side of the wooden frame around the felt. */
export const FRAME_HALF = 5.6;
/** Middle of the frame's width (the turn indicator lies along it). */
export const FRAME_MID = (FELT_HALF + FRAME_HALF) / 2;
/** Height of the frame's top above the felt. */
export const FRAME_TOP = 0.22;
/** Where the frame's round corners turn: the outermost edge has the widest radius, the inner ones none. */
const CORNER = 0.1;

/** Distance from the table centre to the playing surface's edge straight in front of a seat. */
export const TABLE_EXTENT = FELT_HALF;

/**
 * Points along the outer edge of the playing surface (y = 0), used to frame the camera.
 * Whatever shape the table has, these trace its outline: here the square's sides, corners included.
 */
export function tableEdgePoints(count = 32): THREE.Vector3[] {
  const perSide = Math.max(1, Math.round(count / 4));
  const F = FELT_HALF;
  const pts: THREE.Vector3[] = [];
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i < perSide; i++) {
      // Walk each side from one corner towards the next (anticlockwise seen from above).
      const t = -F + (2 * F * i) / perSide;
      const [x, z] = side === 0 ? [t, F] : side === 1 ? [F, -t] : side === 2 ? [-t, -F] : [-F, t];
      pts.push(new THREE.Vector3(x, 0, z));
    }
  }
  return pts;
}

// ───────────────────────────── textures ─────────────────────────────

/** World units covered by one repeat of the wood, along the grain and across it. */
const GRAIN: [along: number, across: number] = [8, 2];

let walnutMaps: { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture } | null = null;

/** Walnut, seen as sawn: long bands of early and late wood, with fine pores along the grain. */
function walnutTextures() {
  if (walnutMaps) return walnutMaps;
  const W = 1024 * detail.texture;
  const H = W / 2;
  /** Drawn in units of 1/1024 of the width: one pixel. */
  const px = 1024 / W;
  const F = 256;
  const drift = noiseField(F, 2, 3, 21);
  const fibre = noiseField(F, 16, 2, 77);
  /** Reads a noise line by line, each of its points `zoom` units from the next, from the `shift`th on. */
  const stretched = (f: Float32Array, zoom: number, shift: number) => {
    const line = new Float32Array(W);
    return (y: number) => {
      const row = (Math.floor(y) & (F - 1)) * F;
      for (let x = 0; x < W; x++) {
        const at = (x * px) / zoom + shift;
        const x0 = at | 0;
        const a = f[row + (x0 & (F - 1))]!;
        line[x] = a + (f[row + ((x0 + 1) & (F - 1))]! - a) * (at - x0);
      }
      return line;
    };
  };
  const lines = { sweep: stretched(drift, 4, 0), sway: stretched(drift, 2, 90), pore: stretched(fibre, 4, 0), fine: stretched(fibre, 2, 31) };
  // Each year's growth darkens slowly and ends abruptly.
  const year = Float32Array.from({ length: 1024 }, (_, i) => Math.pow(i / 1024, 2.6) * (1 - Math.max(0, i / 1024 - 0.94) / 0.06));
  const [light, mid, dark] = [[156, 98, 56], [116, 66, 36], [62, 32, 19]] as const;
  const [r, g, b] = [0, 1, 2].map((ch) =>
    Float32Array.from({ length: 256 }, (_, i) => (i < 128 ? mix(light[ch]!, mid[ch]!, i / 127.5) : mix(mid[ch]!, dark[ch]!, i / 127.5 - 1))),
  ) as [Float32Array, Float32Array, Float32Array];
  const [c, ctx] = makeCanvas(W, H);
  const [rc, rx] = makeCanvas(W, H);
  const img = ctx.createImageData(W, H);
  const gloss = rx.createImageData(W, H);
  const height = new Float32Array(W * H);
  for (let y = 0, at = 0; y < H; y++) {
    const v = y * px;
    const sweep = lines.sweep(v / 2);
    const sway = lines.sway(v / 2 + 40);
    const pore = lines.pore(v * 6);
    const fine = lines.fine(v * 11 + 7);
    for (let x = 0; x < W; x++, at++) {
      const band = (y / H) * 5 + sweep[x]! * 2.6 + sway[x]! * 0.5;
      const late = year[((band - Math.floor(band)) * 1024) | 0]!;
      const k = Math.min(1, Math.max(0, late * 0.72 + (pore[x]! - 0.5) * 0.7 + (fine[x]! - 0.5) * 0.45 + 0.22));
      const shade = (k * 255) | 0;
      const i = at * 4;
      img.data[i] = r[shade]!;
      img.data[i + 1] = g[shade]!;
      img.data[i + 2] = b[shade]!;
      img.data[i + 3] = 255;
      gloss.data[i + 1] = 84 + k * 70;
      gloss.data[i + 3] = 255;
      height[at] = -Math.max(0, fine[x]! - 0.55) * 1.4 - late * 0.12;
    }
  }
  ctx.putImageData(img, 0, 0);
  rx.putImageData(gloss, 0, 0);
  walnutMaps = {
    map: canvasTexture(c, { repeat: [1, 1] }),
    normalMap: normalMap(height, [W, H], 1.1 / px),
    roughnessMap: canvasTexture(rc, { repeat: [1, 1], data: true }),
  };
  return walnutMaps;
}

function walnut(): THREE.MeshPhysicalMaterial {
  return glazed('#ffffff', { ...walnutTextures(), vertexColors: true, roughness: 1, clearcoat: 0.55, clearcoatRoughness: 0.22, normalScale: new THREE.Vector2(0.5, 0.5) });
}

/** Path of a card suit pip of `size` centred on the origin, pointing up (−y). */
function pipPath(ctx: CanvasRenderingContext2D, suit: 'hearts' | 'diamonds' | 'clubs' | 'spades', size: number) {
  const s = size / 2;
  ctx.beginPath();
  switch (suit) {
    case 'diamonds':
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(s * 0.25, -s * 0.25, s * 0.72, 0);
      ctx.quadraticCurveTo(s * 0.25, s * 0.25, 0, s);
      ctx.quadraticCurveTo(-s * 0.25, s * 0.25, -s * 0.72, 0);
      ctx.quadraticCurveTo(-s * 0.25, -s * 0.25, 0, -s);
      break;
    case 'hearts':
      ctx.moveTo(0, s * 0.95);
      ctx.bezierCurveTo(-s * 0.35, s * 0.55, -s, s * 0.15, -s, -s * 0.35);
      ctx.bezierCurveTo(-s, -s * 0.95, -s * 0.2, -s * 1.05, 0, -s * 0.5);
      ctx.bezierCurveTo(s * 0.2, -s * 1.05, s, -s * 0.95, s, -s * 0.35);
      ctx.bezierCurveTo(s, s * 0.15, s * 0.35, s * 0.55, 0, s * 0.95);
      break;
    case 'spades':
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.35, -s * 0.55, s, -s * 0.2, s, s * 0.22);
      ctx.bezierCurveTo(s, s * 0.7, s * 0.3, s * 0.75, s * 0.08, s * 0.38);
      ctx.lineTo(s * 0.3, s);
      ctx.lineTo(-s * 0.3, s);
      ctx.lineTo(-s * 0.08, s * 0.38);
      ctx.bezierCurveTo(-s * 0.3, s * 0.75, -s, s * 0.7, -s, s * 0.22);
      ctx.bezierCurveTo(-s, -s * 0.2, -s * 0.35, -s * 0.55, 0, -s);
      break;
    case 'clubs': {
      const r = s * 0.42;
      ctx.arc(0, -s * 0.5, r, 0, Math.PI * 2);
      ctx.moveTo(-s * 0.48 + r, s * 0.12);
      ctx.arc(-s * 0.48, s * 0.12, r, 0, Math.PI * 2);
      ctx.moveTo(s * 0.48 + r, s * 0.12);
      ctx.arc(s * 0.48, s * 0.12, r, 0, Math.PI * 2);
      ctx.moveTo(-s * 0.1, -s * 0.3);
      ctx.lineTo(s * 0.1, -s * 0.3);
      ctx.lineTo(s * 0.3, s);
      ctx.lineTo(-s * 0.3, s);
      ctx.closePath();
      break;
    }
  }
}

/** An eight-pointed star outline (the khatem of Tunisian tiles), `r` to its points. */
function starPath(ctx: CanvasRenderingContext2D, r: number, inner = 0.765) {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8;
    const d = i % 2 ? r * inner : r;
    ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  ctx.closePath();
}

/**
 * The green "tapis": brushed wool with an embroidered border and a star pressed into the middle.
 * `half` is the half-size of the plane it covers (a little under the frame). One quarter is drawn;
 * mirroring makes the rest.
 */
function feltTexture(half: number): THREE.CanvasTexture {
  const S = 1024 * detail.texture;
  const [c, ctx] = makeCanvas(S, S);
  const px = S / half;
  // Work in table units: the table's centre is the canvas's top right corner.
  const table = () => ctx.setTransform(-px, 0, 0, px, S, 0);
  table();
  const grad = ctx.createRadialGradient(0, 0, 0.4, 0, 0, half * 1.36);
  grad.addColorStop(0, '#2f8f5c');
  grad.addColorStop(0.55, '#227a4b');
  grad.addColorStop(1, '#155a36');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, half, half);

  // The star in the middle, tone on tone: the cards cover most of it.
  ctx.lineJoin = 'round';
  for (const [r, w, a] of [[3.05, 0.03, 0.1], [2.94, 0.07, 0.09]] as const) {
    ctx.strokeStyle = `rgba(255, 246, 214, ${a})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(8, 44, 25, 0.2)';
  starPath(ctx, 2.8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 246, 214, 0.13)';
  ctx.lineWidth = 0.05;
  ctx.stroke();
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4 + Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(0.5, 0);
    ctx.quadraticCurveTo(1.2, 0.52, 1.95, 0);
    ctx.quadraticCurveTo(1.2, -0.52, 0.5, 0);
    ctx.fillStyle = 'rgba(255, 246, 214, 0.055)';
    ctx.fill();
    ctx.restore();
  }

  // Border: two gold lines with notched corners, and a chain of small stars stitched between them.
  const F = FELT_HALF;
  const notched = (inset: number, notch: number) => {
    const e = F - inset;
    ctx.beginPath();
    ctx.moveTo(-0.1, e);
    ctx.lineTo(e - notch, e);
    ctx.arc(e, e, notch, Math.PI, -Math.PI / 2, false);
    ctx.lineTo(e, -0.1);
  };
  const thread = (width: number, color: string) => {
    ctx.save();
    ctx.shadowColor = 'rgba(4, 30, 15, 0.7)';
    ctx.shadowBlur = 5 * detail.texture;
    ctx.shadowOffsetY = 2 * detail.texture;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
    // The twist of the thread.
    ctx.save();
    ctx.setLineDash([0.035, 0.03]);
    ctx.strokeStyle = 'rgba(255, 246, 214, 0.55)';
    ctx.lineWidth = width * 0.45;
    ctx.stroke();
    ctx.restore();
  };
  notched(0.26, 0.86);
  thread(0.05, '#d9ac55');
  notched(0.62, 0.86);
  thread(0.028, '#cfa04a');
  const e = F - 0.44;
  const n = 9;
  const reach = e - 0.98;
  for (let i = 0; i <= n; i++) {
    const t = (reach * i) / n;
    for (const [x, z] of [[t, e], [e, t]] as const) {
      ctx.save();
      ctx.translate(x, z);
      starPath(ctx, i % 2 ? 0.055 : 0.098, 0.6);
      ctx.fillStyle = i % 2 ? '#f1e3bd' : '#e2b863';
      ctx.shadowColor = 'rgba(4, 30, 15, 0.7)';
      ctx.shadowBlur = 4 * detail.texture;
      ctx.shadowOffsetY = 1.5 * detail.texture;
      ctx.fill();
      ctx.restore();
    }
  }

  // The nap: brushed patches, then the grain of the wool.
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const img = ctx.getImageData(0, 0, S, S);
  const nap = noiseField(256, 3, 4, 14);
  const rnd = sequence(3);
  // (Coarser pixels stand for more hairs each, so they differ less.)
  const grain = Float32Array.from({ length: 4096 }, () => (rnd() - 0.5) * 0.13 * detail.texture);
  const patch = S / 256;
  for (let y = 0, i = 0; y < S; y++) {
    const row = ((y / patch) | 0) * 256;
    const from = (rnd() * 4096) | 0;
    for (let x = 0; x < S; x++, i += 4) {
      const k = 1 + (nap[row + ((x / patch) | 0)]! - 0.5) * 0.2 + grain[(from + x) & 4095]!;
      img.data[i]! *= k;
      img.data[i + 1]! *= k;
      img.data[i + 2]! *= k;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Shade along the frame's inner edge.
  table();
  for (const turn of [0, 1]) {
    const g = turn ? ctx.createLinearGradient(F, 0, F - 0.42, 0) : ctx.createLinearGradient(0, F, 0, F - 0.42);
    g.addColorStop(0, 'rgba(5, 26, 14, 0.62)');
    g.addColorStop(0.35, 'rgba(5, 26, 14, 0.24)');
    g.addColorStop(1, 'rgba(5, 26, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, half, half);
  }
  const tex = canvasTexture(c, { repeat: [2, 2], anisotropy: 16 });
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  return tex;
}

/** The four suits in satin stitch, edged with gold cord. */
function suitBadges(): THREE.CanvasTexture {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const suits = ['hearts', 'clubs', 'diamonds', 'spades'] as const;
  suits.forEach((suit, i) => {
    const red = suit === 'hearts' || suit === 'diamonds';
    ctx.save();
    ctx.translate((i % 2) * 256 + 128, Math.floor(i / 2) * 256 + 128);
    pipPath(ctx, suit, 168);
    ctx.lineJoin = 'round';
    ctx.save();
    ctx.shadowColor = 'rgba(4, 30, 15, 0.75)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 5;
    ctx.lineWidth = 22;
    ctx.strokeStyle = '#d9ac55';
    ctx.stroke();
    ctx.restore();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#f7e3b0';
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = red ? '#c22f33' : '#14302a';
    ctx.fill();
    ctx.clip();
    for (let k = -150; k < 150; k += 4) {
      ctx.strokeStyle = k % 8 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(k - 60, 110);
      ctx.lineTo(k + 60, -110);
      ctx.stroke();
    }
    ctx.restore();
  });
  return canvasTexture(c);
}

/** Bone, brass and ebony let into the table's apron: a strip of stars to repeat. */
function marquetry(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#2b1710';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#d8b06a';
  ctx.fillRect(0, 0, 256, 4);
  ctx.fillRect(0, 60, 256, 4);
  ctx.fillStyle = '#efe3c8';
  ctx.fillRect(0, 7, 256, 3);
  ctx.fillRect(0, 54, 256, 3);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(i * 64 + 32, 32);
    starPath(ctx, 20, 0.6);
    ctx.fillStyle = i % 2 ? '#efe3c8' : '#d8b06a';
    ctx.fill();
    starPath(ctx, 10, 0.6);
    ctx.fillStyle = i % 2 ? '#1f6b56' : '#8c2f2a';
    ctx.fill();
    ctx.restore();
    for (const m of [-1, 1]) {
      ctx.fillStyle = m > 0 ? '#a8683a' : '#efe3c8';
      ctx.beginPath();
      ctx.moveTo(i * 64, 32);
      ctx.lineTo(i * 64 + 9, 32 + m * 17);
      ctx.lineTo(i * 64 - 9, 32 + m * 17);
      ctx.fill();
      if (i === 0) {
        ctx.beginPath();
        ctx.moveTo(256, 32);
        ctx.lineTo(265, 32 + m * 17);
        ctx.lineTo(247, 32 + m * 17);
        ctx.fill();
      }
    }
  }
  return canvasTexture(c, { repeat: [11, 1] });
}

// ───────────────────────────── shapes ─────────────────────────────

/**
 * A moulding around the table. `profile` is its cross-section, [distance outwards from `half`, height],
 * from the inside over the top to the outside. Mitred: each side's grain runs along it.
 */
function moulding(half: number, profile: readonly (readonly [number, number])[], side: number): THREE.BufferGeometry {
  const ARC = 7;
  const cols: { edge: number; sin: number; cos: number }[] = [];
  for (const edge of [-1, 1]) {
    for (let i = 0; i <= ARC; i++) {
      const a = (((edge < 0 ? ARC - i : i) / ARC) * Math.PI) / 4;
      cols.push({ edge, sin: Math.sin(a) * edge, cos: Math.cos(a) });
    }
  }
  // Normals of the cross-section, longer stretches weighing more (as in a lathe).
  const steps = profile.slice(1).map(([d, y], i) => [-(y - profile[i]![1]), d - profile[i]![0]] as const);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let along = 0;
  profile.forEach(([d, y], j) => {
    if (j) along += Math.hypot(d - profile[j - 1]![0], y - profile[j - 1]![1]);
    const s0 = steps[Math.max(0, j - 1)]!;
    const s1 = steps[Math.min(steps.length - 1, j)]!;
    const nd = s0[0] + s1[0];
    const ny = s0[1] + s1[1];
    const nl = Math.hypot(nd, ny);
    const r = Math.max(0, d - CORNER);
    const flat = half + Math.min(d, CORNER);
    for (const { edge, sin, cos } of cols) {
      const x = edge * flat + sin * r;
      const z = d > CORNER ? half + CORNER + cos * r : half + d;
      pos.push(x, y, z);
      const round = d > CORNER;
      nor.push(((round ? sin : 0) * nd) / nl, ny / nl, ((round ? cos : 1) * nd) / nl);
      uv.push(x / GRAIN[0] + side * 0.37, (along + side * 0.61) / GRAIN[1]);
    }
    if (!j) return;
    const n = cols.length;
    for (let i = 0; i < n - 1; i++) {
      const a = (j - 1) * n + i;
      const b = j * n + i;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Turned wood has its grain along its length. */
function alongGrain(geo: THREE.LatheGeometry, seed: number): THREE.BufferGeometry {
  const p = geo.attributes.position!;
  const uv = geo.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getY(i) / GRAIN[0] + seed * 0.29, (uv.getX(i) * 0.9) / GRAIN[1] + seed * 0.41);
  return geo;
}

const FRAME_PROFILE = [
  [0, -0.08],
  [0, 0.1],
  [0.02, 0.165],
  [0.07, 0.205],
  [0.14, FRAME_TOP],
  [0.42, FRAME_TOP],
  [0.5, 0.205],
  [0.565, 0.155],
  [0.6, 0.07],
  [0.6, -0.06],
  [0.575, -0.13],
  [0.52, -0.16],
  [0.52, -0.2],
  [0.555, -0.225],
  [0.565, -0.28],
  [0.535, -0.34],
  [0.44, -0.4],
  [0.3, -0.42],
] as const;

const APRON_PROFILE = [
  [0, -0.38],
  [0, -1.0],
  [0.035, -1.02],
  [0.055, -1.07],
  [0.03, -1.12],
  [-0.05, -1.14],
  [-0.4, -1.14],
] as const;

const LEG_PROFILE = [
  [0.2, 0.34],
  [0.27, 0.42],
  [0.28, 0.5],
  [0.2, 0.6],
  [0.17, 0.74],
  [0.21, 1.5],
  [0.3, 2.45],
  [0.33, 2.85],
  [0.3, 3.1],
  [0.2, 3.32],
  [0.21, 3.38],
  [0.32, 3.46],
  [0.33, 3.56],
  [0.21, 3.66],
  [0.24, 3.72],
  [0.38, 3.86],
  [0.42, 3.98],
  [0.42, 4.1],
] as const;

/** A pear-bellied teapot of beaten brass, about 1.7 tall. */
function teapot(b: Batch) {
  const body = turnery(
    [[0, 0], [0.42, 0], [0.46, 0.05], [0.4, 0.12], [0.56, 0.24], [0.72, 0.46], [0.74, 0.62], [0.62, 0.86], [0.44, 1.04], [0.36, 1.14], [0.42, 1.18], [0.43, 1.22], [0.34, 1.27], [0.24, 1.4], [0.13, 1.5], [0.07, 1.54], [0.11, 1.6], [0.1, 1.67], [0, 1.71]],
    facets(56),
  );
  // Flutes round the belly.
  const p = body.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < 0.2 || y > 1.0) continue;
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const k = 1 + 0.028 * Math.cos(a * 20) * Math.sin(((y - 0.2) / 0.8) * Math.PI);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  body.computeVertexNormals();
  b.add(body);
  b.add(tapered([[0.62, 0.42, 0], [0.88, 0.5, 0], [1.02, 0.78, 0], [1.1, 1.06, 0], [1.26, 1.16, 0]], (t) => 0.13 - 0.075 * t, 18, 10));
  b.add(tapered([[-0.4, 1.06, 0], [-0.72, 1.16, 0], [-1.02, 0.92, 0], [-0.98, 0.55, 0], [-0.66, 0.42, 0]], (t) => 0.045 + 0.02 * Math.sin(t * Math.PI), 20, 8));
}

/** The café table, with the house teapot on it. */
export class Table {
  readonly group = new THREE.Group();
  readonly felt: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    // ── Wood: frame, apron, legs and stretchers in one piece.
    const wood = new Batch();
    // Each side a slightly different shade, as if cut from different planks.
    const planks = ['#ffffff', '#ece2dc', '#f8f1ec', '#e6dbd4'];
    for (let side = 0; side < 4; side++) {
      wood.frame({ turn: [0, (side * Math.PI) / 2, 0] });
      wood.add(moulding(FELT_HALF, FRAME_PROFILE, side), {}, planks[side]);
      wood.add(moulding(FRAME_HALF - 0.42, APRON_PROFILE, side), {}, '#d9cbc2');
    }
    const legX = FRAME_HALF - 0.8;
    const legTop = -1.42;
    const reach = legTop - FLOOR_Y;
    for (let i = 0; i < 4; i++) {
      const sx = i === 0 || i === 3 ? -1 : 1;
      const sz = i < 2 ? -1 : 1;
      wood.frame({ at: [sx * legX, FLOOR_Y, sz * legX] });
      // A square block where the apron meets the leg, then the turning.
      const block = new THREE.BoxGeometry(0.92, 1.06, 0.92);
      const uv = block.attributes.uv!;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k) * 0.13 + i * 0.3, uv.getX(k) * 0.46 + i * 0.2);
      wood.add(block, { at: [0, reach + 0.48, 0] }, '#ddd0c8');
      wood.add(alongGrain(turnery(LEG_PROFILE.map(([r, y]) => [r, (y / 4.1) * reach] as const), facets(28)), i), {}, '#e6dad2');
    }
    wood.frame(null);
    for (let side = 0; side < 4; side++) {
      const a = (side * Math.PI) / 2;
      const half = legX - 0.12;
      // A ball between two rings in the middle.
      const rail = turnery([[0.09, -half], [0.11, -2.4], [0.13, -0.56], [0.2, -0.42], [0.13, -0.28], [0.22, -0.13], [0.25, 0], [0.22, 0.13], [0.13, 0.28], [0.2, 0.42], [0.13, 0.56], [0.11, 2.4], [0.09, half]], facets(18));
      alongGrain(rail, side + 4).rotateZ(Math.PI / 2);
      wood.add(rail, { at: [Math.sin(a) * legX, FLOOR_Y + 1.06, Math.cos(a) * legX], turn: [0, a, 0] }, '#dccfc6');
    }
    this.group.add(wood.mesh(walnut()));

    // ── Brass: a line and corner stars let into the frame, caps on the feet, the teapot on its tray.
    const brass = new Batch();
    const gilt = new Batch();
    const inlay = FRAME_TOP + 0.003;
    const star = new THREE.Shape();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const d = i % 2 ? 0.095 : 0.155;
      if (i) star.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      else star.moveTo(d, 0);
    }
    star.closePath();
    const starGeo = new THREE.ShapeGeometry(star).rotateX(-Math.PI / 2);
    const mid = FRAME_MID - FELT_HALF;
    for (let side = 0; side < 4; side++) {
      const a = (side * Math.PI) / 2;
      const line = new THREE.PlaneGeometry(FELT_HALF * 2 - 0.36, 0.032).rotateX(-Math.PI / 2);
      gilt.add(line, { at: [Math.sin(a) * (FELT_HALF + mid), inlay, Math.cos(a) * (FELT_HALF + mid)], turn: [0, a, 0] });
      const c = FELT_HALF + 0.24;
      gilt.add(starGeo, { at: [Math.sin(a + Math.PI / 4) * c * Math.SQRT2, inlay, Math.cos(a + Math.PI / 4) * c * Math.SQRT2] });
      const sx = side < 2 ? 1 : -1;
      const sz = side % 3 === 0 ? 1 : -1;
      brass.add(turned([[0, 0], [0.2, 0], [0.25, 0.05], [0.25, 0.26], [0.21, 0.36], [0.18, 0.38]], facets(24)), { at: [sx * legX, FLOOR_Y, sz * legX] });
    }
    brass.frame({ at: [-0.35, 0, -4.35], turn: [0, 0.5, 0], scale: 0.62 });
    const tray = turned([[0, 0.05], [0.98, 0.05], [1.06, 0.075], [1.16, 0.14], [1.2, 0.13], [1.12, 0.03], [1.02, 0], [0, 0]].reverse() as [number, number][], 48);
    brass.add(tray);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      brass.add(new THREE.SphereGeometry(0.028, 6, 4), { at: [Math.sin(a) * 1.18, 0.135, Math.cos(a) * 1.18] });
    }
    brass.frame({ at: [-0.35, 0.03, -4.35], turn: [0, 0.5, 0], scale: 0.62 });
    teapot(brass);
    this.group.add(brass.mesh(metal(BRASS, { roughness: 0.24, envMapIntensity: 1.25 })));
    // (Lying flat, real metal would only mirror the dark of the sky: this keeps its gold.)
    this.group.add(gilt.mesh(surface('#e9b957', { metalness: 0.35, roughness: 0.34 }), { cast: false }));

    // ── The strip of inlay round the apron.
    const strip = new Batch();
    for (let side = 0; side < 4; side++) {
      const a = (side * Math.PI) / 2;
      const d = FRAME_HALF - 0.42 + 0.006;
      strip.add(new THREE.PlaneGeometry(legX * 2 - 0.9, 0.3), { at: [Math.sin(a) * d, -0.7, Math.cos(a) * d], turn: [0, a, 0] });
    }
    this.group.add(strip.mesh(glazed('#ffffff', { map: marquetry(), roughness: 0.4, clearcoat: 0.5 }), { cast: false }));

    // ── Felt, reaching a little under the frame.
    const half = FELT_HALF + 0.2;
    this.felt = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2, half * 2),
      cloth('#ffffff', { map: feltTexture(half), normalMap: normalMap(noiseField(128, 48, 2, 9), [128, 128], 0.75, [26, 26]), roughness: 0.97, fuzz: 0.42, rim: 0.05, envMapIntensity: 0.8 }),
    );
    this.felt.rotation.x = -Math.PI / 2;
    this.felt.receiveShadow = true;
    this.felt.name = 'felt';
    this.group.add(this.felt);

    // A suit in each corner's notch, upright for the near seat (where the camera always is).
    const badges = new Batch();
    const at = FELT_HALF - 0.62;
    for (const [i, [sx, sz]] of ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).entries()) {
      const g = new THREE.PlaneGeometry(0.72, 0.72).rotateX(-Math.PI / 2);
      const uv = g.attributes.uv!;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 0.5 + (i % 2) * 0.5, uv.getY(k) * 0.5 + (i < 2 ? 0.5 : 0));
      badges.add(g, { at: [sx * at, 0.004, sz * at] });
    }
    const sewn = badges.mesh(surface('#ffffff', { map: suitBadges(), transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { cast: false });
    this.group.add(sewn);

    scene.add(this.group);
  }
}
