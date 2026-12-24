/**
 * The kilim under the table, woven knot by knot: every shape is a rule on a grid, so slanted lines climb
 * in steps as they do on a loom. One quarter is woven; the mirrored texture makes the other three.
 */
import * as THREE from 'three';
import { canvasTexture, makeCanvas, noiseField } from './materials';
import { detail } from './quality';

/** Knots along half a side. */
const N = 128;

const DYE = {
  madder: [152, 44, 36],
  deep: [104, 26, 30],
  indigo: [30, 48, 88],
  sky: [84, 122, 160],
  ivory: [238, 226, 198],
  ochre: [206, 148, 62],
  olive: [98, 112, 70],
  bark: [44, 29, 30],
} as const;

type Dye = keyof typeof DYE;

/** 0…p/2…0, in whole knots. */
const wave = (v: number, p: number) => Math.abs((((v % p) + p) % p) - p / 2);

/** The colour of a knot, `u` and `v` knots in from the rug's edges. */
function knot(u: number, v: number): Dye {
  const b = Math.min(u, v);
  const s = Math.max(u, v);
  // Selvedge.
  if (b < 3) return 'indigo';
  // Ivory guard with a running zigzag.
  if (b < 14) {
    const z = Math.abs(wave(s, 16) - (b - 4));
    return z < 1.6 ? 'madder' : z < 2.6 ? 'indigo' : 'ivory';
  }
  if (b < 16) return 'bark';
  if (b < 18) return 'ochre';
  if (b < 20) return 'bark';
  // Main border: hooked lozenges on indigo, their colours taking turns.
  if (b < 48) {
    const p = 36;
    const at = s - 34;
    const cell = Math.floor(at / p + 0.5);
    const d = Math.abs(at - cell * p) + Math.abs(b - 33.5);
    if (d < 3) return 'bark';
    if (d < 6) return 'ivory';
    if (d < 10) return cell % 2 ? 'ochre' : 'madder';
    if (d < 11.5) return 'ivory';
    if (d < 14) return cell % 2 ? 'madder' : 'olive';
    // Little combs filling the corners between two lozenges.
    const gap = Math.abs(Math.abs(at - cell * p) - p / 2);
    const depth = Math.min(b - 20, 47 - b);
    if (depth < 9 && gap < 9 - depth && (depth % 3 !== 2 || gap < 1.5)) return 'sky';
    return 'indigo';
  }
  if (b < 50) return 'bark';
  if (b < 52) return 'ochre';
  if (b < 54) return 'bark';
  // Field: stepped medallions on madder, in rows.
  const x = N - 0.5 - u;
  const y = N - 0.5 - v;
  const p = 50;
  const row = Math.round(y / (p / 2));
  const cy = y - row * (p / 2);
  const cx = x - (Math.round(x / p - (row % 2 ? 0.5 : 0)) + (row % 2 ? 0.5 : 0)) * p;
  const d = Math.abs(cx) + Math.abs(cy) * 2;
  const tone: Dye = row % 2 ? 'indigo' : 'ochre';
  if (d < 3) return 'ivory';
  if (d < 7) return row % 2 ? 'ochre' : 'indigo';
  if (d < 9) return 'ivory';
  if (d < 15) return tone;
  if (d < 17) return 'ivory';
  if (d < 21) return row % 2 ? 'sky' : 'olive';
  if (d < 22.5) return 'bark';
  if (Math.abs(Math.abs(cx) - 25) < 2 && Math.abs(cy) < 1.2) return 'ivory';
  return d > 40 ? 'deep' : 'madder';
}

export function kilimTexture(): THREE.CanvasTexture {
  /** Pixels per knot. */
  const K = 8 * detail.texture;
  const size = N * K;
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const wear = noiseField(size / 8, 4, 4, 91);
  const px = img.data;
  // Each batch of yarn took the dye a little differently (weavers call the bands abrash).
  const abrash = Array.from({ length: N }, (_, j) => 0.94 + 0.09 * Math.sin(j * 0.21) * Math.sin(j * 0.083 + 1) + 0.05 * Math.sin(j * 1.9));
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const [r, g, b] = DYE[knot(i, j)];
      const yarn = abrash[j]! * (0.95 + 0.1 * Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 0.1);
      for (let y = 0; y < K; y++) {
        // Two passes of weft per knot, each rounded.
        const pass = 0.8 + 0.24 * Math.sin((((y + 0.5) / K) * 2 * Math.PI) % Math.PI);
        for (let x = 0; x < K; x++) {
          const at = ((j * K + y) * size + i * K + x) * 4;
          const old = wear[((j * K + y) >> 3) * (size / 8) + ((i * K + x) >> 3)]!;
          const ply = 0.955 + 0.09 * (((x + ((y / (K / 2)) | 0) * 2) % 4) / 3);
          const k = yarn * pass * ply * (0.9 + old * 0.24);
          // Where it is worn, the colour greys a little.
          const grey = (r + g + b) / 3;
          const fade = Math.max(0, old - 0.52) * 0.7;
          px[at] = (r + (grey + 26 - r) * fade) * k;
          px[at + 1] = (g + (grey + 22 - g) * fade) * k;
          px[at + 2] = (b + (grey + 14 - b) * fade) * k;
          px[at + 3] = 255;
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = canvasTexture(c, { repeat: [2, 2], anisotropy: 8 });
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  return tex;
}

/** The knotted warp ends along two of its sides: a strip to repeat, see-through between the threads. */
export function fringeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const x = i * 16 + 8;
    ctx.strokeStyle = '#d8c8a4';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 18);
    ctx.stroke();
    ctx.fillStyle = '#e9dcbd';
    ctx.beginPath();
    ctx.arc(x, 20, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.6;
    for (let k = -1; k <= 1; k++) {
      ctx.strokeStyle = k ? '#e6d9b8' : '#f3e9cf';
      ctx.beginPath();
      ctx.moveTo(x, 22);
      ctx.quadraticCurveTo(x + k * 2, 40, x + k * 4.6 + Math.sin(i * 7 + k) * 1.5, 56 + Math.sin(i * 3 + k * 2) * 5);
      ctx.stroke();
    }
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}
