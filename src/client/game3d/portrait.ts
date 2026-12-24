/**
 * A small second renderer for the café menu: character portraits, drink pictures, and a live
 * preview of "you" (your character, skin, shirt and order) that sips when you tap it. It is lit like
 * the terrace.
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

/** Square render size in pixels (pictures are copied out with their longer side at THUMB). */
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
  /** Cuts the empty margins off, so that a tall bottle and a wide cup both fill their tile. */
  trim?: boolean;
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
  private persona: Persona | null = null;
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
  private async snapshot(r: THREE.WebGLRenderer, { root, frame, trim, dispose }: Sitter): Promise<string> {
    this.thumbScene.add(root);
    frame(this.camera);
    this.camera.updateProjectionMatrix();
    await compileFor(r, this.thumbScene, this.camera);
    r.render(this.thumbScene, this.camera);
    const { x, y, w, h } = trim ? this.painted(r) : { x: 0, y: 0, w: SIZE, h: SIZE };
    const scale = THUMB / Math.max(w, h);
    this.copy.width = Math.max(1, Math.round(w * scale));
    this.copy.height = Math.max(1, Math.round(h * scale));
    const ctx = this.copy.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.canvas, x, y, w, h, 0, 0, this.copy.width, this.copy.height);
    this.thumbScene.remove(root);
    dispose();
    // Put the live preview back before the browser shows the canvas.
    if (this.live === 'ready' && this.visible()) r.render(this.liveScene, this.liveCamera);
    else r.clear();
    return this.copy.toDataURL('image/png');
  }

  /** The part of the canvas that was just drawn on. */
  private painted(r: THREE.WebGLRenderer) {
    const gl = r.getContext();
    const px = new Uint8Array(SIZE * SIZE * 4);
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let [x0, y0, x1, y1] = [SIZE, SIZE, -1, -1];
    for (let i = 3; i < px.length; i += 4) {
      if (px[i]! < 24) continue;
      const x = (i >> 2) % SIZE;
      const y = SIZE - 1 - Math.floor((i >> 2) / SIZE); // (rows are read from the bottom)
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    return x1 < 0 ? { x: 0, y: 0, w: SIZE, h: SIZE } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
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
    const job = this.jobs.get(key);
    if (job) job.waiting.push(img);
    else this.jobs.set(key, { subject, pose, waiting: [img] });
    return img;
  }

  /** Takes the next picture somebody is looking at. */
  private async work() {
    if (this.taking) return;
    for (const [key, job] of this.jobs) {
      job.waiting = job.waiting.filter((img) => img.isConnected);
      if (!job.waiting.length) this.jobs.delete(key);
      else if (job.waiting.some((img) => img.offsetParent)) {
        const r = this.gl();
        if (!r) {
          // (Whoever asks from now on gets no picture, and shows something else.)
          for (const { waiting } of this.jobs.values()) for (const img of waiting) img.remove();
          this.jobs.clear();
          return;
        }
        this.taking = true;
        try {
          const url = await this.snapshot(r, job.pose());
          this.urls.set(key, url);
          this.latest.set(job.subject, url);
          for (const img of job.waiting) img.src = url;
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

  /** Picture of a drink for the café menu; null without WebGL. */
  drinkPicture(id: DrinkId): HTMLImageElement | null {
    return this.picture(id, id, () => {
      const prop = new DrinkProp(id);
      prop.root.rotation.y = -0.5;
      prop.root.updateMatrixWorld(true);
      // Frame the visible parts (the click target is bigger than the drink).
      prop.hit.removeFromParent();
      const box = new THREE.Box3().setFromObject(prop.root);
      const centre = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      return {
        root: prop.root,
        trim: true,
        frame: (cam) => {
          cam.fov = 24;
          const dist = (Math.max(size.x, size.y, size.z) * 0.56) / Math.tan(THREE.MathUtils.degToRad(12));
          cam.position.set(centre.x, centre.y + dist * 0.36, centre.z - dist);
          cam.lookAt(centre);
        },
        dispose: () => {
          prop.root.add(prop.hit);
          prop.dispose();
        },
      };
    });
  }

  // ─────────────────────────────── live preview ───────────────────────────────

  /** Shows `p` in the live preview; a new order is tasted right away (with its sound). */
  setPersona(p: Persona) {
    const prev = this.persona;
    this.persona = { ...p };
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
    return this.canvas.isConnected && this.canvas.offsetParent !== null;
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
