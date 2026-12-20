// Player tracking, TypeScript port of pipeline/ptrack.py: filter
// detections to plausible on-court players (ground position from the
// box foot, expected-height ratio), assign teams by court side with the
// red-vs-non-red jersey rule near the net (tuned to the demo gym:
// red team R>B, blue B>=R; libero unknown), track per team with gated
// Hungarian assignment, merge fragments, keep the 6 longest tracks,
// median-filter and interpolate. Pure module.

import { groundPoint, makeProjector, type Calibration } from './geometry';

export interface PlayerFrame {
  /** Sample frame number within the rally window (30 fps). */
  n: number;
  /** Boxes [x0,y0,x1,y1,score] in calibration pixels. */
  boxes: number[][];
  /** Median jersey colour per box, BGR. */
  cols: number[][];
}

export interface ExcludeZone {
  xmin?: number;
  xmax?: number;
  ymin?: number;
  ymax?: number;
  dark_only?: boolean;
}

export interface TrackedTeam {
  /** Per sample time, 6 slots: [x, y, observed] (NaN when no track). */
  slots: [number, number, number][][];
  /** Median jersey colour (BGR) per slot. */
  cols: number[][];
}

const STEP = 5;
const HZ = 30 / STEP;

/** ptrack.dets_ground. */
export function detsGround(
  cal: Calibration, boxes: number[][], cols: number[][], exclude: ExcludeZone[] = [],
): { g: [number, number][]; team: number[]; conf: number[]; cols: number[][] } {
  const project = makeProjector(cal);
  const g: [number, number][] = [];
  const team: number[] = [];
  const conf: number[] = [];
  const keptCols: number[][] = [];
  boxes.forEach((bx, i) => {
    const foot: [number, number] = [(bx[0] + bx[2]) / 2, bx[3]];
    const ground = groundPoint(cal, foot[0], foot[1]);
    const h = bx[3] - bx[1];
    const top = project(ground[0], ground[1], 1.7);
    const hexp = Math.abs(foot[1] - top[1]);
    const ratio = h / Math.max(hexp, 1);
    let ok =
      ratio > 0.45 && ratio < 1.45 &&
      Math.abs(ground[0]) < 5.6 && Math.abs(ground[1]) < 12.5 &&
      bx[3] < cal.height - 5; // Python: bx[3] < 715 at 720p
    const col = cols[i] ?? [0, 0, 0];
    for (const z of exclude) {
      let inz =
        ground[0] > (z.xmin ?? -99) && ground[0] < (z.xmax ?? 99) &&
        ground[1] > (z.ymin ?? -99) && ground[1] < (z.ymax ?? 99);
      if (z.dark_only) inz = inz && Math.max(...col) < 95;
      if (inz) ok = false;
    }
    if (!ok) return;
    const rb = col[2] - col[0];
    let t = ground[1] > 0 ? 1 : 0; // 1 = blue (y>0), 0 = red
    if (Math.abs(ground[1]) < 0.9) t = rb > 12 ? 0 : 1;
    g.push([ground[0], ground[1]]);
    team.push(t);
    conf.push(bx[4]);
    keptCols.push(col);
  });
  return { g, team, conf, cols: keptCols };
}

/** Hungarian assignment (rectangular), returns [row, col] pairs. */
export function linearSumAssignment(cost: number[][]): [number, number][] {
  const n = cost.length;
  const m = n ? cost[0].length : 0;
  if (!n || !m) return [];
  // Pad to square with large cost; standard O(N^3) potentials method.
  const N = Math.max(n, m);
  const a: number[][] = Array.from({ length: N + 1 }, (_, i) =>
    Array.from({ length: N + 1 }, (_, j) =>
      i === 0 || j === 0 ? 0 : i <= n && j <= m ? cost[i - 1][j - 1] : 1e6,
    ),
  );
  const u = new Array(N + 1).fill(0);
  const v = new Array(N + 1).fill(0);
  const p = new Array(N + 1).fill(0);
  const way = new Array(N + 1).fill(0);
  for (let i = 1; i <= N; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array(N + 1).fill(Infinity);
    const used = new Array(N + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= N; j++) {
        if (used[j]) continue;
        const cur = a[i0][j] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= N; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; }
        else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const pairs: [number, number][] = [];
  for (let j = 1; j <= N; j++)
    if (p[j] > 0 && p[j] <= n && j <= m) pairs.push([p[j] - 1, j - 1]);
  return pairs;
}

interface Track {
  pos: [number, number];
  last: number;
  born: number;
  hist: Map<number, [number, number]>;
  cols: number[][];
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function interp(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0;
  while (xs[lo + 1] < x) lo++;
  const w = (x - xs[lo]) / (xs[lo + 1] - xs[lo]);
  return ys[lo] * (1 - w) + ys[lo + 1] * w;
}

/** ptrack.track: sample frame numbers + per-team tracked slots. */
export function trackPlayers(
  cal: Calibration, frames: PlayerFrame[], exclude: ExcludeZone[] = [],
): { ns: number[]; teams: [TrackedTeam, TrackedTeam] } {
  const ns = frames.map((f) => f.n);
  const T = frames.length;
  const D = frames.map((f) => detsGround(cal, f.boxes, f.cols, exclude));
  const teams = [0, 1].map((team) => {
    let tr: Track[] = [];
    for (let ti = 0; ti < T; ti++) {
      const d = D[ti];
      let idx = d.team.map((t, i) => (t === team ? i : -1)).filter((i) => i >= 0);
      // Suppress duplicates (two boxes on one player), highest conf first.
      if (idx.length > 1) {
        const keep: number[] = [];
        for (const i of [...idx].sort((a, b) => d.conf[b] - d.conf[a]))
          if (keep.every((j) => Math.hypot(d.g[i][0] - d.g[j][0], d.g[i][1] - d.g[j][1]) > 0.55))
            keep.push(i);
        idx = keep;
      }
      const used = new Set<number>();
      if (tr.length && idx.length) {
        const cost = tr.map((t) => {
          const miss = ti - t.last;
          const gate = 1.1 + 0.55 * Math.min(miss - 1, 6);
          return idx.map((i) => {
            const dist = Math.hypot(d.g[i][0] - t.pos[0], d.g[i][1] - t.pos[1]);
            return dist < gate ? dist : 50;
          });
        });
        for (const [i, j] of linearSumAssignment(cost)) {
          if (cost[i][j] < 50) {
            const t = tr[i];
            const gi = idx[j];
            t.pos = [...d.g[gi]];
            t.last = ti;
            t.hist.set(ti, [...d.g[gi]]);
            t.cols.push(d.cols[gi]);
            used.add(j);
          }
        }
      }
      idx.forEach((gi, j) => {
        if (used.has(j) || d.conf[gi] < 0.35) return;
        if (tr.every((t) => Math.hypot(d.g[gi][0] - t.pos[0], d.g[gi][1] - t.pos[1]) > 0.9))
          tr.push({
            pos: [...d.g[gi]], last: ti, born: ti,
            hist: new Map([[ti, [...d.g[gi]] as [number, number]]]),
            cols: [d.cols[gi]],
          });
      });
    }
    tr = tr.filter((t) => t.hist.size >= 3);
    tr.sort((a, b) => a.born - b.born);
    // Merge fragments: a track born after another died nearby.
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < tr.length; i++) {
        for (let j = 0; j < tr.length; j++) {
          if (i === j) continue;
          const a = tr[i];
          const b = tr[j];
          const ea = Math.max(...a.hist.keys());
          const sb = Math.min(...b.hist.keys());
          if (sb > ea && sb - ea <= HZ * 4) {
            const pa = a.hist.get(ea)!;
            const pb = b.hist.get(sb)!;
            if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) < 1.0 + (0.7 * (sb - ea)) / HZ * 1.5) {
              for (const [k, val] of b.hist) a.hist.set(k, val);
              a.cols.push(...b.cols);
              tr.splice(j, 1);
              merged = true;
              break outer;
            }
          }
        }
      }
    }
    tr.sort((a, b) => b.hist.size - a.hist.size);
    tr = tr.slice(0, 6);
    const slots: [number, number, number][][] = Array.from({ length: T }, () =>
      Array.from({ length: 6 }, () => [NaN, NaN, NaN] as [number, number, number]),
    );
    const cols: number[][] = [];
    tr.forEach((t, k) => {
      const ks = [...t.hist.keys()].sort((a, b) => a - b);
      let xs = ks.map((i) => t.hist.get(i)!);
      if (ks.length >= 3) {
        const xm = xs.map((p) => [...p] as [number, number]);
        for (let i = 1; i < ks.length - 1; i++) {
          xm[i] = [
            median([xs[i - 1][0], xs[i][0], xs[i + 1][0]]),
            median([xs[i - 1][1], xs[i][1], xs[i + 1][1]]),
          ];
        }
        xs = xm;
      }
      for (let ti = 0; ti < T; ti++) {
        slots[ti][k] = [
          interp(ks, xs.map((p) => p[0]), ti),
          interp(ks, xs.map((p) => p[1]), ti),
          t.hist.has(ti) ? 1 : 0,
        ];
      }
      cols.push([0, 1, 2].map((c) => median(t.cols.map((col) => col[c]))));
    });
    return { slots, cols };
  }) as [TrackedTeam, TrackedTeam];
  return { ns, teams };
}
