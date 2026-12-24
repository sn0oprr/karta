/** The café's furniture: rush-seated blue chairs, a small marble table, a birdcage, and the cat. */
import * as THREE from 'three';
import { Batch, bent, roundedBox, turned, turnery } from './batch';
import { canvasTexture, contactShade, glazed, heightOf, makeCanvas, normalMap, sequence, solid, surface } from './materials';
import { facets } from './sculpt';

/** Where the floor is, in a chair's own units (see `AVATAR_SCALE` in board.ts and `AVATAR_Y` in layout.ts). */
export const CHAIR_FLOOR = -6.76;

const SEAT_Y = -3.0;

/** Rush seat: four triangles of twisted straw, wound from the edges to the middle. */
function rushTextures(): { map: THREE.Texture; normalMap: THREE.Texture } {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const [hc, h] = makeCanvas(S, S);
  const rnd = sequence(12);
  h.fillStyle = '#000';
  h.fillRect(0, 0, S, S);
  const cords = 20;
  for (let side = 0; side < 4; side++) {
    for (const k of [ctx, h]) {
      k.save();
      k.translate(S / 2, S / 2);
      k.rotate((side * Math.PI) / 2);
      k.beginPath();
      k.moveTo(0, 0);
      k.lineTo(-S / 2, -S / 2);
      k.lineTo(S / 2, -S / 2);
      k.closePath();
      k.clip();
    }
    for (let i = 0; i < cords; i++) {
      // Cords run out from the middle, side by side along the edge.
      const w = S / cords;
      const x = -S / 2 + i * w;
      const hue = 36 + rnd() * 9;
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      const l = 58 + rnd() * 15;
      g.addColorStop(0, `hsl(${hue} 42% ${l - 26}%)`);
      g.addColorStop(0.45, `hsl(${hue} 52% ${l + 6}%)`);
      g.addColorStop(1, `hsl(${hue} 42% ${l - 24}%)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, -S / 2, w + 0.5, S / 2);
      const b = h.createLinearGradient(x, 0, x + w, 0);
      b.addColorStop(0, '#111');
      b.addColorStop(0.5, '#fff');
      b.addColorStop(1, '#111');
      h.fillStyle = b;
      h.fillRect(x, -S / 2, w + 0.5, S / 2);
      ctx.strokeStyle = `hsl(${hue} 40% ${l - 20}% / 0.5)`;
      ctx.lineWidth = 1;
      for (let y = -S / 2; y < 0; y += 7) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w, y + 5);
        ctx.stroke();
      }
    }
    ctx.restore();
    h.restore();
  }
  return { map: canvasTexture(c), normalMap: normalMap(heightOf(hc), [S, S], 2.6) };
}

let chairParts: { wood: THREE.BufferGeometry; seat: THREE.BufferGeometry; paint: THREE.Material; rush: THREE.Material } | null = null;

function makeChairParts() {
  const b = new Batch();
  const back = 1.05;
  const lean = 0.16;
  const zAt = (y: number) => back + Math.max(0, y - SEAT_Y) * lean;
  for (const m of [-1, 1]) {
    // Back posts lean away above the seat and end in a turned knob.
    b.add(bent([[m * 1.34, CHAIR_FLOOR, back + 0.16], [m * 1.34, SEAT_Y - 0.4, back], [m * 1.34, SEAT_Y + 0.6, zAt(SEAT_Y + 0.6)], [m * 1.34, 0.42, zAt(0.42)]], 0.15, 12, 8));
    b.add(turnery([[0.0, -0.16], [0.15, -0.12], [0.15, 0], [0.1, 0.05], [0.17, 0.16], [0.17, 0.26], [0.09, 0.36], [0, 0.38]], facets(16)), { at: [m * 1.34, 0.5, zAt(0.5)] });
    // Front legs, with a ring where the rungs meet them.
    b.add(
      turnery([[0.1, 0], [0.13, 0.3], [0.16, 1.2], [0.2, 1.3], [0.16, 1.4], [0.16, 3.2], [0.2, 3.36], [0.2, 3.7], [0.12, 3.82], [0, 3.84]], facets(14)),
      { at: [m * 1.34, CHAIR_FLOOR, -1.42] },
    );
    for (const y of [-5.5, -4.45]) b.add(bent([[m * 1.34, y, -1.42], [m * 1.34, y, back + 0.06]], 0.085, 1, 6));
  }
  for (const [y, z] of [[-5.1, -1.42], [-4.1, -1.42], [-5.0, back + 0.05]] as const) b.add(bent([[-1.34, y, z], [1.34, y, z]], 0.09, 1, 6));
  // Ladder back: three slats, each bowed to the sitter's back.
  for (const [y, h] of [[-1.95, 0.42], [-1.05, 0.46], [-0.1, 0.62]] as const) {
    const s = roundedBox(2.6, h, 0.16, 0.07);
    const p = s.attributes.position!;
    const n = s.attributes.normal!;
    for (let i = 0; i < p.count; i++) {
      const t = p.getX(i) / 1.3;
      p.setZ(i, p.getZ(i) + (1 - t * t) * 0.2);
      n.setX(i, n.getX(i) + n.getZ(i) * 0.31 * t);
      if (h > 0.6) p.setY(i, p.getY(i) + (p.getY(i) > 0 ? (1 - t * t) * 0.14 : 0));
    }
    b.add(s, { at: [0, y, zAt(y)], turn: [-lean, 0, 0] });
  }
  const wood = b.geometry();
  // The seat: plump at the edges, sagging a little in the middle.
  const seat = roundedBox(2.86, 0.36, 2.66, 0.17, 5);
  const p = seat.attributes.position!;
  const uv = seat.attributes.uv!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / 1.43;
    const z = p.getZ(i) / 1.33;
    if (p.getY(i) > 0) p.setY(i, p.getY(i) - 0.1 * (1 - Math.max(x * x, z * z)));
    uv.setXY(i, x * 0.5 + 0.5, z * 0.5 + 0.5);
  }
  seat.translate(0, SEAT_Y, -0.18);
  return {
    wood,
    seat,
    paint: glazed('#2467bd', { vertexColors: true, roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.28 }),
    rush: surface('#ffffff', { ...rushTextures(), roughness: 0.9, normalScale: new THREE.Vector2(0.8, 0.8) }),
  };
}

/** A blue café chair (shared by characters and empty seats), facing −z like them. */
export function buildChair(): THREE.Group {
  chairParts ??= makeChairParts();
  const chair = new THREE.Group();
  const shade = contactShade(4.6, 4.6, 0.5);
  shade.position.set(0, CHAIR_FLOOR + 0.09, -0.15);
  chair.add(solid(chairParts.wood, chairParts.paint), solid(chairParts.seat, chairParts.rush), shade);
  return chair;
}

/** A round marble table on an iron foot, set for two. Stands on y = 0, 4.2 tall. */
export function bistroTable(): THREE.Group {
  const g = new THREE.Group();
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#f4f1ec';
  ctx.fillRect(0, 0, 256, 256);
  const rnd = sequence(44);
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = `rgba(110,116,130,${(0.06 + rnd() * 0.2).toFixed(2)})`;
    ctx.lineWidth = 0.6 + rnd() * 2.4;
    ctx.beginPath();
    let x = rnd() * 256;
    let y = -10;
    ctx.moveTo(x, y);
    while (y < 266) {
      x += (rnd() - 0.42) * 34;
      y += 12 + rnd() * 22;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const marble = glazed('#ffffff', { map: canvasTexture(c), roughness: 0.3, clearcoat: 0.6 });
  const top = solid(turned([[0, 4.02], [1.86, 4.02], [1.95, 4.08], [1.95, 4.2], [1.88, 4.26], [0, 4.26]], 40), marble);
  // (Seen from above: the marble's pattern is laid on flat.)
  const p = top.geometry.attributes.position!;
  const uv = top.geometry.attributes.uv!;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 4 + 0.5, p.getZ(i) / 4 + 0.5);
  const iron = new Batch();
  iron.add(turned([[0, 3.9], [0.5, 3.9], [0.55, 3.98], [0.3, 4.03], [0, 4.03]], 16));
  iron.add(turnery([[0.2, 0.6], [0.24, 0.9], [0.15, 1.2], [0.13, 2.6], [0.24, 2.8], [0.13, 3.0], [0.14, 3.9]], facets(18)));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const s = Math.sin(a);
    const k = Math.cos(a);
    iron.add(bent([[0, 1.1, 0], [s * 0.55, 0.95, k * 0.55], [s * 1.05, 0.3, k * 1.05], [s * 1.4, 0.1, k * 1.4], [s * 1.5, 0.22, k * 1.5]], 0.09, 14, 6));
  }
  const shade = contactShade(4.4, 4.4, 0.5);
  shade.position.y = 0.03;
  g.add(top, iron.mesh(surface('#1d2a44', { roughness: 0.45, metalness: 0.4 })), shade);
  return g;
}

/** A Sidi Bou Said birdcage: domes of white wire with blue bands. Stands on y = 0, about 3.4 tall. */
export function birdcage(): THREE.Group {
  const g = new THREE.Group();
  const wire = new Batch();
  const r = 0.92;
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = Math.sin(a);
    const k = Math.cos(a);
    // Straight sides, a waist, then an onion dome drawn in to a point.
    wire.add(bent([[s * r, 0.25, k * r], [s * r, 1.5, k * r], [s * r * 0.98, 1.72, k * r * 0.98], [s * r * 1.06, 2.1, k * r * 1.06], [s * r * 0.72, 2.72, k * r * 0.72], [s * 0.1, 3.05, k * 0.1]], 0.02, 14, 4));
  }
  const blue = new Batch();
  for (const [y, rr, t] of [[0.25, r, 0.05], [0.9, r, 0.028], [1.6, r, 0.045], [2.1, r * 1.06, 0.03]] as const) {
    blue.add(new THREE.TorusGeometry(rr, t, 6, 32).rotateX(Math.PI / 2), { at: [0, y, 0] });
  }
  blue.add(turned([[0, 0.02], [r + 0.12, 0.02], [r + 0.14, 0.1], [r + 0.06, 0.2], [0, 0.22]], 32));
  blue.add(turnery([[0, 3.0], [0.14, 3.02], [0.18, 3.12], [0.06, 3.22], [0.1, 3.32], [0, 3.42]], facets(18)));
  blue.add(new THREE.TorusGeometry(0.13, 0.03, 5, 14), { at: [0, 3.52, 0] });
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    blue.add(new THREE.TorusGeometry(0.17, 0.022, 4, 14), { at: [Math.sin(a) * r * 1.0, 1.25, Math.cos(a) * r * 1.0], turn: [0, a, 0] });
  }
  // The canary on its perch.
  const bird = new Batch();
  bird.add(new THREE.CylinderGeometry(0.03, 0.03, r * 1.9, 5).rotateZ(Math.PI / 2), { at: [0, 1.0, 0] }, '#8a6a45');
  bird.add(new THREE.SphereGeometry(0.19, 12, 9), { at: [0.12, 1.22, 0], scale: [1.15, 1, 0.95], turn: [0, 0, 0.5] }, '#f6c62f');
  bird.add(new THREE.SphereGeometry(0.125, 10, 8), { at: [0.27, 1.45, 0] }, '#f9d14d');
  bird.add(new THREE.ConeGeometry(0.045, 0.12, 6).rotateZ(-Math.PI / 2), { at: [0.42, 1.45, 0] }, '#e98a2c');
  bird.add(new THREE.ConeGeometry(0.09, 0.4, 5).rotateZ(Math.PI / 2 + 0.7), { at: [-0.2, 1.08, 0] }, '#e0a81f');
  bird.add(new THREE.SphereGeometry(0.02, 5, 4), { at: [0.34, 1.48, 0.095] }, '#1a1a1a');
  const paint = { roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 };
  g.add(wire.mesh(glazed('#fbfbf8', paint)), blue.mesh(glazed('#1f62b8', paint)), bird.mesh(surface('#ffffff', { roughness: 0.8 })));
  return g;
}

/** A ginger-and-white cat asleep in a curl, about two units across, lying on y = 0. */
export function sleepingCat(): THREE.Mesh {
  const b = new Batch();
  const ginger = '#d98a3e';
  const white = '#fdf6ea';
  const ball = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, turn = 0) =>
    b.add(new THREE.SphereGeometry(1, 18, 13), { at: [x, y, z], scale: [sx, sy, sz], turn: [0, turn, 0] }, color);
  ball(0.05, 0.4, -0.05, 0.92, 0.42, 0.74, ginger);
  ball(0.52, 0.43, -0.1, 0.5, 0.42, 0.52, ginger);
  ball(-0.35, 0.3, 0.34, 0.5, 0.29, 0.38, white, 0.4);
  ball(-0.62, 0.42, 0.28, 0.36, 0.31, 0.34, ginger, 0.5);
  ball(-0.72, 0.31, 0.5, 0.19, 0.14, 0.15, white);
  for (const [x, z, t] of [[-0.86, 0.06, 0.5], [-0.42, 0.2, -0.3]] as const) {
    b.add(new THREE.ConeGeometry(0.12, 0.24, 6), { at: [x, 0.74, z], turn: [0.15, 0, t] }, ginger);
    b.add(new THREE.ConeGeometry(0.07, 0.16, 6), { at: [x, 0.735, z + 0.045], turn: [0.15, 0, t] }, '#f0b9a0');
  }
  b.add(new THREE.SphereGeometry(0.035, 6, 5), { at: [-0.78, 0.35, 0.64] }, '#d9776e');
  b.add(bent([[0.9, 0.24, -0.25], [1.05, 0.2, 0.25], [0.6, 0.17, 0.68], [0.0, 0.16, 0.8], [-0.4, 0.16, 0.76]], 0.14, 18, 8), {}, ginger);
  ball(-0.42, 0.16, 0.76, 0.17, 0.14, 0.14, white);
  // Stripes over the back.
  for (const [x, w] of [[-0.05, 0.34], [0.28, 0.4], [0.62, 0.36]] as const) {
    b.add(new THREE.TorusGeometry(w, 0.05, 5, 12, Math.PI * 0.8), { at: [x, 0.42, -0.06], turn: [0, Math.PI / 2, Math.PI * 0.1], scale: [1.5, 1.08, 1] }, '#b9682a');
  }
  return b.mesh(surface('#ffffff', { roughness: 0.95, fuzz: 0.7, rim: 0.12 }));
}
