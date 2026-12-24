/** Everything beyond the village: the sky with its slow clouds, the gulf, and Jebel Boukornine across it. */
import * as THREE from 'three';
import { HAZE, SKY_GLSL, SUN_DIR } from './look';
import { noiseField, sequence } from './materials';

/** Height of the sea. */
export const SEA_Y = -21;
/** How far the sea reaches before it fades into the haze. */
const SEA_R = 158;

const DISTANCE = 186;

let noise: THREE.DataTexture | null = null;

/** Two unrelated smooth noises (red, green), tileable. */
function noiseTexture(): THREE.DataTexture {
  if (noise) return noise;
  const size = 128;
  const a = noiseField(size, 4, 5, 11);
  const b = noiseField(size, 8, 4, 77);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = a[i]! * 255;
    data[i * 4 + 1] = b[i]! * 255;
    data[i * 4 + 3] = 255;
  }
  noise = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

const haze = new THREE.Color(HAZE);

export class Sky {
  readonly group = new THREE.Group();
  private readonly time = { value: 0 };

  constructor() {
    this.group.add(this.dome(), this.sea(), this.mountains(), this.boats());
  }

  update(time: number) {
    this.time.value = time;
    for (const [i, b] of this.fleet.entries()) {
      b.rotation.z = Math.sin(time * 0.7 + i * 1.9) * 0.05;
      b.position.y = SEA_Y + Math.sin(time * 0.9 + i * 2.3) * 0.06;
    }
  }

  private dome(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { uTime: this.time, tNoise: { value: noiseTexture() } },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform float uTime;
        uniform sampler2D tNoise;
        ${SKY_GLSL}
        float puffs( vec2 p ) {
          return texture2D( tNoise, p ).r * 0.62 + texture2D( tNoise, p * 2.7 + 0.31 ).g * 0.38;
        }
        void main() {
          vec3 d = normalize( vDir );
          vec3 c = kartaSky( d );
          // Fair-weather clouds on a flat layer: they crowd together towards the horizon.
          float h = max( d.y, 0.0 );
          vec2 p = d.xz / ( h + 0.16 ) * 0.085 + vec2( uTime * 0.0006, uTime * 0.00025 );
          float body = puffs( p );
          float cover = smoothstep( 0.5, 0.68, body ) * smoothstep( 0.0, 0.07, h );
          // Lit from the sun's side: compare with the cloud a little way towards it.
          float shade = smoothstep( -0.05, 0.1, body - puffs( p + vec2( ${(SUN_DIR.x * 0.02).toFixed(4)}, ${(SUN_DIR.z * 0.02).toFixed(4)} ) ) );
          vec3 cloud = mix( vec3( 0.72, 0.74, 0.88 ), vec3( 1.3, 1.16, 0.98 ), shade );
          c = mix( c, cloud, cover * 0.82 );
          gl_FragColor = vec4( c, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const m = new THREE.Mesh(new THREE.SphereGeometry(DISTANCE, 40, 24), mat);
    // The sky begins where the sea ends, though the sea is drawn far nearer than it is.
    m.position.y = SEA_Y + 5;
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  }

  private sea(): THREE.Mesh {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: this.time,
        tNoise: { value: noiseTexture() },
        uSun: { value: SUN_DIR },
        uHaze: { value: haze },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4( position, 1.0 );
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorld;
        uniform float uTime;
        uniform sampler2D tNoise;
        uniform vec3 uSun;
        uniform vec3 uHaze;
        ${SKY_GLSL}
        void main() {
          float r = length( vWorld.xz );
          vec3 toEye = cameraPosition - vWorld;
          float away = length( toEye );
          toEye /= away;
          // Two sets of ripples drifting across each other, calmer with distance.
          vec2 p = vWorld.xz * 0.045;
          vec2 a = texture2D( tNoise, p + uTime * vec2( 0.006, 0.0035 ) ).rg;
          vec2 b = texture2D( tNoise, p * 2.6 - uTime * vec2( 0.008, 0.005 ) ).rg;
          vec2 slope = ( a - 0.5 ) * 0.5 + ( b - 0.5 ) * 0.42;
          vec3 n = normalize( vec3( slope.x, 1.35, slope.y ) );
          float shallow = 1.0 - smoothstep( 44.0, 82.0, r + a.r * 14.0 );
          vec3 water = mix( vec3( 0.018, 0.115, 0.27 ), vec3( 0.045, 0.38, 0.42 ), shallow );
          water *= 0.86 + 0.5 * a.g;
          float fresnel = 0.02 + 0.75 * pow( 1.0 - max( dot( n, toEye ), 0.0 ), 5.0 );
          vec3 bounce = reflect( - toEye, n );
          vec3 c = mix( water, kartaSky( vec3( bounce.x, abs( bounce.y ) + 0.08, bounce.z ) ), fresnel );
          float glint = pow( max( dot( bounce, uSun ), 0.0 ), 90.0 );
          c += vec3( 1.0, 0.86, 0.62 ) * glint * 1.6;
          // Crests catch the light here and there.
          c += vec3( 0.55, 0.62, 0.66 ) * smoothstep( 0.62, 0.72, b.r * 0.6 + a.r * 0.4 ) * 0.35;
          c = mix( c, uHaze * 0.92, smoothstep( 70.0, ${(SEA_R - 2).toFixed(1)}, r ) * 0.9 );
          gl_FragColor = vec4( c, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const m = new THREE.Mesh(new THREE.RingGeometry(20, SEA_R, 64, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = SEA_Y;
    m.renderOrder = -8;
    return m;
  }

  /** Ridges across the gulf, paler the further they are; the two horns of Boukornine stand out among them. */
  private mountains(): THREE.Group {
    const g = new THREE.Group();
    const rnd = sequence(23);
    const ridge = (o: { r: number; steps: number; height: (a: number) => number; low: string; high: string; horns: [number, number]; relief: number }) => {
      const pos: number[] = [];
      const at: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= o.steps; i++) {
        // From behind the café round to the east.
        const a = -Math.PI * 1.02 + (i / o.steps) * Math.PI * 1.3;
        const x = Math.cos(a) * o.r;
        const z = Math.sin(a) * o.r;
        const lean = (o.height(a + 0.012) - o.height(a - 0.012)) * 0.16;
        pos.push(x, SEA_Y - 1, z, x, SEA_Y + Math.max(0.3, o.height(a)), z);
        at.push(a, 0, lean, a, 1, lean);
        if (i < o.steps) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('at', new THREE.Float32BufferAttribute(at, 3));
      geo.setIndex(idx);
      const mat = new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: {
          tNoise: { value: noiseTexture() },
          uLow: { value: new THREE.Color(o.low) },
          uHigh: { value: new THREE.Color(o.high) },
          uHorns: { value: new THREE.Vector2(...o.horns) },
          uRelief: { value: o.relief },
        },
        vertexShader: /* glsl */ `
          attribute vec3 at;
          varying vec3 vAt;
          void main() {
            vAt = at;
            gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
          }
        `,
        fragmentShader: /* glsl */ `
          // The angle from the café, the height (1 at the crest), and which way the crest leans.
          varying vec3 vAt;
          uniform sampler2D tNoise;
          uniform vec3 uLow;
          uniform vec3 uHigh;
          uniform vec2 uHorns;
          uniform float uRelief;
          // Spurs run down from the crest, spreading out and wandering on their way.
          float spurs( float a, float down ) {
            float mid = 0.5 * ( uHorns.x + uHorns.y );
            float horn = mix( uHorns.x, uHorns.y, smoothstep( -0.05, 0.05, a - mid ) );
            float s = horn + ( a - horn ) / ( 1.0 + 1.5 * down );
            s += ( texture2D( tNoise, vec2( a * 1.7, down * 0.4 ) ).g - 0.5 ) * 0.06 * down;
            return texture2D( tNoise, vec2( s * 2.3, 0.23 + down * 0.05 ) ).r * 0.8 + texture2D( tNoise, vec2( s * 4.7, 0.61 + down * 0.08 ) ).g * 0.2;
          }
          void main() {
            float down = 1.0 - vAt.y;
            float lit = clamp( 0.5 + vAt.z + uRelief * ( spurs( vAt.x + 0.005, down ) - spurs( vAt.x - 0.005, down ) ), 0.0, 1.0 );
            // Flanks turned towards the sun are warmer and brighter; the haze over the water takes them all.
            float clear = smoothstep( 0.0, 0.75, vAt.y );
            vec3 slope = uHigh * mix( 0.8, 1.0, lit );
            slope = mix( slope, vec3( 1.0, 0.87, 0.72 ), lit * lit * 0.28 );
            gl_FragColor = vec4( mix( uLow, slope, clear * 0.94 ), 1.0 );
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      });
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = -9;
      m.frustumCulled = false;
      g.add(m);
    };
    const phases = Array.from({ length: 8 }, () => rnd() * 7);
    const rough = (a: number, k: number) =>
      Math.sin(a * 9 + phases[k]!) * 0.5 + Math.sin(a * 21 + phases[k + 1]!) * 0.28 + Math.sin(a * 47 + phases[k + 2]!) * 0.14 + Math.sin(a * 110 + phases[k + 3]!) * 0.05;
    const bump = (a: number, at: number, w: number) => Math.exp(-(((a - at) / w) ** 2));
    const crags = (a: number) => Math.sin(a * 83 + 1) * 0.36 + Math.sin(a * 171 + 2) * 0.2 + Math.sin(a * 330) * 0.09;
    // The far range, almost the colour of the air.
    ridge({
      r: SEA_R + 14,
      steps: 240,
      height: (a) => 8.5 + rough(a, 0) * 4 + 5 * bump(a, -2.3, 0.35),
      low: '#d3d8e4',
      high: '#b9c2d8',
      horns: [-2.3, -0.6],
      relief: 3.5,
    });
    // Boukornine: two horns with a saddle between, right of the far player.
    ridge({
      r: SEA_R + 4,
      steps: 620,
      height: (a) =>
        3.4 + rough(a, 4) * 1.7 + 15.5 * bump(a, -1.2, 0.085) + 12.5 * bump(a, -1.045, 0.07) + 6 * bump(a, -1.12, 0.22) + 4 * bump(a, -0.35, 0.3) + crags(a) * (0.35 + 1.1 * bump(a, -1.12, 0.17)),
      low: '#c6ccda',
      high: '#8493b8',
      horns: [-1.2, -1.045],
      relief: 5.5,
    });
    return g;
  }

  private fleet: THREE.Object3D[] = [];

  /** Fishing boats and a few sails. */
  private boats(): THREE.Group {
    const g = new THREE.Group();
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.5, 0.55);
    hullShape.quadraticCurveTo(-1.2, -0.1, -0.5, -0.12);
    hullShape.lineTo(0.7, -0.12);
    hullShape.quadraticCurveTo(1.5, 0.0, 1.95, 0.75);
    hullShape.lineTo(-1.5, 0.55);
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.7, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.18, bevelSegments: 2, steps: 1 }).translate(0, 0, -0.35);
    const sail = new THREE.Shape();
    sail.moveTo(0, 0);
    sail.quadraticCurveTo(1.35, 0.7, 0.1, 4);
    sail.lineTo(0, 0);
    const sailGeo = new THREE.ShapeGeometry(sail, 8);
    const hulls = ['#ffffff', '#2c6fc0', '#ffffff', '#d9573f', '#ffffff'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 }));
    const canvas = new THREE.MeshStandardMaterial({ color: '#fff8ea', side: THREE.DoubleSide, roughness: 0.9, emissive: '#fff0d8', emissiveIntensity: 0.18 });
    const spots: [a: number, r: number, scale: number, sails: boolean][] = [
      [-1.42, 88, 1.35, true],
      [-1.0, 104, 1.5, true],
      [-0.72, 74, 1.1, false],
      [-1.68, 118, 1.7, true],
      [-0.55, 96, 1.3, true],
      [-1.22, 66, 1.0, false],
    ];
    spots.forEach(([a, r, k, sails], i) => {
      const b = new THREE.Group();
      b.add(new THREE.Mesh(hullGeo, hulls[i % hulls.length]!));
      if (sails) {
        const main = new THREE.Mesh(sailGeo, canvas);
        main.position.set(0.1, 0.7, 0);
        const jib = new THREE.Mesh(sailGeo, canvas);
        jib.scale.set(-0.8, 0.78, 1);
        jib.position.set(0, 0.75, 0);
        b.add(main, jib);
      }
      b.position.set(Math.cos(a) * r, SEA_Y, Math.sin(a) * r);
      b.rotation.y = a * 3 + i;
      b.scale.setScalar(k);
      this.fleet.push(b);
      g.add(b);
    });
    return g;
  }
}
