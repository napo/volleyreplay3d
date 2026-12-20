// YOLOX person-detection pre/post-processing (WEB.md W3 / DETECTION.md
// D5), pure TypeScript mirror of app/core-rs/src/detect.rs and
// pipeline/det.py. Inference itself lives behind a runtime
// (platform/detectWeb.ts, onnxruntime-web). Frames are BGR24, as
// everywhere in the pipeline.

import { makeProjector, type Calibration } from './geometry';

/** Model input size (square tiles), as in det.py. */
export const TILE = 640;
/** Grey padding value YOLOX expects outside the frame. */
export const PAD = 114;
/** Values per anchor row: cx, cy, w, h, objectness, 80 class scores. */
export const ROW = 85;
const STRIDES = [8, 16, 32];

export interface Detection {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  score: number;
}

/**
 * Tile origins covering the court, port of auto_tiles() in det.py /
 * auto_tiles in detect.rs. Explicit detector_tiles in config.json still
 * override this upstream.
 */
export function autoTiles(calib: Calibration): [number, number][] {
  const { width: w, height: h } = calib;
  const project = makeProjector(calib);
  const us: number[] = [];
  const vs: number[] = [];
  for (const x of [-5.5, 5.5]) {
    for (const y of [-12, -6, 0, 6, 12]) {
      for (const z of [0, 2.2]) {
        const [u, v] = project(x, y, z);
        if (u > -200 && u < w + 200) {
          us.push(u);
          vs.push(v);
        }
      }
    }
  }
  if (!us.length) return [[0, 0]];
  const x0 = Math.max(0, Math.min(...us) - 20);
  const x1 = Math.min(w, Math.max(...us) + 20);
  const y0 = Math.trunc(Math.min(Math.max(Math.min(...vs) - 20, 0), Math.max(0, h - TILE)));
  const span = x1 - x0 - 80;
  const n = Math.max(1, Math.ceil(span / (TILE - 80)));
  const xs =
    n === 1
      ? [x0]
      : Array.from({ length: n }, (_, i) => x0 + ((Math.max(x0, x1 - TILE) - x0) * i) / (n - 1));
  return xs.map((x) => [
    Math.min(Math.max(Math.round(x), 0), Math.max(0, Math.trunc(w) - TILE)),
    y0,
  ]);
}

/**
 * Fallback when no calibration is available in the browser yet: cover
 * the whole frame with 640 tiles, 80 px overlap, clamped in-frame.
 * Detection still works; tiles just are not court-focused.
 */
export function frameTiles(width: number, height: number): [number, number][] {
  const axis = (len: number) => {
    const max = Math.max(0, len - TILE);
    if (max === 0) return [0];
    const n = Math.max(1, Math.ceil((len - 80) / (TILE - 80)));
    return Array.from({ length: n }, (_, i) =>
      Math.round(n === 1 ? 0 : (max * i) / (n - 1)),
    );
  };
  const tiles: [number, number][] = [];
  for (const y of axis(height)) for (const x of axis(width)) tiles.push([x, y]);
  return tiles;
}

/**
 * Decode one tile's raw YOLOX output into person boxes in frame
 * coordinates. `output` is the flattened [8400, 85] tensor for a
 * 640x640 input (grids 80/40/20 at strides 8/16/32, row-major y then
 * x, as det.py builds them with meshgrid). Score = objectness * person
 * class, kept above `conf`, exactly as det.py.
 */
export function decodeTile(
  output: Float32Array,
  tile: [number, number],
  conf: number,
): Detection[] {
  const boxes: Detection[] = [];
  let row = 0;
  for (const stride of STRIDES) {
    const grid = TILE / stride;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const base = row * ROW;
        row++;
        if (base + ROW > output.length) return boxes;
        const score = output[base + 4] * output[base + 5]; // class 0 = person
        if (score <= conf) continue;
        const cx = (output[base] + gx) * stride;
        const cy = (output[base + 1] + gy) * stride;
        const bw = Math.exp(output[base + 2]) * stride;
        const bh = Math.exp(output[base + 3]) * stride;
        boxes.push({
          x0: cx - bw / 2 + tile[0],
          y0: cy - bh / 2 + tile[1],
          x1: cx + bw / 2 + tile[0],
          y1: cy + bh / 2 + tile[1],
          score,
        });
      }
    }
  }
  return boxes;
}

/**
 * Extract one tile as the model's input tensor: float32 NCHW
 * [1, 3, 640, 640], BGR channel order and no normalisation, grey 114
 * outside the frame — exactly det.py's preprocessing.
 */
export function tileTensor(
  frame: Uint8Array,
  width: number,
  height: number,
  tile: [number, number],
): Float32Array {
  const size = TILE;
  const out = new Float32Array(3 * size * size).fill(PAD);
  for (let y = 0; y < size; y++) {
    const fy = tile[1] + y;
    if (fy < 0 || fy >= height) continue;
    for (let x = 0; x < size; x++) {
      const fx = tile[0] + x;
      if (fx < 0 || fx >= width) continue;
      const src = (fy * width + fx) * 3;
      if (src + 2 >= frame.length) continue;
      for (let c = 0; c < 3; c++) out[c * size * size + y * size + x] = frame[src + c];
    }
  }
  return out;
}

function iou(a: Detection, b: Detection): number {
  const inter =
    Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
    Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const area = (d: Detection) => Math.max(0, d.x1 - d.x0) * Math.max(0, d.y1 - d.y0);
  const union = area(a) + area(b) - inter;
  return union <= 0 ? 0 : inter / union;
}

/**
 * Non-maximum suppression as det.py calls it: OpenCV NMSBoxes with the
 * confidence threshold already applied in decode and IoU 0.5. Greedy by
 * descending score; ties keep input order.
 */
export function nms(boxes: Detection[], iouThreshold: number): Detection[] {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const kept: Detection[] = [];
  for (const candidate of sorted) {
    if (kept.every((k) => iou(k, candidate) <= iouThreshold)) kept.push(candidate);
  }
  return kept;
}

/** Full post-processing for one frame: decode every tile, merge, NMS. */
export function detectFromTiles(
  outputs: Float32Array[],
  tiles: [number, number][],
  conf: number,
): Detection[] {
  const all: Detection[] = [];
  outputs.forEach((output, i) => {
    if (tiles[i]) all.push(...decodeTile(output, tiles[i], conf));
  });
  return nms(all, 0.5);
}

/**
 * Median jersey colour of a box, as pipeline/05_giocatrici.py: central
 * crop x 30-70%, y 18-45% of the box, per-channel median (BGR).
 * Returns [0,0,0] for an empty crop, like the Python.
 */
export function medianJerseyColour(
  frame: Uint8Array,
  width: number,
  height: number,
  box: Detection,
): [number, number, number] {
  const x0 = Math.trunc(Math.max(0, box.x0 + (box.x1 - box.x0) * 0.3));
  const x1 = Math.trunc(Math.min(width, box.x1 - (box.x1 - box.x0) * 0.3));
  const y0 = Math.trunc(Math.max(0, box.y0 + (box.y1 - box.y0) * 0.18));
  const y1 = Math.trunc(Math.min(height, box.y0 + (box.y1 - box.y0) * 0.45));
  const channels: number[][] = [[], [], []];
  for (let y = y0; y < Math.max(y0 + 1, y1) && y < height; y++) {
    for (let x = x0; x < Math.max(x0 + 1, x1) && x < width; x++) {
      const src = (y * width + x) * 3;
      for (let c = 0; c < 3; c++) channels[c].push(frame[src + c]);
    }
  }
  if (!channels[0].length) return [0, 0, 0];
  return channels.map((values) => {
    values.sort((a, b) => a - b);
    const mid = values.length >> 1;
    return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  }) as [number, number, number];
}

export interface ThreadInfo {
  /** True when COOP/COEP isolation is active (SharedArrayBuffer). */
  isolated: boolean;
  /** WASM threads to use: up to 2 when isolated, else 1. */
  threads: number;
}

/**
 * WASM thread budget for browser inference. Threads need cross-origin
 * isolation (COOP/COEP, provided on Pages by coi-serviceworker);
 * without it onnxruntime-web must run single-thread. Capped at 2,
 * like desktop `ort`: measured headless (1.5 shared CPUs, 18 frames)
 * 1 thread 3.57 s/frame, 2 threads 2.60, 4 threads 3.54-5.39 —
 * oversubscription hurts and starves frame extraction.
 */
export function threadInfo(isolated: boolean, cores: number): ThreadInfo {
  return { isolated, threads: isolated ? Math.min(2, Math.max(1, cores || 1)) : 1 };
}
