import * as THREE from 'three';
import type { Suit } from '../../shared/cards';
import { turned } from './batch';
import { drawSuit } from './cardArt';
import { BRASS, canvasTexture, contactShade, glazed, makeCanvas, metal } from './materials';

const RADIUS = 0.5;

/** The medallion's face: the suit on cream enamel inside a blue ring (same art as the cards). */
function faceCanvas(suit: Suit): HTMLCanvasElement {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  const m = S / 2;
  const disc = (r: number, fill: string | CanvasGradient) => {
    ctx.beginPath();
    ctx.arc(m, m, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  disc(m, '#1f4f9e');
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(m + Math.cos(a) * (m - 13), m + Math.sin(a) * (m - 13), i % 2 ? 3 : 5, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? '#ffffff' : '#f0c767';
    ctx.fill();
  }
  disc(m - 26, '#e2b04a');
  const enamel = ctx.createRadialGradient(m, m * 0.8, 10, m, m, m - 30);
  enamel.addColorStop(0, '#fffdf6');
  enamel.addColorStop(1, '#f8e9cd');
  disc(m - 31, enamel);
  drawSuit(ctx, suit, m, m + 4, S * 0.5);
  return c;
}

/** The trump token: a gold medallion showing the trump suit, on the table in front of the taker. */
export class TrumpToken {
  readonly root = new THREE.Group();
  private readonly face: THREE.Mesh;
  private readonly faces = new Map<Suit, THREE.MeshPhysicalMaterial>();
  suit: Suit | null = null;

  constructor() {
    // A coin with a raised rim; the enamel lies inside it.
    const coin = new THREE.Mesh(
      turned([[0, 0], [RADIUS - 0.03, 0], [RADIUS, 0.025], [RADIUS, 0.09], [RADIUS - 0.025, 0.12], [RADIUS - 0.06, 0.115], [RADIUS - 0.075, 0.09], [0, 0.09]], 56),
      metal(BRASS),
    );
    coin.castShadow = true;
    this.face = new THREE.Mesh(new THREE.CircleGeometry(RADIUS - 0.07, 48).rotateX(-Math.PI / 2));
    this.face.position.y = 0.094;
    coin.receiveShadow = this.face.receiveShadow = true;
    const shade = contactShade(1.35, 1.35, 0.4);
    shade.position.y = 0.006;
    this.root.add(shade, coin, this.face);
    this.root.visible = false;
  }

  /** Shows the token for `suit` (null hides it). */
  setSuit(suit: Suit | null) {
    this.suit = suit;
    this.root.visible = suit !== null;
    if (!suit) return;
    let face = this.faces.get(suit);
    if (!face) {
      face = glazed('#ffffff', { map: canvasTexture(faceCanvas(suit)), roughness: 0.4 });
      this.faces.set(suit, face);
    }
    this.face.material = face;
  }
}
