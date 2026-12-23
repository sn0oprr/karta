/**
 * The café itself: a whitewashed Sidi Bou Said wall with its arched, studded blue door, a bellied
 * window grille, a wooden balcony under green tiles and a bougainvillea climbing over it all.
 * Built with the wall standing on y = 0 along x, facing +z.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Batch, bent, turned } from './batch';
import { BRASS, canvasTexture, glazed, heightOf, makeCanvas, metal, noiseField, normalMap, sequence, solid, surface } from './materials';
import { BOUGAINVILLEA, type Clump, foliage } from './planting';

const LEFT = -17;
const RIGHT = 4.7;
export const WALL_HEIGHT = 17.4;
const DEPTH = 9;

export const DOOR_BLUE = '#1f62b8';
const STONE = ['#ead7ae', '#dcc08c'] as const;

/** The doorway: straight sides, then a horseshoe arch. */
const DOOR = { half: 2.75, spring: 7.3, r: 3.0, center: 8.5 };
const WINDOW = { x: -8.7, y: 4.3, w: 4.5, h: 6 };

let plaster: { map: THREE.Texture; normalMap: THREE.Texture } | null = null;

/** Lime wash over an uneven wall: faint clouds of tone, and the trowel's marks. */
export function plasterMaterial(color: THREE.ColorRepresentation = '#ffffff'): THREE.MeshStandardMaterial {
  if (!plaster) {
    const size = 256;
    const clouds = noiseField(size, 3, 5, 31);
    const [c, ctx] = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < clouds.length; i++) {
      const v = clouds[i]! - 0.5;
      img.data[i * 4] = 250 + v * 16;
      img.data[i * 4 + 1] = 247 + v * 24;
      img.data[i * 4 + 2] = 241 + v * 38;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const map = canvasTexture(c, { repeat: [1, 1] });
    plaster = { map, normalMap: normalMap(noiseField(size, 7, 4, 8), [size, size], 5) };
  }
  return surface(color, { ...plaster, roughness: 0.93, normalScale: new THREE.Vector2(0.55, 0.55) });
}

function doorway(shape: THREE.Shape | THREE.Path, grow = 0) {
  const { half, spring, r, center } = DOOR;
  const a = Math.asin((center - spring) / r);
  shape.lineTo(-half - grow, 0);
  shape.lineTo(-half - grow, spring);
  shape.absarc(0, center, r + grow, Math.PI + a, -a, true);
  shape.lineTo(half + grow, spring);
  shape.lineTo(half + grow, 0);
}

/** Planks, and iron studs in the old patterns: borders, arches, stars, crescents. */
function doorMaterial(): THREE.MeshStandardMaterial {
  const W = 512;
  const H = 1024;
  const [c, ctx] = makeCanvas(W, H);
  const [hc, h] = makeCanvas(W, H);
  const rnd = sequence(9);
  ctx.fillStyle = DOOR_BLUE;
  ctx.fillRect(0, 0, W, H);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, W, H);
  // Weathered planks.
  for (let i = 0; i < 8; i++) {
    const x = (i * W) / 8;
    ctx.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '6,20,60'},${(0.03 + rnd() * 0.06).toFixed(3)})`;
    ctx.fillRect(x, 0, W / 8, H);
    for (let k = 0; k < 14; k++) {
      ctx.fillStyle = `rgba(${rnd() < 0.6 ? '10,30,80' : '190,220,255'},${(0.03 + rnd() * 0.05).toFixed(3)})`;
      ctx.fillRect(x + rnd() * 60, rnd() * H, 1.5, 60 + rnd() * 240);
    }
    h.fillStyle = '#404040';
    h.fillRect(x - 1.5, 0, 3, H);
  }
  // The gap between the two leaves.
  ctx.fillStyle = '#0c2348';
  ctx.fillRect(W / 2 - 3, 0, 6, H);
  h.fillStyle = '#000000';
  h.fillRect(W / 2 - 3, 0, 6, H);
  const stud = (x: number, y: number, r = 7) => {
    const shade = ctx.createRadialGradient(x + 2, y + 3, r * 0.4, x + 2, y + 3, r * 1.7);
    shade.addColorStop(0, 'rgba(4,12,36,0.6)');
    shade.addColorStop(1, 'rgba(4,12,36,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(x - r * 2, y - r * 2, r * 4.4, r * 4.4);
    const iron = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 0, x, y, r);
    iron.addColorStop(0, '#66718c');
    iron.addColorStop(0.45, '#232a3c');
    iron.addColorStop(1, '#10141f');
    ctx.fillStyle = iron;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    const bump = h.createRadialGradient(x, y, 0, x, y, r);
    bump.addColorStop(0, '#ffffff');
    bump.addColorStop(0.7, '#cccccc');
    bump.addColorStop(1, '#808080');
    h.fillStyle = bump;
    h.beginPath();
    h.arc(x, y, r, 0, Math.PI * 2);
    h.fill();
  };
  const row = (x0: number, y0: number, x1: number, y1: number, n: number, r?: number) => {
    for (let i = 0; i <= n; i++) stud(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r);
  };
  const ring = (x: number, y: number, r: number, n: number, from = 0, to = Math.PI * 2, size?: number) => {
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / (Math.abs(to - from) > 6.2 ? n : n - 1);
      stud(x + Math.cos(a) * r, y + Math.sin(a) * r, size);
    }
  };
  for (const m of [-1, 1]) {
    const cx = W / 2 + m * 120;
    row(W / 2 + m * 24, 330, W / 2 + m * 24, 1000, 26);
    row(W / 2 + m * 218, 360, W / 2 + m * 218, 1000, 25);
    row(cx - 72, 1000, cx + 72, 1000, 5);
    row(cx - 72, 655, cx + 72, 655, 5);
    // An arch over a star…
    ring(cx, 480, 74, 13, Math.PI, Math.PI * 2);
    row(cx - 74, 505, cx - 74, 625, 4);
    row(cx + 74, 505, cx + 74, 625, 4);
    ring(cx, 545, 34, 8, 0, Math.PI * 2, 6);
    stud(cx, 545, 11);
    // …and a large rosette below it, with a crescent.
    ring(cx, 828, 72, 20);
    ring(cx, 828, 46, 8, Math.PI / 8, Math.PI * 2 + Math.PI / 8, 6);
    ring(cx, 828, 20, 6, 0, Math.PI * 2, 5);
    stud(cx, 828, 9);
    ring(cx, 720, 26, 7, Math.PI * 0.05, Math.PI * 0.95, 5);
    ring(cx, 938, 26, 7, Math.PI * 1.05, Math.PI * 1.95, 5);
  }
  // The arch overhead.
  row(40, 300, W - 40, 300, 18);
  ring(W / 2, 285, 205, 27, Math.PI * 1.06, Math.PI * 1.94);
  ring(W / 2, 285, 120, 15, Math.PI * 1.08, Math.PI * 1.92);
  ring(W / 2, 200, 38, 12);
  stud(W / 2, 200, 12);
  return surface('#ffffff', {
    map: canvasTexture(c),
    normalMap: normalMap(heightOf(hc), [W, H], 3),
    roughness: 0.52,
  });
}

/** Maps a flat shape's own bounds to the whole texture. */
function fitUv(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const p = geo.attributes.position!;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = (p.getX(i) - min.x) / (max.x - min.x);
    uv[i * 2 + 1] = (p.getY(i) - min.y) / (max.y - min.y);
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function box(w: number, h: number, d: number, r = 0.08): THREE.BufferGeometry {
  return new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
}

/** One stone of an arch, `a0`…`a1` around the origin. */
function voussoir(r0: number, r1: number, a0: number, a1: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const gap = 0.012;
  s.absarc(0, 0, r1, a0 + gap, a1 - gap, false);
  s.absarc(0, 0, r0, a1 - gap, a0 + gap, true);
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 3 });
}

export function buildFacade(): THREE.Group {
  const g = new THREE.Group();

  // ── The wall: the doorway and the window are cut through its thickness.
  const outline = new THREE.Shape();
  outline.moveTo(LEFT, 0);
  doorway(outline);
  outline.lineTo(RIGHT, 0);
  outline.lineTo(RIGHT, WALL_HEIGHT);
  outline.lineTo(LEFT, WALL_HEIGHT);
  outline.closePath();
  const opening = new THREE.Path();
  const { x: wx, y: wy, w: ww, h: wh } = WINDOW;
  opening.moveTo(wx - ww / 2, wy);
  opening.lineTo(wx + ww / 2, wy);
  opening.lineTo(wx + ww / 2, wy + wh);
  opening.lineTo(wx - ww / 2, wy + wh);
  opening.closePath();
  outline.holes.push(opening);
  const loft = new THREE.Path();
  loft.moveTo(-1.15, 13.6);
  loft.lineTo(1.15, 13.6);
  loft.lineTo(1.15, 15.2);
  loft.absarc(0, 15.2, 1.15, 0, Math.PI, false);
  loft.closePath();
  outline.holes.push(loft);
  const walls = new Batch();
  walls.add(
    new THREE.ExtrudeGeometry(outline, { depth: 1.1, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.12, bevelSegments: 2, curveSegments: 20 }),
    { at: [0, 0, -1.22] },
  );
  // The house behind: a side wall towards the sea, and the roof.
  walls.add(box(0.9, WALL_HEIGHT, DEPTH, 0.12), { at: [RIGHT - 0.36, WALL_HEIGHT / 2, -DEPTH / 2 - 0.9] });
  walls.add(box(RIGHT - LEFT + 0.3, 0.7, 1.7, 0.3), { at: [(RIGHT + LEFT) / 2, WALL_HEIGHT + 0.12, -0.52] });
  walls.add(box(1.7, 0.7, DEPTH + 1, 0.3), { at: [RIGHT - 0.7, WALL_HEIGHT + 0.12, -DEPTH / 2 - 0.4] });
  walls.add(new THREE.BoxGeometry(RIGHT - LEFT, 0.4, DEPTH), { at: [(RIGHT + LEFT) / 2, WALL_HEIGHT - 1.2, -DEPTH / 2] });
  // A plinth that keeps the rain off the foot of the wall.
  for (const [a, b] of [[LEFT, -4.15], [4.15, RIGHT + 0.12]] as const) walls.add(box(b - a, 0.95, 0.5, 0.14), { at: [(a + b) / 2, 0.45, 0.02] }, '#f3ede2');
  g.add(walls.mesh(plasterMaterial(), { tile: 9 }));

  // ── The dark inside, behind the panes.
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), surface('#141a2a', { roughness: 0.18, envMapIntensity: 1.4 }));
  inside.scale.set(ww, wh, 1);
  inside.position.set(wx, wy + wh / 2, -0.95);
  const upstairs = inside.clone();
  upstairs.scale.set(2.4, 3.2, 1);
  upstairs.position.set(0, 14.9, -0.95);
  g.add(inside, upstairs);

  // ── Dressed stone round the doorway and the window, two tones in turn.
  const stone = new Batch();
  const a0 = -Math.asin((DOOR.center - DOOR.spring) / DOOR.r);
  const span = Math.PI - 2 * a0;
  const N = 13;
  for (let i = 0; i < N; i++) {
    stone.add(voussoir(DOOR.r + 0.02, DOOR.r + (i === 6 ? 1.55 : 1.3), a0 + (span * i) / N, a0 + (span * (i + 1)) / N, i === 6 ? 0.34 : 0.22), { at: [0, DOOR.center, -0.02] }, STONE[i % 2]);
  }
  for (const m of [-1, 1]) {
    for (let i = 0; i < 6; i++) stone.add(box(1.28, 1.13, 0.52, 0.05), { at: [m * (DOOR.half + 0.66), 0.62 + i * 1.15, 0.02] }, STONE[i % 2]);
    // Impost blocks where the arch springs.
    stone.add(box(1.66, 0.42, 0.7, 0.1), { at: [m * (DOOR.half + 0.62), 7.28, 0.06] }, STONE[0]);
  }
  stone.add(box(8.3, 0.52, 2.5, 0.1), { at: [0, 0.26, 0.75] }, '#e9dfcb');
  stone.add(box(5.6, 0.42, 1.8, 0.1), { at: [0, 0.7, -0.35] }, '#f2e9d8');
  stone.add(box(ww + 1.5, 0.62, 0.46, 0.07), { at: [wx, wy + wh + 0.3, 0.04] }, STONE[0]);
  stone.add(box(ww + 2.1, 0.5, 1.2, 0.1), { at: [wx, wy - 0.24, 0.3] }, STONE[0]);
  for (const m of [-1, 1]) for (let i = 0; i < 5; i++) stone.add(box(0.74, 1.2, 0.42, 0.05), { at: [wx + m * (ww / 2 + 0.36), wy + 0.62 + i * 1.2, 0.03] }, STONE[(i + 1) % 2]);
  const rough = normalMap(noiseField(128, 12, 3, 3), [128, 128], 2.4);
  g.add(stone.mesh(surface('#ffffff', { roughness: 0.88, normalMap: rough, normalScale: new THREE.Vector2(0.6, 0.6) }), { tile: 3 }));

  // ── The door.
  const leaf = new THREE.Shape();
  leaf.moveTo(-DOOR.half, 0);
  doorway(leaf, 0.12);
  leaf.closePath();
  const door = new THREE.Mesh(fitUv(new THREE.ShapeGeometry(leaf, 24)), doorMaterial());
  door.position.set(0, 0.5, -0.82);
  door.receiveShadow = true;
  g.add(door);
  const brass = new Batch();
  for (const m of [-1, 1]) {
    // Ring knockers on round plates.
    brass.add(new THREE.CylinderGeometry(0.3, 0.34, 0.1, 18).rotateX(Math.PI / 2), { at: [m * 0.62, 5.6, -0.76] });
    brass.add(new THREE.TorusGeometry(0.3, 0.055, 8, 20), { at: [m * 0.62, 5.28, -0.66], turn: [0.16, 0, 0] });
    brass.add(new THREE.SphereGeometry(0.11, 10, 8), { at: [m * 0.62, 5.6, -0.66] });
  }
  g.add(brass.mesh(metal(BRASS, { roughness: 0.32 })));

  // ── Painted ironwork: the grille that bellies out over the sill.
  const iron = new Batch();
  const belly = (t: number) => 0.28 + 1.25 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(1 - t, 0.72))), 1.35) * (1 - t * 0.35);
  const profile = Array.from({ length: 9 }, (_, i) => i / 8);
  const bars = 10;
  for (let i = 0; i <= bars; i++) {
    const x = wx - ww / 2 - 0.12 + ((ww + 0.24) * i) / bars;
    iron.add(bent(profile.map((t) => [x, wy + 0.1 + t * (wh - 0.1), belly(t)] as const), 0.058, 14, 5));
  }
  for (const m of [-1, 1]) {
    for (const k of [0.38, 0.72]) {
      iron.add(bent(profile.map((t) => [wx + m * (ww / 2 + 0.12), wy + 0.1 + t * (wh - 0.1), belly(t) * k] as const), 0.05, 12, 5));
    }
  }
  for (const t of [0.02, 0.2, 0.42, 0.66, 0.98]) {
    const y = wy + 0.1 + t * (wh - 0.1);
    const z = belly(t);
    const half = ww / 2 + 0.12;
    iron.add(box(half * 2 + 0.14, 0.13, 0.13, 0.04), { at: [wx, y, z] });
    for (const m of [-1, 1]) iron.add(box(0.12, 0.12, z, 0.04), { at: [wx + m * half, y, z / 2] });
  }
  // Curls between the bars, and a crest on top.
  for (let i = 0; i < bars; i += 1) {
    const x = wx - ww / 2 - 0.12 + ((ww + 0.24) * (i + 0.5)) / bars;
    iron.add(new THREE.TorusGeometry(0.165, 0.038, 5, 12), { at: [x, wy + 0.1 + 0.31 * (wh - 0.1), belly(0.31)], turn: [-0.12, 0, 0] });
    iron.add(new THREE.TorusGeometry(0.165, 0.038, 5, 12), { at: [x, wy + 0.1 + 0.82 * (wh - 0.1), belly(0.82)] });
  }
  for (const m of [-1, 1]) {
    iron.add(bent([[wx, wy + wh + 0.62, 0.3], [wx + m * 0.9, wy + wh + 0.95, 0.3], [wx + m * 1.7, wy + wh + 0.4, 0.3], [wx + m * 2.2, wy + wh + 0.62, 0.3], [wx + m * 2.0, wy + wh + 0.84, 0.3]], 0.055, 20, 5));
  }
  iron.add(new THREE.SphereGeometry(0.14, 10, 8), { at: [wx, wy + wh + 0.74, 0.3] });
  // The little window upstairs.
  for (let i = -2; i <= 2; i++) iron.add(new THREE.CylinderGeometry(0.045, 0.045, 2.6, 6), { at: [i * 0.42, 14.9, -0.3] });
  for (const y of [14.1, 15.2]) iron.add(box(2.3, 0.1, 0.1, 0.03), { at: [0, y, -0.3] });
  // Hanging lamps' brackets.
  const lamps: [number, number][] = [
    [-4.95, 10.9],
    [4.35, 10.1],
  ];
  for (const [x, y] of lamps) {
    iron.add(bent([[x, y, 0], [x, y + 0.5, 0.5], [x, y + 0.42, 1.15], [x, y + 0.1, 1.2]], 0.06, 12, 6));
    iron.add(bent([[x, y - 0.8, 0.02], [x, y - 0.35, 0.5], [x, y + 0.32, 0.72]], 0.045, 8, 5));
  }
  g.add(iron.mesh(glazed(DOOR_BLUE, { roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3 })));

  g.add(balcony(), lanterns(lamps));

  // ── The bougainvillea: up the corner, over the arch, and spilling from the roof.
  const clumps: Clump[] = [
    { at: [5.0, 4.6, 0.35], r: [1.25, 1.5, 1.05] },
    { at: [4.7, 7.0, 0.4], r: [1.15, 1.7, 0.95] },
    { at: [5.0, 9.8, 0.45], r: [1.35, 1.9, 1.1] },
    { at: [4.5, 12.8, 0.55], r: [1.75, 1.7, 1.3] },
    { at: [2.5, 14.7, 0.5], r: [2.1, 1.35, 1.2] },
    { at: [4.4, 16.6, 0.2], r: [2.0, 1.6, 1.5] },
    { at: [0.2, 16.9, 0.35], r: [2.4, 1.25, 1.25] },
    { at: [-3.2, 17.4, 0.1], r: [2.1, 1.0, 1.1] },
    { at: [-4.6, 15.7, 0.35], r: [0.95, 1.5, 0.75] },
    { at: [-15.4, 16.4, 0.4], r: [2.4, 1.9, 1.4] },
    { at: [-16.4, 13.4, 0.5], r: [1.6, 2.1, 1.15] },
    { at: [-16.8, 9.6, 0.4], r: [1.15, 2.2, 0.9] },
  ];
  const climber = foliage({ ...BOUGAINVILLEA, clumps, seed: 17, wall: true });
  g.add(climber);
  const stems = new Batch();
  stems.add(bent([[5.5, 0, 0.9], [5.25, 1.6, 0.55], [5.0, 4, 0.3], [4.9, 8, 0.25], [4.7, 12, 0.3]], 0.14, 20, 7));
  stems.add(bent([[5.6, 0, 0.8], [5.5, 1.8, 0.6], [4.7, 3.6, 0.35], [4.6, 7, 0.3]], 0.1, 16, 6));
  g.add(stems.mesh(surface('#7a5b41', { roughness: 1 })));
  return g;
}

/** A gannariya: the closed wooden balcony from which one sees the street unseen. */
function balcony(): THREE.Group {
  const g = new THREE.Group();
  const w = 6;
  const h = 4.6;
  const d = 1.9;
  const [c, ctx] = makeCanvas(512, 384);
  const [hc, hx] = makeCanvas(512, 384);
  ctx.fillStyle = '#0d2a55';
  ctx.fillRect(0, 0, 512, 384);
  hx.fillStyle = '#000';
  hx.fillRect(0, 0, 512, 384);
  for (const [k, blue] of [[ctx, DOOR_BLUE], [hx, '#ffffff']] as const) {
    k.strokeStyle = blue;
    k.fillStyle = blue;
    // Turned lattice: interlaced diagonals with a bead at every crossing.
    k.save();
    k.beginPath();
    k.rect(0, 118, 512, 170);
    k.clip();
    k.lineWidth = 5;
    for (let x = -400; x < 900; x += 21) {
      k.beginPath();
      k.moveTo(x, 118);
      k.lineTo(x + 170, 288);
      k.moveTo(x + 170, 118);
      k.lineTo(x, 288);
      k.stroke();
    }
    for (let y = 118; y <= 290; y += 10.5) for (let x = 0; x <= 512; x += 21) {
      k.beginPath();
      k.arc(x + (Math.round((y - 118) / 10.5) % 2) * 10.5, y, 4.6, 0, Math.PI * 2);
      k.fill();
    }
    k.restore();
    // Rails and solid panels.
    for (const [y, t] of [[0, 20], [100, 18], [286, 20], [364, 20]] as const) k.fillRect(0, y, 512, t);
    for (let i = 0; i <= 4; i++) k.fillRect(i * 128 - 9, 0, 18, 384);
  }
  for (let i = 0; i < 4; i++) {
    for (const [y, t] of [[26, 68], [312, 46]] as const) {
      ctx.fillStyle = '#2a74cf';
      ctx.fillRect(i * 128 + 18, y, 92, t);
      hx.fillStyle = '#a0a0a0';
      hx.fillRect(i * 128 + 18, y, 92, t);
      hx.fillStyle = '#e0e0e0';
      hx.fillRect(i * 128 + 30, y + 10, 68, t - 20);
    }
  }
  const wood = surface('#ffffff', { map: canvasTexture(c), normalMap: normalMap(heightOf(hc), [512, 384], 2.2), roughness: 0.55 });
  const body = solid(new THREE.BoxGeometry(w, h, d), wood);
  body.position.set(WINDOW.x, 13.3, d / 2 - 0.05);
  g.add(body);

  const trim = new Batch();
  trim.frame({ at: [WINDOW.x, 11, 0] });
  trim.add(box(w + 0.5, 0.32, d + 0.3, 0.1), { at: [0, -0.1, d / 2] });
  trim.add(box(w + 0.4, 0.26, d + 0.24, 0.08), { at: [0, h + 0.1, d / 2] });
  for (const x of [-2.4, 0, 2.4]) {
    // Curved brackets carry it.
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(d - 0.15, 0);
    s.quadraticCurveTo(d * 0.75, -0.55, d * 0.42, -0.7);
    s.quadraticCurveTo(d * 0.12, -0.95, 0, -1.7);
    s.closePath();
    const bracket = new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 1 });
    bracket.rotateY(-Math.PI / 2);
    trim.add(bracket, { at: [x + 0.17, -0.24, 0] });
  }
  g.add(trim.mesh(glazed(DOOR_BLUE, { roughness: 0.45, clearcoat: 0.4, clearcoatRoughness: 0.35 })));

  // Green half-round tiles on a little sloping roof.
  const tiles = new Batch();
  const tile = new THREE.CylinderGeometry(0.21, 0.21, 2.7, 8, 1, true, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
  for (let i = 0; i < 17; i++) tiles.add(tile, { at: [WINDOW.x - 3.3 + (i * 6.6) / 16, 16.45, 1.15], turn: [0.42, 0, 0] }, i % 3 ? '#2c8a5a' : '#37a06b');
  tiles.add(new THREE.BoxGeometry(6.8, 0.12, 2.65), { at: [WINDOW.x, 16.36, 1.12], turn: [0.42, 0, 0] }, '#1f6b45');
  g.add(tiles.mesh(glazed('#ffffff', { side: THREE.DoubleSide })));
  return g;
}

/** Glass lanterns, lit for the evening. */
function lanterns(spots: [number, number][]): THREE.Group {
  const g = new THREE.Group();
  const frame = new Batch();
  const glow = new Batch();
  for (const [x, y] of spots) {
    frame.frame({ at: [x, y - 1.35, 1.2] });
    frame.add(turned([[0, -0.12], [0.34, -0.1], [0.42, 0], [0.36, 0.05]], 6));
    frame.add(turned([[0.62, 0.98], [0.5, 1.08], [0.24, 1.34], [0.08, 1.44], [0, 1.45]], 6));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      frame.add(bent([[Math.sin(a) * 0.37, 0, Math.cos(a) * 0.37], [Math.sin(a) * 0.56, 1.0, Math.cos(a) * 0.56]], 0.035, 1, 4));
    }
    glow.frame({ at: [x, y - 1.35, 1.2] });
    glow.add(turned([[0, 0.1], [0.27, 0.12], [0.42, 0.92], [0, 0.96]], 6));
  }
  g.add(frame.mesh(metal('#b98a3a', { roughness: 0.4 })));
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffa94d').multiplyScalar(2.9) });
  g.add(glow.mesh(light, { cast: false, receive: false }));
  return g;
}
