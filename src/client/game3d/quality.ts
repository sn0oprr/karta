/**
 * How much the 3D view may spend per frame. A tier is picked from what the device says about itself,
 * then the governor watches real frame times and steps down when the device cannot keep up.
 */

export type Tier = 'high' | 'medium' | 'low';

export interface Quality {
  tier: Tier;
  /** Most device pixels drawn per CSS pixel. */
  pixelRatio: number;
  /** Most pixels drawn in all: big screens are drawn a little under their full density. */
  maxPixels: number;
  /** Multisampling of the scene (edges stay clean without a blur filter). */
  msaa: number;
  /** Contact shading where surfaces meet (needs the depth buffer). */
  ao: boolean;
  /** Softens the scenery beyond the table (needs the depth buffer). */
  depthOfField: boolean;
  bloom: boolean;
  shadowMap: number;
  /** Samples taken in the shadow map: more of them make a smoother penumbra. */
  shadowTaps: number;
  /** The shadows are redrawn every so many frames: soft as they are, nobody sees them lag. */
  shadowEvery: number;
}

const TIERS: Record<Tier, Quality> = {
  high: { tier: 'high', pixelRatio: 2, maxPixels: 4.8e6, msaa: 4, ao: true, depthOfField: true, bloom: true, shadowMap: 2048, shadowTaps: 14, shadowEvery: 1 },
  medium: { tier: 'medium', pixelRatio: 2, maxPixels: 1.7e6, msaa: 4, ao: false, depthOfField: false, bloom: true, shadowMap: 1536, shadowTaps: 9, shadowEvery: 2 },
  low: { tier: 'low', pixelRatio: 1.35, maxPixels: 0.9e6, msaa: 2, ao: false, depthOfField: false, bloom: false, shadowMap: 1024, shadowTaps: 5, shadowEvery: 3 },
};

/**
 * How finely the scene is made, against a desktop's: a phone should neither wait for nor keep what its
 * screen cannot show. Chosen once, before anything is built.
 */
export const detail = {
  /** Size of the big drawn textures. */
  texture: 1,
  /** How many points make a curve: the characters', the ironwork's. */
  shape: 1,
  /** How many leaves and petals (fewer are bigger, so that they cover as much). */
  leaves: 1,
};

const DETAIL: Record<Tier, typeof detail> = {
  high: { texture: 1, shape: 1, leaves: 1 },
  medium: { texture: 0.5, shape: 0.72, leaves: 0.9 },
  low: { texture: 0.5, shape: 0.6, leaves: 0.6 },
};

export function setDetail(tier: Tier) {
  Object.assign(detail, DETAIL[tier]);
}

const ORDER: Tier[] = ['high', 'medium', 'low'];

export function isTier(v: unknown): v is Tier {
  return v === 'high' || v === 'medium' || v === 'low';
}

export function qualityFor(tier: Tier): Quality {
  return { ...TIERS[tier] };
}

/** Device pixels to draw per CSS pixel, for a view of this size. */
export function pixelRatioFor(q: Quality, width: number, height: number, devicePixelRatio: number): number {
  return Math.min(devicePixelRatio, q.pixelRatio, Math.sqrt(q.maxPixels / Math.max(1, width * height)));
}

export interface DeviceHints {
  /** `?gfx=high|medium|low` pins a tier (and stops the governor). */
  forced: string | null;
  /** A phone or a tablet: a coarse pointer as the main one. */
  touch: boolean;
  /** Logical processors, 0 when unknown. */
  cores: number;
  /** The GPU's name, when the browser tells. */
  gpu: string;
}

/** The tier to start from. */
export function pickTier(d: DeviceHints): Tier {
  if (isTier(d.forced)) return d.forced;
  // No GPU at all: the browser draws on the processor.
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(d.gpu)) return 'low';
  if (d.touch) return d.cores > 0 && d.cores <= 4 ? 'low' : 'medium';
  return d.cores > 0 && d.cores <= 2 ? 'medium' : 'high';
}

/** Frames looked at before judging, and the pause after a change (shaders compile, textures upload). */
const WINDOW = 70;
const SETTLE_MS = 2500;
/** A steady 45 frames a second is the least the table should run at. */
const TOO_SLOW_MS = 1000 / 45;
/** Longer gaps are not drawing: a hidden tab, a debugger, a garbage collection. */
const IGNORE_MS = 250;

/**
 * Watches frame times and asks for less when most frames of a window are late: first fewer pixels,
 * then a lower tier. It only ever steps down, so the picture never flickers between two settings.
 */
export class Governor {
  private times: number[] = [];
  private quietUntil = 0;
  private scale = 1;

  constructor(
    private tier: Tier,
    private readonly apply: (q: Quality) => void,
  ) {}

  /** Ignore the next moments: something heavy just loaded. */
  settle(now: number) {
    this.times.length = 0;
    this.quietUntil = now + SETTLE_MS;
  }

  get quality(): Quality {
    const q = qualityFor(this.tier);
    q.pixelRatio *= this.scale;
    q.maxPixels *= this.scale * this.scale;
    return q;
  }

  frame(now: number, deltaMs: number) {
    if (now < this.quietUntil || deltaMs > IGNORE_MS) return;
    this.times.push(deltaMs);
    if (this.times.length < WINDOW) return;
    const sorted = this.times.sort((a, b) => a - b);
    // The slower third of the frames decides: one hiccup is no reason to degrade.
    const typical = sorted[Math.floor(WINDOW * 0.66)]!;
    this.times = [];
    if (typical <= TOO_SLOW_MS) return;
    if (this.scale > 0.8) this.scale = 0.78;
    else {
      const next = ORDER[ORDER.indexOf(this.tier) + 1];
      if (!next) return;
      this.tier = next;
      this.scale = 1;
    }
    this.settle(now);
    this.apply(this.quality);
  }
}
