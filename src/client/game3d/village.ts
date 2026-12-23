/** The village below the terrace: white houses with blue shutters stepping down to the sea. */
import * as THREE from 'three';
import { Batch } from './batch';
import { sequence, surface, tinted } from './materials';
import { SEA_Y } from './sky';

const BLUES = ['#2b6cbd', '#3a7fcf', '#2a5fa8'];
const STONE = '#e3c48f';
const ROOFS = ['#c9a985', '#b98a68', '#d3bfa2'];
/** Height of the hillside at the terrace's foot. */
const TOP = -6.9;
const INNER = 15;

/** Distance from the terrace to the beach, by bearing. */
const shore = (a: number) => 63 + 4 * Math.sin(a * 3 + 1) + 2.4 * Math.sin(a * 7.3) + 16 * Math.exp(-(((a + 0.42) / 0.36) ** 2));

/** Height of the hillside: it falls away slowly, then steeply; to the right the village climbs a headland. */
function ground(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const t = (r - INNER) / (shore(Math.atan2(z, x)) - INNER);
  if (t > 1) return SEA_Y + 0.35 - (t - 1) * 9;
  const fall = Math.pow(Math.max(0, t), 1.55);
  const slope = THREE.MathUtils.lerp(TOP, SEA_Y + 0.35, fall);
  const head = 11.5 * Math.exp(-(((x - 45) / 17) ** 2 + ((z + 24) / 15) ** 2));
  const lumps = (Math.sin(x * 0.31 + 1) * Math.cos(z * 0.27) + Math.sin(x * 0.13 - z * 0.19)) * 0.5;
  return slope + (head + lumps) * (1 - fall * fall);
}

function hillside(): THREE.Mesh {
  const rings = 26;
  const spokes = 90;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  const grass = new THREE.Color('#7f9152');
  const dry = new THREE.Color('#c2a873');
  const sand = new THREE.Color('#ecd9b0');
  for (let j = 0; j <= rings; j++) {
    for (let i = 0; i <= spokes; i++) {
      const a = -Math.PI * 1.25 + (i / spokes) * Math.PI * 1.5;
      const r = INNER + (shore(a) + 3 - INNER) * (j / rings);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      pos.push(x, ground(x, z), z);
      const patch = Math.sin(x * 0.7) * Math.cos(z * 0.6) * 0.5 + 0.5;
      c.copy(grass).lerp(dry, patch * 0.75).lerp(sand, THREE.MathUtils.smoothstep(j / rings, 0.86, 0.95));
      col.push(c.r, c.g, c.b);
      if (i < spokes && j < rings) {
        const k = j * (spokes + 1) + i;
        idx.push(k, k + spokes + 1, k + 1, k + 1, k + spokes + 1, k + spokes + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // (Seen from above only, whichever way the triangles were wound.)
  return new THREE.Mesh(geo, surface('#ffffff', { vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
}

const unit = () => new THREE.BoxGeometry(1, 1, 1);

/** Whether the point is in view of the terrace: the café hides what lies behind it. */
const inView = (a: number) => a > -Math.PI * 0.64 && a < Math.PI * 0.16;

export function buildVillage(): THREE.Group {
  const g = new THREE.Group();
  g.add(hillside());
  const rnd = sequence(71);
  const b = new Batch();
  const cube = unit();
  // House walls darken towards the street, which parts one house from the next.
  const walls = unit();
  {
    const p = walls.attributes.position!;
    const shade: number[] = [];
    for (let i = 0; i < p.count; i++) shade.push(...(p.getY(i) > 0 ? [1, 1, 1] : [0.62, 0.66, 0.76]));
    walls.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
  }
  const dome = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const vault = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2);
  const arch = new THREE.CircleGeometry(1, 10, 0, Math.PI);
  const pane = new THREE.PlaneGeometry(1, 1);

  const house = (x: number, z: number, w: number, h: number, d: number, turn: number) => {
    const y = ground(x, z) - 0.7;
    b.frame({ at: [x, y, z], turn: [0, turn, 0] });
    const tone = rnd();
    const white = tone < 0.6 ? '#fffdf8' : tone < 0.8 ? '#f7e3c4' : tone < 0.9 ? '#f3cfae' : '#eef2fa';
    const blue = BLUES[Math.floor(rnd() * BLUES.length)]!;
    b.add(walls, { at: [0, h / 2, 0], scale: [w, h, d] }, white);
    // The roof terrace sits a little below its low walls.
    b.add(cube, { at: [0, h - 0.02, 0], scale: [w - 0.34, 0.16, d - 0.34] }, ROOFS[Math.floor(rnd() * ROOFS.length)]);
    for (const m of [-1, 1]) {
      b.add(cube, { at: [m * (w / 2 - 0.08), h + 0.14, 0], scale: [0.18, 0.34, d + 0.04] }, white);
      b.add(cube, { at: [0, h + 0.14, m * (d / 2 - 0.08)], scale: [w + 0.04, 0.34, 0.18] }, white);
    }
    const kind = rnd();
    if (kind < 0.17) {
      const r = Math.min(w, d) * 0.33;
      b.add(cube, { at: [0, h + 0.2, 0], scale: [r * 2.1, 0.5, r * 2.1] }, white);
      b.add(dome, { at: [0, h + 0.42, 0], scale: r }, white);
    } else if (kind < 0.27) {
      b.add(vault, { at: [0, h + 0.1, 0], scale: [w * 0.92, d * 0.3, d * 0.36] }, white);
    } else if (kind < 0.55) {
      // A room on the roof.
      const s = 0.42 + rnd() * 0.2;
      const rx = (rnd() - 0.5) * w * 0.4;
      b.add(cube, { at: [rx, h + 0.75, -d * 0.16], scale: [w * s, 1.5, d * 0.55] }, white);
      b.add(cube, { at: [rx, h + 0.72, -d * 0.16 + d * 0.28], scale: [0.42, 0.9, 0.06] }, blue);
    }
    // Shuttered windows on the three sides one can see, and a door towards the café.
    for (const [side, len, off] of [[0, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]] as const) {
      const [sin, cos] = [Math.sin(side), Math.cos(side)];
      const flat = (geo: THREE.BufferGeometry, u: number, y: number, out: number, sw: number, sh: number, color: string) =>
        b.add(geo, { at: [u * cos + (off + out) * sin, y, (off + out) * cos - u * sin], turn: [0, side, 0], scale: [sw, sh, 1] }, color);
      const n = Math.max(1, Math.round(len / 1.15));
      const floors = h > 2.7 ? 2 : 1;
      for (let f = 0; f < floors; f++) {
        for (let i = 0; i < n; i++) {
          const u = ((i + 0.5) / n - 0.5) * (len - 0.4);
          const wy = h - 0.95 - f * 1.35;
          if (side === 0 && f === floors - 1 && i === Math.floor(n / 2)) {
            const foot = wy - 0.8;
            flat(pane, u, foot + 0.55, 0.02, 0.66, 1.1, STONE);
            flat(arch, u, foot + 1.1, 0.02, 0.33, 0.33, STONE);
            flat(pane, u, foot + 0.55, 0.04, 0.46, 1.1, blue);
            flat(arch, u, foot + 1.1, 0.04, 0.23, 0.23, blue);
          } else if (rnd() < 0.86) {
            flat(pane, u, wy, 0.02, 0.56, 0.7, '#1c3557');
            for (const m of [-1, 1]) flat(pane, u + m * 0.135, wy, 0.04, 0.24, 0.66, blue);
          }
        }
      }
    }
    b.frame(null);
  };

  const trees = new Batch();
  const cone = new THREE.ConeGeometry(1, 1, 7, 1).translate(0, 0.5, 0);
  const ball = new THREE.IcosahedronGeometry(1, 1);
  const post = new THREE.CylinderGeometry(0.7, 1, 1, 5, 1, true).translate(0, 0.5, 0);
  const frond = tinted(new THREE.PlaneGeometry(0.34, 1.5, 1, 3), '#ffffff');
  {
    const p = frond.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) + 0.75) / 1.5;
      p.setXYZ(i, p.getX(i) * (1 - t * 0.75), 0.42 * Math.sin(t * 2.3) - 0.35 * t * t, t * 1.5);
    }
    frond.computeVertexNormals();
  }
  const tree = (x: number, z: number) => {
    const y = ground(x, z) - 0.15;
    const k = rnd();
    const s = 0.8 + rnd() * 0.5;
    if (k < 0.4) {
      trees.add(cone, { at: [x, y, z], scale: [0.42 * s, 4.1 * s, 0.42 * s] }, rnd() < 0.5 ? '#2f4a2a' : '#3a5733');
    } else if (k < 0.55) {
      trees.add(post, { at: [x, y, z], scale: [0.11, 2.7 * s, 0.11] }, '#8a6f52');
      for (let i = 0; i < 9; i++) trees.add(frond, { at: [x, y + 2.65 * s, z], turn: [0, (i / 9) * Math.PI * 2, 0], scale: s }, i % 2 ? '#4f7a3a' : '#5f8a44');
    } else {
      const greens = ['#55713a', '#6b8545', '#48652f'];
      for (let i = 0; i < 3; i++) {
        trees.add(ball, { at: [x + (rnd() - 0.5) * 1.1 * s, y + (0.7 + rnd() * 0.6) * s, z + (rnd() - 0.5) * 1.1 * s], scale: [0.85 * s, 0.66 * s, 0.85 * s], turn: [0, rnd() * 6, 0] }, greens[i % 3]);
      }
    }
  };
  /** A blaze of bougainvillea over a garden wall. */
  const blossom = (x: number, z: number) => {
    const y = ground(x, z);
    for (let i = 0; i < 4; i++) trees.add(ball, { at: [x + (rnd() - 0.5) * 1.5, y + 0.8 + rnd() * 0.7, z + (rnd() - 0.5) * 0.8], scale: [0.55, 0.4, 0.5] }, i % 3 ? '#d42b7c' : '#5c7a3a');
  };

  for (let r = 25; r < 76; r += 4.3) {
    const n = Math.floor((Math.PI * 0.8 * r) / 4.7);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * 0.64 + ((i + 0.5 + (rnd() - 0.5) * 0.45) / n) * Math.PI * 0.8;
      if (!inView(a) || r > shore(a) - 4) continue;
      const rr = r + (rnd() - 0.5) * 1.7;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      const pick = rnd();
      if (pick < 0.74) {
        // Turned towards the café, give or take a street.
        house(x, z, 2.5 + rnd() * 1.7, 1.9 + rnd() * 1.9, 2.4 + rnd() * 1.5, Math.round((-Math.PI / 2 - a) / 0.5) * 0.5 + (rnd() - 0.5) * 0.24);
        if (rnd() < 0.4) tree(x + 2.3, z + 1.5);
        if (rnd() < 0.24) blossom(x - 1.9, z + 1.9);
      } else {
        tree(x, z);
        tree(x + 1.7, z + 1.1);
        if (pick > 0.9) tree(x - 1.4, z + 1.4);
      }
    }
  }
  const houses = b.mesh(surface('#ffffff', { roughness: 0.92, side: THREE.DoubleSide }), { cast: false, receive: false });
  const green = trees.mesh(surface('#ffffff', { roughness: 0.95, side: THREE.DoubleSide }), { cast: false, receive: false });
  g.add(houses, green);
  return g;
}
