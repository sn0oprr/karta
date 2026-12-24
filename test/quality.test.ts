import { describe, expect, it } from 'vitest';
import { Governor, type Quality, pickTier, pixelRatioFor, qualityFor } from '../src/client/game3d/quality';

const device = { forced: null, touch: false, cores: 8, gpu: 'ANGLE (Apple, Apple M2, OpenGL 4.1)' };

describe('graphics quality', () => {
  it('starts from what the device says about itself', () => {
    expect(pickTier(device)).toBe('high');
    expect(pickTier({ ...device, cores: 0 })).toBe('high');
    expect(pickTier({ ...device, cores: 2 })).toBe('medium');
    expect(pickTier({ ...device, touch: true })).toBe('medium');
    expect(pickTier({ ...device, touch: true, cores: 4 })).toBe('low');
    expect(pickTier({ ...device, gpu: 'Google SwiftShader' })).toBe('low');
  });

  it('obeys ?gfx=, and nothing else that is written there', () => {
    expect(pickTier({ ...device, touch: true, cores: 2, forced: 'high' })).toBe('high');
    expect(pickTier({ ...device, forced: 'low' })).toBe('low');
    expect(pickTier({ ...device, forced: 'ultra' })).toBe('high');
  });

  it('never draws more pixels than the screen has, or than the tier allows', () => {
    const high = qualityFor('high');
    expect(pixelRatioFor(high, 1440, 900, 1)).toBe(1);
    expect(pixelRatioFor(high, 390, 844, 3)).toBe(high.pixelRatio);
    for (const tier of ['high', 'medium', 'low'] as const) {
      const q = qualityFor(tier);
      const r = pixelRatioFor(q, 2560, 1440, 2);
      expect(2560 * r * 1440 * r).toBeLessThanOrEqual(q.maxPixels * 1.001);
    }
  });
});

describe('the governor', () => {
  /** Feeds it `count` frames of `ms` each, starting at `from`; returns the time after the last one. */
  const run = (g: Governor, from: number, count: number, ms: number) => {
    let now = from;
    for (let i = 0; i < count; i++) g.frame((now += ms), ms);
    return now;
  };
  const watch = (tier: 'high' | 'medium' | 'low') => {
    const steps: Quality[] = [];
    const g = new Governor(tier, (q) => steps.push(q));
    return { g, steps };
  };

  it('leaves a device that keeps up alone', () => {
    const { g, steps } = watch('high');
    run(g, 0, 2000, 1000 / 60);
    expect(steps).toHaveLength(0);
  });

  it('is not upset by a hiccup, or by the time a tab was hidden', () => {
    const { g, steps } = watch('high');
    for (let i = 0, now = 0; i < 1000; i++) {
      const ms = i % 10 === 0 ? 90 : i % 101 === 0 ? 4000 : 16;
      g.frame((now += ms), ms);
    }
    expect(steps).toHaveLength(0);
  });

  it('draws fewer pixels first, then goes down a tier, until there is nothing left to save', () => {
    const { g, steps } = watch('high');
    run(g, 0, 5000, 40);
    expect(steps.map((q) => q.tier)).toEqual(['high', 'medium', 'medium', 'low', 'low']);
    const pixels = steps.map((q) => q.maxPixels);
    expect(pixels).toEqual([...pixels].sort((a, b) => b - a));
    expect(steps[0]!.maxPixels).toBeLessThan(qualityFor('high').maxPixels);
  });

  it('waits after a change, while shaders compile, before it judges again', () => {
    const { g, steps } = watch('high');
    const now = run(g, 0, 70, 40);
    expect(steps).toHaveLength(1);
    run(g, now, 60, 40); // (2.4 s)
    expect(steps).toHaveLength(1);
  });
});
