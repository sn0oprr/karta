/** Everything beyond the village: the sky with its slow clouds, the gulf, and Jebel Boukornine across it. */
import * as THREE from 'three';
import { HAZE, SKY_GLSL, SUN_DIR } from './look';
import { noiseField, sequence } from './materials';
import { facets, smoothstep } from './sculpt';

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

/** Land seen across the water: `look` is how much sun a point gets, how far it stands out (0 in a gully), its height. */
function hazy(pos: number[], look: number[], idx: number[], low: string, high: string): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
  geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { tNoise: { value: noiseTexture() }, uLow: { value: new THREE.Color(low) }, uHigh: { value: new THREE.Color(high) } },
    vertexShader: /* glsl */ `
      attribute vec3 look;
      varying vec3 vLook;
      varying vec2 vAt;
      void main() {
        vLook = look;
        vAt = vec2( atan( position.z, position.x ) * 4.0, position.y * 0.03 );
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vLook;
      varying vec2 vAt;
      uniform sampler2D tNoise;
      uniform vec3 uLow;
      uniform vec3 uHigh;
      void main() {
        // Woods and bare rock.
        float cover = texture2D( tNoise, vAt ).g - 0.5;
        float lit = clamp( vLook.x + cover * 0.3, 0.0, 1.0 );
        vec3 c = uHigh * mix( 0.78, 1.0, lit ) * mix( 0.92, 1.0, vLook.y );
        c = mix( c, vec3( 1.0, 0.85, 0.7 ), lit * lit * 0.26 );
        // The haze over the water takes the lower slopes.
        gl_FragColor = vec4( mix( uLow, c, smoothstep( 0.0, 0.75, vLook.z ) * 0.94 ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -9;
  m.frustumCulled = false;
  return m;
}

/**
 * Boukornine, "the one with two horns". Each part: where along the shore, how much nearer to us than the crest,
 * height, width, and how round it is on top.
 */
const PEAKS = [
  // The horns, broad enough to meet in a high saddle…
  [-10.5, 0, 23, 31, 1.25],
  [10.5, 0, 20.5, 27, 1.25],
  // …and the foothills.
  [-40, 5, 8.5, 20, 1.4],
  [38, 5, 8, 19, 1.4],
  [-14, 13, 8.5, 15, 1.4],
  [15, 12, 8, 14, 1.4],
  [-66, 4, 5.5, 20, 1.4],
  [66, 4, 6, 20, 1.4],
] as const;

/** A flattened relief: lit as if it were as deep as it is wide, but standing in a narrow strip behind the sea. */
function boukornine(): THREE.Mesh {
  const [cols, rows] = [facets(200), facets(30)];
  // The columns stand closest together at the two horns, the rows run from the crest's side down to the water.
  const xs = Array.from({ length: cols + 1 }, (_, j) => {
    const u = (j / cols) * 2 - 1;
    return 88 * u * (0.4 + 0.6 * u * u);
  });
  const ds = Array.from({ length: rows + 1 }, (_, i) => (34 * i) / rows);
  const w = rows + 1;
  const tall = new Float32Array(xs.length * w);
  const spur = new Float32Array(xs.length * w);
  /** Sharp ridges and round gullies by turns, one of each per unit. */
  const ridged = (t: number) => 1 - 2 * Math.abs(Math.sin(Math.PI * t));
  for (let k = 0; k < tall.length; k++) {
    const [x, d] = [xs[Math.floor(k / w)]!, ds[k % w]!];
    PEAKS.forEach(([px, pd, height, width, round], i) => {
      // (Every part is longer along the shore than towards us.)
      const [dx, dd] = [x - px, (d - pd) * 1.7];
      const far = Math.sqrt(dx * dx + dd * dd) / width;
      if (far > 2.4) return;
      // Spurs fan out from the peak, wandering, and split on their way down.
      const turn = Math.atan2(dd, dx);
      const a = (turn + 0.35 * Math.sin(turn + i) + 0.2 * Math.sin(turn * 2 + i * 2.3)) / (Math.PI * 2);
      const s = 0.62 * ridged(a * 7 + 0.22 * Math.sin(far * 4 + i)) + 0.38 * ridged(a * 18 + 0.3 * Math.sin(far * 7 + i * 1.7)) * smoothstep(0.15, 0.9, far);
      const y = height * Math.exp(-1.5 * Math.pow(far / (1 + 0.3 * s), round));
      if (y > tall[k]!) [tall[k], spur[k]] = [y, s];
    });
  }
  const pos: number[] = [];
  const look: number[] = [];
  const idx: number[] = [];
  const sun = new THREE.Vector3(-0.72, 0.52, 0.46).normalize();
  const n = new THREE.Vector3();
  xs.forEach((x, j) => {
    // (Ahead of the players, a little to the right.)
    const a = -1.12 + x / SEA_R;
    const [l, r] = [Math.max(0, j - 1), Math.min(cols, j + 1)];
    ds.forEach((d, i) => {
      const k = j * w + i;
      const [f, t] = [Math.max(0, i - 1), Math.min(rows, i + 1)];
      n.set((tall[l * w + i]! - tall[r * w + i]!) / (xs[r]! - xs[l]!), 1, (tall[j * w + f]! - tall[j * w + t]!) / (ds[t]! - ds[f]!)).normalize();
      const reach = SEA_R + 5 - d * 0.25;
      pos.push(Math.cos(a) * reach, SEA_Y + tall[k]! - 0.9, Math.sin(a) * reach);
      look.push(Math.max(0, n.dot(sun)), 0.5 + spur[k]! * 0.5, tall[k]! / Math.max(4, tall[j * w]!));
      if (j < cols && i < rows) idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w);
    });
  });
  return hazy(pos, look, idx, '#c6ccda', '#8493b8');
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

  /** The coast across the gulf: ranges flattened by the haze, and before them Jebel Boukornine. */
  private mountains(): THREE.Group {
    const g = new THREE.Group();
    const rnd = sequence(23);
    const phases = Array.from({ length: 8 }, () => rnd() * 7);
    const rough = (a: number, k: number) =>
      Math.sin(a * 9 + phases[k]!) * 0.5 + Math.sin(a * 21 + phases[k + 1]!) * 0.28 + Math.sin(a * 47 + phases[k + 2]!) * 0.14 + Math.sin(a * 110 + phases[k + 3]!) * 0.05;
    const bump = (a: number, at: number, w: number) => Math.exp(-(((a - at) / w) ** 2));
    const range = (r: number, steps: number, height: (a: number) => number, low: string, high: string) => {
      const pos: number[] = [];
      const look: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= steps; i++) {
        // From behind the café round to the east.
        const a = -Math.PI * 1.02 + (i / steps) * Math.PI * 1.3;
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        const lit = 0.5 + (height(a + 0.02) - height(a - 0.02)) * 0.16;
        pos.push(x, SEA_Y - 1, z, x, SEA_Y + Math.max(0.3, height(a)), z);
        look.push(lit, 0.5, 0, lit, 0.5, 1);
        if (i < steps) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      g.add(hazy(pos, look, idx, low, high));
    };
    // The far range, almost the colour of the air.
    range(SEA_R + 14, 200, (a) => 8.5 + rough(a, 0) * 4 + 5 * bump(a, -2.3, 0.35), '#d3d8e4', '#b9c2d8');
    range(SEA_R + 7, 260, (a) => 3.4 + rough(a, 4) * 1.7 + 6 * bump(a, -1.12, 0.22) + 4 * bump(a, -0.35, 0.3), '#c6ccda', '#8d9bbe');
    g.add(boukornine());
    return g;
  }

  readonly fleet: THREE.Object3D[] = [];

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
