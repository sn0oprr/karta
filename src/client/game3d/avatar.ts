/** The players at the table: a café character sitting on its chair, breathing, blinking, talking and sipping. */
import * as THREE from 'three';
import { type CharacterId, SKIN_TONES } from '../../shared/protocol';
import { Batch } from './batch';
import { Figure, HAND, addHand, addLegs, armCurve, bareArm, forearm, sleeve } from './body';
import { buildChair } from './furniture';
import {
  type Hairline,
  addBeard,
  addMoustache,
  bunHair,
  cloudHair,
  cropHair,
  cropLine,
  curlyHair,
  hairMaterial,
  hashSeed,
  horseshoeHair,
  inHair,
  longHair,
  maneHair,
  quiffHair,
  underHat,
} from './hair';
import { type Eye, HeadShape, LID, LIPS, type SkinPaint, addBrows, addEarrings, addHead, addNeck, grin, makeEyes, smile, stubble, talkingMouth } from './head';
import { addGlasses, ballCap, chechia, frameMaterial, headscarf, jasmine, lensMaterial, strawHat } from './headwear';
import { LOOKS, type Look } from './looks';
import { cloth, dyed, metal, surface } from './materials';
import { addNecklace, addWatch, dress, knitNormal, physique, sleeveUV, torsoUV } from './outfits';
import { smoothstep } from './sculpt';
import { animator, ease } from './tween';

/** Height of the middle of the head. */
const HEAD_Y = 2.36;
const GOLD = '#e8b54a';

export interface AvatarStyle {
  character: CharacterId;
  /** Index into SKIN_TONES. */
  skin: number;
  /** Shirt colour. */
  color: string;
  /** Sit on a café chair (portraits leave it out). */
  chair?: boolean;
}

/** Hair shades the scalp it grows from. */
function scalp(hair: string, skin: string, line: Hairline, strength: number): SkinPaint {
  const [h, s] = [new THREE.Color(hair), new THREE.Color(skin)];
  const target = new THREE.Color(h.r / s.r, h.g / s.g, h.b / s.b);
  return (d, tint) => tint.lerp(target, strength * smoothstep(-0.03, 0.07, inHair(line, d)));
}

/** Half the distance between the shoulders. */
const SHOULDER = 1.08;
/** Where the cards are held, in front of the chest. */
const CARDS = new THREE.Vector3(0, 0.25, -1.75);
/** From a shoulder to its hand, seen from above, and how far inwards that points. */
const REACH = Math.hypot(HAND[0], HAND[2]);
const INWARDS = Math.atan2(-HAND[0], -HAND[2]);
/** What the left hand's fingers close around, from the shoulder. */
const GRASP = new THREE.Vector3(-HAND[0], HAND[1], HAND[2] - 0.22);
const GRASP_DIR = GRASP.clone().normalize();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

/** Drawn just before the see-through avatar, so that only its nearest surface shows. */
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });

export class Avatar {
  readonly root = new THREE.Group();
  /** Where held cards are attached (in front of the chest). */
  readonly handAnchor = new THREE.Group();
  /** Just in front of the lips: where a cup's rim or the chicha's mouthpiece goes. */
  readonly mouthAnchor = new THREE.Object3D();
  /** The left hand (it holds the chicha's hose). */
  readonly leftHand: THREE.Object3D;
  readonly character: CharacterId;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly legs = new THREE.Group();
  private readonly armL: THREE.Group;
  private readonly armR: THREE.Group;
  private readonly brows: THREE.Mesh;
  private readonly mouth: THREE.Mesh;
  /** The closed smile (or an open grin), hidden while talking. */
  private readonly smile: THREE.Mesh;
  /** A laugh, for cheering. */
  private readonly laugh: THREE.Mesh;
  /** Empty behind dark glasses. */
  private readonly eyes: Eye[];
  private readonly lidOpen: number;
  /** The shirt, recoloured by setColor (null when the character wears their own clothes). */
  private readonly shirtMat: THREE.MeshStandardMaterial | null;
  /** The avatar's own meshes (not its chair, or the cards it may be holding). */
  private readonly ownMeshes: THREE.Mesh[] = [];
  private readonly ownMats: THREE.Material[] = [];
  private ghosts: THREE.Mesh[] = [];
  private blinkAt = 0;
  private glanceAt = 0;
  private glance = 0;
  private talk = 0;
  private talkTarget = 0;
  private headYaw = 0;
  private headYawTarget = 0;
  private readonly bobPhase = Math.random() * Math.PI * 2;
  private hop = 0;
  private armsUp = 0;
  private sip = 0;
  private sipTarget = 0;
  private grip: THREE.Object3D | null = null;
  /** How far the arms are turned in, towards a few cards. */
  private squeeze = 0;
  private squeezeTarget = 0;
  private readonly shoulder: number;
  private puff = 0;
  private puffTarget = 0;

  constructor(style: AvatarStyle) {
    this.character = style.character;
    const L = LOOKS[style.character] ?? LOOKS.wled;
    // (A touch of pink: under warm light the plain tones turn orange.)
    const skin = `#${new THREE.Color(L.skin ?? SKIN_TONES[style.skin] ?? SKIN_TONES[0]).lerp(new THREE.Color('#ffd2c6'), 0.16).getHexString()}`;
    const skinMat = surface('#ffffff', { roughness: 0.56, seep: new THREE.Color().setRGB(0.3, 0.13, 0.09), rim: 0.13, fuzz: 0.12 });
    const trimMat = cloth('#ffffff');
    const goldMat = metal('#ffffff');
    const hairMat = hairMaterial();
    /** One mesh per batch, if there is anything in it. */
    const put = (parent: THREE.Object3D, b: Batch, mat: THREE.Material, cast = true): THREE.Mesh | null => {
      if (b.empty) return null;
      const m = b.mesh(mat, { cast });
      parent.add(m);
      return m;
    };

    // ── Below the table ──
    const legs = new Batch();
    const shins = new Batch();
    addLegs(legs, shins, L.legs, skin, L.build);
    put(this.legs, legs, trimMat);
    put(this.legs, shins, skinMat);

    // ── Body ──
    const fig = new Figure(L.build);
    const outfit = dress(L.outfit, fig, skin);
    const color = outfit.color ?? style.color;
    const fabric = outfit.knit ? { normalMap: knitNormal(), normalScale: new THREE.Vector2(0.7, 0.7) } : {};
    const shirt = outfit.art ? dyed(color, outfit.art, fabric) : cloth(color, fabric);
    this.shirtMat = outfit.color ? null : shirt;
    const torso = new Batch();
    const flesh = new Batch();
    const trims = new Batch();
    if (L.outfit.kind === 'bare') flesh.add(fig.torso(0, physique), {}, skin);
    else torso.add(torsoUV(fig.torso()));
    outfit.sewn(fig, torso);
    outfit.trims(fig, trims);
    addNeck(flesh, skin, HEAD_Y);
    put(this.body, torso, shirt);
    put(this.body, flesh, skinMat);
    put(this.body, trims, trimMat);
    if (L.necklace) {
      const chain = new Batch();
      addNecklace(chain, fig, L.necklace, GOLD);
      put(this.body, chain, goldMat);
    }

    // ── Arms, held out to the cards ──
    this.shoulder = SHOULDER * L.build;
    const makeArm = (side: 1 | -1) => {
      const arm = new THREE.Group();
      arm.position.set(side * this.shoulder, 0.55, -0.1);
      const curve = armCurve(side);
      const [cut, bare, cuffs] = [new Batch(), new Batch(), new Batch()];
      const s = outfit.sleeves;
      if (s) cut.add(sleeveUV(sleeve(curve, s.to, s), s), {}, s.color ?? '#ffffff');
      bare.add(s ? forearm(curve, Math.max(0, s.to - 0.05)) : bareArm(curve), {}, skin);
      addHand(bare, side, skin);
      outfit.arm(curve, cuffs);
      put(arm, cut, shirt);
      put(arm, bare, skinMat);
      put(arm, cuffs, trimMat);
      if (L.watch && side < 0) {
        const watch = new Batch();
        addWatch(watch, curve, L.watch);
        put(arm, watch, goldMat);
      }
      this.body.add(arm);
      return arm;
    };
    this.armL = makeArm(-1);
    this.armR = makeArm(1);
    this.leftHand = new THREE.Object3D();
    this.leftHand.position.set(-HAND[0], HAND[1], HAND[2]);
    this.armL.add(this.leftHand);
    this.handAnchor.position.copy(CARDS);
    this.body.add(this.handAnchor);

    // ── Head ──
    this.head.position.y = HEAD_Y;
    this.head.scale.setScalar(L.head);
    const shape = new HeadShape(L.jaw, L.nose);
    const hair = new Batch();
    const paints: SkinPaint[] = [];
    this.addHair(L, shape, hair, paints, skin);
    if (L.stubble) paints.push(stubble(L.hair, 0.42));
    if (L.beard) {
      if (L.beard.style !== 'goatee') paints.push(stubble(L.beard.color, 0.55));
      addBeard(hair, shape, L.beard);
    }
    if (L.mustache) addMoustache(hair, shape, L.mustache.color, L.mustache.shape);
    put(this.head, hair, hairMat);

    const dark = L.glasses === 'wayfarer' || L.glasses === 'shades';
    // (Nobody sees the eyes behind dark glasses.)
    this.eyes = dark ? [] : makeEyes(shape, skinMat, { skin, iris: L.iris, lashes: !!L.lashes });
    this.lidOpen = L.sleepy ? LID.sleepy : LID.open;
    for (const e of this.eyes) this.head.add(e.root);
    const face = new Batch();
    addHead(face, shape, skin, { ears: L.ears, eyes: this.eyes.map((e) => e.root.matrix), paint: (d, tint) => paints.forEach((p) => p(d, tint)) });
    put(this.head, face, skinMat);
    const brows = new Batch();
    addBrows(brows, shape, L.brow, L.browSize);
    this.brows = put(this.head, brows, hairMat, false)!;

    this.smile = L.grin ? grin(shape) : smile(shape, L.lips ?? '#4d1f1c', !!L.lips);
    this.mouth = talkingMouth(shape, L.lips ?? '#7a3028');
    this.mouth.visible = false;
    this.laugh = L.grin ? this.smile : grin(shape);
    this.laugh.visible = !!L.grin;
    this.mouthAnchor.position.set(...LIPS);
    this.head.add(this.smile, this.laugh, this.mouth, this.mouthAnchor);

    if (L.glasses) {
      const [frames, lenses] = [new Batch(), new Batch()];
      addGlasses(frames, lenses, L.glasses, L.frame ?? '#1d1b2e');
      put(this.head, frames, L.glasses === 'shades' || L.glasses === 'wire' ? goldMat : frameMaterial());
      put(this.head, lenses, lensMaterial(L.glasses, L.tint), false);
    }
    if (L.spare) {
      const [frames, lenses] = [new Batch(), new Batch()];
      const onHead = L.spare === 'head';
      for (const b of [frames, lenses]) {
        // Pushed up into the hair, or folded over the open collar.
        if (onHead) b.frame({ at: [0, 0.1, 0.06], turn: [0.84, 0, 0], scale: 1.2 });
        else b.frame({ at: [0.1, 0.12, -0.32], turn: [0, 0, 1.35], scale: 0.46 });
      }
      addGlasses(frames, lenses, onHead ? 'shades' : 'wayfarer', onHead ? '#e2b13c' : '#17161d', onHead);
      put(onHead ? this.head : this.body, frames, onHead ? goldMat : frameMaterial());
      put(onHead ? this.head : this.body, lenses, lensMaterial('shades'), false);
    }
    if (L.earrings) {
      const rings = new Batch();
      addEarrings(rings, L.earrings, GOLD);
      put(this.head, rings, goldMat);
    }
    if (L.flower) this.head.add(jasmine());

    this.root.add(this.legs, this.body, this.head);
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      this.ownMeshes.push(o);
      const m = o.material as THREE.Material;
      if (!this.ownMats.includes(m)) this.ownMats.push(m);
    });
    // (Chairs are shared between all who sit, so the chair is not the avatar's own.)
    if (style.chair !== false) this.root.add(buildChair());
    this.blinkAt = performance.now() + 1500 + Math.random() * 3000;
  }

  private addHair(L: Look, shape: HeadShape, b: Batch, paints: SkinPaint[], skin: string) {
    const seed = hashSeed(this.character);
    const grow = (line: Hairline, strength = 0.9) => paints.push(scalp(L.hair, skin, line, strength));
    const bearded = !!L.beard && L.beard.style !== 'goatee';
    switch (L.style) {
      case 'chechia':
        underHat(b, shape, L.hair, { front: 0.6, burn: -0.02, nape: -0.5, ear: 0.26, recede: 0.03 });
        this.head.add(chechia());
        break;
      case 'quiff': {
        const line: Hairline = { front: 0.58, burn: -0.04, nape: -0.55, recede: 0.03 };
        grow(line);
        quiffHair(b, shape, L.hair, line, seed);
        break;
      }
      case 'bald':
        horseshoeHair(b, shape, L.hair);
        break;
      case 'shaved':
        // Only a shadow at the sides.
        paints.push((d, tint) => {
          const side = smoothstep(0.62, 0.46, d.y) * smoothstep(-0.42, -0.3, d.y) * smoothstep(-0.36, -0.24, d.z);
          scalp(L.hair, skin, { front: -1, burn: -1, nape: -1, ear: -1 }, 0.42 * side)(d, tint);
        });
        break;
      case 'cap':
        underHat(b, shape, L.hair, { front: 0.6, burn: -0.02, nape: -0.55 });
        this.head.add(ballCap(L.accent, L.hair));
        break;
      case 'bun':
        bunHair(b, shape, L.hair);
        break;
      case 'scarf': {
        const [scarf, fall] = headscarf(shape, L.accent, HEAD_Y);
        this.head.add(scarf);
        this.body.add(fall);
        break;
      }
      case 'curls':
        grow({ front: 0.62, burn: -0.3, nape: -0.7, ear: -0.42, arch: 0.06 });
        cloudHair(b, shape, L.hair, seed);
        break;
      case 'long':
        longHair(b, shape, L.hair, seed);
        break;
      case 'mane':
        maneHair(b, shape, L.hair, seed);
        break;
      case 'crop': {
        const crop = L.crop ?? { front: 0.66, volume: 0.08 };
        const line = cropLine(crop, bearded);
        grow(line);
        if (L.hat) underHat(b, shape, L.hair, line);
        else cropHair(b, shape, L.hair, crop, line, seed);
        break;
      }
      case 'curly': {
        const curly = L.curly ?? { size: 0.2, lift: 0.1, front: 0.62 };
        const line = cropLine(curly, bearded);
        grow(line);
        curlyHair(b, shape, L.hair, curly, line, seed);
        break;
      }
    }
    if (L.hat) this.head.add(strawHat(L.accent));
  }

  setColor(color: string) {
    this.shirtMat?.color.set(color);
  }

  /** Mouth opening driven by voice level (0..1). */
  setTalking(level: number) {
    this.talkTarget = Math.min(1, level);
  }

  /** The hands close in on a hand of cards this wide (half of it; null when it is empty). */
  setHolding(halfWidth: number | null) {
    const inwards = halfWidth === null ? 0 : (this.shoulder - halfWidth + 0.07) / REACH;
    this.squeezeTarget = Math.max(0, Math.asin(Math.min(1, inwards)) - INWARDS);
  }

  /** The left hand takes hold of `grip` (on the cup, or the chicha's mouthpiece) and the eyes close with delight. */
  setSipping(on: boolean, grip?: THREE.Object3D) {
    this.sipTarget = on ? 1 : 0;
    if (grip) this.grip = grip;
  }

  /** Round "o" mouth while blowing out chicha smoke. */
  setBlowing(on: boolean) {
    this.puffTarget = on ? 1 : 0;
  }

  /** Centre of the head, in world space. */
  headCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return this.head.getWorldPosition(out);
  }

  /** Turn the head toward a world point. */
  lookAt(worldTarget: THREE.Vector3 | null) {
    if (!worldTarget) {
      this.headYawTarget = 0;
      return;
    }
    const local = this.root.worldToLocal(worldTarget.clone());
    // Forward is −Z in avatar space.
    this.headYawTarget = THREE.MathUtils.clamp(Math.atan2(-local.x, -local.z), -0.7, 0.7);
  }

  celebrate() {
    void animator.run({
      duration: 900,
      ease: ease.linear,
      update: (t) => {
        this.hop = Math.sin(t * Math.PI * 2) * (1 - t) * 0.9;
        this.hop = Math.abs(this.hop);
        this.armsUp = Math.sin(t * Math.PI);
      },
    });
  }

  nod() {
    void animator.run({
      duration: 500,
      ease: ease.linear,
      update: (t) => {
        this.hop = Math.sin(t * Math.PI) * 0.25;
      },
    });
  }

  /** Dims the avatar (away / empty seat preview); true if that changed it. */
  setFaded(faded: boolean): boolean {
    if (faded === this.ghosts.length > 0) return false;
    for (const m of this.ownMats) {
      // (Glasses are see-through already.)
      const base = m.userData as { transparent?: boolean };
      base.transparent ??= m.transparent;
      m.transparent = faded || base.transparent;
      m.opacity = faded ? 0.42 : 1;
      m.needsUpdate = true;
    }
    if (faded) {
      this.ghosts = this.ownMeshes
        .filter((o) => !(o.material as THREE.Material).userData.transparent)
        .map((o) => {
          const g = new THREE.Mesh(o.geometry, depthOnly);
          g.renderOrder = 5;
          g.raycast = () => {};
          o.add(g);
          return g;
        });
    } else {
      for (const g of this.ghosts) g.removeFromParent();
      this.ghosts = [];
    }
    return true;
  }

  update(dt: number, time: number) {
    // Breathing & idle sway.
    const breathe = Math.sin(time * 1.7 + this.bobPhase);
    this.body.scale.y = 1 + breathe * 0.012;
    this.body.position.y = this.hop;
    this.legs.position.y = this.hop * 0.6;
    this.head.position.y = HEAD_Y + breathe * 0.04 + this.hop;
    this.headYaw += (this.headYawTarget - this.headYaw) * Math.min(1, dt * 4);
    this.sip += (this.sipTarget - this.sip) * Math.min(1, dt * 7);
    this.puff += (this.puffTarget - this.puff) * Math.min(1, dt * 10);
    const sip = this.sip;
    // While drinking, look at the cup rather than at the table.
    this.head.rotation.y = this.headYaw * (1 - sip) + Math.sin(time * 0.6 + this.bobPhase) * 0.05;
    this.head.rotation.z = Math.sin(time * 0.9 + this.bobPhase) * 0.03;

    const up = this.armsUp;
    const now = performance.now();
    if (this.eyes.length) {
      // Blink (and close the eyes with delight while sipping).
      let shut = 0;
      if (now > this.blinkAt) {
        const k = (now - this.blinkAt) / 150;
        shut = k < 1 ? 1 - Math.abs(1 - k * 2) : 0;
        if (k >= 1) this.blinkAt = now + 2200 + Math.random() * 3500;
      }
      shut = Math.max(shut, sip);
      // The eyes get there before the head does; now and then they wander.
      if (now > this.glanceAt) {
        this.glance = Math.random() < 0.4 ? (Math.random() - 0.5) * 0.5 : 0;
        this.glanceAt = now + 900 + Math.random() * 2600;
      }
      const lead = THREE.MathUtils.clamp((this.headYawTarget - this.headYaw) * 0.8 + this.glance, -0.42, 0.42);
      this.eyes.forEach((e, i) => {
        e.lid.rotation.x = THREE.MathUtils.lerp(this.lidOpen, LID.shut, shut);
        const straight = i ? 0.14 : -0.14;
        e.ball.rotation.y += (straight + lead - e.ball.rotation.y) * Math.min(1, dt * 16);
      });
    }

    // Talking (or smoke-blowing) mouth; cheering is all laughter.
    this.talk += (this.talkTarget - this.talk) * Math.min(1, dt * 18);
    const voice = this.talk;
    const blow = this.puff;
    const open = voice > 0.04 || blow > 0.05;
    const laughing = !open && up > 0.08;
    this.mouth.visible = open;
    this.smile.visible = !open && !laughing;
    this.laugh.visible = laughing || (this.laugh === this.smile && !open);
    if (blow > 0.05) this.mouth.scale.set(0.55 + blow * 0.05, 0.12 + blow * 0.45, 1);
    else this.mouth.scale.set(1.1, 0.08 + voice * 0.75, 1);
    const raised = 0.05 * Math.max(sip, up, blow) + 0.04 * this.talk;
    this.brows.position.set(0, raised, 0);
    // Head tips back a little to drink.
    this.head.rotation.x = (open && blow < 0.05 ? -voice * 0.06 : 0) + sip * 0.18;

    // Arms: cheering throws them up and apart (one hand stays with the cards, if there are any).
    const free = this.handAnchor.children.length ? 0 : up;
    this.squeeze += (this.squeezeTarget - this.squeeze) * Math.min(1, dt * 9);
    const turn = this.squeeze;
    this.armL.rotation.set(up * 1.9, up * 0.62 - turn, 0);
    this.armR.rotation.set(free * 1.9, turn - free * 0.62, 0);
    // (Turned in, the hands are nearer the chest, and the cards with them.)
    this.handAnchor.position.z = CARDS.z + REACH * (Math.cos(INWARDS) - Math.cos(INWARDS + turn));
    this.armL.scale.setScalar(1);
    if (sip > 0.002 && this.grip) {
      // Drinking takes the left hand to the cup, wherever that is on its way (a little stretch goes unseen).
      const to = this.body.worldToLocal(this.grip.getWorldPosition(tmpV)).sub(this.armL.position);
      const reach = to.length();
      this.armL.quaternion.slerp(tmpQ.setFromUnitVectors(GRASP_DIR, to.divideScalar(reach)), sip);
      this.armL.scale.setScalar(THREE.MathUtils.lerp(1, THREE.MathUtils.clamp(reach / GRASP.length(), 0.8, 1.25), sip));
    }
  }

  /** Frees GPU resources (textures and shapes that others use too are kept). */
  dispose() {
    this.setFaded(false);
    for (const o of this.ownMeshes) if (!o.geometry.userData.shared) o.geometry.dispose();
    for (const m of this.ownMats) {
      if (!m.userData.shared) (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  }
}
