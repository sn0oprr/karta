import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { animator, ease, moveObject, wait } from '../src/client/game3d/tween';

/** Lets the promises that just settled run on. */
const settle = () => new Promise((r) => setImmediate(r));

describe('animations', () => {
  afterEach(() => {
    animator.clear();
    vi.restoreAllMocks();
  });

  it('follows a target that moves on the way, and ends exactly on it', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const card = new THREE.Object3D();
    const slot = new THREE.Vector3(4, 0, 0);
    let there = false;
    void moveObject(card, {
      position: slot.clone(),
      scale: 1,
      duration: 100,
      arc: 1,
      ease: ease.linear,
      track: (o) => {
        o.position.copy(slot);
        o.scale = 2;
      },
    }).then(() => (there = true));
    animator.tick((now = 1050));
    expect(card.position.x).toBeCloseTo(2);
    expect(card.position.y).toBeCloseTo(1);
    slot.set(0, 0, -6);
    animator.tick((now = 1100));
    await settle();
    expect(there).toBe(true);
    expect(card.position.toArray()).toEqual([0, 0, -6]);
    expect(card.scale.x).toBeCloseTo(2);
  });

  it('leaves the target it was given alone when nothing tracks it', async () => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const card = new THREE.Object3D();
    const to = new THREE.Vector3(1, 2, 3);
    void moveObject(card, { position: to, duration: 50 });
    to.set(9, 9, 9);
    animator.tick((now = 60));
    expect(card.position.toArray()).toEqual([1, 2, 3]);
  });

  it('drops everything on clear: what awaits it goes no further', async () => {
    const steps: string[] = [];
    void (async () => {
      steps.push('dealing');
      await wait(20);
      steps.push('dealt');
    })();
    animator.clear();
    animator.tick(performance.now() + 1000);
    await settle();
    expect(steps).toEqual(['dealing']);
  });
});
