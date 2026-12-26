/**
 * The setting: a café terrace in Sidi Bou Said late in the afternoon. The whitewashed café stands at
 * the back left; to the right the terrace opens over its railing onto the village and the gulf.
 */
import * as THREE from 'three';
import { Batch, bent, turned } from './batch';
import { DOOR_BLUE, WALL_HEIGHT, buildFacade, plasterMaterial } from './facade';
import { birdcage, bistroTable, buildChair, sleepingCat } from './furniture';
import { fringeTexture, kilimTexture } from './kilim';
import { HAZE } from './look';
import { canvasTexture, cloth, contactShade, drawing, glazed, heightOf, noiseField, normalMap, sequence, surface, weaveNormal } from './materials';
import { BOUGAINVILLEA, LEMON, type Clump, foliage, fruit, pot, swayPlants, trunk } from './planting';
import { facets } from './sculpt';
import { Sky } from './sky';
import { buildVillage } from './village';

export const FLOOR_Y = -5.6;

/**
 * The terrace's edge: open to the sea on the right… (The parapet runs round it between two angles, measured from the
 * front towards the right. In front, where the players look from, there is no edge to be seen.)
 */
const SEA_SIDE = { x: 0, r: 16.6, from: 0.62, to: Math.PI + 0.25 };
/** …and wider on the left, where it runs along the café. */
const HILL_SIDE = { x: -2, r: 20, from: -Math.PI * 0.66, to: -0.35 };

const CAFE = { x: -7.2, z: -11.6, turn: 0.41 };

/** Half the kilim's side. */
const RUG_HALF = 8.75;

/** Hand-made terracotta with a small glazed tile where every four meet. */
function floorMaterial(tilesAcross: number): THREE.MeshStandardMaterial {
  const S = 1024;
  const n = 6;
  const s = S / n;
  const [c, ctx] = drawing(S, S);
  const [hc, h] = drawing(S, S);
  const [rc, r] = drawing(S, S);
  const rnd = sequence(7);
  ctx.fillStyle = '#c9b193';
  ctx.fillRect(0, 0, S, S);
  h.fillStyle = '#000';
  h.fillRect(0, 0, S, S);
  r.fillStyle = 'rgb(0,235,0)';
  r.fillRect(0, 0, S, S);
  const cut = s * 0.19;
  const gap = 4;
  const octagon = (k: CanvasRenderingContext2D, x: number, y: number, g: number) => {
    const a = x + g;
    const b = y + g;
    const e = x + s - g;
    const f = y + s - g;
    const q = cut - g * 0.4;
    k.beginPath();
    k.moveTo(a + q, b);
    k.lineTo(e - q, b);
    k.lineTo(e, b + q);
    k.lineTo(e, f - q);
    k.lineTo(e - q, f);
    k.lineTo(a + q, f);
    k.lineTo(a, f - q);
    k.lineTo(a, b + q);
    k.closePath();
  };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i * s;
      const y = j * s;
      const hue = 14 + rnd() * 8;
      const sat = 44 + rnd() * 12;
      const lum = 43 + rnd() * 10;
      ctx.save();
      octagon(ctx, x, y, gap);
      ctx.clip();
      const g = ctx.createRadialGradient(x + s * (0.3 + rnd() * 0.4), y + s * (0.3 + rnd() * 0.4), s * 0.1, x + s / 2, y + s / 2, s * 0.75);
      g.addColorStop(0, `hsl(${hue + 2} ${sat}% ${lum + 5}%)`);
      g.addColorStop(1, `hsl(${hue} ${sat + 4}% ${lum - 5}%)`);
      ctx.fillStyle = g;
      ctx.fillRect(x, y, s, s);
      // Flecks and firing marks.
      for (let k = 0; k < 60; k++) {
        ctx.fillStyle = `rgba(${rnd() < 0.5 ? '70,26,12' : '255,214,176'},${(rnd() * 0.16).toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(x + rnd() * s, y + rnd() * s, 1 + rnd() * 7, 1 + rnd() * 4, rnd() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      for (let k = 0; k < 5; k++) {
        const v = 70 + k * 40;
        h.fillStyle = `rgb(${v},${v},${v})`;
        octagon(h, x, y, gap + k * 1.7);
        h.fill();
      }
      const gloss = 118 + rnd() * 44;
      r.fillStyle = `rgb(0,${gloss},0)`;
      octagon(r, x, y, gap + 2);
      r.fill();
    }
  }
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const light = (i + j) % 2 === 0;
      for (const k of [ctx, h, r]) {
        k.save();
        k.translate(i * s, j * s);
        k.rotate(Math.PI / 4);
      }
      const q = cut * 0.6;
      ctx.fillStyle = light ? '#f0e9da' : '#23559f';
      ctx.fillRect(-q, -q, q * 2, q * 2);
      ctx.fillStyle = light ? '#2a62ae' : '#f0e9da';
      for (let p = 0; p < 4; p++) {
        ctx.rotate(Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(0, -q * 0.44, q * 0.2, q * 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#d9a23c';
      ctx.beginPath();
      ctx.arc(0, 0, q * 0.17, 0, Math.PI * 2);
      ctx.fill();
      h.fillStyle = '#d0d0d0';
      h.fillRect(-q, -q, q * 2, q * 2);
      r.fillStyle = 'rgb(0,58,0)';
      r.fillRect(-q, -q, q * 2, q * 2);
      for (const k of [ctx, h, r]) k.restore();
    }
  }
  const repeat: [number, number] = [tilesAcross / n, tilesAcross / n];
  // Handmade: no two tiles lie quite level.
  const px = hc.width;
  const wobble = noiseField(px / 4, 24, 3, 6);
  const height = heightOf(hc);
  for (let y = 0, i = 0; y < px; y++) for (let x = 0; x < px; x++) height[i++]! += wobble[(y >> 2) * (px / 4) + (x >> 2)]! * 0.9;
  return surface('#ffffff', {
    map: canvasTexture(c, { repeat, anisotropy: 16 }),
    normalMap: normalMap(height, [px, px], (1.6 * px) / S, repeat),
    roughnessMap: canvasTexture(rc, { repeat, data: true }),
    roughness: 1,
  });
}

/** Wrought iron as Sidi Bou Said paints it: one panel, `w` wide, to repeat along the parapet. */
function railingPanel(w: number, h: number): THREE.BufferGeometry {
  const b = new Batch();
  const bar = (x: number, r = 0.05) => b.add(new THREE.CylinderGeometry(r, r, h, 6), { at: [x, h / 2, 0] });
  bar(-w / 2, 0.085);
  b.add(turned([[0.0, 0], [0.12, 0.02], [0.15, 0.12], [0.09, 0.22], [0, 0.25]], 10), { at: [-w / 2, h + 0.04, 0] });
  bar(-w / 6);
  bar(w / 6);
  for (const y of [0.16, h * 0.7]) b.add(new THREE.BoxGeometry(w, 0.075, 0.1), { at: [0, y, 0] });
  // Rings along the top band, and a pair of scrolls in every bay.
  for (const x of [-w / 3, 0, w / 3]) {
    b.add(new THREE.TorusGeometry(h * 0.115, 0.035, facets(5), facets(14)), { at: [x, h * 0.85, 0] });
    for (const m of [-1, 1]) {
      const c = h * 0.43;
      b.add(bent([[x + m * 0.02, c - 0.34, 0], [x + m * 0.2, c - 0.26, 0], [x + m * 0.2, c + 0.0, 0], [x + m * 0.03, c, 0], [x + m * 0.2, c + 0.04, 0], [x + m * 0.2, c + 0.28, 0], [x + m * 0.02, c + 0.34, 0]], 0.03, facets(16), 4));
    }
  }
  return b.geometry();
}

export class Environment {
  readonly group = new THREE.Group();
  private readonly sky = new Sky();
  private readonly cat: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(HAZE);
    scene.fog = new THREE.Fog(HAZE, 44, 230);
    this.group.add(this.sky.group, buildVillage());

    const terrace = new THREE.Group();
    terrace.position.y = FLOOR_Y;
    this.group.add(terrace);
    terrace.add(this.floor(), ...this.rug(), ...this.parapet());

    const cafe = buildFacade();
    cafe.position.set(CAFE.x, 0, CAFE.z);
    cafe.rotation.y = CAFE.turn;
    terrace.add(cafe);

    // ── Pots.
    const place = (o: THREE.Object3D, x: number, z: number, s = 1, turn = 0) => {
      o.position.set(x, 0, z);
      o.scale.setScalar(s);
      o.rotation.y = turn;
      terrace.add(o);
      return o;
    };
    const lemon = pot('nabeul');
    const crown: Clump[] = [
      { at: [0.1, 6.5, 0], r: [2.0, 1.6, 1.9] },
      { at: [-0.9, 5.6, 0.5], r: [1.3, 1.1, 1.3] },
      { at: [1.0, 5.5, -0.3], r: [1.3, 1.1, 1.3] },
      { at: [0.2, 7.7, 0.1], r: [1.2, 1.0, 1.2] },
    ];
    lemon.add(trunk(2.4, 1.5, 5), foliage({ ...LEMON, clumps: crown, seed: 23 }), fruit(crown, 22, 9));
    place(lemon, 12.3, -7.6, 1.02);

    const bush = (seed: number, kind: 'clay' | 'nabeul', s: number) => {
      const p = pot(kind);
      const clumps: Clump[] = [
        { at: [0, 3.7, 0], r: [1.9, 1.45, 1.9] },
        { at: [-1.0, 3.0, 0.7], r: [1.15, 0.95, 1.1] },
        { at: [1.1, 3.1, 0.3], r: [1.1, 1.0, 1.1] },
        { at: [0.3, 4.8, -0.2], r: [1.2, 1.0, 1.2] },
      ];
      p.add(foliage({ ...BOUGAINVILLEA, clumps, seed }));
      p.scale.setScalar(s);
      return p;
    };
    place(bush(3, 'clay', 1), -14.6, -3.6, 1.05);
    place(bush(61, 'clay', 1), 14.3, 3.4, 0.92, 1);

    // A row of small pots by the café's door.
    const door = (x: number, z: number): [number, number] => {
      const v = new THREE.Vector3(x, 0, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), CAFE.turn);
      return [CAFE.x + v.x, CAFE.z + v.z];
    };
    const herbs = (seed: number, flowers: string[]) => {
      const p = pot(seed % 2 ? 'clay' : 'nabeul');
      p.add(
        foliage({
          core: '#7f9468',
          seed,
          clumps: [{ at: [0, 3.0, 0], r: [1.7, 1.25, 1.7] }],
          leaf: { colors: ['#5c8a3c', '#73a24a', '#47722f'], length: 0.62, width: 0.42, dense: 8 },
          flower: { colors: flowers, size: 0.36, dense: 7 },
        }),
      );
      return p;
    };
    place(herbs(11, ['#d8342f', '#ee5a44']), ...door(-5.3, 1.5), 0.62);
    place(herbs(14, ['#ffffff', '#fff3d6']), ...door(-6.9, 1.9), 0.5, 1.2);

    // ── A second table by the railing, a birdcage on it and the cat on one of its chairs.
    const corner = new THREE.Group();
    corner.add(bistroTable());
    const cage = birdcage();
    cage.position.set(0.15, 4.26, -0.25);
    corner.add(cage);
    const seat = (angle: number) => {
      const c = buildChair();
      c.scale.setScalar(0.88);
      c.position.set(Math.sin(angle) * 3.1, 5.95, Math.cos(angle) * 3.1);
      c.rotation.y = angle + 0.15;
      corner.add(c);
      return c;
    };
    seat(2.0);
    const nap = seat(-1.75);
    this.cat = sleepingCat();
    this.cat.position.set(0, -2.86, -0.25);
    this.cat.rotation.y = 2.4;
    this.cat.scale.setScalar(1.12);
    nap.add(this.cat);
    place(corner, 8.6, -11.0, 1, 0.55);

    terrace.add(this.lights());
    scene.add(this.group);

    // Once put, all this stays where it is, but for the boats and the cat: no need to work it out in every frame.
    const alive = new Set<THREE.Object3D>([this.cat, ...this.sky.fleet]);
    this.group.traverse((o) => {
      o.updateMatrix();
      o.matrixAutoUpdate = alive.has(o);
    });
  }

  private floor(): THREE.Mesh {
    const s = new THREE.Shape();
    // Seen from above with z up the page: the sea side on the right, the café's side on the left.
    s.absarc(SEA_SIDE.x, 0, SEA_SIDE.r, SEA_SIDE.from - Math.PI / 2, Math.PI * 0.62, false);
    s.absarc(HILL_SIDE.x, 0, HILL_SIDE.r, Math.PI * 0.62, HILL_SIDE.to + Math.PI * 1.5, false);
    s.lineTo(-11, -30);
    s.lineTo(12, -30);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s, 48);
    const span = 40;
    const p = geo.attributes.position!;
    const uv = geo.attributes.uv!;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / span + 0.5, p.getY(i) / span + 0.5);
    geo.rotateX(-Math.PI / 2);
    const floor = new THREE.Mesh(geo, floorMaterial(span / 1.75));
    floor.receiveShadow = true;
    return floor;
  }

  private rug(): THREE.Object3D[] {
    const side = RUG_HALF * 2;
    const rug = new THREE.Mesh(
      new THREE.PlaneGeometry(side, side).rotateX(-Math.PI / 2),
      cloth('#ffffff', { map: kilimTexture(), normalMap: weaveNormal([30, 60], 1.2), roughness: 0.96, fuzz: 0.35, rim: 0 }),
    );
    rug.position.y = 0.035;
    rug.receiveShadow = true;
    const tex = fringeTexture();
    tex.repeat.set(8, 1);
    const threads = surface('#ffffff', { map: tex, transparent: true, depthWrite: false, roughness: 0.95 });
    const strip = new THREE.PlaneGeometry(side, 0.85).rotateX(-Math.PI / 2);
    const ends = [0, Math.PI].map((turn) => {
      const m = new THREE.Mesh(strip, threads);
      m.position.set(0, 0.025, Math.cos(turn) * (RUG_HALF + 0.4));
      m.rotation.y = turn;
      m.receiveShadow = true;
      return m;
    });
    // The table's own shade, in the middle of it.
    const shade = contactShade(16, 16, 0.5);
    shade.position.y = 0.05;
    return [rug, ...ends, shade];
  }

  private parapet(): THREE.Object3D[] {
    const profile = [
      [0.42, -6],
      [0.42, 0.86],
      [0.56, 0.92],
      [0.62, 1.0],
      [0.62, 1.12],
      [0.54, 1.2],
      [-0.54, 1.2],
      [-0.62, 1.12],
      [-0.62, 1.0],
      [-0.56, 0.92],
      [-0.42, 0.86],
      [-0.42, -0.1],
    ] as const;
    const wall = new Batch();
    // (A lathe measures its angle from +z towards +x.)
    const sides = [SEA_SIDE, HILL_SIDE];
    for (const { x, r, from, to } of sides) {
      wall.add(turned(profile.map(([d, y]) => [r + d, y] as const), Math.ceil((to - from) * 26), from, to - from), { at: [x, 0, 0] });
    }
    const white = wall.mesh(plasterMaterial(), { tile: 9 });

    const h = 1.72;
    const w = 2.3;
    const spots: THREE.Matrix4[] = [];
    for (const { x, r, from, to } of sides) {
      const n = Math.round(((to - from) * r) / w);
      for (let i = 0; i < n; i++) {
        const a = from + ((i + 0.5) / n) * (to - from);
        const m = new THREE.Matrix4().makeRotationY(a);
        m.setPosition(x + Math.sin(a) * r, 1.2, Math.cos(a) * r);
        spots.push(m);
      }
    }
    // (A pot of paint each: instances take another shader, and one material would switch back and forth in every frame.)
    const paint = () => glazed(DOOR_BLUE, { roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, vertexColors: true });
    const rails = new THREE.InstancedMesh(railingPanel(w, h), paint(), spots.length);
    spots.forEach((m, i) => rails.setMatrixAt(i, m));
    rails.computeBoundingSphere();
    rails.receiveShadow = true;
    const hand = new Batch();
    for (const { x, r, from, to } of sides) {
      // (A torus is drawn from +x towards +y, which ends up running the other way round.)
      hand.add(new THREE.TorusGeometry(r, 0.1, 8, Math.ceil((to - from) * 30), to - from).rotateX(Math.PI / 2).rotateY(to - Math.PI / 2), { at: [x, 1.2 + h, 0], scale: [1, 0.8, 1] });
    }
    return [white, rails, hand.mesh(paint(), { cast: false })];
  }

  /** Strings of bulbs from the café's roof to a mast by the railing. */
  private lights(): THREE.Group {
    const g = new THREE.Group();
    const mast = new THREE.Vector3(14.6, 14.2, -9.4);
    const pole = new Batch();
    pole.add(turned([[0.3, 0], [0.3, 0.5], [0.17, 0.7], [0.13, 14], [0.2, 14.1], [0.24, 14.3], [0.1, 14.5], [0, 14.55]], 12), { at: [mast.x, 0, mast.z] });
    g.add(pole.mesh(glazed('#fbfaf6', { roughness: 0.5, clearcoat: 0.4 })));
    const ends: [THREE.Vector3, number][] = [
      [new THREE.Vector3(-2.75, WALL_HEIGHT - 2.4, -13.1), 2.6],
      [new THREE.Vector3(-20.6, WALL_HEIGHT + 0.2, -5.2), 3.9],
    ];
    const wire = new Batch();
    const bulbs: THREE.Vector3[] = [];
    for (const [from, sag] of ends) {
      const at = (t: number) => from.clone().lerp(mast, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0));
      wire.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => at(i / 16))), 40, 0.028, 4));
      const n = Math.round(from.distanceTo(mast) / 1.75);
      for (let i = 1; i < n; i++) bulbs.push(at(i / n));
    }
    for (const p of bulbs) wire.add(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 6), { at: [p.x, p.y - 0.1, p.z] });
    g.add(wire.mesh(surface('#232a38', { roughness: 0.7 }), { cast: false }));
    const glow = new THREE.InstancedMesh(
      turned([[0, -0.42], [0.1, -0.4], [0.17, -0.28], [0.16, -0.16], [0.08, -0.02], [0.06, 0]], 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.4, 1.2, 0.42) }),
      bulbs.length,
    );
    bulbs.forEach((p, i) => glow.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y - 0.18, p.z)));
    glow.computeBoundingSphere();
    g.add(glow);
    return g;
  }

  update(time: number) {
    this.sky.update(time);
    swayPlants(time);
    // The cat breathes.
    const breath = 1 + Math.sin(time * 1.5) * 0.02;
    this.cat.scale.set(1.12, 1.12 * breath, 1.12);
  }
}
