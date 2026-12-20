// Ball flight linking, TypeScript port of pipeline/balltrack.py
// (step 3, 03_voli.py): merge near-duplicate candidates, drop those
// touching big foreground blobs or static hot spots, seed tracks from
// frame pairs, extend them model-based through clutter, keep those
// agreeing with a ballistic flight from the calibrated camera, dedupe
// and merge neighbours. Frame numbers are local to the processed
// segment (frame 0 = segment start, 30 fps), candidates already scaled
// to calibration pixels. Pure module.

import type { Calibration } from './geometry';
import { fitBallistic } from './fit';
import type { Vec3 } from './physics';

/** One frame of W2 output: balls are 9-value records, blobs [x,y,w,h,area]. */
export interface CandidateFrame {
  balls: number[][];
  blobs: number[][];
}

export interface Flight {
  /** Observations [frame, u, v, area], sorted by frame. */
  p: number[][];
  /** Quadratic image model from fitq: [t0, cx, cy]. */
  m: [number, number[], number[]];
  rms: number;
  ay: number;
  f0: number;
  f1: number;
  p0: Vec3;
  v0: Vec3;
  /** Fitted 3D positions per observation. */
  P: Vec3[];
}

/** balltrack.merge: cluster candidates within rad px, area-weighted. */
export function mergeCandidates(frames: CandidateFrame[], rad = 11): CandidateFrame[] {
  return frames.map(({ balls, blobs }) => {
    let c = balls;
    if (c.length > 1) {
      c = [...c].sort((a, b) => b[2] - a[2]);
      const used = new Array(c.length).fill(false);
      const keep: number[][] = [];
      for (let i = 0; i < c.length; i++) {
        if (used[i]) continue;
        const group: number[] = [];
        for (let j = 0; j < c.length; j++) {
          if (!used[j] && Math.hypot(c[j][0] - c[i][0], c[j][1] - c[i][1]) < rad) {
            group.push(j);
            used[j] = true;
          }
        }
        const wSum = group.reduce((s, j) => s + c[j][2], 0);
        const r = [...c[i]];
        r[0] = group.reduce((s, j) => s + c[j][0] * c[j][2], 0) / wSum;
        r[1] = group.reduce((s, j) => s + c[j][1] * c[j][2], 0) / wSum;
        r[2] = wSum;
        keep.push(r);
      }
      c = keep;
    }
    return { balls: c, blobs };
  });
}

/** Heat map of candidate density on 4 px cells (180x320 at 1280x720). */
export function heatmap(frames: CandidateFrame[], width: number, height: number): Float32Array {
  const cols = Math.ceil(width / 4);
  const rows = Math.ceil(height / 4);
  const h = new Float32Array(rows * cols);
  for (const { balls } of frames)
    for (const c of balls) {
      const ix = Math.min(cols - 1, Math.max(0, Math.floor(c[0] / 4)));
      const iy = Math.min(rows - 1, Math.max(0, Math.floor(c[1] / 4)));
      h[iy * cols + ix] += 1;
    }
  return h;
}

/** Hot cells: density above 0.4% of frames, dilated 3x3 (03_voli.py). */
export function hotCells(frames: CandidateFrame[], width: number, height: number): Uint8Array {
  const cols = Math.ceil(width / 4);
  const rows = Math.ceil(height / 4);
  const h = heatmap(frames, width, height);
  const hot = new Uint8Array(rows * cols);
  // Python: N*0.004 over the whole match. Browser segments can be one
  // rally, where that threshold would erase the ball path itself; floor
  // of 8 hits/cell keeps whole-match behaviour identical (N > 2000).
  const threshold = Math.max(frames.length * 0.004, 8);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      if (h[y * cols + x] <= threshold) continue;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < cols && ny >= 0 && ny < rows) hot[ny * cols + nx] = 1;
        }
    }
  return hot;
}

/** balltrack.isolated: mask of candidates not on blobs / hot spots. */
export function isolated(
  frames: CandidateFrame[], hot: Uint8Array, width: number, height: number,
): boolean[][] {
  const cols = Math.ceil(width / 4);
  const rows = Math.ceil(height / 4);
  return frames.map(({ balls, blobs }) =>
    balls.map((c) => {
      let ok = c[2] >= 6 && c[2] <= 220;
      if (ok)
        for (const b of blobs)
          if (c[0] > b[0] - 5 && c[0] < b[0] + b[2] + 5 &&
              c[1] > b[1] - 5 && c[1] < b[1] + b[3] + 5) { ok = false; break; }
      if (ok) {
        const ix = Math.min(cols - 1, Math.max(0, Math.floor(c[0] / 4)));
        const iy = Math.min(rows - 1, Math.max(0, Math.floor(c[1] / 4)));
        if (hot[iy * cols + ix] >= 1) ok = false;
      }
      return ok;
    }),
  );
}

type QuadModel = [number, number[], number[]];

/** Least-squares polynomial fit (balltrack.fitq), normal equations. */
export function fitq(f: number[], x: number[], y: number[], deg = 2): QuadModel {
  const t0 = f[0];
  const n = deg + 1;
  const solve = (vals: number[]) => {
    const ata = Array.from({ length: n }, () => new Array(n).fill(0));
    const atb = new Array(n).fill(0);
    f.forEach((fi, i) => {
      const t = fi - t0;
      const powers = Array.from({ length: n }, (_, k) => t ** k);
      for (let a = 0; a < n; a++) {
        for (let b = 0; b < n; b++) ata[a][b] += powers[a] * powers[b];
        atb[a] += powers[a] * vals[i];
      }
    });
    // Gaussian elimination (n <= 3).
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let r = col + 1; r < n; r++)
        if (Math.abs(ata[r][col]) > Math.abs(ata[pivot][col])) pivot = r;
      [ata[col], ata[pivot]] = [ata[pivot], ata[col]];
      [atb[col], atb[pivot]] = [atb[pivot], atb[col]];
      for (let row = col + 1; row < n; row++) {
        const factor = ata[row][col] / ata[col][col];
        for (let k = col; k < n; k++) ata[row][k] -= factor * ata[col][k];
        atb[row] -= factor * atb[col];
      }
    }
    const out = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let sum = atb[i];
      for (let k = i + 1; k < n; k++) sum -= ata[i][k] * out[k];
      out[i] = sum / ata[i][i];
    }
    return out;
  };
  return [t0, solve(x), solve(y)];
}

export function predQuad(m: QuadModel, f: number): [number, number] {
  const t = f - m[0];
  const evalPoly = (c: number[]) => c.reduce((s, v, i) => s + v * t ** i, 0);
  return [evalPoly(m[1]), evalPoly(m[2])];
}

type SeedPoint = [number, number, number, number]; // frame, u, v, area

/** balltrack.seeds: greedy constant-velocity tracklets from pairs. */
export function seeds(
  frames: CandidateFrame[], iso: boolean[][], f0: number, f1: number,
): SeedPoint[][] {
  let act: SeedPoint[][] = [];
  const done: SeedPoint[][] = [];
  const cand = (fi: number) => frames[fi].balls.filter((_, j) => iso[fi][j]);
  for (let fi = f0; fi < f1; fi++) {
    const c = cand(fi);
    const used = new Array(c.length).fill(false);
    for (const t of act) {
      const last = t[t.length - 1];
      const prev = t[t.length - 2];
      const dt = fi - last[0];
      const vx = (last[1] - prev[1]) / (last[0] - prev[0]);
      const vy = (last[2] - prev[2]) / (last[0] - prev[0]);
      const px = last[1] + vx * dt;
      const py = last[2] + vy * dt + 0.3 * dt * dt;
      let best = -1;
      let bestD = Infinity;
      c.forEach((candRow, j) => {
        if (used[j]) return;
        const d = Math.hypot(candRow[0] - px, candRow[1] - py);
        if (d < bestD) { bestD = d; best = j; }
      });
      if (best >= 0 && bestD < 6 + 3.0 * dt) {
        t.push([fi, c[best][0], c[best][1], c[best][2]]);
        used[best] = true;
      }
    }
    const keep: SeedPoint[][] = [];
    for (const t of act) (fi - t[t.length - 1][0] > 4 ? done : keep).push(t);
    act = keep;
    if (fi > f0) {
      const pc = cand(fi - 1);
      for (let j = 0; j < c.length; j++) {
        if (used[j] || !pc.length) continue;
        let best = -1;
        let bestD = Infinity;
        pc.forEach((p, i) => {
          const d = Math.hypot(p[0] - c[j][0], p[1] - c[j][1]);
          const score = d > 1.0 ? d : 1e9;
          if (score < bestD) { bestD = score; best = i; }
        });
        if (best >= 0 && bestD > 1.0 && bestD < 45)
          act.push([
            [fi - 1, pc[best][0], pc[best][1], pc[best][2]],
            [fi, c[j][0], c[j][1], c[j][2]],
          ]);
      }
    }
    act = act.filter((t) => !(t.length === 2 && fi - t[t.length - 1][0] >= 3));
  }
  done.push(...act);
  return done.filter((t) => t.length >= 4);
}

/** balltrack.extend: model-based extension of a seed, both directions. */
export function extendSeed(
  cal: Calibration, frames: CandidateFrame[], seed: SeedPoint[], f0: number, f1: number,
): { p: number[][]; m: QuadModel; rms: number; p0: Vec3; v0: Vec3; P: Vec3[] } | null {
  const pts = new Map<number, [number, number, number]>();
  for (const r of seed) pts.set(r[0], [r[1], r[2], r[3]]);
  const model = (direction: number): QuadModel => {
    const keys = [...pts.keys()].sort((a, b) => a - b);
    const f = direction > 0 ? keys.slice(-14) : keys.slice(0, 14);
    return fitq(
      f.map(Number),
      f.map((k) => pts.get(k)![0]),
      f.map((k) => pts.get(k)![1]),
      f.length >= 5 ? 2 : 1,
    );
  };
  for (const direction of [1, -1]) {
    let miss = 0;
    let fi = (direction > 0 ? Math.max(...pts.keys()) : Math.min(...pts.keys())) + direction;
    while (fi >= f0 && fi < f1 && miss < 6) {
      const [px, py] = predQuad(model(direction), fi);
      const c = frames[fi].balls;
      let got = false;
      if (c.length) {
        let best = 0;
        let bestD = Infinity;
        c.forEach((row, j) => {
          const d = Math.hypot(row[0] - px, row[1] - py);
          if (d < bestD) { bestD = d; best = j; }
        });
        if (bestD < 5 + 1.2 * miss) {
          pts.set(fi, [c[best][0], c[best][1], c[best][2]]);
          got = true;
        }
      }
      miss = got ? 0 : miss + 1;
      fi += direction;
    }
  }
  let keys = [...pts.keys()].sort((a, b) => a - b);
  let p = keys.map((k) => [k, ...pts.get(k)!]);
  let fit = fitBallistic(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]));
  if (!fit) return null;
  const keepIdx = fit.residualsPx.map((r, i) => (r < 5 ? i : -1)).filter((i) => i >= 0);
  if (keepIdx.length >= 5 && keepIdx.length < p.length) {
    p = keepIdx.map((i) => p[i]);
    keys = p.map((r) => r[0]);
    fit = fitBallistic(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]));
    if (!fit) return null;
  }
  const m = fitq(p.map((r) => r[0]), p.map((r) => r[1]), p.map((r) => r[2]), 2);
  return { p, m, rms: fit.rms, p0: fit.p0, v0: fit.v0, P: fit.positions };
}

/**
 * balltrack.flights over frame range [f0, f1): seed, extend, filter by
 * rms/plausibility, dedupe overlapping duplicates, merge neighbours
 * that fit one ballistic flight. Chunking like 03_voli.py is the
 * caller's job for long segments.
 */
export function findFlights(
  cal: Calibration, frames: CandidateFrame[], iso: boolean[][], f0: number, f1: number,
): Flight[] {
  const out: Flight[] = [];
  for (const seed of seeds(frames, iso, f0, f1)) {
    if (seed.length < 4) continue;
    const ext = extendSeed(cal, frames, seed, f0, f1);
    if (!ext) continue;
    const { p, m, rms: flightRms, p0, v0, P } = ext;
    if (p.length < 6 || flightRms > (p.length >= 14 ? 2.6 : 1.9)) continue;
    const vRange = Math.max(...p.map((r) => r[2])) - Math.min(...p.map((r) => r[2]));
    if (Math.hypot(p[p.length - 1][1] - p[0][1], p[p.length - 1][2] - p[0][2]) < 20 && vRange < 20)
      continue;
    if (P.some((q) => Math.abs(q[0]) > 11 || Math.abs(q[1]) > 16 || q[2] < -0.6 || q[2] > 9))
      continue;
    if (Math.hypot(...v0) > 32) continue;
    out.push({
      p, m, rms: flightRms, ay: 2 * m[2][2],
      f0: p[0][0], f1: p[p.length - 1][0], p0, v0, P,
    });
  }
  out.sort((a, b) => b.p.length - a.p.length);
  const fin: Flight[] = [];
  for (const d of out) {
    let dup = false;
    for (const e of fin) {
      const lo = Math.max(d.f0, e.f0);
      const hi = Math.min(d.f1, e.f1);
      if (hi - lo >= 0.5 * (d.f1 - d.f0)) {
        const fm = (lo + hi) / 2;
        const a = predQuad(d.m, fm);
        const b = predQuad(e.m, fm);
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 8) { dup = true; break; }
      }
    }
    if (!dup) fin.push(d);
  }
  fin.sort((a, b) => a.f0 - b.f0);
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < fin.length; i++) {
      for (let j = i + 1; j < fin.length; j++) {
        const a = fin[i];
        const b = fin[j];
        if (b.f0 - a.f1 > 8) continue;
        const byFrame = new Map<number, number[]>();
        for (const r of a.p) byFrame.set(r[0], r);
        for (const r of b.p) if (!byFrame.has(r[0])) byFrame.set(r[0], r);
        let p = [...byFrame.keys()].sort((x, y) => x - y).map((k) => byFrame.get(k)!);
        let fit = fitBallistic(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]));
        if (!fit) continue;
        const good = fit.residualsPx.filter((r) => r < 5);
        if (good.length / p.length > 0.85 &&
            Math.sqrt(good.reduce((s, r) => s + r * r, 0) / good.length) < 2.6) {
          p = p.filter((_, k) => fit!.residualsPx[k] < 5);
          fit = fitBallistic(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]));
          if (!fit) continue;
          fin[i] = {
            p,
            m: fitq(p.map((r) => r[0]), p.map((r) => r[1]), p.map((r) => r[2]), 2),
            rms: fit.rms, ay: 0, f0: p[0][0], f1: p[p.length - 1][0],
            p0: fit.p0, v0: fit.v0, P: fit.positions,
          };
          fin.splice(j, 1);
          changed = true;
          break outer;
        }
      }
    }
  }
  return fin;
}

/** Step 3 whole-segment driver with 03_voli.py chunking (1500 + 90). */
export function computeFlights(
  cal: Calibration, rawFrames: CandidateFrame[],
  onProgress?: (done: number, total: number) => void,
): Flight[] {
  const frames = mergeCandidates(rawFrames);
  const hot = hotCells(frames, cal.width, cal.height);
  const iso = isolated(frames, hot, cal.width, cal.height);
  const n = frames.length;
  const out: Flight[] = [];
  for (let a = 0; a < n; a += 1500) {
    const fl = findFlights(cal, frames, iso, Math.max(0, a - 90), Math.min(n, a + 1500 + 90));
    out.push(...fl.filter((f) => f.f0 >= a && f.f0 < a + 1500));
    onProgress?.(Math.min(n, a + 1500), n);
  }
  return out.sort((x, y) => x.f0 - y.f0);
}
