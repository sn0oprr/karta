/** Everything that grows on the terrace: masses of small leaves and petals, drawn as instances. */
import * as THREE from 'three';
import { Batch, bent, orb, turned } from './batch';
import { canvasTexture, contactShade, glazed, makeCanvas, sequence, surface } from './materials';
import { detail } from './quality';

/** A rounded mass of leaves. */
export interface Clump {
  at: [x: number, y: number, z: number];
  r: [x: number, y: number, z: number];
}

export interface Foliage {
  clumps: Clump[];
  seed: number;
  /** Colour of the shade inside. */
  core: string;
  /** `dense`: how many per square unit of outline. */
  leaf: { colors: string[]; length: number; width: number; dense: number };
  flower?: { colors: string[]; size: number; dense: number };
  /** It climbs a wall standing at z = 0: nothing grows behind that. */
  wall?: boolean;
}

/** Shared by every plant: they all sway in the same breeze. */
const breeze = { value: 0 };

export function swayPlants(time: number) {
  breeze.value = time;
}

/** A pointed leaf folded along its middle, growing up from the origin. */
function leafGeometry(length: number, width: number, fold: number, curl: number): THREE.BufferGeometry {
  const w = width / 2;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0, -w, length * 0.42, fold, 0, length * 0.46, 0, w, length * 0.42, fold, 0, length, curl], 3),
  );
  geo.setIndex([0, 2, 1, 0, 3, 2, 1, 2, 4, 2, 3, 4]);
  geo.computeVertexNormals();
  return geo;
}

/** Three papery bracts round a stem, as bougainvillea has them. */
function bractGeometry(size: number): THREE.BufferGeometry {
  const b = new Batch();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Matrix4().makeRotationY((i / 3) * Math.PI * 2).multiply(new THREE.Matrix4().makeRotationX(0.75));
    b.add(leafGeometry(size, size * 0.86, size * 0.16, size * 0.12), m);
  }
  return b.geometry();
}

let underleaf: THREE.MeshStandardMaterial | null = null;

/** The shade inside a bush: layers of leaves, painted. */
function coreMaterial(): THREE.MeshStandardMaterial {
  if (underleaf) return underleaf;
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const rnd = sequence(40);
  ctx.fillStyle = '#3c5230';
  ctx.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const a = rnd() * Math.PI * 2;
    const l = 13 + rnd() * 11;
    const g = 0.25 + (i / 420) * 0.75;
    ctx.fillStyle = `rgb(${Math.round(96 * g + rnd() * 26)},${Math.round(150 * g + rnd() * 26)},${Math.round(62 * g)})`;
    // (Drawn across the edges too, so the texture repeats without seams.)
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      ctx.save();
      ctx.translate(x + dx, y + dy);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -l);
      ctx.quadraticCurveTo(l * 0.62, -l * 0.1, 0, l);
      ctx.quadraticCurveTo(-l * 0.62, -l * 0.1, 0, -l);
      ctx.fill();
      ctx.restore();
    }
  }
  return (underleaf = surface('#ffffff', { map: canvasTexture(c, { repeat: [1, 1] }), roughness: 1, vertexColors: true }));
}

function leafMaterial(seep: string, roughness: number): THREE.MeshStandardMaterial {
  const mat = surface('#ffffff', { side: THREE.DoubleSide, roughness, seep });
  const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uBreeze = breeze;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBreeze;').replace(
      '#include <begin_vertex>',
      /* glsl */ `
	#include <begin_vertex>
	vec3 root = instanceMatrix[ 3 ].xyz;
	transformed.xz += vec2( sin( uBreeze * 1.3 + root.x * 1.6 + root.y ), cos( uBreeze * 1.1 + root.z * 1.4 + root.y * 0.8 ) ) * 0.045;`,
    );
  };
  mat.customProgramCacheKey = () => 'karta-leaf';
  return mat;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Draws a plant's leaves and flowers over its clumps. */
export function foliage(f: Foliage): THREE.Group {
  const rnd = sequence(f.seed);
  const g = new THREE.Group();
  const core = new Batch();
  const areas = f.clumps.map(({ r: [a, b, c] }) => 4 * Math.PI * Math.pow((Math.pow(a * b, 1.6) + Math.pow(a * c, 1.6) + Math.pow(b * c, 1.6)) / 3, 1 / 1.6));

  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, colors: string[], dense: number, out: number, flowers: boolean) => {
    const palette = colors.map((c) => new THREE.Color(c));
    const counts = areas.map((area) => Math.round(area * dense * detail.leaves));
    const most = counts.reduce((sum, n) => sum + n, 0);
    const places = new Float32Array(most * 16);
    const tints = new Float32Array(most * 3);
    let grown = 0;
    const m = new THREE.Matrix4();
    const scale = new THREE.Vector3();
    const u = new THREE.Vector3();
    const n = new THREE.Vector3();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const spin = new THREE.Quaternion();
    f.clumps.forEach((clump, k) => {
      for (let i = 0; i < counts[k]!; i++) {
        u.set(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1);
        if (u.lengthSq() > 1 || u.lengthSq() < 0.01) {
          i--;
          continue;
        }
        u.normalize();
        if (u.y < -0.55 && rnd() < 0.7) continue;
        const depth = 0.86 + rnd() * 0.2;
        p.set(u.x * clump.r[0], u.y * clump.r[1], u.z * clump.r[2]).multiplyScalar(depth * out);
        p.x += clump.at[0];
        p.y += clump.at[1];
        p.z += clump.at[2];
        if (f.wall && p.z < 0.05) continue;
        // Inside a neighbouring clump: hidden.
        if (f.clumps.some((o, j) => j !== k && ((p.x - o.at[0]) / o.r[0]) ** 2 + ((p.y - o.at[1]) / o.r[1]) ** 2 + ((p.z - o.at[2]) / o.r[2]) ** 2 < 0.72)) continue;
        if (flowers) {
          // Blossom comes in drifts, thickest where the sun falls.
          const drift = Math.sin(p.x * 1.7 + f.seed) + Math.sin(p.y * 2.1 + p.z * 1.3 + f.seed * 2) + Math.sin((p.x - p.y) * 0.9 + 1);
          if (drift < -0.75 + rnd() * 0.9 - u.y * 0.5) continue;
        }
        n.set(u.x / clump.r[0], u.y / clump.r[1], u.z / clump.r[2]).normalize();
        n.x += (rnd() - 0.5) * 1.1;
        n.y += (rnd() - 0.5) * 1.1 - (flowers ? 0 : 0.35);
        n.z += (rnd() - 0.5) * 1.1;
        q.setFromUnitVectors(UP, n.normalize()).multiply(spin.setFromAxisAngle(UP, rnd() * Math.PI * 2));
        const size = (0.72 + rnd() * 0.55) / Math.sqrt(detail.leaves);
        // Darker deep inside and underneath.
        const light = THREE.MathUtils.clamp(0.62 + (depth - 0.86) * 1.5 + u.y * 0.22, 0.42, 1);
        const c = palette[Math.floor(rnd() * palette.length)]!;
        m.compose(p, q, scale.setScalar(size)).toArray(places, grown * 16);
        tints.set([c.r * light, c.g * light, c.b * light], grown * 3);
        grown++;
      }
    });
    const mesh = new THREE.InstancedMesh(geo, mat, 0);
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(places.slice(0, grown * 16), 16);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(tints.slice(0, grown * 3), 3);
    mesh.count = grown;
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    g.add(mesh);
  };

  for (const { at, r } of f.clumps) {
    core.add(orb(2), { at, scale: [r[0] * 0.86, r[1] * 0.86, r[2] * 0.86] }, f.core);
  }
  g.add(core.mesh(coreMaterial(), { tile: 2.4 }));
  scatter(leafGeometry(f.leaf.length, f.leaf.width, f.leaf.width * 0.22, f.leaf.length * 0.1), leafMaterial('#5f7a14', 0.62), f.leaf.colors, f.leaf.dense, 1, false);
  if (f.flower) scatter(bractGeometry(f.flower.size), leafMaterial('#c81f64', 0.72), f.flower.colors, f.flower.dense, 1.05, true);
  return g;
}

export const BOUGAINVILLEA = {
  core: '#7f9468',
  leaf: { colors: ['#4f7d33', '#6a983d', '#3f6b2c', '#7ea44a'], length: 0.6, width: 0.38, dense: 9 },
  flower: { colors: ['#e0277f', '#f04f9b', '#c9166b', '#ff77b0', '#d61e78'], size: 0.42, dense: 12 },
} satisfies Partial<Foliage>;

export const LEMON = {
  core: '#6f8f58',
  leaf: { colors: ['#4c8033', '#5f963b', '#3b6b2a', '#76a746'], length: 0.66, width: 0.34, dense: 11 },
} satisfies Partial<Foliage>;

const TERRACOTTA = '#c4683f';

const POT_PROFILE = [
  [0, 0],
  [0.98, 0],
  [1.06, 0.06],
  [1.44, 1.72],
  [1.5, 1.86],
  [1.7, 1.92],
  [1.76, 2.0],
  [1.76, 2.28],
  [1.7, 2.36],
  [1.52, 2.36],
  [1.46, 2.28],
  [1.42, 2.02],
] as const;

/** The blue-and-yellow painted glaze of Nabeul's potters, once round the pot. */
function nabeulTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  ctx.fillStyle = '#f7f3e8';
  ctx.fillRect(0, 0, 1024, 256);
  const band = (y: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, y, 1024, h);
  };
  band(0, 26, '#1f4f9e');
  band(30, 5, '#e0a63a');
  band(196, 5, '#e0a63a');
  band(206, 50, '#1f4f9e');
  const n = 8;
  const step = 1024 / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * step;
    ctx.save();
    ctx.translate(x, 116);
    // Eight-petalled flowers with leaves between them.
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 4);
      ctx.fillStyle = k % 2 ? '#2f75c4' : '#1f4f9e';
      ctx.beginPath();
      ctx.ellipse(0, -30, 10, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e0a63a';
    ctx.beginPath();
    ctx.arc(0, 0, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(step / 2, 0);
    ctx.strokeStyle = '#2f8a62';
    ctx.lineWidth = 5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, 62);
      ctx.quadraticCurveTo(s * 34, 10, 0, -62);
      ctx.stroke();
    }
    ctx.fillStyle = '#2f8a62';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

let nabeul: THREE.MeshPhysicalMaterial | null = null;
const clay = () => surface(TERRACOTTA, { roughness: 0.82 });

/** A flowerpot standing on y = 0, 2.3 tall. */
export function pot(kind: 'clay' | 'nabeul'): THREE.Group {
  const g = new THREE.Group();
  let mat: THREE.Material;
  if (kind === 'nabeul') mat = nabeul ??= glazed('#ffffff', { map: nabeulTexture() });
  else mat = clay();
  const body = new THREE.Mesh(turned(POT_PROFILE, 32), mat);
  body.castShadow = body.receiveShadow = true;
  const soil = new THREE.Mesh(new THREE.CircleGeometry(1.45, 20).rotateX(-Math.PI / 2), surface('#4a3021', { roughness: 1 }));
  soil.position.y = 2.06;
  soil.receiveShadow = true;
  const shade = contactShade(4.6, 4.6, 0.62);
  shade.position.y = 0.03;
  g.add(body, soil, shade);
  return g;
}

/** A small tree in a pot: a trunk that forks into the clumps. */
export function trunk(height: number, spread: number, seed: number): THREE.Mesh {
  const rnd = sequence(seed);
  const b = new Batch();
  const lean = (rnd() - 0.5) * 0.5;
  b.add(bent([[0, 2, 0], [lean * 0.4, 2 + height * 0.4, 0.06], [lean, 2 + height, 0]], 0.17, 10, 7));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rnd();
    const r = spread * (0.5 + rnd() * 0.3);
    b.add(
      bent([[lean * 0.7, 2 + height * 0.7, 0], [lean + Math.cos(a) * r * 0.5, 2 + height * 1.05, Math.sin(a) * r * 0.5], [lean + Math.cos(a) * r, 2 + height * 1.4, Math.sin(a) * r]], 0.09, 8, 6),
    );
  }
  return b.mesh(surface('#6d5138', { roughness: 0.95 }));
}

/** Lemons hanging among the leaves. */
export function fruit(clumps: Clump[], count: number, seed: number): THREE.InstancedMesh {
  const rnd = sequence(seed);
  const geo = turned([[0, -0.36], [0.05, -0.33], [0.17, -0.24], [0.26, -0.05], [0.25, 0.1], [0.14, 0.25], [0.04, 0.3], [0, 0.31]], 12);
  const m = new THREE.InstancedMesh(geo, surface('#f4c62c', { roughness: 0.48, seep: '#5a3a00' }), count);
  const mat = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const { at, r } = clumps[i % clumps.length]!;
    const a = rnd() * Math.PI * 2;
    const y = -0.65 + rnd() * 0.9;
    const s = Math.sqrt(1 - y * y);
    mat.makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 0.7, rnd() * 6, (rnd() - 0.5) * 0.7));
    mat.setPosition(at[0] + Math.cos(a) * s * r[0] * 1.02, at[1] + y * r[1] * 1.02, at[2] + Math.sin(a) * s * r[2] * 1.02);
    m.setMatrixAt(i, mat);
  }
  m.castShadow = m.receiveShadow = true;
  m.computeBoundingSphere();
  return m;
}
