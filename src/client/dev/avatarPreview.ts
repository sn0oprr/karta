/**
 * Dev-only sheet of the café characters (open /avatar-preview.html with `npm run dev`): each crew
 * member's portrait next to their 3D look-alike from the front, the side, close up, from across the
 * table, from top to toe and from behind. Query params: ?all=1 adds the regulars, ?only=<id,id> picks
 * characters, ?views=<0,2> picks views, ?shot=<…> sets another, ?color=<0…7> dresses the regulars,
 * ?size=<render px>, ?view=<display px>.
 */
import '@fontsource/lilita-one';
import '@fontsource/fredoka';
import * as THREE from 'three';
import { AVATAR_COLORS, CREW, type CharacterId, REGULARS, isCrew } from '../../shared/protocol';
import { CREW_PORTRAITS } from '../crewPortraits';
import { Avatar } from '../game3d/avatar';
import { addLightRig, castShadows, environmentMap, setShadowTaps, setupRenderer } from '../game3d/look';

declare global {
  interface Window {
    __avatarsReady?: boolean;
  }
}

const params = new URLSearchParams(location.search);
const SIZE = Number(params.get('size') ?? 440);
const only = params.get('only')?.split(',');
const views = params.get('views')?.split(',');
if (params.get('view')) document.documentElement.style.setProperty('--view', `${Number(params.get('view'))}px`);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(1);
renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(0x000000, 0);
setupRenderer(renderer, true);
setShadowTaps(24);

const scene = new THREE.Scene();
scene.environment = environmentMap(renderer);
castShadows(addLightRig(scene, -1).sun, 1536, { left: -5, right: 5, bottom: -6, top: 5 });
const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 200);

/** Where the camera sits for each view (the avatar faces −Z). */
const VIEWS: { yaw: number; from: [number, number, number]; at: [number, number, number] }[] = [
  { yaw: 0.3, from: [0, 2.7, -10.5], at: [0, 1.4, 0] },
  { yaw: 1.35, from: [0, 2.7, -10.5], at: [0, 1.4, 0] },
  // Close-up on the face.
  { yaw: 0.12, from: [0, 2.6, -6.6], at: [0, 2.25, 0] },
  // Roughly how a player across the table sees them: from above, at a distance.
  { yaw: 0.05, from: [0, 9.5, -12], at: [0, 0.6, 0] },
  // All of them, chair and shoes and all.
  { yaw: -0.6, from: [0, 1.5, -24], at: [0, -1.6, 0] },
  // From behind.
  { yaw: 2.6, from: [0, 4, -11], at: [0, 1.2, 0] },
];

// A view of one's own: ?shot=<yaw>,<from x,y,z>,<at x,y,z>
const shot = params.get('shot')?.split(',').map(Number);
if (shot?.length === 7) VIEWS.splice(0, VIEWS.length, { yaw: shot[0]!, from: [shot[1]!, shot[2]!, shot[3]!], at: [shot[4]!, shot[5]!, shot[6]!] });

const ids: CharacterId[] = [...CREW, ...(params.get('all') ? REGULARS : [])].map((c) => c.id).filter((id) => !only || only.includes(id));
const app = document.getElementById('app')!;

for (const id of ids) {
  const row = document.createElement('div');
  row.className = 'row';
  const who = document.createElement('div');
  who.className = 'who';
  who.textContent = [...CREW, ...REGULARS].find((c) => c.id === id)!.name;
  row.appendChild(who);
  if (isCrew(id)) {
    const img = document.createElement('img');
    img.src = CREW_PORTRAITS[id];
    img.alt = '';
    row.appendChild(img);
  }
  const av = new Avatar({ character: id, skin: 1, color: AVATAR_COLORS[Number(params.get('color') ?? 1)] ?? AVATAR_COLORS[1] });
  av.update(0, 0);
  scene.add(av.root);
  for (const v of VIEWS.filter((_, i) => !views || views.includes(String(i)))) {
    av.root.rotation.y = v.yaw;
    camera.position.set(...v.from);
    camera.lookAt(...v.at);
    renderer.render(scene, camera);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
    row.appendChild(canvas);
  }
  scene.remove(av.root);
  av.dispose();
  app.appendChild(row);
}
window.__avatarsReady = true;
