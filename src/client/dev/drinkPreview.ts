/**
 * Dev-only sheet of the café's drinks (open /drink-preview.html with `npm run dev`): each 3D drink, photographed for the
 * menu, below the picture the game uses. After changing how a drink looks, save the new picture over the old one in
 * src/client/assets/drinks/.
 */
import '@fontsource/lilita-one';
import '@fontsource/fredoka';
import '@fontsource/fredoka/700.css';
import * as THREE from 'three';
import { DRINKS } from '../../shared/protocol';
import { drinkPicture } from '../drinkPictures';
import { ensureCardFonts } from '../game3d/cardArt';
import { DrinkProp } from '../game3d/drinks';
import { addLightRig, castShadows, environmentMap, setShadowTaps, setupRenderer } from '../game3d/look';

declare global {
  interface Window {
    __drinksReady?: boolean;
  }
}

/** Render size, and the longer side of the finished picture (px). */
const SIZE = 512;
const PICTURE = 192;

/** The part of the canvas that was drawn on: a tall bottle and a wide cup both fill their tile. */
function painted(gl: WebGLRenderingContext | WebGL2RenderingContext) {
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
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

await ensureCardFonts();
setShadowTaps(14);
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(SIZE, SIZE, false);
renderer.setClearColor(0x000000, 0);
setupRenderer(renderer, true);
const scene = new THREE.Scene();
scene.environment = environmentMap(renderer);
castShadows(addLightRig(scene, -1).sun, 1024, { left: -5, right: 5, bottom: -5, top: 5 });
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);

for (const { id, name } of DRINKS) {
  const prop = new DrinkProp(id);
  prop.root.rotation.y = -0.5;
  // Frame the visible parts (the click target is bigger than the drink).
  prop.hit.removeFromParent();
  prop.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(prop.root);
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const dist = (Math.max(size.x, size.y, size.z) * 0.56) / Math.tan(THREE.MathUtils.degToRad(12));
  camera.position.set(centre.x, centre.y + dist * 0.36, centre.z - dist);
  camera.lookAt(centre);
  scene.add(prop.root);
  renderer.render(scene, camera);
  const { x, y, w, h } = painted(renderer.getContext());
  const scale = PICTURE / Math.max(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(renderer.domElement, x, y, w, h, 0, 0, canvas.width, canvas.height);
  prop.root.removeFromParent();
  prop.dispose();

  const save = document.createElement('a');
  save.textContent = `Save ${id}.webp`;
  save.download = `${id}.webp`;
  save.href = canvas.toDataURL('image/webp', 0.9);
  const column = document.createElement('div');
  column.className = 'drink';
  column.append(name, drinkPicture(id), canvas, save);
  document.getElementById('app')!.appendChild(column);
}
window.__drinksReady = true;
