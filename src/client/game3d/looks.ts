/**
 * How the café characters look: eight regulars (an old man in a red chechia, the café boss, a grandma
 * in her headscarf…) and the crew, real friends drawn after their portraits (their own hair, beards,
 * glasses and clothes).
 */
import type { CharacterId } from '../../shared/protocol';
import type { Bottoms } from './body';
import type { Beard, Crop, Curly, MoustacheShape } from './hair';
import type { GlassesKind } from './headwear';
import type { Outfit } from './outfits';

export type HairStyle = 'chechia' | 'quiff' | 'bald' | 'shaved' | 'cap' | 'bun' | 'scarf' | 'curls' | 'long' | 'crop' | 'curly' | 'mane';

export interface Look {
  hair: string;
  brow: string;
  /** Brow thickness (1 = normal). */
  browSize: number;
  style: HairStyle;
  /** 1 is a square jaw, 0 a slender one. */
  jaw: number;
  iris: string;
  mustache?: { color: string; shape: MoustacheShape };
  beard?: Beard;
  stubble?: boolean;
  /** Hairline and volume for the 'crop' style. */
  crop?: Crop;
  /** Curls for the 'curly' style. */
  curly?: Curly;
  glasses?: GlassesKind;
  /** Frame colour and lens tint. */
  frame?: string;
  tint?: string;
  /** A second pair: pushed up on the head, or hung on the collar. */
  spare?: 'head' | 'collar';
  earrings?: 'gold' | 'hoop' | 'stud';
  /** Jasmine behind the ear. */
  flower?: boolean;
  lashes?: boolean;
  necklace?: 'khomsa' | 'pearl';
  /** Painted lips. */
  lips?: string;
  /** Cap / headscarf / straw hat colour. */
  accent: string;
  /** A straw sun hat over the hair. */
  hat?: 'straw';
  /** Heavy, half-closed eyelids. */
  sleepy?: boolean;
  /** An open smile with teeth. */
  grin?: boolean;
  /** Head, ear and nose sizes, and torso width (1 = normal). */
  head: number;
  ears: number;
  nose: number;
  build: number;
  /** Their own skin colour (the skin tone picker does not apply). */
  skin?: string;
  outfit: Outfit;
  legs: Bottoms;
  watch?: 'gold' | 'smart';
}

const BASE = {
  hair: '#2b1b14',
  brow: '#2b1b14',
  browSize: 1,
  jaw: 1,
  iris: '#5b3420',
  accent: '#c5162b',
  head: 1,
  ears: 1,
  nose: 1,
  build: 1,
} as const;

const HER = { ...BASE, jaw: 0.35, nose: 0.78, ears: 0.9, lashes: true } as const;

const jeans = (color: string): Bottoms => ({ kind: 'trousers', color, shoes: '#f5f3ee', sole: '#ffffff' });
const trousers = (color: string, shoes: string): Bottoms => ({ kind: 'trousers', color, shoes });

export const LOOKS: Record<CharacterId, Look> = {
  hajj: {
    ...BASE,
    hair: '#d9d4cb',
    brow: '#f6f3ec',
    browSize: 1.5,
    style: 'chechia',
    mustache: { color: '#f6f3ec', shape: 'droopy' },
    glasses: 'round',
    frame: '#2a2230',
    ears: 1.1,
    nose: 1.2,
    build: 1.05,
    outfit: { kind: 'jebba' },
    legs: trousers('#e8dcc3', '#e0ad37'),
  },
  wled: { ...BASE, hair: '#1b1b22', brow: '#1b1b22', browSize: 1.1, style: 'quiff', stubble: true, outfit: { kind: 'striped' }, legs: jeans('#3d5f96') },
  patron: {
    ...BASE,
    hair: '#3a2a20',
    brow: '#1b1b22',
    browSize: 1.35,
    style: 'bald',
    mustache: { color: '#1b1b22', shape: 'handlebar' },
    glasses: 'shades',
    frame: '#e2b13c',
    nose: 1.2,
    build: 1.2,
    outfit: { kind: 'shirt', braces: '#2a2c3a' },
    legs: trousers('#2c2f3d', '#5a3420'),
  },
  sportif: { ...BASE, hair: '#3a2516', brow: '#3a2516', style: 'cap', earrings: 'stud', accent: '#d92f3f', build: 0.96, outfit: { kind: 'tracksuit' }, legs: jeans('#23294a') },
  lella: {
    ...HER,
    style: 'bun',
    browSize: 0.8,
    flower: true,
    earrings: 'gold',
    necklace: 'khomsa',
    lips: '#c2264f',
    build: 0.94,
    outfit: { kind: 'blouse' },
    legs: { kind: 'skirt', color: '#f3e4c8', shoes: '#c98a2e', open: true },
  },
  hajja: {
    ...HER,
    jaw: 0.55,
    hair: '#8a8580',
    brow: '#7d7670',
    browSize: 0.9,
    style: 'scarf',
    glasses: 'round',
    frame: '#3a2a3c',
    lips: '#b04a48',
    accent: '#7b3fa0',
    outfit: { kind: 'cardigan' },
    legs: { kind: 'skirt', color: '#54306e', shoes: '#2a1c33' },
  },
  taleba: {
    ...HER,
    hair: '#4a2c1d',
    brow: '#3a2216',
    browSize: 0.85,
    style: 'curls',
    glasses: 'big',
    frame: '#8a3420',
    earrings: 'stud',
    lips: '#c0566a',
    build: 0.93,
    outfit: { kind: 'schoolgirl' },
    legs: { kind: 'skirt', color: '#2d3658', shoes: '#1d1b22' },
  },
  nejma: {
    ...HER,
    hair: '#6b3e26',
    brow: '#4a2c1d',
    browSize: 0.8,
    iris: '#5f6b32',
    style: 'long',
    spare: 'head',
    earrings: 'hoop',
    necklace: 'pearl',
    lips: '#d92b58',
    build: 0.93,
    outfit: { kind: 'vneck' },
    legs: jeans('#7f9fca'),
  },

  // ── The crew ──
  rafaa: {
    ...BASE,
    skin: '#f2ae78',
    hair: '#3a2e2f',
    brow: '#2a2022',
    browSize: 1.3,
    style: 'crop',
    crop: { front: 0.68, volume: 0.1 },
    beard: { color: '#3a2c28', style: 'full', size: 0.9 },
    mustache: { color: '#3a2c28', shape: 'full' },
    glasses: 'wayfarer',
    frame: '#17161d',
    build: 1.08,
    outfit: { kind: 'puffer', color: '#2b3150', inner: '#1d1b22' },
    legs: jeans('#26262f'),
  },
  nini: {
    ...BASE,
    skin: '#f2ae78',
    hair: '#5a3a26',
    brow: '#3a2416',
    browSize: 1.35,
    style: 'shaved',
    mustache: { color: '#6a4026', shape: 'bushy' },
    glasses: 'rect',
    frame: '#1d1b24',
    tint: '#8a5a32',
    head: 1.06,
    ears: 1.25,
    nose: 1.18,
    build: 1.06,
    outfit: { kind: 'sweater', color: '#2a2731', neck: 'turtle' },
    legs: trousers('#4c4a55', '#2e211b'),
  },
  tha3loub: {
    ...BASE,
    skin: '#f2ae78',
    hair: '#352a2c',
    brow: '#241b1c',
    browSize: 1.45,
    style: 'crop',
    crop: { front: 0.62, volume: 0.2, wave: 0.4 },
    beard: { color: '#2e2426', style: 'full', size: 1.35 },
    mustache: { color: '#2e2426', shape: 'full' },
    sleepy: true,
    ears: 1.1,
    nose: 1.15,
    build: 1.1,
    watch: 'gold',
    outfit: { kind: 'sweater', color: '#2b2730', neck: 'crew' },
    legs: trousers('#34333f', '#4a2f22'),
  },
  ta7foun: {
    ...BASE,
    skin: '#f2ae78',
    hair: '#3b2a24',
    brow: '#2e201b',
    browSize: 1.25,
    style: 'curly',
    curly: { size: 0.16, lift: 0.08, front: 0.66 },
    beard: { color: '#3b2a24', style: 'short' },
    mustache: { color: '#3b2a24', shape: 'full' },
    grin: true,
    glasses: 'rect',
    frame: '#1b1a20',
    nose: 1.15,
    outfit: { kind: 'hoodie', color: '#a6a3aa', inner: '#f5f2ee' },
    legs: jeans('#466797'),
  },
  sn0opr: {
    ...BASE,
    skin: '#f2ae78',
    hair: '#2a1f20',
    brow: '#2a1f20',
    browSize: 1.4,
    style: 'curly',
    curly: { size: 0.185, lift: 0.18, front: 0.6 },
    beard: { color: '#2a1f20', style: 'full', size: 1.25 },
    mustache: { color: '#2a1f20', shape: 'full' },
    spare: 'collar',
    ears: 1.1,
    build: 1.06,
    outfit: { kind: 'polo', color: '#f6f3ee', band: '#2f8a74', strap: '#26242c' },
    legs: { kind: 'trousers', color: '#c3a679', shoes: '#f5f3ee', sole: '#ffffff' },
  },
  bou3ish: {
    ...BASE,
    skin: '#f0aa72',
    hair: '#33292b',
    brow: '#251d1f',
    browSize: 1.2,
    style: 'crop',
    crop: { front: 0.66, volume: 0.16, wave: 1 },
    beard: { color: '#33282a', style: 'short' },
    mustache: { color: '#33282a', shape: 'thin' },
    grin: true,
    build: 1.22,
    outfit: { kind: 'bare' },
    legs: { kind: 'shorts', color: '#1d6fc4', shoes: '#f5f3ee', open: true },
  },
  '7saan': {
    ...BASE,
    skin: '#f2ae78',
    hair: '#3a2b27',
    brow: '#3a2b27',
    browSize: 1.3,
    style: 'curly',
    curly: { size: 0.215, lift: 0.22, front: 0.58 },
    mustache: { color: '#5a3825', shape: 'bushy' },
    glasses: 'rect',
    frame: '#1b1a24',
    nose: 1.2,
    head: 1.04,
    build: 1.1,
    outfit: { kind: 'tee', color: '#1fd3a2' },
    legs: jeans('#3a5580'),
  },
  habboub: {
    ...BASE,
    skin: '#efb48c',
    hair: '#271c1a',
    brow: '#271c1a',
    browSize: 1.1,
    jaw: 0.75,
    style: 'curly',
    curly: { size: 0.19, lift: 0.5, front: 0.58 },
    beard: { color: '#3a2620', style: 'goatee' },
    mustache: { color: '#3a2620', shape: 'thin' },
    glasses: 'wire',
    frame: '#4a4750',
    tint: '#e3b9d4',
    build: 0.95,
    watch: 'smart',
    outfit: { kind: 'sweater', color: '#ad8a70', neck: 'crew' },
    legs: trousers('#54443a', '#2b211c'),
  },
  gratos: {
    ...BASE,
    skin: '#d49a6e',
    hair: '#1f1b22',
    brow: '#1f1b22',
    browSize: 1.3,
    style: 'curly',
    curly: { size: 0.15, lift: 0.07, front: 0.58 },
    beard: { color: '#231d20', style: 'full', size: 1.05 },
    mustache: { color: '#231d20', shape: 'full' },
    glasses: 'wayfarer',
    frame: '#141318',
    build: 1.08,
    outfit: { kind: 'vest', color: '#d22237', stripes: ['#f7c51a', '#d4152d'], sleeves: '#24212a' },
    legs: { kind: 'trousers', color: '#28252f', shoes: '#d22237', sole: '#ffffff' },
  },
  birrrraa3: {
    ...BASE,
    skin: '#f0a56e',
    hair: '#1e191a',
    brow: '#1e191a',
    browSize: 1.5,
    style: 'crop',
    crop: { front: 0.74, volume: 0.04 },
    hat: 'straw',
    accent: '#e2a04c',
    beard: { color: '#1e191a', style: 'full', size: 1.0 },
    mustache: { color: '#1e191a', shape: 'full' },
    nose: 1.15,
    build: 1.08,
    outfit: { kind: 'hawaiian', color: '#3f9f3a', print: '#f3f6ec' },
    legs: { kind: 'shorts', color: '#cdb282', shoes: '#6a4327', open: true },
  },
  snoussi: {
    ...BASE,
    skin: '#f0a874',
    hair: '#2a1d1a',
    brow: '#2a1d1a',
    browSize: 1.45,
    jaw: 0.8,
    style: 'mane',
    beard: { color: '#4a2f23', style: 'goatee', size: 0.9 },
    nose: 1.1,
    build: 1.02,
    watch: 'smart',
    outfit: { kind: 'jersey', color: '#1f4fe0', panel: '#1a1f4f', mark: '#f7f7f5' },
    legs: jeans('#20264f'),
  },
};
