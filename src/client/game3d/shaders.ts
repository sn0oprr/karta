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

export interface CompileOptions {
  /** The scene it stands in, when it is not a scene itself. */
  scene?: THREE.Scene;
  /** The image it is drawn into (by default the canvas): colours leave the shader in another form for each. */
  target?: THREE.WebGLRenderTarget | null;
  /** How long the page may be kept busy at a time (ms): by default half a frame, so that whatever moves goes on moving. */
  spell?: number;
}

/** Compiles all that `what` needs to be drawn, side by side and off the page's thread where the browser can. */
export async function compileFor(renderer: THREE.WebGLRenderer, what: THREE.Object3D, camera: THREE.Camera, { scene = what as THREE.Scene, target = null, spell = 8 }: CompileOptions = {}): Promise<void> {
  let since = performance.now();
  const until = since + PATIENCE_MS;
  const pause = async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    since = performance.now();
  };
  try {
    const drawn: THREE.Object3D[] = [];
    what.traverse((o) => void ('material' in o && drawn.push(o)));
    const programs = new Set<Program>();
    for (const o of drawn) {
      // (Frames may be drawn in between, into images of their own.)
      const current = renderer.getRenderTarget();
      renderer.setRenderTarget(target);
      for (const m of renderer.compile(o, camera, scene)) {
        const program = programOf(renderer, m);
        if (program) programs.add(program);
      }
      renderer.setRenderTarget(current);
      keepPrograms(renderer);
      if (performance.now() - since > spell) await pause();
    }
    for (const program of programs) {
      while (!program.isReady() && performance.now() < until) await pause();
      if (!program.isReady()) return;
      // The first time a shader is used, the page waits for the names of all it can be told. That is done here, too.
      program.getUniforms();
      program.getAttributes();
      if (performance.now() - since > spell) await pause();
    }
  } catch {
    // Nothing is lost: three.js compiles what it lacks when it draws.
  }
}
