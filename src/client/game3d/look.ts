/**
 * The look every renderer shares (the table, the café menu's portraits, the dev sheets): the tone
 * curve, the late-afternoon light, and the sky, which also lights the scene and is what varnish,
 * brass and glass reflect.
 */
import * as THREE from 'three';

/** Towards the sun: over the local player's left shoulder, so faces, cards and the village are lit. */
export const SUN_DIR = new THREE.Vector3(-0.32, 0.66, 0.68).normalize();

export const SUN_COLOR = '#ffe1b8';
const SUN_INTENSITY = 3.35;

/** Colour of the air far away: the haze at the horizon, which distant things fade into. */
export const HAZE = '#dfe3ea';

export const EXPOSURE = 1.0;

/**
 * The tone curve: a filmic shoulder (no clipped highlights) with a touch of contrast in the darks,
 * then a light grade, cooler in the shadows and warmer in the lights. Written as three.js' custom
 * tone mapping, so it is the same whether a frame goes through post-processing or straight to screen.
 */
const TONE_CURVE = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
	const float m = 0.21;
	const float S0 = 0.56;
	color = max( color * toneMappingExposure, vec3( 0.0 ) );
	vec3 toe = m * pow( color / m, vec3( 1.22 ) );
	vec3 shoulder = 1.0 - ( 1.0 - S0 ) * exp( - ( color - S0 ) / ( 1.0 - S0 ) );
	vec3 w0 = 1.0 - smoothstep( vec3( 0.0 ), vec3( m ), color );
	vec3 w2 = step( vec3( S0 ), color );
	color = toe * w0 + color * ( 1.0 - w0 - w2 ) + shoulder * w2;
	float luma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
	color = max( mix( vec3( luma ), color, 1.1 ), vec3( 0.0 ) );
	color *= mix( vec3( 0.955, 0.985, 1.075 ), vec3( 1.018, 1.0, 0.968 ), smoothstep( 0.02, 0.62, luma ) );
	return clamp( color, 0.0, 1.0 );
}
`;

{
  const chunk = THREE.ShaderChunk as { tonemapping_pars_fragment: string };
  const stock = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (chunk.tonemapping_pars_fragment.includes(stock)) chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(stock, TONE_CURVE);
}

/**
 * With multisampling, a triangle thinner than a pixel is shaded at a point beside it, where its vertex
 * colours may have run on far past white: a spark on the edge of a hill or a leaf. `centroid` keeps
 * that point inside the triangle.
 */
{
  const chunk = THREE.ShaderChunk as { color_pars_vertex: string; color_pars_fragment: string };
  for (const part of ['color_pars_vertex', 'color_pars_fragment'] as const) chunk[part] = chunk[part].replace('varying vec4 vColor;', 'centroid varying vec4 vColor;');
}

/**
 * Shadows get a wide, soft penumbra. three.js takes five samples, which shows as grain that wide:
 * this takes as many as the quality tier affords. A material's own `SHADOW_TAPS` define wins.
 */
const shadowChunk = THREE.ShaderChunk as { shadowmap_pars_fragment: string };
const STOCK_SHADOWS = shadowChunk.shadowmap_pars_fragment;

/** Sets how many samples shadows take, in every shader compiled from now on. */
export function setShadowTaps(taps: number) {
  const from = STOCK_SHADOWS.indexOf('shadow = (\n\t\t\t\t\ttexture( shadowMap');
  const to = STOCK_SHADOWS.indexOf(') * 0.2;', from);
  if (from < 0 || to < 0) return; // three.js changed: its own soft shadows will do
  const loop = `shadow = 0.0;
				for ( int i = 0; i < SHADOW_TAPS; i ++ ) {
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, SHADOW_TAPS, phi ) * radius, shadowCoord.z ) );
				}
				shadow /= float( SHADOW_TAPS );`;
  shadowChunk.shadowmap_pars_fragment =
    `#ifndef SHADOW_TAPS\n#define SHADOW_TAPS ${taps}\n#endif\n` + STOCK_SHADOWS.slice(0, from) + loop + STOCK_SHADOWS.slice(to + ') * 0.2;'.length);
}

/** GLSL: `vec3 kartaSky(vec3 dir)`, the clear sky in linear light. Shared by the dome and the reflections. */
export const SKY_GLSL = /* glsl */ `
vec3 kartaSky( vec3 d ) {
	vec3 sun = vec3( ${SUN_DIR.x.toFixed(5)}, ${SUN_DIR.y.toFixed(5)}, ${SUN_DIR.z.toFixed(5)} );
	float h = max( d.y, 0.0 );
	float toSun = dot( normalize( d.xz + 1e-5 ), normalize( sun.xz ) ) * 0.5 + 0.5;
	vec3 zenith = vec3( 0.075, 0.235, 0.60 );
	vec3 mid = vec3( 0.215, 0.475, 0.835 );
	vec3 low = mix( vec3( 0.52, 0.71, 0.96 ), vec3( 0.86, 0.82, 0.78 ), toSun );
	vec3 haze = mix( vec3( 1.02, 0.84, 0.70 ), vec3( 1.05, 0.88, 0.66 ), toSun );
	vec3 c = mix( haze, low, smoothstep( 0.0, 0.1, h ) );
	c = mix( c, mid, smoothstep( 0.05, 0.3, h ) );
	c = mix( c, zenith, smoothstep( 0.24, 0.9, h ) );
	float s = max( dot( d, sun ), 0.0 );
	c += vec3( 1.0, 0.78, 0.48 ) * ( 0.22 * pow( s, 7.0 ) + 0.5 * pow( s, 60.0 ) );
	return c;
}
`;

/** Tone mapping, colour space and shadow type, the same for every renderer. */
export function setupRenderer(renderer: THREE.WebGLRenderer, shadows: boolean) {
  // (Asking how each shader turned out makes the page wait for it. Players have nothing to do with the answer.)
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
}

const environments = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

/**
 * What the scene is lit by and reflects from every side: the sky, the warm terrace below, the bright
 * wall of the café, and the sun as a soft panel (a point of light would make hard sparkles).
 * Each renderer needs its own copy.
 */
export function environmentMap(renderer: THREE.WebGLRenderer): THREE.Texture {
  const known = environments.get(renderer);
  if (known) return known;
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(20, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        ${SKY_GLSL}
        void main() {
          vec3 d = normalize( vDir );
          vec3 sky = kartaSky( d );
          // Sunlit tiles and the kilim below; the white walls bounce a paler light near the horizon.
          vec3 ground = mix( vec3( 0.62, 0.53, 0.46 ), vec3( 0.36, 0.23, 0.17 ), smoothstep( 0.0, 0.55, - d.y ) );
          gl_FragColor = vec4( mix( ground, sky, smoothstep( -0.04, 0.03, d.y ) ), 1.0 );
        }
      `,
    }),
  );
  scene.add(dome);
  const panel = (dir: THREE.Vector3, w: number, h: number, color: string, power: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.copy(dir).normalize().multiplyScalar(12);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel(SUN_DIR, 4.4, 4.4, '#ffe2b4', 9);
  // The bright sky over the sea, opposite: a long cool highlight along curved edges.
  panel(new THREE.Vector3(0.8, 0.42, -0.72), 9, 2.4, '#dcebff', 2.6);
  // The café's sunlit wall.
  panel(new THREE.Vector3(-0.75, 0.14, -0.7), 9, 4.2, '#fff1dc', 1.15);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.02, 0.1, 60);
  pmrem.dispose();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  environments.set(renderer, target.texture);
  return target.texture;
}

export interface LightRig {
  sun: THREE.DirectionalLight;
}

/**
 * The sun, and a faint light from the sea side that draws the edge of heads and shoulders. The sky's
 * own light comes from `environmentMap`. `facing` −1 turns it all round, for portraits (characters
 * look towards −Z, so their camera stands there).
 */
export function addLightRig(scene: THREE.Scene, facing: 1 | -1 = 1): LightRig {
  const sun = new THREE.DirectionalLight(SUN_COLOR, SUN_INTENSITY);
  sun.position.set(SUN_DIR.x * 24 * facing, SUN_DIR.y * 24, SUN_DIR.z * 24 * facing);
  sun.target.position.set(0, 0, 0);
  const edge = new THREE.DirectionalLight('#c8dcff', 0.95);
  edge.position.set(9 * facing, 7, -10 * facing);
  scene.add(sun, sun.target, edge);
  scene.environmentIntensity = 0.78;
  if (facing < 0) scene.environmentRotation.y = Math.PI;
  return { sun };
}

/** What the sun's shadows cover, seen from the sun, in world units around the table. */
export interface ShadowReach {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

const TERRACE: ShadowReach = { left: -18, right: 17, bottom: -14, top: 17 };

/** Shadows from the sun, by default over the whole terrace. */
export function castShadows(sun: THREE.DirectionalLight, mapSize: number, reach = TERRACE) {
  sun.castShadow = true;
  const cam = sun.shadow.camera;
  Object.assign(cam, reach);
  cam.near = 2;
  cam.far = 52;
  cam.updateProjectionMatrix();
  setShadowMapSize(sun, mapSize);
}

/** Width of the shadows' soft edge, in world units. */
const PENUMBRA = 0.2;

export function setShadowMapSize(sun: THREE.DirectionalLight, size: number) {
  const s = sun.shadow;
  if (s.map && s.mapSize.x !== size) {
    s.map.dispose();
    s.map = null;
  }
  s.mapSize.set(size, size);
  s.radius = PENUMBRA / ((s.camera.right - s.camera.left) / size);
  // The wider the filter, the further it reaches over a slanted surface.
  s.bias = -0.0012;
  s.normalBias = 0.055;
}
