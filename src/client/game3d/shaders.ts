/** Compiling a shader takes long, above all on a phone: it is done once for each, and never on the way to the screen. */
import type * as THREE from 'three';

const kept = new WeakSet<object>();

/**
 * Holds on to every program this renderer has made so far. (three.js drops a program with the last material that
 * uses it, so each new table would wait for the very shaders the one before it threw away.)
 */
export function keepPrograms(renderer: THREE.WebGLRenderer) {
  for (const program of renderer.info.programs ?? []) {
    if (kept.has(program)) continue;
    kept.add(program);
    program.usedTimes++;
  }
}

/** (Its types leave this out.) */
type Program = THREE.WebGLProgram & { isReady: () => boolean };

/** The shader a material is drawn with, once it has one. */
const programOf = (renderer: THREE.WebGLRenderer, m: THREE.Material) => (renderer.properties.get(m) as { currentProgram?: Program }).currentProgram;

/**
 * Draws what shares a shader together. (three.js goes by material, and most of them are one of a kind: it would change
 * shaders over a hundred times a frame, for some fifty shaders.)
 */
export function drawByShader(renderer: THREE.WebGLRenderer) {
  const shader = (m: THREE.Material) => programOf(renderer, m)?.id ?? 0;
  renderer.setOpaqueSort(
    (a, b) =>
      a.groupOrder - b.groupOrder ||
      a.renderOrder - b.renderOrder ||
      shader(a.material) - shader(b.material) ||
      a.material.id - b.material.id ||
      a.z - b.z ||
      a.id - b.id,
  );
}

/** After this long, go on: whatever is not ready is waited for when it is drawn. */
const PATIENCE_MS = 8000;

/** Compiles all that `scene` needs to be drawn, side by side and off the page's thread where the browser can. */
export async function compileFor(renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera): Promise<void> {
  try {
    // (Asked for something this browser cannot do, three.js would grumble in the console.)
    const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
    const done = parallel ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera);
    keepPrograms(renderer);
    await Promise.race([done, new Promise((resolve) => setTimeout(resolve, PATIENCE_MS))]);
  } catch {
    // Nothing is lost: three.js compiles what it lacks when it draws.
  }
}
