// Synthetic tests mirroring the Rust suite in core-rs/src/detect.rs.
import { describe, expect, it } from 'vitest';
import {
  autoTiles,
  decodeTile,
  detectFromTiles,
  frameTiles,
  medianJerseyColour,
  nms,
  threadInfo,
  tileTensor,
  PAD,
  ROW,
  TILE,
  type Detection,
} from './detect';
import { makeProjector, type Calibration } from './geometry';

const demo: Calibration = {
  width: 1280,
  height: 720,
  f: 865.0896,
  k1: -0.330887,
  k2: 0.135009,
  rvec: [-0.518218, 1.78447, 1.91722],
  tvec: [-0.01652, -0.73777, -17.35364],
};

/** Synthetic [8400, 85] output, one person at stride-8 grid (gx, gy). */
function synthetic(
  gx: number, gy: number, cxOff: number, cyOff: number,
  logW: number, logH: number, obj: number, person: number,
): Float32Array {
  const out = new Float32Array(8400 * ROW);
  const base = (gy * 80 + gx) * ROW;
  out[base] = cxOff;
  out[base + 1] = cyOff;
  out[base + 2] = logW;
  out[base + 3] = logH;
  out[base + 4] = obj;
  out[base + 5] = person;
  return out;
}

describe('detect (mirror of core-rs detect.rs)', () => {
  it('decodes a known box with tile offset', () => {
    const out = synthetic(10, 20, 0.5, 0.25, Math.log(5), Math.log(12.5), 0.9, 0.8);
    const boxes = decodeTile(out, [250, 180], 0.25);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].x0).toBeCloseTo(250 + 84 - 20, 3);
    expect(boxes[0].y0).toBeCloseTo(180 + 162 - 50, 3);
    expect(boxes[0].x1).toBeCloseTo(250 + 84 + 20, 3);
    expect(boxes[0].y1).toBeCloseTo(180 + 162 + 50, 3);
    expect(boxes[0].score).toBeCloseTo(0.72, 6);
  });

  it('drops below-confidence detections', () => {
    const out = synthetic(10, 20, 0.5, 0.25, 1, 2, 0.5, 0.4); // 0.20
    expect(decodeTile(out, [0, 0], 0.25)).toHaveLength(0);
  });

  it('NMS suppresses overlap, keeps distinct, highest first', () => {
    const a: Detection = { x0: 0, y0: 0, x1: 40, y1: 100, score: 0.9 };
    const dup: Detection = { x0: 2, y0: 1, x1: 42, y1: 101, score: 0.8 };
    const far: Detection = { x0: 200, y0: 0, x1: 240, y1: 100, score: 0.7 };
    const kept = nms([dup, far, a], 0.5);
    expect(kept.map((k) => k.score)).toEqual([0.9, 0.7]);
  });

  it('merges the same person seen in two tiles', () => {
    const outA = synthetic(30, 20, 0.5, 0.25, Math.log(5), Math.log(12.5), 0.9, 0.9);
    const outB = synthetic(28, 20, 0.5, 0.25, Math.log(5), Math.log(12.5), 0.85, 0.9);
    expect(detectFromTiles([outA, outB], [[0, 0], [16, 0]], 0.25)).toHaveLength(1);
  });

  it('tileTensor pads with grey and keeps BGR order, unnormalised', () => {
    const frame = new Uint8Array(4 * 2 * 3);
    frame.set([10, 20, 30], 0); // pixel (0,0) BGR
    const t = tileTensor(frame, 4, 2, [2, 0]);
    expect(t[0]).toBe(0); // frame pixel (2,0) is black
    expect(t[10]).toBe(PAD); // beyond frame width
    expect(t[TILE * TILE + 10]).toBe(PAD);
    expect(t[5 * TILE]).toBe(PAD); // below frame height
    const t0 = tileTensor(frame, 4, 2, [0, 0]);
    expect(t0[0]).toBe(10);
    expect(t0[TILE * TILE]).toBe(20);
    expect(t0[2 * TILE * TILE]).toBe(30);
  });

  it('autoTiles stay in frame and cover the court centre', () => {
    const tiles = autoTiles(demo);
    expect(tiles.length).toBeGreaterThan(0);
    for (const [x, y] of tiles) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(1280 - TILE);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(720 - TILE);
    }
    const [u, v] = makeProjector(demo)(0, 0, 1);
    expect(
      tiles.some(([x, y]) => u >= x && u < x + TILE && v >= y && v < y + TILE),
    ).toBe(true);
  });

  it('frameTiles cover a smaller-than-tile frame with one tile', () => {
    expect(frameTiles(854, 480)).toEqual([[0, 0], [214, 0]]);
    expect(frameTiles(640, 480)).toEqual([[0, 0]]);
  });

  it('median jersey colour reads the central crop', () => {
    const w = 100;
    const h = 100;
    const frame = new Uint8Array(w * h * 3).fill(200); // background
    // Jersey area: x 30-70, y 18-45 of the box below -> fill BGR red-ish.
    for (let y = 18; y < 45; y++)
      for (let x = 30; x < 70; x++) frame.set([30, 40, 180], (y * w + x) * 3);
    const box: Detection = { x0: 0, y0: 0, x1: 100, y1: 100, score: 0.9 };
    expect(medianJerseyColour(frame, w, h, box)).toEqual([30, 40, 180]);
  });

  it('threadInfo: threads only when cross-origin isolated, capped at 2', () => {
    expect(threadInfo(false, 16)).toEqual({ isolated: false, threads: 1 });
    expect(threadInfo(true, 16)).toEqual({ isolated: true, threads: 2 });
    expect(threadInfo(true, 2)).toEqual({ isolated: true, threads: 2 });
    expect(threadInfo(true, 0)).toEqual({ isolated: true, threads: 1 });
  });
});
