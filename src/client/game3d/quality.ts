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
  /** While nothing moves but somebody's breath, they are redrawn no sooner than this (ms). */
  shadowRest: number;
  /** Draws 30 frames a second at most: an even pace, where a faster one would come in fits and starts. */
  steady: boolean;
}

const TIERS: Record<Tier, Quality> = {
  high: { tier: 'high', pixelRatio: 2, maxPixels: 4.8e6, msaa: 4, ao: true, depthOfField: true, bloom: true, shadowMap: 2048, shadowTaps: 14, shadowEvery: 1, shadowRest: 0, steady: false },
  medium: { tier: 'medium', pixelRatio: 2, maxPixels: 1.7e6, msaa: 4, ao: false, depthOfField: false, bloom: true, shadowMap: 1536, shadowTaps: 9, shadowEvery: 2, shadowRest: 250, steady: false },
  low: { tier: 'low', pixelRatio: 1.35, maxPixels: 0.9e6, msaa: 2, ao: false, depthOfField: false, bloom: false, shadowMap: 1024, shadowTaps: 5, shadowEvery: 3, shadowRest: 250, steady: false },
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
  /** Logical processors, 0 when unknown. (Safari only ever says 4 or 8: every iPhone has 4, whatever it can do.) */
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
/** Idle frames that tell how often the display asks for one at all. */
const REST = 5;

/** The value that a share `at` (0…1) of the list lies below. */
const quantile = (list: number[], at: number) => [...list].sort((a, b) => a - b)[Math.floor(list.length * at)]!;

/**
 * Watches frame times and asks for less when most frames of a window are late: first fewer pixels,
 * then a lower tier, at last fewer frames. It only ever steps down, so the picture never flickers
 * between two settings.
 *
 * Late frames may be the display's own doing: iPhones ask for 30 a second and no more in Low Power
 * Mode, and when they run hot. A poorer picture would not make those come any sooner, so before it
 * takes anything away the governor has the stage hold still for a moment, and times the display alone.
 */
export class Governor {
  /** Time to the next frame, after one that was drawn… */
  private times: number[] = [];
  /** …and after one that was not. */
  private own: number[] = [];
  /** How far apart the display's own frames are, as last timed (0: not yet). */
  private pace = 0;
  private quietUntil = 0;
  private scale = 1;
  private steady = false;
  /** Wants a few frames in which nothing is drawn, as soon as nothing is moving. */
  wantsRest = false;

  constructor(
    private tier: Tier,
    private readonly apply: (q: Quality) => void,
  ) {}

  /** Ignore the next moments: something heavy just loaded. */
  settle(now: number) {
    this.times = [];
    this.own = [];
    this.wantsRest = false;
    this.quietUntil = now + SETTLE_MS;
  }

  get quality(): Quality {
    const q = qualityFor(this.tier);
    q.pixelRatio *= this.scale;
    q.maxPixels *= this.scale * this.scale;
    q.steady = this.steady;
    return q;
  }

  /** The display asks for a frame, `deltaMs` after the last time. `idle`: nothing was drawn then. */
  frame(now: number, deltaMs: number, idle = false) {
    if (this.steady || now < this.quietUntil || deltaMs > IGNORE_MS) return;
    if (idle) this.own.push(deltaMs);
    else if (this.times.length < WINDOW) this.times.push(deltaMs);
    if (this.times.length < WINDOW) return;
    // The slower third of the frames decides: one hiccup is no reason to degrade.
    const typical = quantile(this.times, 0.66);
    const timed = this.own.length >= REST;
    if (timed) this.pace = quantile(this.own, 0.5);
    const late = typical > Math.max(TOO_SLOW_MS, this.pace * 1.35);
    this.wantsRest = late && !timed;
    if (this.wantsRest) return;
    this.times = [];
    this.own = [];
    if (!late) return;
    if (this.scale > 0.8) this.scale = 0.78;
    else {
      const next = ORDER[ORDER.indexOf(this.tier) + 1];
      if (next) {
        this.tier = next;
        this.scale = 1;
      } else this.steady = true;
    }
    this.settle(now);
    this.apply(this.quality);
  }
}
