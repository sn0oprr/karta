/** Things made of light, paper and smoke: the turn light, confetti, the burst of a chkobba, the chicha's clouds. */
import * as THREE from 'three';
import { makeCanvas } from './materials';
import { FELT_HALF, FRAME_MID, FRAME_TOP } from './table';

/** Light laid over the picture. */
function glowing(uniforms: Record<string, THREE.IUniform>, fragment: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`,
    fragmentShader: /* glsl */ `
varying vec2 vUv;
${fragment}`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

// ───────────────────────────── turn light ─────────────────────────────

/** One side of the table lit up: the brass line in the frame glows, and light falls on the felt. */
class LitSide {
  readonly root = new THREE.Group();
  private readonly u = { uGrown: { value: 0 }, uLevel: { value: 0 }, uTime: { value: 0 } };
  /** The brightness it is heading for. */
  level = 0;

  constructor() {
    const half = FELT_HALF - 0.18;
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(half * 2, 1).rotateX(-Math.PI / 2),
      glowing(
        this.u,
        /* glsl */ `
uniform float uGrown;
uniform float uLevel;
uniform float uTime;
void main() {
	float along = abs( vUv.x * 2.0 - 1.0 );
	float across = abs( vUv.y - 0.5 );
	float core = 1.0 - smoothstep( 0.017, 0.032, across );
	float halo = exp( - across / 0.085 ) * ( 1.0 - smoothstep( 0.3, 0.5, across ) );
	// It opens from the middle; then slow waves run out to the corners.
	float open = 1.0 - smoothstep( uGrown - 0.12, uGrown, along );
	float wave = 0.72 + 0.28 * sin( along * 7.0 - uTime * 2.6 );
	float light = open * wave * uLevel;
	gl_FragColor = vec4( vec3( 1.0, 0.72, 0.28 ) * ( core * 2.6 + halo * 0.62 ) * light, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
      ),
    );
    line.position.set(0, FRAME_TOP + 0.012, FRAME_MID);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(FELT_HALF * 2, 2.6).rotateX(-Math.PI / 2),
      glowing(
        this.u,
        /* glsl */ `
uniform float uLevel;
void main() {
	vec2 p = vec2( vUv.x * 2.0 - 1.0, vUv.y );
	float light = exp( - p.y * 3.4 ) * pow( max( 0.0, 1.0 - p.x * p.x ), 1.6 ) * ( 1.0 - p.y );
	gl_FragColor = vec4( vec3( 0.34, 0.27, 0.09 ) * light * uLevel, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
      ),
    );
    pool.position.set(0, 0.008, FELT_HALF - 1.3);
    for (const m of [line, pool]) {
      m.raycast = () => {};
      m.renderOrder = 1;
      this.root.add(m);
    }
    this.root.visible = false;
  }

  light(yaw: number, level: number) {
    this.root.rotation.y = yaw;
    this.level = level;
    this.u.uGrown.value = 0;
    this.u.uLevel.value = 0;
  }

  update(dt: number, time: number) {
    const u = this.u;
    u.uTime.value = time;
    u.uGrown.value = Math.min(1.14, u.uGrown.value + dt * 2.2);
    u.uLevel.value += (this.level - u.uLevel.value) * Math.min(1, dt * 7);
    this.root.visible = u.uLevel.value > 0.01;
  }
}

/** Shows whose turn it is, on their side of the table. */
export class TurnLight {
  readonly root = new THREE.Group();
  /** The side that is lit, and the one going dark. */
  private sides = [new LitSide(), new LitSide()] as const;
  private current = 0;
  private yaw: number | null = null;

  constructor() {
    for (const s of this.sides) this.root.add(s.root);
  }

  /** Lights the side a seat with this yaw sits at (null: none), brighter when it is the viewer's own. */
  set(yaw: number | null, mine = false) {
    const level = mine ? 1 : 0.62;
    if (yaw === this.yaw) {
      if (yaw !== null) this.sides[this.current]!.level = level;
      return;
    }
    this.sides[this.current]!.level = 0;
    this.yaw = yaw;
    if (yaw === null) return;
    this.current = 1 - this.current;
    this.sides[this.current]!.light(yaw, level);
  }

  update(dt: number, time: number) {
    for (const s of this.sides) s.update(dt, time);
  }
}

// ───────────────────────────── confetti ─────────────────────────────

const PAPER = ['#f2545b', '#ffcf56', '#2ec4b6', '#2f7bd9', '#ea4c96', '#fff6e3', '#ff9f45'];

interface Flake {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  /** Lies on the table. */
  down: boolean;
}

/** A burst of paper and little gold stars, which come to rest on the felt. */
export class Confetti {
  private readonly kinds: THREE.InstancedMesh[];
  private readonly flakes: Flake[] = [];
  private readonly dummy = new THREE.Object3D();
  private cursor = 0;

  constructor(scene: THREE.Scene, count = 420) {
    // Slips of paper with a curl, so that each turns through the light in its own way.
    const slip = new THREE.PlaneGeometry(0.2, 0.115, 4, 1);
    const p = slip.attributes.position!;
    for (let i = 0; i < p.count; i++) p.setZ(i, 3.4 * p.getX(i) ** 2);
    slip.computeVertexNormals();
    const outline = new THREE.Shape();
    for (let k = 0; k < 16; k++) {
      const d = k % 2 ? 0.062 : 0.1;
      const a = (k * Math.PI) / 8;
      if (k) outline.lineTo(Math.cos(a) * d, Math.sin(a) * d);
      else outline.moveTo(d, 0);
    }
    const star = new THREE.ShapeGeometry(outline);
    const stars = Math.round(count / 4);
    this.kinds = [
      new THREE.InstancedMesh(slip, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.42 }), count - stars),
      new THREE.InstancedMesh(star, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, color: '#ffce5a', roughness: 0.3, metalness: 0.35, emissive: '#8a5608' }), stars),
    ];
    const color = new THREE.Color();
    for (let i = 0; i < count - stars; i++) this.kinds[0]!.setColorAt(i, color.set(PAPER[i % PAPER.length]!));
    for (const mesh of this.kinds) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.raycast = () => {};
      scene.add(mesh);
    }
    for (let i = 0; i < count; i++) {
      this.flakes.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), life: 0, maxLife: 1, size: 1, down: false });
    }
  }

  burst(origin: THREE.Vector3, amount = 160, power = 1) {
    const { flakes } = this;
    for (let k = 0; k < amount; k++) {
      // A step that shares no factor with the count: every burst mixes paper and stars.
      this.cursor = (this.cursor + 37) % flakes.length;
      const f = flakes[this.cursor]!;
      f.alive = true;
      f.down = false;
      f.pos.copy(origin);
      const a = Math.random() * Math.PI * 2;
      const up = 5 + Math.random() * 7;
      const out = 1.5 + Math.random() * 4.5;
      f.vel.set(Math.cos(a) * out, up, Math.sin(a) * out).multiplyScalar(power);
      f.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      f.spin.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      f.life = 0;
      f.maxLife = 3 + Math.random() * 1.8;
      f.size = 0.75 + Math.random() * 0.75;
    }
    for (const mesh of this.kinds) mesh.visible = true;
  }

  /** Is any of it in the air, or still on the table? */
  get about(): boolean {
    return this.kinds[0]!.visible;
  }

  update(dt: number) {
    if (!this.about) return;
    const { flakes, dummy } = this;
    const [paper, stars] = this.kinds as [THREE.InstancedMesh, THREE.InstancedMesh];
    const reach = FELT_HALF - 0.1;
    let any = false;
    flakes.forEach((f, i) => {
      if (f.alive) {
        any = true;
        f.life += dt;
        f.alive = f.life < f.maxLife;
        if (!f.down) {
          f.vel.y -= 13 * dt;
          f.vel.multiplyScalar(Math.pow(0.35, dt));
          f.vel.x += Math.sin(f.life * 9 + i) * 2.5 * dt;
          f.pos.addScaledVector(f.vel, dt);
          f.rot.x += f.spin.x * dt;
          f.rot.y += f.spin.y * dt;
          f.rot.z += f.spin.z * dt;
          if (f.pos.y < 0.05 && f.vel.y < 0 && Math.abs(f.pos.x) < reach && Math.abs(f.pos.z) < reach) {
            f.down = true;
            f.pos.y = 0.03 + (i % 7) * 0.006;
            f.rot.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, f.rot.z);
          }
        }
      }
      dummy.position.copy(f.pos);
      dummy.rotation.copy(f.rot);
      dummy.scale.setScalar(f.alive ? f.size * Math.min(1, (f.maxLife - f.life) * 2.5) : 0);
      dummy.updateMatrix();
      if (i < paper.count) paper.setMatrixAt(i, dummy.matrix);
      else stars.setMatrixAt(i - paper.count, dummy.matrix);
    });
    for (const mesh of this.kinds) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.visible = any;
    }
  }
}

// ───────────────────────────── burst ─────────────────────────────

const BURST_REACH = 5;

/** An eight-pointed star of light that opens over the felt (where a chkobba happened). */
export class Shockwave {
  private readonly mesh: THREE.Mesh;
  private readonly u = { uT: { value: 1 } };

  constructor(scene: THREE.Scene) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(BURST_REACH * 2, BURST_REACH * 2).rotateX(-Math.PI / 2),
      glowing(
        this.u,
        /* glsl */ `
uniform float uT;
// How far out a point lies in a khatem (two squares, one turned by 45 degrees) whose points are at 1.
float khatem( vec2 p ) {
	p = abs( p );
	return min( max( p.x, p.y ) * 1.41421356, p.x + p.y );
}
float ring( float d, float at, float width ) {
	float x = ( d - at ) / width;
	return exp( - x * x ) + ( d < at ? 0.3 * exp( ( d - at ) / ( width * 7.0 ) ) : 0.0 );
}
void main() {
	vec2 p = vUv * 2.0 - 1.0;
	float r = length( p );
	float d = khatem( p );
	float out1 = 1.0 - pow( 1.0 - uT, 3.0 );
	float late = clamp( uT * 1.25 - 0.18, 0.0, 1.0 );
	float out2 = 1.0 - pow( 1.0 - late, 3.0 );
	float light = ring( d, out1 * 0.94, 0.02 ) + ring( d, out2 * 0.7, 0.014 ) * 0.7 * step( 0.001, late );
	float rays = pow( 0.5 + 0.5 * cos( atan( p.y, p.x ) * 16.0 ), 6.0 ) * exp( - r * 3.2 ) * ( 1.0 - uT );
	float flash = exp( - r * 7.0 ) * pow( 1.0 - uT, 4.0 ) * 2.0;
	float fade = pow( 1.0 - uT, 1.4 ) * ( 1.0 - smoothstep( 0.8, 1.0, r ) );
	gl_FragColor = vec4( vec3( 1.0, 0.74, 0.32 ) * ( light * 1.6 * fade + rays + flash ), 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
      ),
    );
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;
    this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }

  fire(at: THREE.Vector3) {
    this.mesh.position.set(at.x, 0.06, at.z);
    this.u.uT.value = 0;
    this.mesh.visible = true;
  }

  update(dt: number) {
    if (!this.mesh.visible) return;
    this.u.uT.value = Math.min(1, this.u.uT.value + dt / 1.25);
    this.mesh.visible = this.u.uT.value < 1;
  }
}

// ───────────────────────────── smoke ─────────────────────────────

let puffTexture: THREE.CanvasTexture | null = null;

/** A billow of smoke: many soft blobs heaped together (shared by every particle). */
function smokeTexture(): THREE.CanvasTexture {
  if (puffTexture) return puffTexture;
  const S = 128;
  const [c, ctx] = makeCanvas(S, S);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const d = i ? Math.sqrt(i / 26) * S * 0.25 : 0;
    const r = S * (0.23 - d / S / 3);
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.3)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  puffTexture = new THREE.CanvasTexture(c);
  puffTexture.colorSpace = THREE.SRGBColorSpace;
  return puffTexture;
}

interface Puff {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size0: number;
  size1: number;
  alpha: number;
  sway: number;
}

interface Ring {
  mesh: THREE.Mesh;
  opacity: THREE.IUniform<number>;
  vel: THREE.Vector3;
  life: number;
}

/** Chicha smoke (exhaled puffs and the odd smoke ring) and the steam over hot drinks. */
export class Smoke {
  private puffs: Puff[] = [];
  private rings: Ring[] = [];
  private cursor = 0;
  private ringCursor = 0;
  private tmpQ = new THREE.Quaternion();

  constructor(parent: THREE.Object3D, count = 90) {
    const tex = smokeTexture();
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, color: '#ffffff' });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = sprite.matrixAutoUpdate = false;
      sprite.raycast = () => {};
      parent.add(sprite);
      this.puffs.push({ sprite, mat, vel: new THREE.Vector3(), life: 1, maxLife: 1, size0: 1, size1: 1, alpha: 0, sway: 0 });
    }
    const torus = new THREE.TorusGeometry(0.34, 0.11, 10, 36);
    for (let i = 0; i < 3; i++) {
      const opacity = { value: 0 };
      // Thick where you look through the most smoke, nothing at its edges.
      const mat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: opacity },
        vertexShader: /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
void main() {
	vec4 p = modelViewMatrix * vec4( position, 1.0 );
	vNormal = normalMatrix * normal;
	vView = - p.xyz;
	gl_Position = projectionMatrix * p;
}`,
        fragmentShader: /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
uniform float uOpacity;
void main() {
	float body = max( 0.0, dot( normalize( vNormal ), normalize( vView ) ) );
	gl_FragColor = vec4( vec3( 0.93, 0.92, 0.98 ), uOpacity * body * body );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`,
        transparent: true,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(torus, mat);
      mesh.visible = false;
      mesh.raycast = () => {};
      parent.add(mesh);
      this.rings.push({ mesh, opacity, vel: new THREE.Vector3(), life: 1 });
    }
  }

  /** One soft particle. */
  emit(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    o: { size?: [number, number]; life?: number; alpha?: number; color?: THREE.ColorRepresentation } = {},
  ) {
    const p = this.puffs[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.puffs.length;
    p.sprite.position.copy(pos);
    p.vel.copy(vel);
    p.life = 0;
    p.maxLife = o.life ?? 2.4;
    [p.size0, p.size1] = o.size ?? [0.4, 1.8];
    p.alpha = o.alpha ?? 0.6;
    p.sway = Math.random() * Math.PI * 2;
    p.mat.color.set(o.color ?? '#ffffff');
    p.mat.rotation = Math.random() * Math.PI * 2;
    p.sprite.visible = p.sprite.matrixAutoUpdate = true;
    p.sprite.scale.setScalar(p.size0);
  }

  /** A cloud breathed out from `from`, drifting along `dir`. */
  exhale(from: THREE.Vector3, dir: THREE.Vector3, amount = 9, ring = false) {
    const d = dir.clone().normalize();
    for (let i = 0; i < amount; i++) {
      const spread = new THREE.Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.35, (Math.random() - 0.5) * 0.5);
      const speed = 1.3 + Math.random() * 1.1 - i * 0.06;
      const v = d.clone().multiplyScalar(speed).add(spread).add(new THREE.Vector3(0, 0.45, 0));
      this.emit(from.clone().addScaledVector(d, i * 0.05), v, {
        size: [0.35 + Math.random() * 0.2, 1.7 + Math.random() * 1.1],
        life: 2.2 + Math.random() * 1.2,
        alpha: 0.55 + Math.random() * 0.2,
        color: '#f4f1ff',
      });
    }
    if (ring) {
      const r = this.rings[this.ringCursor]!;
      this.ringCursor = (this.ringCursor + 1) % this.rings.length;
      r.mesh.position.copy(from).addScaledVector(d, 0.3);
      r.vel.copy(d).multiplyScalar(1.15).add(new THREE.Vector3(0, 0.35, 0));
      r.mesh.quaternion.copy(this.tmpQ.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.vel.clone().normalize()));
      r.life = 0;
      r.mesh.visible = true;
    }
  }

  /** A faint wisp of steam rising from a hot glass. */
  steam(from: THREE.Vector3, scale = 1) {
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.12, 0.55 + Math.random() * 0.25, (Math.random() - 0.5) * 0.12);
    this.emit(from, v, { size: [0.18 * scale, 0.75 * scale], life: 1.7 + Math.random() * 0.6, alpha: 0.32 });
  }

  update(dt: number) {
    for (const p of this.puffs) {
      if (!p.sprite.visible) continue;
      p.life += dt;
      const t = p.life / p.maxLife;
      if (t >= 1) {
        p.sprite.visible = p.sprite.matrixAutoUpdate = false;
        continue;
      }
      p.vel.multiplyScalar(Math.pow(0.45, dt));
      p.vel.y += 0.22 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      p.sprite.position.x += Math.sin(p.life * 2.2 + p.sway) * 0.12 * dt;
      p.sprite.scale.setScalar(p.size0 + (p.size1 - p.size0) * (1 - Math.pow(1 - t, 2)));
      // Quick fade-in, slow fade-out.
      p.mat.opacity = p.alpha * Math.min(1, t * 8) * (1 - t) * (1 - t * 0.3);
    }
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.life += dt / 2.6;
      if (r.life >= 1) {
        r.mesh.visible = false;
        continue;
      }
      r.vel.multiplyScalar(Math.pow(0.6, dt));
      r.mesh.position.addScaledVector(r.vel, dt);
      r.mesh.scale.setScalar(0.6 + r.life * 1.9);
      r.opacity.value = 0.8 * Math.min(1, r.life * 6) * (1 - r.life);
    }
  }
}
