// Ballistic + drag flight fitting, TypeScript port of pipeline/geom.py
// fit3d and pipeline/phys.py fitdrag, mirroring app/core-rs fit.rs/drag.rs.
// Pure module. Drag refinement: Levenberg-Marquardt, numeric Jacobian,
// IRLS soft_l1 weights (f_scale 2 px), x_scale [1,1,1,3,3,3], at most 40
// residual evaluations, as scipy least_squares in the pipeline.

import { cameraCentre, makeProjector, pixelRay, type Calibration } from './geometry';
import { G, simulateFlight, type Vec3 } from './physics';

export interface FlightFit {
  p0: Vec3;
  v0: Vec3;
  residualsPx: number[];
  positions: Vec3[];
  velocities: Vec3[];
  rms: number;
}

/** Solve a 6x6 dense system, Gaussian elimination with partial pivoting. */
export function solve6(aIn: number[][], bIn: number[]): number[] | null {
  const a = aIn.map((r) => [...r]);
  const b = [...bIn];
  for (let col = 0; col < 6; col++) {
    let pivot = col;
    for (let r = col + 1; r < 6; r++)
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    if (Math.abs(a[pivot][col]) < 1e-12) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];
    for (let row = col + 1; row < 6; row++) {
      const factor = a[row][col] / a[col][col];
      for (let k = col; k < 6; k++) a[row][k] -= factor * a[col][k];
      b[row] -= factor * b[col];
    }
  }
  const x = new Array(6).fill(0);
  for (let i = 5; i >= 0; i--) {
    let sum = b[i];
    for (let k = i + 1; k < 6; k++) sum -= a[i][k] * x[k];
    x[i] = sum / a[i][i];
  }
  return x;
}

/**
 * Closed-form ballistic fit (geom.fit3d): frames are frame numbers,
 * uv matching pixels. p0/v0 at the first observation.
 */
export function fitBallistic(
  cal: Calibration, frames: number[], uv: [number, number][], fps = 30,
): FlightFit | null {
  if (frames.length !== uv.length || frames.length < 3) return null;
  const centre = cameraCentre(cal);
  const ata = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const atb = new Array(6).fill(0);
  for (let i = 0; i < uv.length; i++) {
    const t = (frames[i] - frames[0]) / fps;
    const d = pixelRay(cal, uv[i][0], uv[i][1]);
    const s = [
      [0, -d[2], d[1]],
      [d[2], 0, -d[0]],
      [-d[1], d[0], 0],
    ];
    const rhsPoint = [centre[0], centre[1], centre[2] + 0.5 * G * t * t];
    for (let r = 0; r < 3; r++) {
      const row = [s[r][0], s[r][1], s[r][2], s[r][0] * t, s[r][1] * t, s[r][2] * t];
      const rhs = s[r][0] * rhsPoint[0] + s[r][1] * rhsPoint[1] + s[r][2] * rhsPoint[2];
      for (let a = 0; a < 6; a++) {
        for (let b = 0; b < 6; b++) ata[a][b] += row[a] * row[b];
        atb[a] += row[a] * rhs;
      }
    }
  }
  const x = solve6(ata, atb);
  if (!x) return null;
  const p0 = x.slice(0, 3) as Vec3;
  const v0 = x.slice(3) as Vec3;
  const project = makeProjector(cal);
  const positions: Vec3[] = [];
  const velocities: Vec3[] = [];
  const residualsPx: number[] = [];
  for (let i = 0; i < uv.length; i++) {
    const t = (frames[i] - frames[0]) / fps;
    const p: Vec3 = [
      p0[0] + v0[0] * t,
      p0[1] + v0[1] * t,
      p0[2] + v0[2] * t - 0.5 * G * t * t,
    ];
    positions.push(p);
    velocities.push([v0[0], v0[1], v0[2] - G * t]);
    const [pu, pv] = project(p[0], p[1], p[2]);
    residualsPx.push(Math.hypot(pu - uv[i][0], pv - uv[i][1]));
  }
  return { p0, v0, residualsPx, positions, velocities, rms: rms(residualsPx) };
}

export function rms(values: number[]): number {
  return values.length
    ? Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length)
    : NaN;
}

const F_SCALE = 2.0;
const X_SCALE = [1, 1, 1, 3, 3, 3];

/**
 * Generic LM over 6 parameters with soft_l1 IRLS weights — the shared
 * engine behind fitDrag and the node-refinement in recon (build.py uses
 * scipy least_squares with endpoint priors; same scheme, plain loss
 * there is approximated by the same weights, declared in WEB.md).
 */
export function lmSolve(
  residualFn: (x: number[]) => number[],
  x0: number[],
  maxEvals = 40,
  robust = true,
): { x: number[]; residuals: number[]; evaluations: number } {
  const cost = (res: number[]) =>
    res.reduce((s, r) => {
      const q = r * r;
      return s + (robust
        ? F_SCALE * F_SCALE * (Math.sqrt(1 + q / (F_SCALE * F_SCALE)) - 1)
        : 0.5 * q);
    }, 0);
  const weight = (r: number) =>
    robust ? 1 / Math.sqrt(1 + (r / F_SCALE) ** 2) : 1;
  let x = [...x0];
  let res = residualFn(x);
  let evaluations = 1;
  let current = cost(res);
  let lambda = 1e-3;
  while (evaluations < maxEvals) {
    const m = res.length;
    const jac: number[][] = Array.from({ length: m }, () => new Array(6).fill(0));
    for (let j = 0; j < 6 && evaluations < maxEvals; j++) {
      const step = 1e-6 * X_SCALE[j];
      const xp = [...x];
      xp[j] += step;
      const rp = residualFn(xp);
      evaluations++;
      for (let i = 0; i < m; i++) jac[i][j] = (rp[i] - res[i]) / step;
    }
    const ata = Array.from({ length: 6 }, () => new Array(6).fill(0));
    const atb = new Array(6).fill(0);
    for (let i = 0; i < m; i++) {
      const w = weight(res[i]);
      for (let a = 0; a < 6; a++) {
        for (let b = 0; b < 6; b++) ata[a][b] += w * jac[i][a] * jac[i][b];
        atb[a] -= w * jac[i][a] * res[i];
      }
    }
    let improved = false;
    for (let attempt = 0; attempt < 8 && evaluations < maxEvals; attempt++) {
      const damped = ata.map((r) => [...r]);
      for (let d = 0; d < 6; d++) damped[d][d] += lambda * (ata[d][d] + 1e-9);
      const delta = solve6(damped, atb);
      if (!delta) break;
      const candidate = x.map((v, i) => v + delta[i]);
      const candRes = residualFn(candidate);
      evaluations++;
      const candCost = cost(candRes);
      if (candCost < current) {
        const gain = current - candCost;
        x = candidate;
        res = candRes;
        current = candCost;
        lambda = Math.max(lambda / 3, 1e-9);
        improved = true;
        if (gain < 1e-10) evaluations = maxEvals; // converged
        break;
      }
      lambda *= 10;
      if (lambda > 1e9) break;
    }
    if (!improved) break;
  }
  return { x, residuals: res, evaluations };
}

/** Drag-aware refinement (phys.fitdrag) starting from a ballistic seed. */
export function fitDrag(
  cal: Calibration, frames: number[], uv: [number, number][],
  p0: Vec3, v0: Vec3, fps = 30,
): FlightFit | null {
  if (frames.length !== uv.length || frames.length < 3) return null;
  const times = frames.map((f) => (f - frames[0]) / fps);
  const project = makeProjector(cal);
  const residualFn = (x: number[]) => {
    const samples = simulateFlight(x.slice(0, 3) as Vec3, x.slice(3) as Vec3, times);
    const out: number[] = [];
    samples.forEach((sample, i) => {
      const [pu, pv] = project(sample.position[0], sample.position[1], sample.position[2]);
      out.push(pu - uv[i][0], pv - uv[i][1]);
    });
    return out;
  };
  const { x } = lmSolve(residualFn, [...p0, ...v0], 40, true);
  const samples = simulateFlight(x.slice(0, 3) as Vec3, x.slice(3) as Vec3, times);
  const residualsPx = samples.map((sample, i) => {
    const [pu, pv] = project(sample.position[0], sample.position[1], sample.position[2]);
    return Math.hypot(pu - uv[i][0], pv - uv[i][1]);
  });
  return {
    p0: x.slice(0, 3) as Vec3,
    v0: x.slice(3) as Vec3,
    residualsPx,
    positions: samples.map((s) => s.position),
    velocities: samples.map((s) => s.velocity),
    rms: rms(residualsPx),
  };
}
