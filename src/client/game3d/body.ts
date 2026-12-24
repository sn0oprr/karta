/**
 * Bodies: a torso on which clothes can be laid, arms bent to hold a hand of cards, hands, and legs
 * under the table.
 *
 * Body space: the character faces −Z with +X to the right, shoulders at y 0.55, sitting at y −2.9.
 */
import * as THREE from 'three';
import { type Batch, tapered } from './batch';
import { CHAIR_FLOOR } from './furniture';
import { bell, facets, grid, mix, smoothstep } from './sculpt';

/** Height, half-width and half-depth of a body of normal build, from the hem to the neck. */
const OUTLINE = [
  [-2.42, 0.98, 0.8],
  [-2.3, 1.08, 0.88],
  [-1.9, 1.1, 0.91],
  [-1.4, 1.07, 0.89],
  [-0.9, 1.04, 0.86],
  [-0.4, 1.07, 0.86],
  [0.1, 1.13, 0.85],
  [0.4, 1.12, 0.78],
  [0.62, 1.02, 0.7],
  [0.8, 0.84, 0.6],
  [0.92, 0.67, 0.52],
  [1.02, 0.54, 0.46],
  [1.1, 0.47, 0.42],
] as const;
export const HEM = OUTLINE[0][0];
export const TOP = OUTLINE[OUTLINE.length - 1]![0];
/** Heights at equal distances along the surface, so that drawings are not stretched over the shoulders. */
const SAMPLES = 64;

export class Figure {
  private readonly heights: number[] = [];

  constructor(readonly build = 1) {
    const fine = 400;
    const along: number[] = [0];
    const y = (i: number) => mix(HEM, TOP, i / fine);
    for (let i = 1; i <= fine; i++) {
      const [x0, z0] = this.half(y(i - 1));
      const [x1, z1] = this.half(y(i));
      along.push(along[i - 1]! + Math.hypot(y(i) - y(i - 1), (x1 - x0 + z1 - z0) / 2));
    }
    const total = along[fine]!;
    for (let k = 0, i = 0; k <= SAMPLES; k++) {
      while (i < fine && along[i]! < (total * k) / SAMPLES) i++;
      this.heights.push(y(i));
    }
  }

  /** Half-width and half-depth at a height. */
  half(y: number): [x: number, z: number] {
    let i = 0;
    while (i < OUTLINE.length - 2 && OUTLINE[i + 1]![0] < y) i++;
    const [a, b] = [OUTLINE[i]!, OUTLINE[i + 1]!];
    const before = OUTLINE[Math.max(0, i - 1)]!;
    const after = OUTLINE[Math.min(OUTLINE.length - 1, i + 2)]!;
    const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
    const smooth = (k: 1 | 2) => {
      const h = b[0] - a[0];
      const m0 = ((b[k] - before[k]) / (b[0] - before[0] || 1)) * h;
      const m1 = ((after[k] - a[k]) / (after[0] - a[0] || 1)) * h;
      const [t2, t3] = [t * t, t * t * t];
      return (2 * t3 - 3 * t2 + 1) * a[k] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b[k] + (t3 - t2) * m1;
    };
    // A bigger build shows most at the belly.
    const belly = Math.max(0, this.build - 1) * 0.75 * bell(y + 1.25, 0.95);
    const neck = smoothstep(0.75, 1.05, y);
    return [smooth(1) * mix(this.build, 1, neck), smooth(2) * mix(0.85 + 0.15 * this.build, 1, neck) + belly];
  }

  /** The point `lift` above the torso at a height and an angle round it (0 is the chest, + the character's left). */
  at(a: number, y: number, lift = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const [x, z] = this.half(y);
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const r = Math.pow(Math.pow(Math.abs(s) / x, 2.35) + Math.pow(Math.abs(c) / z, 2.35), -1 / 2.35) + lift;
    return out.set(-s * r, y, -c * r);
  }

  /** Height at `v` (0…1 along the surface from the hem to the neck). */
  height(v: number): number {
    const k = Math.min(1, Math.max(0, v)) * SAMPLES;
    const i = Math.min(SAMPLES - 1, Math.floor(k));
    return mix(this.heights[i]!, this.heights[i + 1]!, k - i);
  }

  /** The other way round: `v` of a height. */
  along(y: number): number {
    let i = 0;
    while (i < SAMPLES - 1 && this.heights[i + 1]! < y) i++;
    const [a, b] = [this.heights[i]!, this.heights[i + 1]!];
    return Math.min(1, Math.max(0, (i + (y - a) / (b - a || 1)) / SAMPLES));
  }

  /** The torso, creased where a sitting body creases its clothes (`creases` 0: bare, or stretched tight). */
  torso(creases = 1, sculpt?: (a: number, y: number, tint: THREE.Color) => number): THREE.BufferGeometry {
    return grid(facets(60), facets(40), true, (u, v, p, tint) => {
      const a = (u - 0.75) * Math.PI * 2;
      const y = this.height(v);
      const side = Math.abs(Math.sin(a));
      const waist = Math.sin(y * 11 + 1.6 * Math.sin(2 * a + 0.8) + Math.sin(a * 3)) * smoothstep(-1, -1.75, y) * smoothstep(-2.4, -2.2, y);
      const pull = Math.sin(9 * (y * 0.7 + side * 1.5) + Math.sign(Math.sin(a)) * 0.7) * bell(side - 0.8, 0.3) * bell(y + 0.35, 0.65);
      const lift = creases * (0.022 * waist + 0.016 * pull);
      this.at(a, y, lift + (sculpt?.(a, y, tint) ?? 0), p);
      // Shade in the creases, under the arms and under the chin.
      tint.multiplyScalar((1 + creases * (0.09 * waist + 0.08 * pull)) * (1 - 0.3 * bell(side - 1, 0.22) * bell(y + 0.02, 0.5)) * mix(1, 0.66, smoothstep(0.68, 1.05, y)));
    });
  }

  /** A cord, a hem, a strap: a bar laid round the torso at the height `y(a)`. `gap` leaves the front open. */
  bar(y: (a: number) => number, radius: number | ((t: number) => number), o: { lift?: number; gap?: number; steps?: number; sides?: number; from?: number; to?: number } = {}): THREE.BufferGeometry {
    const gap = o.gap ?? 0;
    const from = o.from ?? gap / 2;
    const to = o.to ?? Math.PI * 2 - gap / 2;
    const steps = o.steps ?? 40;
    const points: [number, number, number][] = [];
    const n = Math.max(8, Math.round(steps / 2));
    for (let i = 0; i <= n; i++) {
      const a = mix(from, to, i / n);
      points.push(this.at(a, y(a), o.lift ?? 0).toArray());
    }
    return tapered(points, typeof radius === 'number' ? () => radius : radius, steps, o.sides ?? 7);
  }

  /** Cloth laid over part of the torso: angles `from`…`to`, heights `low(a)`…`high(a)`. */
  panel(from: number, to: number, low: (a: number) => number, high: (a: number) => number, lift: number | ((a: number, t: number, tint: THREE.Color) => number), cols = 24, rows = 8): THREE.BufferGeometry {
    return grid(cols, rows, false, (u, v, p, tint) => {
      const a = mix(from, to, u);
      this.at(a, mix(low(a), high(a), v), typeof lift === 'number' ? lift : lift(a, v, tint), p);
    });
  }
}

interface Limb {
  from?: number;
  to?: number;
  cols?: number;
  rows?: number;
  radius: (t: number, a: number) => number;
  /** How much wider than high. */
  wide?: number;
  tint?: (t: number, a: number) => number;
  /** The far end is tucked in, down to this radius, so one cannot see inside. */
  tuck?: number;
}

/** A tube with a cross-section of its own along a path that runs mostly in the YZ plane. */
export function limb(curve: THREE.Curve<THREE.Vector3>, o: Limb): THREE.BufferGeometry {
  const { from = 0, to = 1, rows = 18, wide = 1 } = o;
  const cols = facets(o.cols ?? 16);
  const c = new THREE.Vector3();
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tucked = o.tuck === undefined ? 0 : 3;
  return grid(cols, rows + tucked, true, (u, v, p, tint) => {
    const row = Math.round(v * (rows + tucked));
    const inside = Math.max(0, row - rows);
    const t = mix(from, to, Math.min(1, row / rows)) - [0, 0, 0.02, 0.05][inside]!;
    const a = u * Math.PI * 2;
    curve.getPoint(t, c);
    curve.getTangent(t, along);
    side.set(1, 0, 0).addScaledVector(along, -along.x).normalize();
    up.crossVectors(along, side);
    const r = inside < 2 ? o.radius(t, a) - 0.022 * inside : mix(o.radius(t, a) - 0.03, o.tuck!, inside - 2);
    p.copy(c)
      .addScaledVector(side, Math.cos(a) * r * wide)
      .addScaledVector(up, Math.sin(a) * r);
    if (o.tint) tint.multiplyScalar(o.tint(t, a));
    if (inside > 1) tint.multiplyScalar(0.4);
  });
}

const path = (points: readonly (readonly [number, number, number])[], mirror = 1) =>
  new THREE.CatmullRomCurve3(
    points.map(([x, y, z]) => new THREE.Vector3(x * mirror, y, z)),
    false,
    'centripetal',
  );

/** Where the hand is, from the shoulder. (The way a cup is raised to the mouth depends on it.) */
export const HAND: readonly [out: number, y: number, z: number] = [-0.25, -0.55, -1.35];

/** The middle of an arm, from inside the shoulder to the wrist, in the arm's own space. `side` 1 is the right arm. */
export function armCurve(side: 1 | -1): THREE.CatmullRomCurve3 {
  return path([[-0.12, 0.03, 0.05], [0.1, -0.22, -0.13], [0.16, -0.62, -0.5], [0.05, -0.7, -0.88], [-0.19, -0.58, -1.25]], side);
}

/** Round at the shoulder: how the top of an arm grows to its full width. */
const shoulder = (t: number): number => {
  const k = 1 - Math.min(1, t / 0.2);
  return Math.sqrt(1 - k * k);
};

/** Half the width of a sleeve down to `to`, at `t`. */
export const sleeveWidth = (t: number, to: number, loose = 0): number => mix(0.345, 0.215, smoothstep(0.12, 0.95, t)) + loose * smoothstep(0.25, 1, t / to);

/** A sleeve down to `to`, with folds in the bend of the elbow. */
export function sleeve(curve: THREE.Curve<THREE.Vector3>, to: number, o: { loose?: number; puffs?: number } = {}): THREE.BufferGeometry {
  const loose = o.loose ?? 0;
  const puffs = o.puffs ?? 0;
  const fold = (t: number, a: number) => Math.sin(t * 64 + 0.8 * Math.sin(a)) * bell(t - 0.5, 0.15);
  return limb(curve, {
    to,
    cols: 22,
    rows: 34,
    tuck: 0.13,
    radius: (t, a) => {
      const base = sleeveWidth(t, to, loose);
      const quilt = puffs ? 0.075 * Math.sqrt(Math.abs(Math.sin(Math.PI * puffs * t))) * smoothstep(0.02, 0.24, t) : 0;
      return (base + (puffs ? quilt : 0.02 * fold(t, a) * (0.55 + 0.45 * Math.sin(a)))) * shoulder(t);
    },
    tint: (t, a) => (1 + (puffs ? -0.25 * bell(Math.sin(Math.PI * puffs * t), 0.2) : 0.12 * fold(t, a))) * mix(0.86, 1.02, smoothstep(-0.9, 0.5, Math.sin(a))),
  });
}

/** A cuff, a rolled hem, a watch strap: a ring round the arm at `t`. */
export function armRing(curve: THREE.Curve<THREE.Vector3>, t: number, radius: number, width: number, thick = 0.03): THREE.BufferGeometry {
  const span = width / 1.9;
  return limb(curve, {
    from: t - span / 2,
    to: t + span / 2,
    cols: 20,
    rows: 6,
    radius: (at) => radius + thick * Math.sqrt(Math.max(0, 1 - (((at - t) / span) * 2) ** 2)),
  });
}

/** The bare arm from `from` to the wrist. */
export function forearm(curve: THREE.Curve<THREE.Vector3>, from: number): THREE.BufferGeometry {
  return limb(curve, {
    from,
    cols: 16,
    rows: 16,
    radius: (t) => mix(0.215, 0.145, smoothstep(0.35, 0.92, t)) + 0.02 * bell(t - 0.62, 0.14),
    tint: (_, a) => mix(0.8, 1, smoothstep(-0.9, 0.4, Math.sin(a))),
  });
}

/** The whole arm of someone without a shirt. */
export function bareArm(curve: THREE.Curve<THREE.Vector3>): THREE.BufferGeometry {
  return limb(curve, {
    cols: 20,
    rows: 34,
    radius: (t, a) => {
      const deltoid = 0.075 * bell(t - 0.16, 0.13);
      const upper = 0.045 * bell(t - 0.33, 0.1) * (0.6 + 0.4 * Math.abs(Math.sin(a)));
      return (mix(0.3, 0.145, smoothstep(0.1, 0.92, t)) + deltoid + upper + 0.03 * bell(t - 0.62, 0.12)) * shoulder(t);
    },
    tint: (t, a) => mix(0.8, 1, smoothstep(-0.9, 0.4, Math.sin(a))) * (1 - 0.12 * bell(t - 0.235, 0.03)),
  });
}

/** A hand closed round a fan of cards, or a cup: fingers in front, thumb behind. */
export function addHand(b: Batch, side: 1 | -1, skin: string) {
  const [out, y, z] = HAND;
  const at = (dx: number, dy: number, dz: number): [number, number, number] => [side * (out + dx), y + dy, z + dz];
  const palm = grid(18, 12, true, (u, v, p, tint) => {
    const a = u * Math.PI * 2;
    const t = v * Math.PI;
    p.set(Math.cos(a) * Math.sin(t) * 0.17, Math.cos(t) * 0.215, Math.sin(a) * Math.sin(t) * 0.215);
    tint.multiplyScalar(mix(0.86, 1, v < 0.5 ? 1 : 0.4));
  });
  b.add(palm, { at: at(0.05, 0, 0.0), turn: [0, side * 0.35, 0] }, skin);
  const finger = (r: number) => (t: number) => r * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.8) / 0.2) ** 2)) * mix(1, 0.86, t);
  for (const [dy, r, long] of [[0.145, 0.068, 0.96], [0.04, 0.073, 1.04], [-0.066, 0.07, 1], [-0.162, 0.06, 0.84]] as const) {
    const k = long;
    b.add(
      tapered([at(0.13, dy, -0.1), at(0.155, dy * 1.04, -0.27 * k), at(0.09, dy * 1.05, -0.41 * k), at(-0.06 * k, dy * 1.03, -0.455 * k), at(-0.19 * k, dy, -0.42 * k)], finger(r), 20, 9),
      {},
      new THREE.Color(skin).multiply(new THREE.Color(1, 0.94, 0.92)).getStyle(),
    );
  }
  b.add(tapered([at(0.06, 0.08, 0.06), at(0.04, 0.215, -0.03), at(-0.03, 0.262, -0.16), at(-0.1, 0.262, -0.29)], finger(0.078), 20, 9), {}, skin);
}

export interface Bottoms {
  kind: 'trousers' | 'shorts' | 'skirt';
  color: string;
  shoes: string;
  /** Colour of the soles (trainers have pale ones). */
  sole?: string;
  /** Sandals and slippers show the foot. */
  open?: boolean;
}

/** Outline of a sole at angle `a`: half-width and length, toe forward (−Z). */
const foot = (a: number): [x: number, z: number] => {
  const [s, c] = [Math.sin(a), Math.cos(a)];
  const toe = c < 0;
  return [s * (toe ? 0.27 : 0.23), c * (toe ? 0.62 : 0.3)];
};

/** Everything below the shirt, sitting. Bare skin goes to `skin`, cloth and shoes to `b`. */
export function addLegs(b: Batch, skin: Batch, o: Bottoms, tone: string, build: number) {
  const dark = (k: number) => new THREE.Color(o.color).multiplyScalar(k).getStyle();
  b.add(
    grid(40, 16, true, (u, v, p, tint) => {
      const a = u * Math.PI * 2;
      const t = v * Math.PI;
      p.set(Math.cos(a) * Math.sin(t) * 1.02 * build, -2.36 - 0.56 * Math.cos(t), Math.sin(a) * Math.sin(t) * 0.9);
      tint.multiplyScalar(0.92 + 0.1 * Math.sin(a * 7 + v * 9) * Math.sin(t));
    }),
    {},
    o.color,
  );
  const leg = (s: number) => path([[0.42, -2.42, 0.1], [0.5, -2.36, -0.9], [0.52, -2.5, -1.72], [0.52, -3.1, -2.0], [0.5, -4.6, -1.99], [0.48, -6.25, -1.95]], s);
  if (o.kind === 'skirt') {
    b.add(
      limb(path([[0, -2.42, 0.2], [0, -2.32, -0.9], [0, -2.45, -1.7], [0, -3.0, -2.06], [0, -4.4, -2.1], [0, -5.85, -2.12]]), {
        cols: 60,
        rows: 34,
        wide: 2,
        radius: (t, a) => mix(0.52, 0.56, t) * (1 + 0.075 * smoothstep(0.35, 0.8, t) * Math.sin(a * 12 + 2 * Math.sin(a * 2))),
        tint: (t, a) => 0.94 + 0.16 * smoothstep(0.35, 0.8, t) * Math.sin(a * 12 + 2 * Math.sin(a * 2)),
      }),
      {},
      o.color,
    );
  }
  for (const s of [-1, 1] as const) {
    const curve = leg(s);
    const end = o.kind === 'shorts' ? 0.5 : 0.955;
    if (o.kind !== 'skirt') {
      b.add(
        limb(curve, {
          to: end,
          cols: 18,
          rows: 36,
          radius: (t, a) => {
            const knee = Math.sin(t * 66 + Math.sin(a) * 1.2) * bell(t - 0.43, 0.09);
            const ankle = Math.sin(t * 74 + Math.sin(a * 2)) * bell(t - 0.93, 0.1);
            return mix(0.47, o.kind === 'shorts' ? 0.42 : 0.3, smoothstep(0.05, 0.75, t)) + 0.018 * knee + 0.022 * ankle;
          },
          tint: (t, a) => 1 + 0.1 * Math.sin(t * 66 + Math.sin(a) * 1.2) * bell(t - 0.43, 0.09) + 0.12 * Math.sin(t * 74 + Math.sin(a * 2)) * bell(t - 0.93, 0.1),
        }),
        {},
        o.color,
      );
      if (o.kind === 'shorts') b.add(limb(curve, { from: end - 0.02, to: end + 0.004, cols: 18, rows: 3, radius: () => 0.432 }), {}, dark(0.75));
    }
    const bare = o.kind !== 'trousers' || o.open;
    if (bare) skin.add(limb(curve, { from: o.kind === 'shorts' ? 0.42 : 0.8, cols: 14, rows: 16, radius: (t) => mix(0.27, 0.165, smoothstep(0.55, 0.95, t)) + 0.03 * bell(t - 0.7, 0.12) }), {}, tone);
    else b.add(limb(curve, { from: 0.9, cols: 12, rows: 4, radius: () => 0.19 }), {}, '#f1eee8');
    // The foot, on its sole.
    const under = { at: [s * 0.48, CHAIR_FLOOR, -1.93] as [number, number, number], turn: [0, -s * 0.12, 0] as [number, number, number] };
    const sole = [[0, 0.0], [1.03, 0.0], [1.08, 0.035], [1.06, 0.1], [0.96, 0.125], [0, 0.125]] as const;
    b.add(
      grid(28, sole.length - 1, true, (u, v, p) => {
        const [k, y] = sole[Math.round(v * (sole.length - 1))]!;
        const [x, z] = foot(u * Math.PI * 2);
        p.set(x * k, y, z * k);
      }),
      under,
      o.sole ?? '#2a211d',
    );
    const upper = grid(28, 12, true, (u, v, p, tint) => {
      const [x, z] = foot(u * Math.PI * 2);
      const k = Math.sin((v * Math.PI) / 2);
      const height = mix(0.42, 0.19, smoothstep(0.12, -0.42, z * k));
      p.set(x * k, 0.1 + height * Math.pow(Math.cos((v * Math.PI) / 2), 0.8), z * k);
      if (!o.open) tint.multiplyScalar(1 - 0.25 * bell(z * k + 0.36, 0.05) * bell(x * k, 0.2));
    });
    if (o.open) {
      skin.add(upper, under, tone);
      b.add(limb(path([[-0.27, 0.12, -0.3], [-0.12, 0.33, -0.31], [0.12, 0.33, -0.31], [0.27, 0.12, -0.3]]), { cols: 8, rows: 12, radius: () => 0.05 }), under, o.shoes);
    } else {
      b.add(upper, under, o.shoes);
      // Laces.
      if (o.sole) for (let i = 0; i < 3; i++) b.add(new THREE.CapsuleGeometry(0.014, 0.15, 2, 5), { ...under, at: [s * 0.48 + s * 0.04, CHAIR_FLOOR + 0.42 - i * 0.045, -2.1 - i * 0.085], turn: [0.4, -s * 0.12, Math.PI / 2] }, o.sole);
    }
  }
}
