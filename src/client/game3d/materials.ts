/** Surfaces and textures shared by everything on the terrace. */
import * as THREE from 'three';
import { detail } from './quality';

export interface SurfaceOptions extends THREE.MeshStandardMaterialParameters {
  /** Light that seeps past the edge of the shade, tinted: skin, petals, leaves. */
  seep?: THREE.ColorRepresentation;
  /** Fibres catching the light at grazing angles, as cloth and hair do. */
  fuzz?: number;
  /** A little sky along the upper edges, which parts a character from what is behind them. */
  rim?: number;
}

const LIT = 'vec3 irradiance = dotNL * directLight.color;';
/** (Read when first used: three.js' shader chunks may still be patched while modules load.) */
let seepingLights: string | null = null;

function patchSurface(shader: THREE.WebGLProgramParametersWithUniforms, seep: THREE.Color, fuzz: number, rim: number) {
  shader.uniforms.uSeep = { value: seep };
  shader.uniforms.uFuzz = { value: fuzz };
  shader.uniforms.uRim = { value: rim };
  seepingLights ??= THREE.ShaderChunk.lights_physical_pars_fragment.replace(
    LIT,
    /* glsl */ `
	${LIT}
	float rawNL = dot( geometryNormal, directLight.direction );
	float seepBand = smoothstep( -0.4, 0.12, rawNL ) * ( 1.0 - smoothstep( 0.12, 0.62, rawNL ) );
	reflectedLight.directDiffuse += uSeep * seepBand * directLight.color * BRDF_Lambert( material.diffuseContribution );`,
  );
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uSeep;\nuniform float uFuzz;\nuniform float uRim;')
    .replace('#include <lights_physical_pars_fragment>', seepingLights)
    .replace(
      '#include <opaque_fragment>',
      /* glsl */ `
	float edgeLight = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 3.0 );
	float skyward = saturate( dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) * 0.6 + 0.5 );
	outgoingLight += edgeLight * ( totalDiffuse * uFuzz + vec3( 0.66, 0.82, 1.0 ) * uRim * skyward );
	#include <opaque_fragment>`,
    );
}

/** A softly shaded surface. Plain by default: matte, no metal. */
export function surface(color: THREE.ColorRepresentation, opts: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const { seep, fuzz = 0, rim = 0, ...rest } = opts;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...rest });
  if (seep !== undefined || fuzz || rim) {
    const tint = seep === undefined ? new THREE.Color(0, 0, 0) : new THREE.Color(seep);
    mat.onBeforeCompile = (shader) => patchSurface(shader, tint, fuzz, rim);
    mat.customProgramCacheKey = () => 'karta-surface';
  }
  return mat;
}

/**
 * Cloth in one colour, which may change, with a drawing over it: where the drawing is see-through, the
 * cloth shows.
 */
export function dyed(color: THREE.ColorRepresentation, art: THREE.Texture, opts: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  const { seep: _, fuzz = 0.55, rim = 0.16, ...rest } = opts;
  art.premultiplyAlpha = true;
  const mat = new THREE.MeshStandardMaterial({ color, map: art, roughness: 0.86, metalness: 0, ...rest });
  mat.onBeforeCompile = (shader) => {
    patchSurface(shader, new THREE.Color(0, 0, 0), fuzz, rim);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      /* glsl */ `
	vec4 art = texture2D( map, vMapUv );
	diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - art.a ) + art.rgb;`,
    );
  };
  mat.customProgramCacheKey = () => 'karta-dyed';
  return mat;
}

/** Woven or knitted cloth. */
export function cloth(color: THREE.ColorRepresentation, opts: SurfaceOptions = {}): THREE.MeshStandardMaterial {
  return surface(color, { roughness: 0.86, fuzz: 0.55, rim: 0.16, ...opts });
}

/**
 * Polished metal: it is what it reflects. The blue is taken out of its reflections, which would turn
 * brass green under an open sky.
 */
export function metal(color: THREE.ColorRepresentation, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.84, roughness: 0.26, ...opts });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_maps>',
      /* glsl */ `
	#include <lights_fragment_maps>
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
		radiance = mix( vec3( dot( radiance, vec3( 0.4, 0.5, 0.1 ) ) ) * vec3( 1.06, 1.0, 0.9 ), radiance, 0.22 );
	#endif`,
    );
  };
  mat.customProgramCacheKey = () => 'karta-metal';
  return mat;
}

export const BRASS = '#d9a441';

/** Lacquer, glazed ceramic, varnish: a clear coat over the colour. */
export function glazed(color: THREE.ColorRepresentation, opts: THREE.MeshPhysicalMaterialParameters = {}): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, metalness: 0, clearcoat: 0.9, clearcoatRoughness: 0.12, ...opts });
}

/**
 * Thin tinted glass: see-through where you look straight at it, more solid and reflective along its
 * edges. (Real refraction would draw the whole scene a second time.)
 */
export function glass(color: THREE.ColorRepresentation, opts: THREE.MeshStandardMaterialParameters & { body?: number; edge?: number } = {}): THREE.MeshStandardMaterial {
  const { body = 0.22, edge = 0.85, ...rest } = opts;
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, envMapIntensity: 1.5, ...rest });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBody = { value: body };
    shader.uniforms.uEdge = { value: edge };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uBody;\nuniform float uEdge;')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
	float facing = abs( dot( normal, normalize( vViewPosition ) ) );
	diffuseColor.a = opacity * mix( uEdge, uBody, smoothstep( 0.0, 0.75, facing ) );
	diffuseColor.a = saturate( diffuseColor.a + max( totalSpecular.r, max( totalSpecular.g, totalSpecular.b ) ) );
	#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'karta-glass';
  return mat;
}

/**
 * A glass vessel: its far side, then its near one, drawn over it. (Left with one double-sided surface, three.js does
 * the same, but works its shaders out anew, twice in every frame.)
 */
export function vessel(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation, opts: Parameters<typeof glass>[1], renderOrder: number): THREE.Mesh[] {
  return [THREE.BackSide, THREE.FrontSide].map((side) => {
    const m = new THREE.Mesh(geometry, glass(color, { ...opts, side }));
    m.renderOrder = renderOrder;
    return m;
  });
}

/** A mesh that casts and takes shadows. */
export function solid(geometry: THREE.BufferGeometry, material: THREE.Material, opts: { cast?: boolean; receive?: boolean } = {}): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = opts.cast ?? true;
  mesh.receiveShadow = opts.receive ?? true;
  return mesh;
}

// ───────────────────────────── textures ─────────────────────────────

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unsupported');
  return [c, ctx];
}

/** A canvas to draw on in `w` × `h` units, with as many pixels as this device needs. */
export function drawing(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const made = makeCanvas(w * detail.texture, h * detail.texture);
  made[1].scale(detail.texture, detail.texture);
  return made;
}

export function canvasTexture(
  canvas: HTMLCanvasElement,
  opts: { repeat?: [number, number]; anisotropy?: number; data?: boolean } = {},
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = opts.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 8;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  return tex;
}

/** A repeatable random sequence in 0…1, so the terrace looks the same on every visit. */
export function sequence(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Smooth tileable noise (value noise, several octaves), 0…1, as a `size`² grid. `cells` may differ across and down. */
export function noiseField(size: number, cells: number | readonly [number, number], octaves: number, seed: number): Float32Array {
  const [across, down] = typeof cells === 'number' ? [cells, cells] : cells;
  const out = new Float32Array(size * size);
  // Where each column lies between two points of the grid; the grid's rows above and below, spread over the columns.
  const left = new Uint16Array(size);
  const ease = new Float32Array(size);
  const above = new Float32Array(size);
  const below = new Float32Array(size);
  let amp = 1 / (2 - 2 ** (1 - octaves));
  for (let o = 0; o < octaves; o++) {
    const n = across << o;
    const m = down << o;
    const rnd = sequence(seed + o * 101 + 1);
    const grid = new Float32Array(n * m);
    for (let i = 0; i < grid.length; i++) grid[i] = rnd();
    for (let x = 0; x < size; x++) {
      const fx = (x * n) / size;
      const t = fx - Math.floor(fx);
      left[x] = fx;
      ease[x] = t * t * (3 - 2 * t);
    }
    const spread = (row: number, into: Float32Array) => {
      for (let x = 0; x < size; x++) {
        const x0 = left[x]!;
        const a = grid[row + x0]!;
        into[x] = a + (grid[row + (x0 + 1 === n ? 0 : x0 + 1)]! - a) * ease[x]!;
      }
    };
    let at = -1;
    let i = 0;
    for (let y = 0; y < size; y++) {
      const fy = (y * m) / size;
      const y0 = Math.floor(fy);
      if (y0 !== at) {
        spread((y0 % m) * n, above);
        spread(((y0 + 1) % m) * n, below);
        at = y0;
      }
      const t = fy - y0;
      const k = t * t * (3 - 2 * t);
      for (let x = 0; x < size; x++) out[i++]! += (above[x]! + (below[x]! - above[x]!) * k) * amp;
    }
    amp *= 0.5;
  }
  return out;
}

/** Turns a height field (rows from the top, repeating at its edges) into a normal map. */
export function normalMap(height: Float32Array, [w, h]: [number, number], strength: number, repeat: [number, number] = [1, 1]): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    const up = ((y + h - 1) % h) * w;
    const down = ((y + 1) % h) * w;
    // (Data textures start at the bottom row, canvases at the top one.)
    let i = (h - 1 - y) * w * 4;
    let l = height[row + w - 1]!;
    let here = height[row]!;
    for (let x = 0; x < w; x++) {
      const r = height[x + 1 < w ? row + x + 1 : row]!;
      const dx = (l - r) * strength;
      const dy = (height[down + x]! - height[up + x]!) * strength;
      const k = 127.5 / Math.sqrt(dx * dx + dy * dy + 1);
      data[i] = dx * k + 127.5;
      data[i + 1] = dy * k + 127.5;
      data[i + 2] = k + 127.5;
      data[i + 3] = 255;
      i += 4;
      l = here;
      here = r;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** A drawing read as heights: black low, white high. */
export function heightOf(canvas: HTMLCanvasElement): Float32Array {
  const { width, height } = canvas;
  const px = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = px[i * 4]! / 255;
  return out;
}

/** Normal map of a `drawing` read as heights. (Coarser pixels lie further apart: the slopes stay the same.) */
export function reliefOf(canvas: HTMLCanvasElement, strength: number): THREE.DataTexture {
  return normalMap(heightOf(canvas), [canvas.width, canvas.height], strength * detail.texture);
}

let weave: { map: Float32Array; size: number } | null = null;

/** Normal map of a plain weave. */
export function weaveNormal(repeat: [number, number], strength = 1.6): THREE.DataTexture {
  if (!weave) {
    const size = 64;
    const threads = 8;
    const map = new Float32Array(size * size);
    const rough = noiseField(size, 8, 2, 5);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * threads;
        const v = (y / size) * threads;
        const over = (Math.floor(u) + Math.floor(v)) % 2 === 0;
        // Each thread bulges across its width and dives under its neighbours at both ends.
        const across = Math.sin((over ? v % 1 : u % 1) * Math.PI);
        const along = Math.sin((over ? u % 1 : v % 1) * Math.PI);
        map[y * size + x] = Math.pow(across, 0.6) * (0.45 + 0.55 * along) + rough[y * size + x]! * 0.35;
      }
    }
    weave = { map, size };
  }
  return normalMap(weave.map, [weave.size, weave.size], strength, repeat);
}

let blob: THREE.CanvasTexture | null = null;

/**
 * The dark, soft patch under something standing on a surface. Cheap enough for every device, it
 * grounds objects whose real shadow falls away from them. Lay it flat (it faces +Y).
 */
export function contactShade(width: number, depth = width, strength = 0.5): THREE.Mesh {
  if (!blob) {
    const [c, ctx] = makeCanvas(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    // (Eased, so neither the middle nor the rim shows as a ring.)
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const a = Math.pow(1 - t, 1.6) * (1 - 0.25 * Math.pow(1 - t, 3));
      g.addColorStop(t, `rgba(255,255,255,${a.toFixed(3)})`);
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    blob = canvasTexture(c, { data: true });
  }
  const mat = new THREE.MeshBasicMaterial({ color: '#1c0f14', map: blob, transparent: true, opacity: strength, depthWrite: false });
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  // (Its picture and shape are shared: whoever clears an object away leaves them be.)
  mat.userData.shared = true;
  const m = new THREE.Mesh(flatPlane, mat);
  m.name = 'shade';
  m.scale.set(width, 1, depth);
  m.renderOrder = -1;
  m.raycast = () => {};
  return m;
}

const flatPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Gives every vertex one colour (for merging parts that share a material). */
export function tinted(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = geo.attributes.position!.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < arr.length; i += 3) {
    arr[i] = c.r;
    arr[i + 1] = c.g;
    arr[i + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
