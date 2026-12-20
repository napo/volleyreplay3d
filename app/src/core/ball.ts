// Ball candidates by classical background subtraction (WEB.md W2),
// mirroring app/core-rs/src/ball.rs and pipeline/01_sfondo.py +
// 02_palla.py exactly. No model: a generic detector does not see the
// small fast ball at this resolution, while median-background
// differencing plus flight physics does.
//
// Channel order: frames are BGR24 byte arrays (3 bytes per pixel,
// blue, green, red), exactly as the ffmpeg raw pipe delivers them to
// the Python pipeline. Canvas gives RGBA; the frame engine
// (platform/frames.ts) converts RGBA -> BGR24, so the candidate
// record below — including mean colour as mean B, G, R — is identical
// to the Python/Rust record. (The differencing sums are
// order-invariant; the mean colour is not, hence the conversion.)

export interface BallCandidate {
  cx: number;
  cy: number;
  area: number;
  w: number;
  h: number;
  meanDiff: number;
  /** Mean colour in B, G, R order, as in 02_palla.py. */
  meanBgr: [number, number, number];
}

/** A large moving blob (a person), saved to mask people out later. */
export interface Blob {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
}

/**
 * Per-pixel threshold map from the median background: raised where the
 * background has strong edges (dilate minus erode over 3x3, summed over
 * channels), so net cords and line markings do not fire.
 * thr = clip(45 + 1.2 * edge, 0, 765). Border pixels clamp, matching
 * the Rust port (OpenCV's default border in Python differs only at the
 * outermost pixel ring).
 */
export function thresholdMap(bg: Uint8Array, width: number, height: number): Float32Array {
  const thr = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let edge = 0;
      for (let c = 0; c < 3; c++) {
        let hi = 0;
        let lo = 255;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = Math.min(height - 1, Math.max(0, y + dy));
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.min(width - 1, Math.max(0, x + dx));
            const v = bg[(ny * width + nx) * 3 + c];
            if (v > hi) hi = v;
            if (v < lo) lo = v;
          }
        }
        edge += hi - lo;
      }
      thr[y * width + x] = Math.min(765, Math.max(0, 45 + 1.2 * edge));
    }
  }
  return thr;
}

/**
 * Candidates for one frame. `prev2` is the frame two steps back (the
 * motion gate); without it, as in Python, no candidates are produced.
 * Filters: area 5-220, side <= 24, fill >= 0.4, aspect <= 2.6, at
 * least half the blob moving (max channel diff vs prev2 > 18, dilated
 * 5x5). Large blobs (area >= 120, not ball-shaped) are returned too.
 */
export function ballCandidates(
  frame: Uint8Array,
  bg: Uint8Array,
  thr: Float32Array,
  prev2: Uint8Array | null,
  width: number,
  height: number,
): { balls: BallCandidate[]; blobs: Blob[] } {
  if (!prev2) return { balls: [], blobs: [] };
  const n = width * height;
  const diff = new Float32Array(n);
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 3;
    const d =
      Math.abs(frame[o] - bg[o]) +
      Math.abs(frame[o + 1] - bg[o + 1]) +
      Math.abs(frame[o + 2] - bg[o + 2]);
    diff[i] = d;
    mask[i] = d > thr[i] ? 1 : 0;
  }
  // Motion gate: max channel difference vs prev2 > 18, dilated 5x5.
  const motionDilated = new Uint8Array(n);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const o = i * 3;
      if (
        Math.abs(frame[o] - prev2[o]) <= 18 &&
        Math.abs(frame[o + 1] - prev2[o + 1]) <= 18 &&
        Math.abs(frame[o + 2] - prev2[o + 2]) <= 18
      ) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        const row = ny * width;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < width) motionDilated[row + nx] = 1;
        }
      }
    }
  }
  // Connected components, 8-connectivity, iterative flood fill.
  const label = new Uint8Array(n);
  const balls: BallCandidate[] = [];
  const blobs: Blob[] = [];
  const stack: number[] = [];
  const pixels: number[] = [];
  for (let start = 0; start < n; start++) {
    if (!mask[start] || label[start]) continue;
    label[start] = 1;
    stack.length = 0;
    stack.push(start);
    pixels.length = 0;
    while (stack.length) {
      const i = stack.pop() as number;
      pixels.push(i);
      const x = i % width;
      const y = (i / width) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= width) continue;
          const j = ny * width + nx;
          if (mask[j] && !label[j]) {
            label[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    const area = pixels.length;
    if (area < 5) continue;
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    for (const i of pixels) {
      const x = i % width;
      const y = (i / width) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const bw = x1 - x0 + 1;
    const bh = y1 - y0 + 1;
    if (area <= 220 && bw <= 24 && bh <= 24) {
      const fill = area / (bw * bh);
      const aspect = Math.max(bw, bh) / Math.max(1, Math.min(bw, bh));
      if (fill < 0.4 || aspect > 2.6) continue;
      let moving = 0;
      for (const i of pixels) if (motionDilated[i]) moving++;
      if (moving / pixels.length < 0.5) continue;
      let sx = 0;
      let sy = 0;
      let sd = 0;
      let sb = 0;
      let sg = 0;
      let sr = 0;
      for (const i of pixels) {
        sx += i % width;
        sy += (i / width) | 0;
        sd += diff[i];
        sb += frame[i * 3];
        sg += frame[i * 3 + 1];
        sr += frame[i * 3 + 2];
      }
      balls.push({
        cx: sx / area,
        cy: sy / area,
        area,
        w: bw,
        h: bh,
        meanDiff: sd / area,
        meanBgr: [sb / area, sg / area, sr / area],
      });
    } else if (area >= 120) {
      blobs.push({ x: x0, y: y0, w: bw, h: bh, area });
    }
  }
  return { balls, blobs };
}

/**
 * Sample times for the median background, port of 01_sfondo.py:
 * 60 frames spread over the interval, 5 s in from both ends.
 */
export function backgroundSampleTimes(t0: number, t1: number): number[] {
  return Array.from({ length: 60 }, (_, i) => t0 + 5 + (i * (t1 - t0 - 10)) / 59);
}

/**
 * Per-byte median of BGR24 frames, matching numpy: for an even count
 * the mean of the two middle values, truncated to a byte like
 * `.astype(np.uint8)`. Players move, the hall does not, so the median
 * is the empty hall. Frames of the wrong size are skipped, as Python
 * skips undecodable ones; empty input gives an empty background.
 *
 * Implementation: a 256-bin histogram per byte position (reset via a
 * touched-bin list) instead of sorting a column per byte — same
 * result, much faster in JS at video resolutions.
 */
export function medianBackground(
  frames: Uint8Array[],
  width: number,
  height: number,
): Uint8Array {
  const size = width * height * 3;
  const good = frames.filter((f) => f.length === size);
  if (good.length === 0) return new Uint8Array(0);
  const bg = new Uint8Array(size);
  const counts = new Int32Array(256);
  const touched: number[] = [];
  const count = good.length;
  const mid = count >> 1; // 0-based index of upper middle
  for (let i = 0; i < size; i++) {
    touched.length = 0;
    for (const f of good) {
      const v = f[i];
      if (counts[v] === 0) touched.push(v);
      counts[v]++;
    }
    // Walk bins in value order to the middle element(s).
    touched.sort((a, b) => a - b);
    let seen = 0;
    let lower = 0;
    let upper = 0;
    let foundLower = false;
    for (const v of touched) {
      seen += counts[v];
      if (!foundLower && seen > mid - (count % 2 === 0 ? 1 : 0)) {
        lower = v;
        foundLower = true;
      }
      if (seen > mid) {
        upper = v;
        break;
      }
    }
    bg[i] = count % 2 === 1 ? upper : ((lower + upper) / 2) | 0;
    for (const v of touched) counts[v] = 0;
  }
  return bg;
}
