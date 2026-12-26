/**
 * A small second renderer for the café menu: character portraits, and a live preview of "you" (your
 * character, skin, shirt and order) that sips when you tap it. It is lit like the terrace.
 *
 * It only ever works for what is on screen. A phone shows the café menu further down than most players
 * scroll, and would otherwise build a second scene, shaders and all, just as it sits down at the table.
 */
import * as THREE from 'three';
import { AVATAR_COLORS, type CharacterId, type DrinkId, isCrew } from '../../shared/protocol';
import { CREW_PORTRAITS } from '../crewPortraits';
import { Avatar } from './avatar';
import { DrinkProp, avatarDrinker, performSip } from './drinks';
import { FLOOR_Y } from './environment';
import { bistroTable } from './furniture';
import { Smoke } from './fx';
import { addLightRig, castShadows, environmentMap, setupRenderer } from './look';
import { compileFor } from './shaders';

/** Square render size in pixels (pictures are copied out at THUMB). */
const SIZE = 512;
const THUMB = 192;

export interface Persona {
  character: CharacterId;
  skin: number;
  color: number;
  drink: DrinkId;
}

/** What a picture is taken of. */
interface Sitter {
  root: THREE.Object3D;
  frame: (cam: THREE.PerspectiveCamera) => void;
  dispose: () => void;
}

interface Job {
  /** Whose picture it is, whatever they wear. */
  subject: string;
  pose: () => Sitter;
  waiting: HTMLImageElement[];
}

function lights(scene: THREE.Scene, reach: number) {
  castShadows(addLightRig(scene, -1).sun, 1024, { left: -reach, right: reach, bottom: -reach, top: reach });
}

export class PortraitStudio {
  readonly canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private failed = false;
  private camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  private thumbScene = new THREE.Scene();
  private liveScene = new THREE.Scene();
  private liveCamera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  private copy = document.createElement('canvas');
  private urls = new Map<string, string>();
  /** The last picture drawn of each subject: it stands in until a new one is ready. */
  private latest = new Map<string, string>();
  private jobs = new Map<string, Job>();
  /** A picture is being taken. */
  private taking = false;
  private smoke = new Smoke(this.liveScene, 40);
  /** Who the live preview should show, and who it does. */
  private persona: Persona | null = null;
  private shown: Persona | null = null;
  /** The live preview and the images waiting for a picture, as far as they are on screen. */
  private readonly inView = new Set<Element>();
  private readonly watcher = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) this.inView.add(target);
      else this.inView.delete(target);
    }
  });
  private avatar: Avatar | null = null;
  private drink: DrinkProp | null = null;
  private avatarKey = '';
  /** The live preview: `new` until its shaders are asked for, `ready` once they are there. */
  private live: 'new' | 'compiling' | 'ready' = 'new';
  private nextIdleSip = 5;
  private sipping = false;
  /** Plays a sip sound (resolves with its length in seconds once it starts). */
  sound: ((drink: DrinkId) => Promise<number>) | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'cafe-canvas';
    this.canvas.width = this.canvas.height = SIZE;
    this.liveCamera.position.set(-3.6, 4.5, -11.6);
    this.liveCamera.lookAt(-0.85, 1.72, -0.6);
    this.watcher.observe(this.canvas);
  }

  /** The renderer, made when the first picture is due: the start of the game does not wait for it. */
  private gl(): THREE.WebGLRenderer | null {
    if (this.renderer || this.failed) return this.renderer;
    try {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
      r.setPixelRatio(1);
      r.setSize(SIZE, SIZE, false);
      r.setClearColor(0x000000, 0);
      setupRenderer(r, true);
      this.thumbScene.environment = this.liveScene.environment = environmentMap(r);
      lights(this.thumbScene, 5);
      lights(this.liveScene, 7);
      // A little café table in front of you, its top at y = 0.
      const table = bistroTable();
      table.scale.setScalar(1.2);
      table.position.set(-0.9, -4.26 * 1.2, -3.4);
      this.liveScene.add(table);
      this.renderer = r;
    } catch {
      this.failed = true;
    }
    return this.renderer;
  }

  /** Takes the picture and returns it as an image URL. */
  private async snapshot(r: THREE.WebGLRenderer, { root, frame, dispose }: Sitter): Promise<string> {
    this.thumbScene.add(root);
    frame(this.camera);
    this.camera.updateProjectionMatrix();
    await compileFor(r, this.thumbScene, this.camera);
    r.render(this.thumbScene, this.camera);
    this.copy.width = this.copy.height = THUMB;
    const ctx = this.copy.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.canvas, 0, 0, SIZE, SIZE, 0, 0, THUMB, THUMB);
    this.thumbScene.remove(root);
    dispose();
    // Put the live preview back before the browser shows the canvas.
    if (this.live === 'ready' && this.visible()) r.render(this.liveScene, this.liveCamera);
    else r.clear();
    return this.copy.toDataURL('image/png');
  }

  /**
   * An image that shows `subject` as soon as its picture has been taken. Characters take a moment to
   * build, so they are taken one by one: opening the menu, or trying on another shirt, never stutters.
   */
  private picture(key: string, subject: string, pose: () => Sitter): HTMLImageElement | null {
    const known = this.urls.get(key);
    if (!known && this.failed) return null;
    const img = new Image();
    img.alt = '';
    const src = known ?? this.latest.get(subject);
    if (src) img.src = src;
    if (known) return img;
    this.watcher.observe(img);
    const job = this.jobs.get(key);
    if (job) job.waiting.push(img);
    else this.jobs.set(key, { subject, pose, waiting: [img] });
    return img;
  }

  private forget(img: Element) {
    this.watcher.unobserve(img);
    this.inView.delete(img);
  }

  /** Takes the next picture somebody is looking at. */
  private async work() {
    if (this.taking) return;
    for (const [key, job] of this.jobs) {
      for (const img of job.waiting) if (!img.isConnected) this.forget(img);
      job.waiting = job.waiting.filter((img) => img.isConnected);
      if (!job.waiting.length) this.jobs.delete(key);
      else if (job.waiting.some((img) => this.inView.has(img))) {
        const r = this.gl();
        if (!r) {
          // (Whoever asks from now on gets no picture, and shows something else.)
          for (const { waiting } of this.jobs.values()) {
            for (const img of waiting) {
              this.forget(img);
              img.remove();
            }
          }
          this.jobs.clear();
          return;
        }
        this.taking = true;
        try {
          const url = await this.snapshot(r, job.pose());
          this.urls.set(key, url);
          this.latest.set(job.subject, url);
          for (const img of job.waiting) {
            this.forget(img);
            img.src = url;
          }
        } finally {
          this.jobs.delete(key);
          this.taking = false;
        }
        return;
      }
    }
  }

  /** Head-and-shoulders portrait of a character (the crew have their own pictures); null without WebGL. */
  character(character: CharacterId, skin: number, color: number): HTMLImageElement | null {
    if (isCrew(character)) {
      const img = new Image();
      img.alt = '';
      img.src = CREW_PORTRAITS[character];
      return img;
    }
    return this.picture(`${character}|${skin}|${color}`, character, () => {
      const av = new Avatar({ character, skin, color: AVATAR_COLORS[color] ?? AVATAR_COLORS[0], chair: false });
      av.root.rotation.y = 0.3;
      av.update(0, 0);
      return {
        root: av.root,
        frame: (cam) => {
          cam.fov = 24;
          cam.position.set(1.2, 2.9, -8.9);
          cam.lookAt(0, 2.42, 0);
        },
        dispose: () => av.dispose(),
      };
    });
  }

  // ─────────────────────────────── live preview ───────────────────────────────

  /** Shows `p` in the live preview (from when it is next on screen). */
  setPersona(p: Persona) {
    this.persona = { ...p };
  }

  /** Has `p` take the seat; a new order is tasted right away (with its sound). */
  private seat(p: Persona) {
    const prev = this.shown;
    this.shown = p;
    const key = `${p.character}|${p.skin}`;
    if (key !== this.avatarKey || !this.avatar) {
      this.avatar?.root.removeFromParent();
      this.avatar?.dispose();
      this.avatar = new Avatar({ character: p.character, skin: p.skin, color: AVATAR_COLORS[p.color] ?? AVATAR_COLORS[0] });
      this.avatar.root.position.y = 0.35;
      this.avatar.root.rotation.y = 0.12;
      this.avatarKey = key;
      this.liveScene.add(this.avatar.root);
      this.live = 'new';
    }
    this.avatar.setColor(AVATAR_COLORS[p.color] ?? AVATAR_COLORS[0]);
    if (!this.drink || this.drink.kind !== p.drink) {
      this.drink?.dispose();
      const d = new DrinkProp(p.drink);
      if (p.drink === 'chicha') {
        d.root.position.set(-3.0, FLOOR_Y, -1.2);
        d.root.rotation.y = 1.0;
        d.restAnchor = (out) => this.avatar?.leftHand.getWorldPosition(out) ?? null;
      } else {
        d.root.position.set(-1.7, 0, -2.75);
        d.root.rotation.y = 0.5;
      }
      this.liveScene.add(d.root);
      this.drink = d;
      this.live = 'new';
      if (prev && prev.drink !== p.drink) void this.sip(true);
    }
  }

  private visible(): boolean {
    return this.inView.has(this.canvas);
  }

  /** Sip from the preview (with sound when the player asked for it). */
  async sip(withSound: boolean) {
    const prop = this.drink;
    const av = this.avatar;
    if (!prop || !av || this.sipping || prop.busy) return;
    this.sipping = true;
    this.nextIdleSip = 7 + Math.random() * 5;
    try {
      await performSip({
        prop,
        drinker: avatarDrinker(av),
        smoke: this.smoke,
        sound: () => (withSound && this.sound ? this.sound(prop.kind) : Promise.resolve(1.3)),
        alive: () => this.drink === prop && this.avatar === av,
      });
    } finally {
      this.sipping = false;
    }
  }

  /** Called every frame by the main loop: takes a waiting picture, and draws the preview while it is on screen. */
  frame(dt: number, time: number) {
    void this.work();
    if (!this.persona || !this.visible()) return;
    const r = this.gl();
    if (!r) return;
    if (this.persona !== this.shown) this.seat(this.persona);
    if (this.live === 'new') {
      this.live = 'compiling';
      void compileFor(r, this.liveScene, this.liveCamera).then(() => {
        if (this.live === 'compiling') this.live = 'ready';
      });
    }
    this.avatar?.update(dt, time);
    this.drink?.update(dt, time, this.smoke);
    this.smoke.update(dt);
    this.nextIdleSip -= dt;
    if (this.nextIdleSip <= 0) void this.sip(false);
    if (this.live === 'ready') r.render(this.liveScene, this.liveCamera);
  }
}
