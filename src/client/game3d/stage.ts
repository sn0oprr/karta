import * as THREE from 'three';
import { addLightRig, castShadows, environmentMap, setShadowMapSize, setShadowTaps, setupRenderer } from './look';
import { PostPipeline, canPostProcess } from './post';
import { Governor, type Quality, type Tier, isTier, pickTier, pixelRatioFor, qualityFor, setDetail } from './quality';
import { compileFor, drawByShader, keepPrograms } from './shaders';
import { animator } from './tween';
import type { Rect } from './viewFit';

export type FrameCallback = (dt: number, time: number) => void;

/** Where to measure what covers the 3D view from. */
export interface OverlaySource {
  hud: () => Rect[];
  panel: () => Rect | null;
}

/** Least time between frames at 30 a second (a little under it: displays are not that punctual). */
const SPARING_MS = 1000 / 30 - 4;
/** The full rate goes on this long after the last thing that moved: heads turn on, a light still opens. */
const LINGER_MS = 600;

const sameRect = (a: Rect, b: Rect) =>
  Math.abs(a.left - b.left) < 2 && Math.abs(a.top - b.top) < 2 && Math.abs(a.right - b.right) < 2 && Math.abs(a.bottom - b.bottom) < 2;

/** Renderer, scene, camera, lights and the render loop. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly container: HTMLElement;
  private callbacks = new Set<FrameCallback>();
  private resizeCallbacks = new Set<(w: number, h: number) => void>();
  private layoutCallbacks = new Set<() => void>();
  private overlaySource: OverlaySource | null = null;
  private overlayCheckedAt = 0;
  private resizeTimer: ReturnType<typeof setTimeout> | null = null;
  /** When the pending resize callbacks were first scheduled (they run at least this often while resizing). */
  private resizePendingSince = 0;
  /** The size the resize callbacks last saw. */
  private notifiedW = 0;
  private notifiedH = 0;
  /** When a frame was last asked for, and last drawn. */
  private asked = performance.now();
  private last = performance.now();
  private running = false;
  private drawn = 0;
  private shadowsAt = -Infinity;
  private awakeUntil = 0;
  /** A phone or a tablet: it runs on a battery, in somebody's hand. */
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  /** Nothing is drawn until the shaders are ready (see `prepare`). */
  preparing = false;
  private shakeAmount = 0;
  private shakeOffset = new THREE.Vector3();
  /** Null where the browser cannot draw into floating-point images: the scene then goes straight to the screen. */
  private readonly post: PostPipeline | null;
  private readonly governor: Governor | null;
  private quality: Quality;
  width = 1;
  height = 1;
  /** Screen boxes (CSS px) covered by the HUD, refreshed on resize and twice a second. */
  overlay: Rect[] = [];
  /** A panel that takes a side of the screen for itself (the lobby), measured along with them. */
  panel: Rect | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const post = canPostProcess();
    // (With post-processing the scene's own image is the smoothed one, not the canvas. Phones have just the one GPU, and
    // Safari on iOS 17 could draw several times slower when asked for a fast one: webkit.org/b/276959)
    this.renderer = new THREE.WebGLRenderer({ antialias: !post, powerPreference: this.touch ? 'default' : 'high-performance' });
    const forced = new URLSearchParams(location.search).get('gfx');
    const tier = pickTier({
      forced,
      touch: this.touch,
      cores: navigator.hardwareConcurrency || 0,
      gpu: this.gpuName(),
    });
    // A tier asked for in the address stays; otherwise the frame rate has the last word.
    this.governor = isTier(forced) ? null : new Governor(tier, (q) => this.applyQuality(q));
    this.quality = qualityFor(tier);
    setDetail(tier);
    this.announceTier();
    setShadowTaps(this.quality.shadowTaps);
    setupRenderer(this.renderer, true);
    this.renderer.shadowMap.autoUpdate = false;
    drawByShader(this.renderer);
    this.renderer.domElement.className = 'stage-canvas';
    container.appendChild(this.renderer.domElement);
    this.post = post ? new PostPipeline(this.renderer, this.quality) : null;

    this.camera = new THREE.PerspectiveCamera(40, 1, 0.5, 420);
    this.camera.position.set(0, 12, 11);
    this.camera.lookAt(0, 0, 0);
    this.scene.add(this.camera);

    this.sun = addLightRig(this.scene).sun;
    castShadows(this.sun, this.quality.shadowMap);
    this.scene.environment = environmentMap(this.renderer);

    // Mobile toolbars and rotations resize the visual viewport, sometimes in several steps.
    const changed = () => this.viewportChanged();
    window.addEventListener('resize', changed);
    // Some browsers report a rotation before the new size: look again once it has landed.
    window.addEventListener('orientationchange', () => {
      changed();
      setTimeout(changed, 350);
    });
    window.visualViewport?.addEventListener('resize', changed);
    this.applySize();
    this.resize();
  }

  /**
   * The drawing buffer and the camera's aspect follow the new size at once (so nothing is drawn
   * stretched), while the costlier layout work (camera fit, hand, labels) waits for the size to
   * settle. Events that leave the size as it was (pinch-zoom, an on-screen keyboard over the page)
   * only re-measure the HUD.
   */
  private viewportChanged() {
    if (this.applySize() || this.resizeTimer) this.scheduleResize();
    else this.refreshOverlay();
  }

  /** Sizes the renderer and the camera to the container; true if the size changed. */
  private applySize(): boolean {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    if (w === this.width && h === this.height) return false;
    this.width = w;
    this.height = h;
    this.sizeBuffers();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    return true;
  }

  private sizeBuffers() {
    this.renderer.setPixelRatio(pixelRatioFor(this.quality, this.width, this.height, window.devicePixelRatio || 1));
    this.renderer.setSize(this.width, this.height, false);
    this.post?.setSize(this.renderer.domElement.width, this.renderer.domElement.height);
  }

  private gpuName(): string {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  }

  /** How much is being spent on the picture. */
  get tier(): Tier {
    return this.quality.tier;
  }

  /** Lets the stylesheet save its costlier effects (glass that blurs the scene behind it) for fast devices. */
  private announceTier() {
    document.documentElement.dataset.gfx = this.quality.tier;
  }

  /** The device cannot keep up: draw less. */
  private applyQuality(q: Quality) {
    const taps = q.shadowTaps !== this.quality.shadowTaps;
    this.quality = q;
    this.announceTier();
    this.post?.configure(q);
    setShadowMapSize(this.sun, q.shadowMap);
    this.shadowsAt = -Infinity;
    this.sizeBuffers();
    if (!taps) return;
    // Shaders already compiled keep their old, dearer shadows until a define tells them apart.
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        mat.defines = { ...mat.defines, SHADOW_TAPS: q.shadowTaps };
        mat.needsUpdate = true;
      }
    });
  }

  /** Where the scenery starts to soften: `start` units from the camera, fully soft `span` further. */
  setBackground(start: number, span: number) {
    this.post?.setBackground(start, span);
  }

  /**
   * Something moves, or is about to (a card, the camera, a finger on the table): draw at the full rate for a while.
   * In between, when only the breeze moves, a phone draws every other frame and leaves the shadows alone most of the
   * time. Nobody sees that, and it keeps the phone cool: a hot one slows down, and the game with it.
   */
  wake(ms = LINGER_MS) {
    this.awakeUntil = Math.max(this.awakeUntil, performance.now() + ms);
  }

  /** Something heavy just loaded: do not judge the device by the next few frames. */
  settle() {
    this.governor?.settle(performance.now());
  }

  private scheduleResize() {
    const now = performance.now();
    if (this.resizeTimer) clearTimeout(this.resizeTimer);
    else this.resizePendingSince = now;
    // Trailing debounce, but a window dragged for a while still re-lays out a few times a second.
    const wait = now - this.resizePendingSince > 250 ? 0 : 90;
    this.resizeTimer = setTimeout(() => {
      this.resizeTimer = null;
      this.applySize();
      this.resize();
    }, wait);
  }

  onFrame(cb: FrameCallback): () => void {
    this.callbacks.add(cb);
    return () => this.callbacks.delete(cb);
  }

  onResize(cb: (w: number, h: number) => void): () => void {
    this.resizeCallbacks.add(cb);
    cb(this.width, this.height);
    return () => this.resizeCallbacks.delete(cb);
  }

  /** Called when the HUD layout changes (not on plain resizes, which `onResize` covers). */
  onLayout(cb: () => void): () => void {
    this.layoutCallbacks.add(cb);
    return () => this.layoutCallbacks.delete(cb);
  }

  /** Where to measure the HUD from (screen boxes the 3D view should keep its content out of). */
  setOverlaySource(source: OverlaySource) {
    this.overlaySource = source;
    this.refreshOverlay(true);
  }

  /**
   * Composes the view for a part of the screen; the rest of the picture goes on around it. Null: for all of
   * it. (Lasts until the next resize: whoever moves the camera calls it every frame.)
   */
  compose(area: Rect | null) {
    const cam = this.camera;
    if (area) {
      cam.setViewOffset(area.right - area.left, area.bottom - area.top, -area.left, -area.top, this.width, this.height);
      return;
    }
    cam.view = null;
    cam.aspect = this.width / this.height;
    cam.updateProjectionMatrix();
  }

  /** Re-measures the HUD; true (and listeners told unless `quiet`) if it moved. */
  refreshOverlay(quiet = false): boolean {
    this.overlayCheckedAt = performance.now();
    const next = this.overlaySource?.hud() ?? [];
    const panel = this.overlaySource?.panel() ?? null;
    const prev = this.overlay;
    const samePanel = panel && this.panel ? sameRect(panel, this.panel) : panel === this.panel;
    if (samePanel && next.length === prev.length && next.every((r, i) => sameRect(r, prev[i]!))) return false;
    this.overlay = next;
    this.panel = panel;
    if (!quiet) for (const cb of this.layoutCallbacks) cb();
    return true;
  }

  /** Re-lays out for the current size: the HUD boxes, then everyone listening to `onResize`. */
  private resize() {
    const w = this.width;
    const h = this.height;
    if (w === this.notifiedW && h === this.notifiedH) {
      // Back to the size already laid out (e.g. a toolbar shown and hidden again).
      this.refreshOverlay();
      return;
    }
    this.notifiedW = w;
    this.notifiedH = h;
    this.wake();
    this.refreshOverlay(true);
    for (const cb of this.resizeCallbacks) cb(w, h);
  }

  /** Small camera shake (e.g. on a chkobba). */
  shake(amount = 0.18) {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.asked = this.last = performance.now();
    this.settle();
    this.renderer.setAnimationLoop((now: number) => this.frame(now));
  }

  /**
   * Gets the shaders of the whole scene ready before it is first drawn. (Drawing at once would wait for them
   * one by one, with the page standing still.)
   */
  async prepare(): Promise<void> {
    this.preparing = true;
    try {
      await (this.post ? this.post.compile(this.scene, this.camera) : compileFor(this.renderer, this.scene, this.camera, { spell: Infinity }));
    } finally {
      this.preparing = false;
      this.settle();
    }
  }

  /**
   * Shows something that has just come into the scene (or changed its materials) once its shaders are ready. They mostly
   * are, from the splash or an earlier table. If not, and it were drawn all the same, the page would stand still for them.
   */
  introduce(object: THREE.Object3D) {
    if (!this.drawn) return; // (the splash is still up, and waits for everything)
    object.visible = false;
    void compileFor(this.renderer, object, this.camera, { scene: this.scene, target: this.post?.target }).then(() => {
      object.visible = true;
      this.settle();
      this.wake();
    });
  }

  private frame(now: number) {
    this.governor?.frame(now, now - this.asked, this.asked !== this.last);
    this.asked = now;
    if (animator.busy || this.shakeAmount > 0) this.wake();
    const awake = now < this.awakeUntil;
    if (!awake && this.governor?.wantsRest) return;
    if ((this.quality.steady || (this.touch && !awake)) && now - this.last < SPARING_MS) return;
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    animator.tick(now);
    // (Not while a resize is pending: it re-measures the HUD itself, with the size to match.)
    if (now - this.overlayCheckedAt > 500 && !this.resizeTimer) this.refreshOverlay();
    for (const cb of this.callbacks) cb(dt, now / 1000);
    // Shake is applied only for the duration of the render so camera controllers stay unaffected.
    const shaking = this.shakeAmount > 0.002;
    if (shaking) {
      this.shakeOffset.set(
        (Math.random() - 0.5) * this.shakeAmount,
        (Math.random() - 0.5) * this.shakeAmount,
        (Math.random() - 0.5) * this.shakeAmount,
      );
      this.camera.position.add(this.shakeOffset);
      this.shakeAmount *= Math.pow(0.015, dt);
    } else this.shakeAmount = 0;
    this.draw(now, awake);
    if (shaking) this.camera.position.sub(this.shakeOffset);
  }

  private draw(now: number, awake: boolean) {
    if (this.preparing) return;
    const { shadowEvery, shadowRest } = this.quality;
    const due = awake ? this.drawn % shadowEvery === 0 : now - this.shadowsAt >= shadowRest;
    if (due) this.shadowsAt = now;
    this.drawn++;
    this.renderer.shadowMap.needsUpdate = due;
    if (this.post) this.post.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
    keepPrograms(this.renderer);
  }

  /** Projects a world position to CSS pixels (x, y) — z > 1 means behind the camera. */
  project(world: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(world).project(this.camera);
    const x = (out.x * 0.5 + 0.5) * this.width;
    const y = (-out.y * 0.5 + 0.5) * this.height;
    return out.set(x, y, out.z);
  }
}
