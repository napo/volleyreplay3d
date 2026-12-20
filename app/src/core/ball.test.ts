import { describe, expect, it } from 'vitest';
import {
  backgroundSampleTimes,
  ballCandidates,
  medianBackground,
  thresholdMap,
} from './ball';

// Synthetic-frame tests mirroring app/core-rs/src/ball.rs tests, so the
// TypeScript port is held to the same semantics as Rust/Python.

const W = 128;
const H = 96;

function frameWith(
  rects: [number, number, number, number, [number, number, number]][],
): Uint8Array {
  const f = new Uint8Array(W * H * 3).fill(100); // uniform hall colour
  for (const [x, y, w, h, col] of rects) {
    for (let yy = y; yy < y + h; yy++) {
      for (let xx = x; xx < x + w; xx++) {
        for (let c = 0; c < 3; c++) f[(yy * W + xx) * 3 + c] = col[c];
      }
    }
  }
  return f;
}

describe('ball candidates', () => {
  it('finds a moving ball at the exact centroid and a person blob', () => {
    const bg = frameWith([]);
    const thr = thresholdMap(bg, W, H);
    const frame = frameWith([
      [40, 30, 8, 8, [240, 240, 240]],
      [80, 20, 30, 60, [20, 20, 20]],
    ]);
    const prev2 = frameWith([
      [30, 30, 8, 8, [240, 240, 240]],
      [78, 20, 30, 60, [20, 20, 20]],
    ]);
    const { balls, blobs } = ballCandidates(frame, bg, thr, prev2, W, H);
    expect(balls).toHaveLength(1);
    expect(balls[0].cx).toBeCloseTo(43.5, 2);
    expect(balls[0].cy).toBeCloseTo(33.5, 2);
    expect(balls[0].area).toBe(64);
    expect(balls[0].meanBgr).toEqual([240, 240, 240]);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].area).toBe(30 * 60);
  });

  it('gates out a static object', () => {
    const bg = frameWith([]);
    const thr = thresholdMap(bg, W, H);
    const frame = frameWith([[40, 30, 8, 8, [240, 240, 240]]]);
    const { balls } = ballCandidates(frame, bg, thr, frame.slice(), W, H);
    expect(balls).toHaveLength(0);
  });

  it('produces nothing without the frame two steps back', () => {
    const bg = frameWith([]);
    const thr = thresholdMap(bg, W, H);
    const frame = frameWith([[40, 30, 8, 8, [240, 240, 240]]]);
    const { balls, blobs } = ballCandidates(frame, bg, thr, null, W, H);
    expect(balls).toHaveLength(0);
    expect(blobs).toHaveLength(0);
  });

  it('rejects a thin streak by shape', () => {
    const bg = frameWith([]);
    const thr = thresholdMap(bg, W, H);
    const frame = frameWith([[40, 30, 24, 2, [240, 240, 240]]]);
    const prev2 = frameWith([[40, 40, 24, 2, [240, 240, 240]]]);
    const { balls } = ballCandidates(frame, bg, thr, prev2, W, H);
    expect(balls).toHaveLength(0);
  });
});

describe('threshold map', () => {
  it('is 45 on flat background and raised on edges', () => {
    const bg = frameWith([]);
    for (let y = 0; y < H; y++) {
      for (let x = 64; x < W; x++) {
        for (let c = 0; c < 3; c++) bg[(y * W + x) * 3 + c] = 200;
      }
    }
    const thr = thresholdMap(bg, W, H);
    expect(thr[10 * W + 10]).toBeCloseTo(45, 2);
    expect(thr[10 * W + 64]).toBeGreaterThan(300); // 45 + 1.2*300
  });
});

describe('median background', () => {
  it('removes a moving player', () => {
    const frames = [0, 1, 2, 3, 4].map((i) =>
      frameWith([[10 + i * 20, 30, 8, 8, [20, 20, 20]]]),
    );
    const bg = medianBackground(frames, W, H);
    expect(bg.every((v) => v === 100)).toBe(true);
  });

  it('matches numpy even-count truncation', () => {
    const a = new Uint8Array([100, 100, 100]);
    const b = new Uint8Array([101, 101, 101]);
    expect(Array.from(medianBackground([a, b], 1, 1))).toEqual([100, 100, 100]);
    expect(medianBackground([a], 2, 2)).toHaveLength(0);
  });
});

describe('background sample times', () => {
  it('spans the match with 60 instants', () => {
    const times = backgroundSampleTimes(129.0, 1694.5);
    expect(times).toHaveLength(60);
    expect(times[0]).toBeCloseTo(134.0, 9);
    expect(times[59]).toBeCloseTo(1689.5, 9);
  });
});
