/**
 * From the rendered scene to the picture on screen: the scene is drawn in high dynamic range, then
 * contact shading, a soft background, bloom, the tone curve and a slight vignette are laid over it.
 * Each effect can be left out (see quality.ts); the last pass always runs, so colours are the same
 * on every device.
 */
import * as THREE from 'three';
import type { Quality } from './quality';
import { compileFor } from './shaders';

/** Can this browser draw into floating-point images? (Else the scene goes straight to the screen.) */
export function canPostProcess(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return false;
  const ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return ok;
}

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/** View-space depth and position from the depth buffer. */
const DEPTH = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uNearFar;
uniform vec2 uProj;
uniform vec2 uCentre;
float viewZ( vec2 uv ) {
	return ( uNearFar.x * uNearFar.y ) / ( ( uNearFar.y - uNearFar.x ) * texture2D( tDepth, uv ).x - uNearFar.y );
}
vec3 viewPos( vec2 uv ) {
	float z = viewZ( uv );
	return vec3( ( uv * 2.0 - 1.0 + uCentre ) * -z / uProj, z );
}
`;

const NOISE = /* glsl */ `
float grain( vec2 p ) {
	return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) );
}
`;

/** Distance from the camera to where the background starts to blur, and over how much it reaches full blur. */
const FAR_BLUR = /* glsl */ `
uniform vec2 uBlurRange;
float farness( vec2 uv ) {
	return smoothstep( uBlurRange.x, uBlurRange.x + uBlurRange.y, - viewZ( uv ) );
}
`;

const AO_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec2 uTexel;
uniform float uRadius;
${DEPTH}
${NOISE}
const int TAPS = 11;
void main() {
	vec3 p = viewPos( vUv );
	float depth = clamp( - p.z / 64.0, 0.0, 1.0 );
	vec2 packed = vec2( floor( depth * 255.0 ) / 255.0, fract( depth * 255.0 ) );
	if ( - p.z > 60.0 ) {
		gl_FragColor = vec4( 1.0, packed, 1.0 );
		return;
	}
	// The surface's direction, from whichever neighbours lie on the same surface.
	vec3 r = viewPos( vUv + vec2( uTexel.x, 0.0 ) ) - p;
	vec3 l = p - viewPos( vUv - vec2( uTexel.x, 0.0 ) );
	vec3 t = viewPos( vUv + vec2( 0.0, uTexel.y ) ) - p;
	vec3 b = p - viewPos( vUv - vec2( 0.0, uTexel.y ) );
	vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( t.z ) < abs( b.z ) ? t : b ) );
	vec2 reach = min( uRadius * uProj / - p.z * 0.5, vec2( 0.16 ) );
	float turn = grain( gl_FragCoord.xy ) * 6.2831853;
	float bias = 0.012 - p.z * 0.0012;
	float hidden = 0.0;
	for ( int i = 0; i < TAPS; i ++ ) {
		float k = ( float( i ) + 0.6 ) / float( TAPS );
		float a = turn + float( i ) * 2.3999632;
		vec3 v = viewPos( vUv + vec2( cos( a ), sin( a ) ) * reach * k ) - p;
		float d2 = dot( v, v );
		float fall = max( 1.0 - d2 / ( uRadius * uRadius ), 0.0 );
		hidden += fall * max( dot( v, n ) - bias, 0.0 ) / ( sqrt( d2 ) + 0.02 );
	}
	float open = 1.0 - clamp( hidden * 2.1 / float( TAPS ), 0.0, 1.0 );
	gl_FragColor = vec4( mix( open, 1.0, smoothstep( 34.0, 60.0, - p.z ) ), packed, 1.0 );
}
`;

/** Smooths the noise out along one axis, without crossing from one surface to another. */
const AO_BLUR_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tAO;
uniform vec2 uStep;
float depthOf( vec4 s ) { return ( s.g + s.b / 255.0 ) * 64.0; }
void main() {
	vec4 c = texture2D( tAO, vUv );
	float z = depthOf( c );
	float sum = c.r * 0.22;
	float weight = 0.22;
	for ( int i = 1; i <= 4; i ++ ) {
		float g = 0.21 - 0.035 * float( i );
		for ( int s = -1; s <= 1; s += 2 ) {
			vec4 q = texture2D( tAO, vUv + uStep * float( i * s ) );
			float w = g * max( 0.0, 1.0 - abs( depthOf( q ) - z ) * 3.0 );
			sum += q.r * w;
			weight += w;
		}
	}
	gl_FragColor = vec4( sum / weight, c.gb, 1.0 );
}
`;

/** Keeps what is brighter than white: glints, lamps, the sun. */
const BRIGHT_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
vec3 bright( vec2 uv ) {
	vec3 c = min( texture2D( tSource, uv ).rgb, vec3( 24.0 ) );
	float peak = max( c.r, max( c.g, c.b ) );
	float over = clamp( peak - 1.55, 0.0, 1.1 );
	over = max( over * over / 4.4, peak - 2.1 );
	return c * max( over, 0.0 ) / max( peak, 1e-4 ) / ( 1.0 + 0.12 * peak );
}
void main() {
	vec3 c = bright( vUv ) * 0.4;
	c += ( bright( vUv + uTexel * vec2( 1.0, 1.0 ) ) + bright( vUv + uTexel * vec2( -1.0, 1.0 ) ) ) * 0.15;
	c += ( bright( vUv + uTexel * vec2( 1.0, -1.0 ) ) + bright( vUv + uTexel * vec2( -1.0, -1.0 ) ) ) * 0.15;
	gl_FragColor = vec4( c, 1.0 );
}
`;

const DOWN_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
void main() {
	vec3 c = texture2D( tSource, vUv ).rgb * 4.0;
	c += texture2D( tSource, vUv + uTexel * vec2( 1.0, 1.0 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( -1.0, 1.0 ) ).rgb;
	c += texture2D( tSource, vUv + uTexel * vec2( 1.0, -1.0 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( -1.0, -1.0 ) ).rgb;
	gl_FragColor = vec4( c / 8.0, 1.0 );
}
`;

/** Spreads a small image over the next bigger one, adding the detail that one holds. */
const UP_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSource;
uniform sampler2D tDetail;
uniform vec2 uTexel;
void main() {
	vec3 c = vec3( 0.0 );
	c += texture2D( tSource, vUv + uTexel * vec2( -1.0, 0.0 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( 1.0, 0.0 ) ).rgb;
	c += texture2D( tSource, vUv + uTexel * vec2( 0.0, -1.0 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( 0.0, 1.0 ) ).rgb;
	c += 2.0 * ( texture2D( tSource, vUv + uTexel * vec2( -0.5, 0.5 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( 0.5, 0.5 ) ).rgb );
	c += 2.0 * ( texture2D( tSource, vUv + uTexel * vec2( -0.5, -0.5 ) ).rgb + texture2D( tSource, vUv + uTexel * vec2( 0.5, -0.5 ) ).rgb );
	gl_FragColor = vec4( c / 12.0 * 0.85 + texture2D( tDetail, vUv ).rgb, 1.0 );
}
`;

/** The background alone, weighted by how far it is, so nothing in front smears into its blur. */
const FAR_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
${DEPTH}
${FAR_BLUR}
void main() {
	vec4 sum = vec4( 0.0 );
	for ( int y = 0; y < 2; y ++ ) {
		for ( int x = 0; x < 2; x ++ ) {
			vec2 uv = vUv + ( vec2( float( x ), float( y ) ) - 0.5 ) * uTexel;
			float k = farness( uv );
			sum += vec4( min( texture2D( tSource, uv ).rgb, vec3( 5.0 ) ) * k, k );
		}
	}
	gl_FragColor = sum * 0.25;
}
`;

const FAR_BLUR_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uStep;
void main() {
	vec4 c = texture2D( tSource, vUv ) * 0.196;
	c += ( texture2D( tSource, vUv + uStep * 1.41 ) + texture2D( tSource, vUv - uStep * 1.41 ) ) * 0.297;
	c += ( texture2D( tSource, vUv + uStep * 3.29 ) + texture2D( tSource, vUv - uStep * 3.29 ) ) * 0.0945;
	c += ( texture2D( tSource, vUv + uStep * 5.18 ) + texture2D( tSource, vUv - uStep * 5.18 ) ) * 0.0105;
	gl_FragColor = c;
}
`;

const FINAL_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tScene;
#ifdef BLOOM
uniform sampler2D tBloom;
#endif
#ifdef AO
uniform sampler2D tAO;
#endif
#ifdef FAR
uniform sampler2D tFar;
uniform vec2 uTexel;
${DEPTH}
${FAR_BLUR}
#endif
${NOISE}
void main() {
	vec3 c = texture2D( tScene, vUv ).rgb;
	float far = 0.0;
	#ifdef FAR
		// (Averaged over the neighbours: edges in front of the background stay smooth.)
		far = farness( vUv ) * 0.3;
		far += ( farness( vUv + uTexel * vec2( 0.9, 0.4 ) ) + farness( vUv + uTexel * vec2( -0.4, 0.9 ) ) ) * 0.175;
		far += ( farness( vUv + uTexel * vec2( -0.9, -0.4 ) ) + farness( vUv + uTexel * vec2( 0.4, -0.9 ) ) ) * 0.175;
		vec4 soft = texture2D( tFar, vUv );
		if ( soft.a > 0.004 ) c = mix( c, soft.rgb / soft.a, far );
	#endif
	#ifdef AO
		float open = mix( texture2D( tAO, vUv ).r, 1.0, far );
		// Corners go warm and dark rather than grey.
		c *= mix( vec3( 0.2, 0.13, 0.15 ), vec3( 1.0 ), open );
	#endif
	#ifdef BLOOM
		c += texture2D( tBloom, vUv ).rgb * 0.34;
	#endif
	vec2 q = ( vUv - 0.5 ) * vec2( 1.0, 0.92 );
	c *= 1.0 - 0.3 * smoothstep( 0.16, 0.62, dot( q, q ) * 1.55 );
	gl_FragColor = vec4( c, 1.0 );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	// Breaks up the steps between neighbouring shades in the sky.
	gl_FragColor.rgb += ( grain( gl_FragCoord.xy ) - 0.5 ) / 255.0;
}
`;

const BLOOM_LEVELS = 5;
/** Height of the blurred background in pixels: its softness is the same on every screen. */
const FAR_HEIGHT = 300;

type Uniforms = Record<string, THREE.IUniform>;

export class PostPipeline {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly tri: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly screen = new THREE.Scene();
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  private scene: THREE.WebGLRenderTarget | null = null;
  private ao: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private far: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;

  private readonly depthUniforms: Uniforms = {
    tDepth: { value: null },
    uNearFar: { value: new THREE.Vector2() },
    uProj: { value: new THREE.Vector2() },
    /** Where the view's axis meets the picture (off its middle beside the lobby's panel). */
    uCentre: { value: new THREE.Vector2() },
  };
  private readonly blurRange: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(26, 26) };
  private readonly aoMat: THREE.ShaderMaterial;
  private readonly aoBlurMat: THREE.ShaderMaterial;
  private readonly brightMat: THREE.ShaderMaterial;
  private readonly downMat: THREE.ShaderMaterial;
  private readonly upMat: THREE.ShaderMaterial;
  private readonly farMat: THREE.ShaderMaterial;
  private readonly farBlurMat: THREE.ShaderMaterial;
  private readonly finalMat: THREE.ShaderMaterial;
  private readonly sharpFloats: boolean;
  private width = 0;
  private height = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    private quality: Quality,
  ) {
    this.renderer = renderer;
    this.sharpFloats = renderer.extensions.has('EXT_color_buffer_float');
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const pass = (fragmentShader: string, uniforms: Uniforms, toneMapped = false) =>
      new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped });
    const v2 = () => ({ value: new THREE.Vector2() });
    const tex = () => ({ value: null });
    const depth = this.depthUniforms;
    this.aoMat = pass(AO_FRAGMENT, { ...depth, uTexel: v2(), uRadius: { value: 0.95 } });
    this.aoBlurMat = pass(AO_BLUR_FRAGMENT, { tAO: tex(), uStep: v2() });
    this.brightMat = pass(BRIGHT_FRAGMENT, { tSource: tex(), uTexel: v2() });
    this.downMat = pass(DOWN_FRAGMENT, { tSource: tex(), uTexel: v2() });
    this.upMat = pass(UP_FRAGMENT, { tSource: tex(), tDetail: tex(), uTexel: v2() });
    this.farMat = pass(FAR_FRAGMENT, { ...depth, tSource: tex(), uTexel: v2(), uBlurRange: this.blurRange });
    this.farBlurMat = pass(FAR_BLUR_FRAGMENT, { tSource: tex(), uStep: v2() });
    this.finalMat = pass(
      FINAL_FRAGMENT,
      { ...depth, tScene: tex(), tBloom: tex(), tAO: tex(), tFar: tex(), uTexel: v2(), uBlurRange: this.blurRange },
      true,
    );
    this.tri = new THREE.Mesh(geo, this.finalMat);
    this.tri.frustumCulled = false;
    this.screen.add(this.tri);
    this.configure(quality);
  }

  /** Applies a quality tier (the images are rebuilt on the next `setSize`). */
  configure(quality: Quality) {
    this.quality = quality;
    const defines: Record<string, string> = {};
    if (quality.bloom) defines.BLOOM = '';
    if (quality.ao) defines.AO = '';
    if (quality.depthOfField) defines.FAR = '';
    this.finalMat.defines = defines;
    this.finalMat.needsUpdate = true;
    if (this.width) this.build();
  }

  /** `start`: distance from the camera where the background begins to soften; `span`: to full softness. */
  setBackground(start: number, span: number) {
    this.blurRange.value.set(start, span);
  }

  /** Size of the drawing buffer, in device pixels. */
  setSize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.build();
  }

  private free() {
    this.scene?.depthTexture?.dispose();
    for (const t of [this.scene, ...(this.ao ?? []), ...this.down, ...this.up, ...(this.far ?? [])]) t?.dispose();
    this.scene = null;
    this.ao = null;
    this.far = null;
    this.down = [];
    this.up = [];
  }

  private build() {
    this.free();
    const { width: w, height: h, quality: q } = this;
    const depth = q.ao || q.depthOfField;
    const image = (iw: number, ih: number, opts: THREE.RenderTargetOptions = {}) => {
      const t = new THREE.WebGLRenderTarget(Math.max(1, Math.round(iw)), Math.max(1, Math.round(ih)), {
        type: THREE.HalfFloatType,
        format: THREE.RGBAFormat,
        depthBuffer: false,
        generateMipmaps: false,
        ...opts,
      });
      t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter;
      return t;
    };
    // Half the memory where it counts most (no alpha, 32 bits a pixel) on devices that allow it.
    const small = this.sharpFloats && q.tier !== 'high' ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : {};
    this.scene = image(w, h, { samples: q.msaa, depthBuffer: true, ...small });
    if (depth) {
      this.scene.depthTexture = new THREE.DepthTexture(this.scene.width, this.scene.height, THREE.UnsignedIntType);
    } else this.scene.resolveDepthBuffer = false;
    if (q.ao) {
      const bytes = { type: THREE.UnsignedByteType };
      this.ao = [image(w / 2, h / 2, bytes), image(w / 2, h / 2, bytes)];
    }
    if (q.bloom) {
      for (let i = 1; i <= BLOOM_LEVELS; i++) this.down.push(image(w / 2 ** i, h / 2 ** i));
      for (let i = 1; i < BLOOM_LEVELS; i++) this.up.push(image(w / 2 ** i, h / 2 ** i));
    }
    if (q.depthOfField) {
      const s = Math.min(0.5, FAR_HEIGHT / h);
      this.far = [image(w * s, h * s), image(w * s, h * s)];
    }
  }

  /** The image the scene is drawn into. */
  get target(): THREE.WebGLRenderTarget | null {
    return this.scene;
  }

  /** Compiles the shaders of `world` and of the effects, for the images they are drawn into. (All at one go: the splash is still up.) */
  async compile(world: THREE.Scene, camera: THREE.Camera) {
    const { renderer: r, quality: q, target } = this;
    const spell = Infinity;
    const mats = [
      ...(q.bloom ? [this.brightMat, this.downMat, this.upMat] : []),
      ...(q.ao ? [this.aoMat, this.aoBlurMat] : []),
      ...(q.depthOfField ? [this.farMat, this.farBlurMat] : []),
    ];
    const waits = [compileFor(r, world, camera, { target, spell })];
    for (const mat of [...mats, this.finalMat]) {
      this.tri.material = mat;
      waits.push(compileFor(r, this.screen, this.flat, { target: mat === this.finalMat ? null : target, spell }));
    }
    await Promise.all(waits);
  }

  private draw(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.tri.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.screen, this.flat);
  }

  render(world: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const s = this.scene;
    if (!s) return;
    const r = this.renderer;
    r.setRenderTarget(s);
    r.render(world, camera);

    const d = this.depthUniforms;
    d.tDepth!.value = s.depthTexture;
    (d.uNearFar!.value as THREE.Vector2).set(camera.near, camera.far);
    const p = camera.projectionMatrix.elements;
    (d.uProj!.value as THREE.Vector2).set(p[0]!, p[5]!);
    (d.uCentre!.value as THREE.Vector2).set(p[8]!, p[9]!);

    const set = (mat: THREE.ShaderMaterial, name: string, x: number, y: number) => (mat.uniforms[name]!.value as THREE.Vector2).set(x, y);
    const final = this.finalMat.uniforms;
    if (this.ao) {
      const [a, b] = this.ao;
      set(this.aoMat, 'uTexel', 1 / s.width, 1 / s.height);
      this.draw(this.aoMat, a);
      this.aoBlurMat.uniforms.tAO!.value = a.texture;
      set(this.aoBlurMat, 'uStep', 1 / a.width, 0);
      this.draw(this.aoBlurMat, b);
      this.aoBlurMat.uniforms.tAO!.value = b.texture;
      set(this.aoBlurMat, 'uStep', 0, 1 / a.height);
      this.draw(this.aoBlurMat, a);
      final.tAO!.value = a.texture;
    }
    if (this.down.length) {
      let from = s;
      for (const [i, to] of this.down.entries()) {
        const mat = i === 0 ? this.brightMat : this.downMat;
        mat.uniforms.tSource!.value = from.texture;
        set(mat, 'uTexel', 1 / from.width, 1 / from.height);
        this.draw(mat, to);
        from = to;
      }
      for (let i = this.up.length - 1; i >= 0; i--) {
        const to = this.up[i]!;
        this.upMat.uniforms.tSource!.value = from.texture;
        this.upMat.uniforms.tDetail!.value = this.down[i]!.texture;
        set(this.upMat, 'uTexel', 1 / from.width, 1 / from.height);
        this.draw(this.upMat, to);
        from = to;
      }
      final.tBloom!.value = from.texture;
    }
    if (this.far) {
      const [a, b] = this.far;
      this.farMat.uniforms.tSource!.value = s.texture;
      set(this.farMat, 'uTexel', 0.5 / a.width, 0.5 / a.height);
      this.draw(this.farMat, a);
      this.farBlurMat.uniforms.tSource!.value = a.texture;
      set(this.farBlurMat, 'uStep', 1 / a.width, 0);
      this.draw(this.farBlurMat, b);
      this.farBlurMat.uniforms.tSource!.value = b.texture;
      set(this.farBlurMat, 'uStep', 0, 1 / a.height);
      this.draw(this.farBlurMat, a);
      final.tFar!.value = a.texture;
      set(this.finalMat, 'uTexel', 1 / s.width, 1 / s.height);
    }
    final.tScene!.value = s.texture;
    this.draw(this.finalMat, null);
  }
}
