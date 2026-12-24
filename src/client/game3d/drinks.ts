/**
 * Café orders: an express on its saucer, a glass of tea with pine nuts, a Boga Cidre with a straw,
 * and a chicha standing on the floor beside the table. Each prop has a part that travels to the
 * drinker's mouth (the cup, glass or bottle; for the chicha, the mouthpiece at the end of its hose).
 */
import * as THREE from 'three';
import type { DrinkId } from '../../shared/protocol';
import type { Avatar } from './avatar';
import { Batch, bent, tapered, turned } from './batch';
import { ensureCardFonts } from './cardArt';
import type { Smoke } from './fx';
import { BRASS, canvasTexture, contactShade, glass, glazed, makeCanvas, metal, sequence, surface } from './materials';
import { animator, ease, wait } from './tween';

/** Scale of the table drinks and of the chicha (which stands on the floor). */
export const CUP_SCALE = 1.15;
export const CHICHA_SCALE = 1.25;

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
const UP = new THREE.Vector3(0, 1, 0);

function stripes(a: string, b: string, n: number, diagonal: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 64, 32);
  ctx.fillStyle = b;
  const w = 64 / n;
  for (let i = -1; i < n + 1; i++) {
    ctx.beginPath();
    const x = i * w;
    if (diagonal) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w / 2, 0);
      ctx.lineTo(x + w / 2 + 16, 32);
      ctx.lineTo(x + 16, 32);
    } else {
      ctx.rect(x, 0, w / 2, 32);
    }
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const LABEL_FONT = '"Lilita One", "Fredoka", system-ui, sans-serif';

/**
 * A wrap-around label drawn on a canvas, twice round (one logo faces the drinker, one the far side),
 * drawn again once the app's fonts have loaded if they had not yet.
 */
function labelTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, cx: number) => void, background: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  const paint = () => {
    background(ctx);
    // A cylinder's texture starts facing +Z: centre the logos there and opposite (the first one
    // wraps across the seam).
    for (const cx of [0, width / 2, width]) draw(ctx, cx);
  };
  paint();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  void ensureCardFonts().then(() => {
    paint();
    tex.needsUpdate = true;
  });
  return tex;
}

/** Boga's gold, darker toward the label's edges. */
function bogaGold(ctx: CanvasRenderingContext2D) {
  const { width: w, height: h } = ctx.canvas;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#de8b0f');
  g.addColorStop(0.2, '#f6c026');
  g.addColorStop(0.5, '#ffd94e');
  g.addColorStop(0.8, '#f6c026');
  g.addColorStop(1, '#de8b0f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** A soft white glow behind a logo. */
function glow(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  const g = ctx.createRadialGradient(cx, cy, r * 0.05, cx, cy, r);
  g.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  g.addColorStop(0.5, 'rgba(255, 253, 236, 0.6)');
  g.addColorStop(1, 'rgba(255, 250, 220, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
}

/** "Boga" in blue, outlined in white. */
function bogaWord(ctx: CanvasRenderingContext2D, cx: number, baseline: number, size: number) {
  ctx.font = `400 ${size}px ${LABEL_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.16;
  ctx.strokeStyle = '#ffffff';
  ctx.strokeText('Boga', cx, baseline);
  const blue = ctx.createLinearGradient(0, baseline - size * 0.75, 0, baseline);
  blue.addColorStop(0, '#48c9f7');
  blue.addColorStop(1, '#1c55bf');
  ctx.fillStyle = blue;
  ctx.fillText('Boga', cx, baseline);
}

/** Boga Cidre's body label: the blue name over a white glow and a red arc, "Cidre" in brown below. */
function bogaLabelTexture(): THREE.CanvasTexture {
  return labelTexture(
    512,
    160,
    (ctx, cx) => {
      glow(ctx, cx, 84, 118);
      ctx.strokeStyle = '#d7262e';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, 104, 72, Math.PI * 1.17, Math.PI * 1.83);
      ctx.stroke();
      bogaWord(ctx, cx, 100, 76);
      // "Cidre", leaning like handwriting, with a red swash under it.
      ctx.save();
      ctx.translate(cx + 26, 142);
      ctx.transform(1, 0, -0.28, 1, 0, 0);
      ctx.font = `700 42px "Fredoka", ${LABEL_FONT}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#5a2313';
      ctx.fillText('Cidre', 0, 0);
      ctx.restore();
      ctx.strokeStyle = '#c9252c';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx - 40, 152);
      ctx.quadraticCurveTo(cx + 20, 140, cx + 82, 128);
      ctx.stroke();
    },
    bogaGold,
  );
}

/** The neck label: the name again, small. */
function bogaNeckTexture(): THREE.CanvasTexture {
  return labelTexture(
    256,
    64,
    (ctx, cx) => {
      glow(ctx, cx, 34, 52);
      bogaWord(ctx, cx, 46, 38);
    },
    bogaGold,
  );
}

/** Blue brushwork round a porcelain cup, as the potters of Nabeul paint it. */
function chinaTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#fbf8f1';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#1f5fb0';
  ctx.fillRect(0, 10, 512, 5);
  ctx.fillRect(0, 20, 512, 14);
  ctx.fillRect(0, 86, 512, 4);
  ctx.fillStyle = '#d9a23c';
  ctx.fillRect(0, 38, 512, 3);
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(i * 32 + 16, 63);
    ctx.fillStyle = '#2f75c4';
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.ellipse(0, -8, 3.6, 7.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#d9a23c';
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f5fb0';
    ctx.beginPath();
    ctx.arc(16, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** The top of an express: hazelnut crema with a darker heart, still turning. */
function cremaTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const rnd = sequence(18);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, '#7a4522');
  g.addColorStop(0.42, '#a5682f');
  g.addColorStop(0.8, '#c98f4d');
  g.addColorStop(1, '#8a5227');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.lineCap = 'round';
  for (let i = 0; i < 46; i++) {
    const r = 6 + rnd() * 52;
    const a = rnd() * Math.PI * 2;
    ctx.strokeStyle = rnd() < 0.5 ? 'rgba(94,48,20,0.35)' : 'rgba(236,190,122,0.42)';
    ctx.lineWidth = 1 + rnd() * 3.4;
    ctx.beginPath();
    ctx.arc(64 + (rnd() - 0.5) * 8, 64 + (rnd() - 0.5) * 8, r, a, a + 0.5 + rnd() * 1.5);
    ctx.stroke();
  }
  return canvasTexture(c);
}

/** A gold band and small leaves enamelled on a tea glass; clear elsewhere. */
function teaGlassTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#e8b64c';
  ctx.fillRect(0, 4, 512, 14);
  ctx.fillRect(0, 74, 512, 5);
  for (let i = 0; i < 10; i++) {
    const x = i * 51.2 + 25.6;
    ctx.fillStyle = i % 2 ? '#c2343c' : '#1f8a5c';
    for (const m of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + m * 10, 48, 6, 13, m * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#e8b64c';
    ctx.beginPath();
    ctx.arc(x, 36, 5, 0, Math.PI * 2);
    ctx.arc(x + 25.6, 48, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

/** Gold tracery on the chicha's vase; clear elsewhere. */
function vaseTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  ctx.strokeStyle = '#f0c767';
  ctx.fillStyle = '#f0c767';
  ctx.lineCap = 'round';
  // (Rows run along the profile: the vase's foot is at the bottom.)
  for (const [y, w] of [[96, 8], [112, 3], [330, 3], [344, 8]] as const) {
    ctx.fillRect(0, y, 1024, w);
  }
  for (let i = 0; i < 8; i++) {
    const x = i * 128 + 64;
    ctx.lineWidth = 6;
    for (const m of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, 318);
      ctx.bezierCurveTo(x + m * 60, 290, x + m * 58, 190, x, 128);
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x + m * 22, 240, 14, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let k = 0; k < 8; k++) {
      ctx.save();
      ctx.translate(x, 205);
      ctx.rotate((k * Math.PI) / 4);
      ctx.beginPath();
      ctx.ellipse(0, -13, 4.5, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(x + 64, 160, 6, 0, Math.PI * 2);
    ctx.arc(x + 64, 290, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

let coalMaps: { map: THREE.Texture; emissiveMap: THREE.Texture } | null = null;

/** Charcoal: black under a crust of ash, with cracks that the fire shows through. */
function coalTextures() {
  if (coalMaps) return coalMaps;
  const size = 96;
  const rnd = sequence(5);
  const [crust, ash] = makeCanvas(size, size);
  ash.fillStyle = '#2b2523';
  ash.fillRect(0, 0, size, size);
  for (let i = 0; i < 90; i++) {
    // Thicker towards the edges of the lump.
    const edge = Math.sqrt(rnd());
    const a = rnd() * Math.PI * 2;
    ash.fillStyle = `rgba(${188 + rnd() * 40}, ${180 + rnd() * 38}, ${172 + rnd() * 36}, ${0.1 + edge * 0.3})`;
    ash.beginPath();
    ash.arc(size / 2 + Math.cos(a) * edge * size * 0.66, size / 2 + Math.sin(a) * edge * size * 0.66, 3 + rnd() * 9, 0, Math.PI * 2);
    ash.fill();
  }
  const [glow, fire] = makeCanvas(size, size);
  fire.fillStyle = '#000';
  fire.fillRect(0, 0, size, size);
  const heart = fire.createRadialGradient(size / 2, size * 0.58, 4, size / 2, size * 0.58, size * 0.56);
  heart.addColorStop(0, 'rgba(255, 190, 150, 0.85)');
  heart.addColorStop(0.5, 'rgba(255, 150, 110, 0.45)');
  heart.addColorStop(1, 'rgba(255, 120, 80, 0)');
  fire.fillStyle = heart;
  fire.fillRect(0, 0, size, size);
  fire.lineJoin = 'round';
  for (const [width, colour] of [
    [13, 'rgba(255, 120, 70, 0.22)'],
    [7, 'rgba(255, 140, 90, 0.4)'],
    [2.2, 'rgba(255, 230, 210, 0.9)'],
  ] as const) {
    const wander = sequence(17);
    fire.lineWidth = width;
    fire.strokeStyle = colour;
    for (let i = 0; i < 5; i++) {
      let x = wander() * size;
      let y = i % 2 ? 0 : size;
      const down = i % 2 ? 1 : -1;
      fire.beginPath();
      fire.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (wander() - 0.5) * 34;
        y += down * (8 + wander() * 12);
        fire.lineTo(x, y);
      }
      fire.stroke();
    }
  }
  coalMaps = { map: canvasTexture(crust), emissiveMap: canvasTexture(glow) };
  return coalMaps;
}

/** Foil over a tobacco bowl: crumpled, and folded down over the rim. */
function foilGeometry(): THREE.BufferGeometry {
  const rnd = sequence(31);
  const around = 44;
  // [radius, height, how crumpled], from the middle over the rim and down the side.
  const rings = [
    [0, 5.738, 0], [0.09, 5.74, 0.011], [0.18, 5.738, 0.012], [0.27, 5.739, 0.012], [0.36, 5.738, 0.011], [0.43, 5.74, 0.006],
    [0.472, 5.732, 0.004], [0.488, 5.705, 0.006], [0.48, 5.65, 0.01], [0.466, 5.58, 0.045],
  ] as const;
  const pos: number[] = [];
  const idx: number[] = [];
  rings.forEach(([r, y, rough], i) => {
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      const pleat = i > 5 ? (j % 2 ? 0.007 : -0.003) * (i - 5) * 0.6 : 0;
      pos.push(Math.cos(a) * (r + pleat), y + (rnd() - 0.5) * 2 * rough, Math.sin(a) * (r + pleat));
      const next = (j + 1) % around;
      const [p, q] = [i * around, (i + 1) * around];
      if (i < rings.length - 1) idx.push(p + j, p + next, q + j, p + next, q + next, q + j);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A lump of charcoal. */
function coalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.24, 0.15, 0.21, 2, 2, 2);
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const k = 1 + 0.12 * Math.sin(x * 41 + y * 57) - (Math.abs(x) > 0.11 && Math.abs(z) > 0.1 ? 0.12 : 0);
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return geo;
}

export class DrinkProp {
  readonly root = new THREE.Group();
  /** The part that travels to the mouth. */
  readonly lift = new THREE.Group();
  /** Invisible, generous click target. */
  readonly hit: THREE.Mesh;
  /** Where the drinker's hand takes hold of it. */
  readonly grip = new THREE.Object3D();
  /** The point that touches the lips, in `lift` space. */
  readonly lip = new THREE.Vector3();
  /** How far the cup tips toward the drinker at the mouth (radians). */
  tilt = 1;
  /** Base scale of `root`. */
  readonly baseScale: number;
  /** A sip is being played (the lifted part is animated). */
  busy = false;
  /** Chicha: the world point its mouthpiece rests at (the smoker's left hand). */
  restAnchor: ((out: THREE.Vector3) => THREE.Vector3 | null) | null = null;

  private steamAt: THREE.Vector3 | null = null;
  private nextAmbient = Math.random() * 1.5;
  private hover = 0;
  private hoverTarget = 0;
  // Chicha parts.
  private hose: THREE.Mesh | null = null;
  /** A point (in the world) the chicha's hose goes round, if any. */
  hoseVia: THREE.Vector3 | null = null;
  private hoseMat: THREE.Material | null = null;
  private hosePort = new THREE.Vector3();
  private hoseEnd = new THREE.Vector3(1e9, 0, 0);
  private coals: THREE.MeshStandardMaterial[] = [];
  private bubbles: THREE.Mesh[] = [];
  private draw = 0;
  private drawTarget = 0;
  private bowlTop = new THREE.Vector3();

  constructor(readonly kind: DrinkId) {
    this.root.add(this.lift);
    this.lift.add(this.grip);
    this.baseScale = kind === 'chicha' ? CHICHA_SCALE : CUP_SCALE;
    this.root.scale.setScalar(this.baseScale);
    switch (kind) {
      case 'express':
        this.buildExpress();
        break;
      case 'tea':
        this.buildTea();
        break;
      case 'boga':
        this.buildBoga();
        break;
      case 'chicha':
        this.buildChicha();
        break;
    }
    const chicha = kind === 'chicha';
    this.hit = new THREE.Mesh(
      new THREE.CylinderGeometry(chicha ? 1.25 : 0.7, chicha ? 1.25 : 0.7, chicha ? 6.4 : kind === 'boga' ? 2.3 : 1.5, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.hit.position.y = chicha ? 3.2 : kind === 'boga' ? 1.1 : 0.7;
    this.hit.userData.drink = this;
    this.root.add(this.hit);
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === this.hit) return;
      // Glass lets the light through (what it holds casts the shadow).
      o.castShadow = !(o.material as THREE.Material).transparent;
      o.receiveShadow = true;
    });
  }

  // ─────────────────────────────── builders ───────────────────────────────

  private buildExpress() {
    const china = chinaTexture();
    const white = glazed('#fbf8f1', { side: THREE.DoubleSide });
    // Saucer, with a sugar lump and a little spoon.
    const saucer = new THREE.Mesh(turned([[0, 0.02], [0.24, 0.02], [0.27, 0], [0.31, 0.015], [0.5, 0.075], [0.515, 0.09], [0.5, 0.1], [0.3, 0.045], [0, 0.04]], 40), white);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.475, 0.012, 6, 48).rotateX(Math.PI / 2), glazed('#1f5fb0'));
    rim.position.y = 0.094;
    const sugar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.07, 0.07), surface('#ffffff', { roughness: 0.95 }));
    sugar.position.set(-0.36, 0.105, 0.1);
    sugar.rotation.y = 0.5;
    const spoon = new Batch();
    spoon.add(tapered([[-0.1, 0.09, 0.4], [0.15, 0.1, 0.41], [0.42, 0.13, 0.36]], (t) => 0.012 + 0.008 * t, 10, 6));
    spoon.add(new THREE.SphereGeometry(0.06, 14, 8), { at: [-0.16, 0.09, 0.395], scale: [1.35, 0.35, 0.85] });
    this.root.add(saucer, rim, sugar, spoon.mesh(metal('#d8dbe0', { roughness: 0.2 })));

    const cup = new THREE.Group();
    // (Outside from the foot up, over the lip, and down inside.)
    const body = new THREE.Mesh(turned([[0.12, 0.05], [0.15, 0.055], [0.15, 0.08], [0.2, 0.11], [0.245, 0.18], [0.28, 0.3], [0.302, 0.49], [0.296, 0.5], [0.285, 0.49], [0.268, 0.36]], 40), glazed('#ffffff', { map: china, side: THREE.DoubleSide }));
    const crema = new THREE.Mesh(new THREE.CircleGeometry(0.277, 32).rotateX(-Math.PI / 2), surface('#ffffff', { map: cremaTexture(), roughness: 0.34 }));
    crema.position.y = 0.435;
    const handle = new THREE.Mesh(tapered([[-0.285, 0.42, 0], [-0.4, 0.44, 0], [-0.455, 0.34, 0], [-0.4, 0.22, 0], [-0.25, 0.19, 0]], (t) => 0.032 - 0.01 * Math.sin(t * Math.PI), 18, 8), white);
    cup.add(body, crema, handle);
    this.lift.add(cup);
    this.lip.set(0, 0.5, 0.29);
    this.grip.position.set(-0.4, 0.3, 0);
    this.tilt = 1.05;
    this.steamAt = new THREE.Vector3(0, 0.55, 0);
  }

  private buildTea() {
    // Dark mint tea fills the glass to a finger below the rim; light comes through it.
    const tea = new THREE.Mesh(
      turned([[0, 0.07], [0.2, 0.07], [0.225, 0.12], [0.268, 0.64], [0, 0.65]], 32),
      surface('#7c2a06', { roughness: 0.12, emissive: '#7a2602', emissiveIntensity: 0.42 }),
    );
    const foam = new THREE.Mesh(new THREE.TorusGeometry(0.246, 0.02, 6, 32).rotateX(Math.PI / 2), surface('#e9bd7c', { roughness: 0.6 }));
    foam.position.y = 0.652;
    const cup = new THREE.Mesh(turned([[0, 0.0], [0.21, 0], [0.235, 0.03], [0.24, 0.09], [0.292, 0.8], [0.29, 0.82], [0.282, 0.81]], 36), glass('#a9c0c6', { side: THREE.DoubleSide, body: 0.05, edge: 0.6 }));
    cup.renderOrder = 2;
    const enamel = new THREE.Mesh(new THREE.CylinderGeometry(0.2945, 0.2425, 0.7, 40, 1, true), surface('#ffffff', { map: teaGlassTexture(), transparent: true, depthWrite: false, roughness: 0.35, metalness: 0.2 }));
    enamel.position.y = 0.46;
    enamel.renderOrder = 3;
    this.lift.add(tea, foam, cup, enamel);
    // Tay bel bondok: pine nuts floating on top.
    const nuts = new Batch();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + 0.3;
      const r = 0.05 + ((i * 37) % 10) / 62;
      nuts.add(turned([[0, -0.09], [0.022, -0.07], [0.038, -0.02], [0.034, 0.03], [0.015, 0.075], [0, 0.085]], 8), {
        at: [Math.cos(a) * r, 0.668, Math.sin(a) * r],
        turn: [Math.PI / 2 - 0.1, a * 1.7, 0],
      }, i % 3 ? '#f6e3b4' : '#ecd092');
    }
    const mint = new THREE.Shape();
    mint.moveTo(0, 0);
    mint.quadraticCurveTo(0.11, 0.1, 0, 0.26);
    mint.quadraticCurveTo(-0.11, 0.1, 0, 0);
    const leaf = new THREE.ShapeGeometry(mint, 6);
    nuts.add(leaf, { at: [0.12, 0.69, -0.1], turn: [-0.9, 0.6, 0.2] }, '#5fa548');
    nuts.add(leaf, { at: [0.13, 0.69, -0.1], turn: [-0.5, -0.7, 0.1], scale: 1.15 }, '#4a8f3a');
    this.lift.add(nuts.mesh(surface('#ffffff', { roughness: 0.55, side: THREE.DoubleSide })));
    this.lip.set(0, 0.82, 0.28);
    this.grip.position.set(-0.2, 0.3, 0);
    this.tilt = 1.0;
    this.steamAt = new THREE.Vector3(0, 0.85, 0);
  }

  /** Boga Cidre: a long-necked bottle of golden-brown cider soda, gold labels on the body and the neck. */
  private buildBoga() {
    // Brown glass with the light coming through it, cold enough to shine.
    const bottle = new THREE.Mesh(
      turned(
        [
          [0, 0],
          [0.2, 0],
          [0.235, 0.03],
          [0.24, 0.08],
          [0.24, 0.6],
          // A little waist, then the dimpled band.
          [0.226, 0.65],
          [0.236, 0.7],
          [0.242, 0.76],
          [0.236, 0.82],
          // Shoulder and long neck.
          [0.218, 0.88],
          [0.17, 0.98],
          [0.136, 1.06],
          [0.113, 1.27],
          [0.104, 1.43],
          [0.12, 1.46],
          [0.12, 1.53],
          [0.075, 1.535],
          [0.07, 1.46],
        ],
        40,
      ),
      glazed('#4c2108', { roughness: 0.3, emissive: '#7a3a08', emissiveIntensity: 0.3, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }),
    );
    const paper = (map: THREE.Texture) => glazed('#ffffff', { map, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.3 });
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.247, 0.247, 0.44, 40, 1, true), paper(bogaLabelTexture()));
    label.position.y = 0.35;
    const neckLabel = new THREE.Mesh(new THREE.CylinderGeometry(0.117, 0.141, 0.2, 32, 1, true), paper(bogaNeckTexture()));
    neckLabel.position.y = 1.165;
    const strawTex = stripes('#ffffff', '#e63946', 4, false);
    strawTex.repeat.set(8, 1);
    const straw = new THREE.Mesh(
      bent([[0, 0.9, 0], [0, 1.66, 0], [0, 1.94, 0.03], [0, 2.06, 0.16], [0, 2.1, 0.34]], 0.035, 28, 10),
      surface('#ffffff', { map: strawTex, roughness: 0.4 }),
    );
    this.lift.add(bottle, label, neckLabel, straw);
    this.lip.set(0, 2.1, 0.36);
    this.grip.position.set(-0.06, 1.12, 0);
    this.tilt = 0.3;
  }

  private buildChicha() {
    // Glass base with gold tracery: you see the water bubble through it.
    const profile = [
      [0.02, 0.03],
      [0.6, 0.03],
      [0.72, 0.1],
      [0.97, 0.42],
      [1.06, 0.85],
      [0.98, 1.3],
      [0.72, 1.72],
      [0.42, 2.02],
      [0.31, 2.22],
      [0.36, 2.34],
    ] as const;
    const vase = new THREE.Mesh(turned(profile, 48), glass('#1fb39c', { side: THREE.DoubleSide, body: 0.34, edge: 0.95 }));
    vase.renderOrder = 3;
    const tracery = new THREE.Mesh(turned(profile.map(([r, y]) => [r * 1.004 + 0.003, y] as const), 48), surface('#ffffff', { map: vaseTexture(), transparent: true, depthWrite: false, roughness: 0.3, metalness: 0.55 }));
    tracery.renderOrder = 4;
    const water = new THREE.Mesh(turned([[0, 0.08], [0.56, 0.08], [0.9, 0.42], [0.985, 0.8], [0.97, 0.98], [0, 1.0]], 32), glass('#8fe3e6', { body: 0.3, edge: 0.55 }));
    water.renderOrder = 1;
    this.root.add(vase, tracery, water);
    const bubbleMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06 + (i % 3) * 0.025, 10, 7), bubbleMat);
      b.visible = false;
      b.renderOrder = 2;
      b.userData.phase = i / 6;
      b.userData.x = Math.cos(i * 2.1) * 0.35;
      b.userData.z = Math.sin(i * 2.1) * 0.35;
      this.bubbles.push(b);
      this.root.add(b);
    }

    // Brass: the foot, the stem with its knobs and rings, the hose port and the tray. (And the bowl's foil.)
    const metals = new Batch();
    metals.add(turned([[0.5, 0], [0.78, 0], [0.82, 0.04], [0.76, 0.1], [0.66, 0.12]], 36), {}, BRASS);
    metals.add(
      turned(
        [
          [0.0, 2.24], [0.38, 2.24], [0.42, 2.3], [0.4, 2.38], [0.27, 2.44], [0.24, 2.52], [0.31, 2.62], [0.34, 2.74], [0.29, 2.88], [0.18, 2.96],
          [0.2, 3.0], [0.2, 3.12], [0.13, 3.18], [0.13, 3.36], [0.3, 3.4], [0.34, 3.45], [0.3, 3.5], [0.13, 3.54], [0.12, 3.9], [0.17, 4.0],
          [0.22, 4.14], [0.24, 4.3], [0.2, 4.46], [0.12, 4.56], [0.16, 4.62], [0.16, 4.68], [0.11, 4.74], [0.1, 4.92], [0.16, 5.0], [0.2, 5.02],
          [0.58, 5.04], [0.7, 5.12], [0.72, 5.1], [0.6, 5.0], [0.2, 4.98],
        ],
        32,
      ),
      {},
      BRASS,
    );
    metals.add(tapered([[0, 3.06, 0.12], [0, 3.06, 0.3], [0, 3.05, 0.5]], (t) => 0.1 - 0.025 * t, 6, 12), {}, BRASS);
    metals.add(foilGeometry(), {}, '#dde2e8');
    this.hosePort.set(0, 3.05, 0.48);
    this.root.add(metals.mesh(metal('#ffffff', { roughness: 0.28 })));

    const bowl = new Batch();
    bowl.add(turned([[0.12, 5.08], [0.26, 5.12], [0.24, 5.18], [0.36, 5.4], [0.45, 5.62], [0.47, 5.7], [0.44, 5.73], [0.4, 5.7]], 28), {}, '#b9582f');
    this.root.add(bowl.mesh(surface('#ffffff', { roughness: 0.7 })));
    this.bowlTop.set(0, 5.95, 0);
    for (const [x, z, yaw] of [
      [-0.16, 0.06, 0.4],
      [0.15, 0.1, 1.1],
      [0.0, -0.17, 2.0],
    ] as const) {
      const mat = new THREE.MeshStandardMaterial({ ...coalTextures(), roughness: 1 });
      mat.userData.shared = true; // (the textures are)
      this.coals.push(mat);
      const coal = new THREE.Mesh(coalGeometry(), mat);
      coal.position.set(x, 5.81, z);
      coal.rotation.y = yaw;
      this.root.add(coal);
    }

    // The mouthpiece (it travels to the smoker's lips); the hose follows it.
    const tip = new Batch();
    const along = (geo: THREE.BufferGeometry) => geo.rotateX(Math.PI / 2);
    tip.add(along(turned([[0.0, -0.32], [0.07, -0.32], [0.1, -0.28], [0.1, -0.2], [0.07, -0.16], [0.07, -0.08], [0.09, -0.04], [0.075, 0.02], [0.06, 0.2], [0.055, 0.3], [0, 0.31]], 16)));
    this.lift.add(tip.mesh(metal(BRASS)));
    this.lip.set(0, 0, 0.32);
    this.grip.position.set(0, 0, -0.18);
    // Tip angled up into the mouth, so the hose hangs down from it.
    this.tilt = -0.55;
    const tex = stripes('#1f4f9e', '#f0e6cf', 3, true);
    tex.repeat.set(26, 1);
    this.hoseMat = surface('#ffffff', { map: tex, roughness: 0.8, fuzz: 0.4 });
    const shade = contactShade(3.2, 3.2, 0.55);
    shade.position.y = 0.02;
    this.root.add(shade);
  }

  // ─────────────────────────────── motion ───────────────────────────────

  /** World transform of the lifted part when it is not in use. */
  restTransform(outP: THREE.Vector3, outQ: THREE.Quaternion) {
    this.root.updateMatrixWorld();
    if (this.kind !== 'chicha') {
      outP.setFromMatrixPosition(this.root.matrixWorld);
      this.root.getWorldQuaternion(outQ);
      return;
    }
    const anchored = this.restAnchor?.(outP);
    if (!anchored) outP.set(0.9, 3.4, 1.0).applyMatrix4(this.root.matrixWorld);
    // Tip up, pointing away from the chicha.
    this.root.getWorldPosition(tmpV2);
    tmpE.set(-1.0, Math.atan2(outP.x - tmpV2.x, outP.z - tmpV2.z), 0, 'YXZ');
    outQ.setFromEuler(tmpE);
  }

  /** World transform of the lifted part at the drinker's lips. */
  aimTransform(mouth: THREE.Vector3, head: THREE.Vector3, outP: THREE.Vector3, outQ: THREE.Quaternion) {
    // Local +Z faces the drinker, then the cup tips toward them.
    tmpE.set(this.tilt, Math.atan2(head.x - mouth.x, head.z - mouth.z), 0, 'YXZ');
    outQ.setFromEuler(tmpE);
    tmpV.copy(this.lip).multiplyScalar(this.root.scale.x).applyQuaternion(outQ);
    outP.copy(mouth).sub(tmpV);
  }

  setLiftWorld(p: THREE.Vector3, q: THREE.Quaternion) {
    this.root.updateMatrixWorld();
    tmpM.copy(this.root.matrixWorld).invert();
    this.lift.position.copy(p).applyMatrix4(tmpM);
    this.root.getWorldQuaternion(tmpQ).invert();
    this.lift.quaternion.copy(tmpQ.multiply(q));
  }

  /** Chicha: the smoker draws (bubbles in the vase, glowing coals). */
  setDrawing(on: boolean) {
    this.drawTarget = on ? 1 : 0;
  }

  /** Mouse over the local player's drink. */
  setHover(on: boolean) {
    this.hoverTarget = on ? 1 : 0;
  }

  /** Where smoke comes out of the bowl, or steam rises from a hot drink (world space). */
  private ambientOrigin(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.kind === 'chicha') return out.copy(this.bowlTop).applyMatrix4(this.root.matrixWorld);
    if (!this.steamAt) return null;
    return out.copy(this.steamAt).applyMatrix4(this.lift.matrixWorld);
  }

  update(dt: number, time: number, smoke: Smoke | null) {
    this.hover += (this.hoverTarget - this.hover) * Math.min(1, dt * 12);
    const wobble = this.hover > 0.01 ? 1 + this.hover * (0.07 + Math.sin(time * 9) * 0.025) : 1;
    if (!animator.isRunning(this.root)) this.root.scale.setScalar(this.baseScale * wobble);
    this.root.updateMatrixWorld();

    // Steam over the express and the tea; a lazy wisp over the chicha's coals.
    this.nextAmbient -= dt;
    if (smoke && this.nextAmbient <= 0) {
      const chicha = this.kind === 'chicha';
      this.nextAmbient = chicha ? 1.6 + Math.random() * 2.4 : 0.5 + Math.random() * 0.5;
      const at = this.ambientOrigin(tmpV2);
      if (at) smoke.steam(at, chicha ? 1.3 : this.root.scale.x);
    }
    if (this.kind !== 'chicha') return;

    if (!this.busy) {
      this.restTransform(tmpV, tmpQ);
      this.setLiftWorld(tmpV, tmpQ);
    }
    this.draw += (this.drawTarget - this.draw) * Math.min(1, dt * 5);
    // Embers smoulder, and flare up while the smoker draws.
    const glow = Math.min(1, 0.3 + Math.sin(time * 2.3 + this.bowlTop.x) * 0.08 + this.draw * 0.75);
    for (const [i, m] of this.coals.entries()) {
      // Red embers, turning orange-yellow on a draw, bright enough to bloom.
      m.emissive.setRGB(1.1 + glow * 4.2, 0.12 + glow * glow * (1.9 + (i % 2) * 0.4), 0.02 + glow * glow * 0.25);
    }
    for (const b of this.bubbles) {
      b.visible = this.draw > 0.15;
      if (!b.visible) continue;
      const t = (time * 1.6 + (b.userData.phase as number)) % 1;
      b.position.set((b.userData.x as number) * (1 - t * 0.5), 0.15 + t * 0.85, (b.userData.z as number) * (1 - t * 0.5));
      b.scale.setScalar(0.6 + t * 0.8);
    }
    this.updateHose();
  }

  /** Rebuilds the hose when its end (the mouthpiece) moved. */
  private updateHose() {
    if (!this.hoseMat) return;
    this.lift.updateMatrix();
    // Back of the mouthpiece, in root space.
    const end = tmpV.set(0, 0, -0.3).applyMatrix4(this.lift.matrix);
    if (end.distanceToSquared(this.hoseEnd) < 0.0004) return;
    this.hoseEnd.copy(end);
    const back = tmpV2.set(0, 0, -1).applyQuaternion(this.lift.quaternion).normalize();
    const port = this.hosePort;
    const span = port.distanceTo(end);
    const p1 = port.clone().add(new THREE.Vector3(0, -0.7, 0.75));
    // Leaving the mouthpiece, the hose drops and heads back toward the chicha (never across the table).
    const toPort = port.clone().sub(end).setY(0).normalize();
    const p3 = end
      .clone()
      .addScaledVector(back, 0.3)
      .addScaledVector(toPort, Math.min(0.9, span * 0.15))
      .add(new THREE.Vector3(0, -Math.min(1.3, span * 0.22), 0));
    const p2 = p1.clone().lerp(p3, 0.5);
    p2.y = Math.min(p1.y, p3.y) - Math.min(2.2, span * 0.28);
    if (this.hoseVia) {
      this.root.updateWorldMatrix(true, false);
      this.root.worldToLocal(p2.copy(this.hoseVia));
    }
    const curve = new THREE.CatmullRomCurve3([port.clone(), p1, p2, p3, end.clone()]);
    const geo = new THREE.TubeGeometry(curve, 56, 0.075, 7, false);
    if (this.hose) {
      this.hose.geometry.dispose();
      this.hose.geometry = geo;
    } else {
      this.hose = new THREE.Mesh(geo, this.hoseMat);
      this.hose.castShadow = true;
      this.hose.raycast = () => {};
      this.root.add(this.hose);
    }
  }

  dispose() {
    this.root.removeFromParent();
    const mats = new Set<THREE.Material>();
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.name !== 'shade') o.geometry.dispose();
      mats.add(o.material as THREE.Material);
    });
    for (const m of mats) {
      if (!m.userData.shared) (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  }
}

/** Who is drinking: an avatar, or the local player looking through the camera. */
export interface Drinker {
  avatar: Avatar | null;
  /** World point the cup's rim (or the mouthpiece) goes to. */
  mouth(out: THREE.Vector3): THREE.Vector3;
  /** World point the cup faces while drinking (the drinker's head). */
  head(out: THREE.Vector3): THREE.Vector3;
  /** Where exhaled smoke starts and where it drifts to. */
  breath(origin: THREE.Vector3, dir: THREE.Vector3): void;
}

/** An avatar drinking: the cup goes to its lips, the smoke comes out of its mouth. */
export function avatarDrinker(av: Avatar): Drinker {
  const head = new THREE.Vector3();
  return {
    avatar: av,
    mouth: (out) => av.mouthAnchor.getWorldPosition(out),
    head: (out) => av.headCenter(out),
    breath: (origin, dir) => {
      av.mouthAnchor.getWorldPosition(origin);
      av.headCenter(head);
      dir.subVectors(origin, head).setY(0).normalize().add(UP.clone().multiplyScalar(0.3));
      origin.addScaledVector(dir, 0.15);
    },
  };
}

export interface SipOptions {
  prop: DrinkProp;
  drinker: Drinker;
  smoke: Smoke | null;
  /** Starts the sip sound; resolves with its length in seconds once it plays. */
  sound: () => Promise<number>;
  /** False once the prop was replaced or removed: stop quietly. */
  alive: () => boolean;
}

/** Lift the drink to the lips, sip (or draw on the chicha) while the sound plays, put it back. */
export async function performSip(o: SipOptions): Promise<void> {
  const { prop, drinker } = o;
  const av = drinker.avatar;
  const restP = new THREE.Vector3();
  const restQ = new THREE.Quaternion();
  const aimP = new THREE.Vector3();
  const aimQ = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const mouth = new THREE.Vector3();
  const head = new THREE.Vector3();
  const pose = (t: number) => {
    if (!o.alive()) return;
    prop.restTransform(restP, restQ);
    prop.aimTransform(drinker.mouth(mouth), drinker.head(head), aimP, aimQ);
    p.lerpVectors(restP, aimP, t).addScaledVector(UP, Math.sin(Math.PI * t) * 0.35);
    q.slerpQuaternions(restQ, aimQ, t);
    prop.setLiftWorld(p, q);
  };
  prop.busy = true;
  try {
    av?.setSipping(true, prop.grip);
    await animator.run({ duration: 520, ease: ease.inOutCubic, owner: prop.lift, update: pose });
    if (!o.alive()) return;
    prop.setDrawing(true);
    const secs = await o.sound();
    await animator.run({ duration: Math.max(700, secs * 1000), ease: ease.linear, owner: prop.lift, update: () => pose(1) });
    prop.setDrawing(false);
    av?.setSipping(false);
    if (prop.kind === 'chicha' && o.smoke && o.alive()) {
      // Breathe the smoke out while the hose goes back down: a big cloud, sometimes a ring.
      const from = new THREE.Vector3();
      const dir = new THREE.Vector3();
      drinker.breath(from, dir);
      av?.setBlowing(true);
      o.smoke.exhale(from, dir, 10, Math.random() < 0.6);
      void wait(450).then(() => {
        if (!o.alive()) return;
        drinker.breath(from, dir);
        o.smoke?.exhale(from, dir, 5, false);
      });
      void wait(1000).then(() => av?.setBlowing(false));
    }
    await animator.run({ duration: 520, ease: ease.inOutCubic, owner: prop.lift, update: (t) => pose(1 - t) });
  } finally {
    av?.setSipping(false);
    prop.setDrawing(false);
    prop.busy = false;
  }
}
