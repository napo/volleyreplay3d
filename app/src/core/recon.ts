// Reconstruction + export, TypeScript port of pipeline/recon.py,
// pipeline/build.py and pipeline/06_esporta.py: refit flight pieces
// with drag, join them into contact nodes (serve / contacts / floor /
// lost, estimated stretches declared), classify touches, sample the
// ball at 30 fps with observed/estimated/lost state, players at 10 Hz,
// and build the data.json structure the 3D replay consumes.
// Observed vs estimated stays distinguished; nothing is invented —
// the winner/score come from the marked rallies, as in the pipeline.
// Pure module. Frame numbers here are global segment frames (30 fps);
// rally windows are given in the same numbering.

import {
  cameraCentre, makeProjector, pixelRay, rodrigues, type Calibration,
} from './geometry';
import { simulateFlight, type Vec3 } from './physics';
import { fitBallistic, fitDrag, lmSolve, rms } from './fit';
import type { Flight } from './flights';
import { trackPlayers, type ExcludeZone, type PlayerFrame } from './ptrack';
import type { RallyRow } from './rallies';

const FPS = 30;
const BR = 0.105; // ball radius
const GV: Vec3 = [0, 0, -9.81];

export interface Piece {
  p: number[][];
  p0: Vec3;
  v0: Vec3;
  P: Vec3[];
  V: Vec3[];
  rms: number;
  f0: number;
  f1: number;
}

function plausible(P: Vec3[], v0: Vec3): boolean {
  return (
    P.every((q) => Math.abs(q[0]) < 9 && Math.abs(q[1]) < 14.5 && q[2] > -0.8 && q[2] < 8.5) &&
    Math.hypot(...v0) < 30
  );
}

/** recon.refit: ballistic seed (or given init) + drag refinement. */
export function refit(
  cal: Calibration, pIn: number[][], init?: { p0: Vec3; v0: Vec3 },
): Piece | null {
  let p = pIn;
  let seed = init;
  if (!seed) {
    const fit = fitBallistic(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]));
    if (!fit) return null;
    seed = { p0: fit.p0, v0: fit.v0 };
  }
  let fit = fitDrag(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]), seed.p0, seed.v0);
  if (!fit) return null;
  const keep = fit.residualsPx.map((e, i) => (e < 6 ? i : -1)).filter((i) => i >= 0);
  if (keep.length >= 6 && keep.length < p.length) {
    const initP = fit.positions[keep[0]];
    const initV = fit.velocities[keep[0]];
    p = keep.map((i) => p[i]);
    fit = fitDrag(cal, p.map((r) => r[0]), p.map((r) => [r[1], r[2]] as [number, number]), initP, initV);
    if (!fit) return null;
  }
  return {
    p, p0: fit.p0, v0: fit.v0, P: fit.positions, V: fit.velocities,
    rms: fit.rms, f0: p[0][0], f1: p[p.length - 1][0],
  };
}

/** recon.pieces: filter, merge and de-overlap flights inside a window. */
export function pieces(cal: Calibration, flights: Flight[], fa: number, fb: number): Piece[] {
  let out: Piece[] = [];
  for (const f of flights) {
    if (f.f0 < fa || f.f1 > fb || f.p.length < 7) continue;
    const g = refit(cal, f.p);
    if (!g || g.rms > 3.3 || !plausible(g.P, g.v0)) continue;
    if (g.p.length < 9 && g.rms > 1.6) continue;
    out.push(g);
  }
  out.sort((a, b) => a.f0 - b.f0);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 1 < out.length; i++) {
      const a = out[i];
      const b = out[i + 1];
      if (b.f0 - a.f1 > 10) continue;
      const byFrame = new Map<number, number[]>();
      for (const r of a.p) byFrame.set(r[0], r);
      for (const r of b.p) if (!byFrame.has(r[0])) byFrame.set(r[0], r);
      const p = [...byFrame.keys()].sort((x, y) => x - y).map((k) => byFrame.get(k)!);
      const g = refit(cal, p);
      if (g && g.rms < Math.max(a.rms, b.rms) + 0.9 &&
          g.p.length >= 0.85 * p.length && plausible(g.P, g.v0)) {
        out[i] = g;
        out.splice(i + 1, 1);
        changed = true;
        break;
      }
    }
  }
  changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i + 1 < out.length; i++) {
      const a = out[i];
      const b = out[i + 1];
      if (b.f0 > a.f1 - 2) continue;
      const lose = a.p.length < b.p.length ? i : i + 1;
      const w = lose === i ? b : a;
      const l = out[lose];
      const keep = l.p.filter((r) => r[0] < w.f0 || r[0] > w.f1);
      if (keep.length >= 8) {
        const g = refit(cal, keep);
        if (g && g.rms < 3 && plausible(g.P, g.v0) && (g.f1 < w.f0 || g.f0 > w.f1))
          out[lose] = g;
        else out.splice(lose, 1);
      } else out.splice(lose, 1);
      out.sort((x, y) => x.f0 - y.f0);
      changed = true;
      break;
    }
  }
  return out;
}

/** recon.pos_at / vel_at: ballistic extrapolation outside the span. */
export function posAt(g: Piece, f: number): Vec3 {
  const t = (f - g.f0) / FPS;
  const T = (g.f1 - g.f0) / FPS;
  if (t < 0)
    return [0, 1, 2].map((i) => g.p0[i] + g.v0[i] * t + 0.5 * GV[i] * t * t) as Vec3;
  if (t > T) {
    const d = t - T;
    const last = g.P[g.P.length - 1];
    const vlast = g.V[g.V.length - 1];
    return [0, 1, 2].map((i) => last[i] + vlast[i] * d + 0.5 * GV[i] * d * d) as Vec3;
  }
  return simulateFlight(g.p0, g.v0, [t])[0].position;
}

export interface ReconPlayer {
  team: 'R' | 'B';
  x: number[];
  y: number[];
  o: boolean[];
  col: number[]; // BGR median
}

export interface ReconNode {
  f: number;
  P: Vec3;
  kind: 'serve' | 'contact' | 'floor' | 'lost';
  obs: boolean;
  player: number | null;
  team: 'R' | 'B';
  type: string;
}

export interface ReconFlight {
  a: number;
  b: number;
  obs: boolean;
  n: number;
  rms: number | null;
  v0: number;
  v1: number;
  zmax: number;
  vz0: number;
  dir: number;
}

export interface ReconRally {
  /** Window start, match seconds. */
  t0: number;
  /** Window length in frames at 30 fps. */
  n: number;
  players: ReconPlayer[];
  nodes: ReconNode[];
  flights: ReconFlight[];
  /** Ball position per frame, NaN when untracked. */
  ball: Vec3[];
  /** 0 none, 1 observed, 2 estimated, 3 held (pre-serve). */
  bst: number[];
  server: 'R' | 'B';
  winner: 'R' | 'B';
  score: string;
  reason: string;
}

function shoot(p0: Vec3, p1: Vec3, T: number): Vec3 {
  const t = Math.max(T, 1e-3);
  let v = [0, 1, 2].map((i) => (p1[i] - p0[i]) / t - 0.5 * GV[i] * t) as Vec3;
  for (let k = 0; k < 4; k++) {
    const P = simulateFlight(p0, v, [t])[0].position;
    v = v.map((vi, i) => vi - (P[i] - p1[i]) / t) as Vec3;
  }
  return v;
}

function isToss(g: Piece): boolean {
  const hv = Math.hypot(g.v0[0], g.v0[1]);
  return (
    Math.abs(g.P[0][1]) > 8.8 && hv < 4.5 && g.v0[2] > 2.5 &&
    Math.abs(g.P[g.P.length - 1][1]) > 7.5
  );
}

export interface BuildOptions {
  /** Window [fa, fb] in segment frames; t0 = match time of fa. */
  fa: number;
  fb: number;
  t0: number;
  pre: number;
  server: 'R' | 'B';
  winner: 'R' | 'B';
  score: string;
  exclude?: ExcludeZone[];
}

/** build.build: one rally from flights + player detections. */
export function buildRally(
  cal: Calibration,
  flights: Flight[],
  playerFrames: PlayerFrame[],
  opts: BuildOptions,
): ReconRally {
  const { fa, fb, t0, pre, server, winner, score } = opts;
  const n = fb - fa;
  const project = makeProjector(cal);
  const centre = cameraCentre(cal);
  const { ns, teams } = trackPlayers(cal, playerFrames, opts.exclude ?? []);

  // Players resampled to 10 Hz.
  const T10: number[] = [];
  for (let t = 0; t < n / 30; t += 0.1) T10.push(t);
  const players: ReconPlayer[] = [];
  for (const team of [0, 1] as const) {
    const A = teams[team];
    for (let k = 0; k < 6; k++) {
      if (!A.slots.length || Number.isNaN(A.slots[0][k][0])) continue;
      const x = A.slots.map((row) => row[k][0]);
      const y = A.slots.map((row) => row[k][1]);
      const o = A.slots.map((row) => row[k][2]);
      const outside = x.filter((v) => Math.abs(v) > 4.9).length / x.length;
      const ptp = (v: number[]) => Math.max(...v) - Math.min(...v);
      if (outside > 0.85 && ptp(x) < 1.5 && ptp(y) < 2.5) continue; // static bystander
      const smooth = (v: number[]) =>
        v.map((_, i) =>
          0.25 * v[Math.max(0, i - 1)] + 0.5 * v[i] + 0.25 * v[Math.min(v.length - 1, i + 1)],
        );
      const xs = smooth(x);
      const ys = smooth(y);
      const ts = ns.map((v) => v / 30);
      const ot = ts.filter((_, i) => o[i] > 0);
      const interpAt = (vals: number[], t: number) => {
        if (t <= ts[0]) return vals[0];
        if (t >= ts[ts.length - 1]) return vals[vals.length - 1];
        let lo = 0;
        while (ts[lo + 1] < t) lo++;
        const w = (t - ts[lo]) / (ts[lo + 1] - ts[lo]);
        return vals[lo] * (1 - w) + vals[lo + 1] * w;
      };
      players.push({
        team: team === 0 ? 'R' : 'B',
        x: T10.map((t) => interpAt(xs, t)),
        y: T10.map((t) => interpAt(ys, t)),
        o: T10.map((t) => ot.some((v) => Math.abs(v - t) < 0.26)),
        col: A.cols[k] ?? [0, 0, 0],
      });
    }
  }
  const ppos = (t: number, team?: 'R' | 'B') => {
    const i = Math.min(T10.length - 1, Math.max(0, Math.round(t / 0.1)));
    return players
      .map((p, k) => ({ k, x: p.x[i], y: p.y[i] }))
      .filter((c) => !team || players[c.k].team === team);
  };

  // Ball pieces and contact nodes.
  let pcs = pieces(cal, flights, fa, fb);
  const toss = pcs.filter(isToss);
  pcs = pcs.filter((g) => !isToss(g));
  const nodes: ReconNode[] = [];
  const raySnap = (uv: [number, number], cands: [number, number][]) => {
    const d = pixelRay(cal, uv[0], uv[1]);
    let best: { P: Vec3; idx: number; dist: number } | null = null;
    for (let i = 0; i < cands.length; i++) {
      const [x, y] = cands[i];
      const lam =
        ((x - centre[0]) * d[0] + (y - centre[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
      const P: Vec3 = [
        centre[0] + d[0] * lam, centre[1] + d[1] * lam, centre[2] + d[2] * lam,
      ];
      if (P[2] < 0.15 || P[2] > 3.5) continue;
      const dist = Math.hypot(P[0] - x, P[1] - y);
      if (!best || dist < best.dist) best = { P, idx: i, dist };
    }
    return best;
  };
  const mknode = (
    f: number, uv: [number, number], Pfit: Vec3, obs: boolean,
    kind: ReconNode['kind'] = 'contact',
  ): ReconNode => {
    let team: 'R' | 'B' = Pfit[1] > 0 ? 'B' : 'R';
    let P: Vec3 = [...Pfit];
    let pl: number | null = null;
    const cand = ppos((f - fa) / 30).filter(
      (c) => Math.hypot(c.x - Pfit[0], c.y - Pfit[1]) < 3.2,
    );
    if (cand.length) {
      const S = raySnap(uv, cand.map((c) => [c.x, c.y] as [number, number]));
      if (S && S.dist < 1.2) {
        P = S.P;
        pl = cand[S.idx].k;
        team = players[pl].team;
      }
    }
    P = [P[0], P[1], Math.min(3.6, Math.max(0.25, P[2]))];
    return { f, P, kind, obs, player: pl, team, type: '' };
  };

  const srvSign = server === 'B' ? 1 : -1;
  const segs: [number, number, Piece | null][] = [];
  if (pcs.length) {
    const g = pcs[0];
    const hv = g.v0[1];
    const isServe =
      (Math.sign(g.P[0][1]) === srvSign || Math.abs(g.P[0][1]) < 2.5) &&
      hv * srvSign < -5 &&
      (g.f0 - fa) / 30 < pre + 2.0;
    if (isServe) {
      const y0 = Math.abs(g.p0[1]);
      const vy = Math.abs(g.v0[1]);
      const dtf = Math.min(14, Math.max(2, ((9.6 - y0) / Math.max(vy, 1)) * 30));
      const f = g.f0 - dtf;
      const P = posAt(g, f);
      P[1] = srvSign * Math.max(Math.abs(P[1]), 9.2);
      P[2] = Math.min(3.3, Math.max(1.6, P[2]));
      const nd: ReconNode = {
        f, P, kind: 'serve', obs: true, player: null, team: server, type: '',
      };
      const cs = ppos((f - fa) / 30, server).filter(
        (c) => Math.hypot(c.x - P[0], c.y - P[1]) < 2.0,
      );
      if (cs.length)
        nd.player = cs.reduce((best, c) =>
          Math.hypot(c.x - P[0], c.y - P[1]) < Math.hypot(best.x - P[0], best.y - P[1])
            ? c : best,
        ).k;
      nodes.push(nd);
    } else {
      // Serve not tracked: estimated serve to the first tracked contact.
      const f1 = g.f0 - 2;
      const P1 = posAt(g, f1);
      const recv = mknode(f1, project(P1[0], P1[1], P1[2]), P1, false);
      const xs = server === 'B' ? 3.0 : -1.0;
      const P0: Vec3 = [
        toss.length ? toss[toss.length - 1].P[toss[toss.length - 1].P.length - 1][0] : xs,
        srvSign * 10.0, 2.4,
      ];
      const dist = Math.hypot(recv.P[0] - P0[0], recv.P[1] - P0[1]);
      const Ts = Math.max(0.7, dist / 14.0);
      let f0 = f1 - Ts * 30;
      if (toss.length) f0 = Math.max(f0, toss[toss.length - 1].f1);
      f0 = Math.max(f0, fa + 15);
      if (f1 - f0 < 10) f0 = f1 - 10;
      nodes.push({
        f: f0, P: P0, kind: 'serve', obs: false, player: null, team: server, type: '',
      });
      segs.push([0, 1, null]);
      nodes.push(recv);
    }
    pcs.forEach((piece, i) => {
      const start = nodes.length - 1;
      if (i + 1 < pcs.length) {
        const h = pcs[i + 1];
        const gap = h.f0 - piece.f1;
        let single = false;
        let fc = 0;
        let uv: [number, number] = [0, 0];
        let Pf: Vec3 = [0, 0, 0];
        if (gap <= 45) {
          const fs: number[] = [];
          for (
            let f = Math.min(piece.f1, h.f0) - 1;
            f <= Math.min(h.f0 + 8, h.f1 - 6) + 0.01;
            f += 0.5
          ) fs.push(f);
          let bestD = Infinity;
          for (const f of fs) {
            const Pa = posAt(piece, f);
            const Pb = posAt(h, f);
            const ua = project(Pa[0], Pa[1], Pa[2]);
            const ub = project(Pb[0], Pb[1], Pb[2]);
            const d = Math.hypot(ua[0] - ub[0], ua[1] - ub[1]);
            if (d < bestD) {
              bestD = d;
              fc = f;
              uv = [(ua[0] + ub[0]) / 2, (ua[1] + ub[1]) / 2];
              Pf = [(Pa[0] + Pb[0]) / 2, (Pa[1] + Pb[1]) / 2, (Pa[2] + Pb[2]) / 2];
            }
          }
          single = bestD < (gap > 14 ? 25 : 60) + Math.max(gap, 0) * 0.6;
        }
        if (single) {
          nodes.push(mknode(fc, uv, Pf, true));
          segs.push([start, nodes.length - 1, piece]);
        } else {
          const e = Math.min(3, Math.max(gap, 4) / 4);
          const fA = piece.f1 + e;
          const fB = Math.max(h.f0 - e, fA + 4);
          const PA = posAt(piece, fA);
          nodes.push(mknode(fA, project(PA[0], PA[1], PA[2]), PA, true));
          segs.push([start, nodes.length - 1, piece]);
          const nh = Math.ceil((fB - fA) / 42.0);
          const PB = posAt(h, fB);
          const nb = mknode(fB, project(PB[0], PB[1], PB[2]), PB, true);
          const anchor = nodes[start + 1].P;
          for (let j = 1; j < nh; j++) {
            const w = j / nh;
            const fm = fA + (fB - fA) * w;
            const Pm: Vec3 = [
              anchor[0] * (1 - w) + nb.P[0] * w,
              anchor[1] * (1 - w) + nb.P[1] * w,
              1.0,
            ];
            let pl: number | null = null;
            const cand = ppos((fm - fa) / 30);
            if (cand.length) {
              const c = cand.reduce((best, cur) =>
                Math.hypot(cur.x - Pm[0], cur.y - Pm[1]) <
                Math.hypot(best.x - Pm[0], best.y - Pm[1]) ? cur : best,
              );
              if (Math.hypot(c.x - Pm[0], c.y - Pm[1]) < 2.5) {
                Pm[0] = c.x;
                Pm[1] = c.y;
                pl = c.k;
              }
            }
            nodes.push({
              f: fm, P: Pm, kind: 'contact', obs: false, player: pl,
              team: Pm[1] > 0 ? 'B' : 'R', type: '',
            });
            segs.push([nodes.length - 2, nodes.length - 1, null]);
          }
          nodes.push(nb);
          segs.push([nodes.length - 2, nodes.length - 1, null]);
        }
      } else {
        const Pe = piece.P[piece.P.length - 1];
        const Ve = piece.V[piece.V.length - 1];
        const horizon = Pe[2] < 0.8 && Ve[2] < 0 ? 0.3 : 0.02;
        const ts: number[] = [];
        for (let t = 0; t < horizon; t += 1 / 60) ts.push(t);
        const Pz = simulateFlight(Pe, Ve, ts);
        const hit = Pz.findIndex((s) => s.position[2] <= BR);
        if (hit >= 0) {
          const P: Vec3 = [...Pz[hit].position];
          P[2] = BR;
          nodes.push({
            f: piece.f1 + ts[hit] * 30, P, kind: 'floor', obs: false,
            player: null, team: P[1] > 0 ? 'B' : 'R', type: '',
          });
        } else {
          nodes.push({
            f: piece.f1, P: [...Pe], kind: 'lost', obs: true,
            player: null, team: Pe[1] > 0 ? 'B' : 'R', type: '',
          });
        }
        segs.push([start, nodes.length - 1, piece]);
      }
    });
  }
  for (let i = 1; i < nodes.length; i++)
    if (nodes[i].f < nodes[i - 1].f + 3) nodes[i].f = nodes[i - 1].f + 3;

  // Refine node positions per observed flight with endpoint priors.
  const est = new Map<number, Vec3[]>();
  for (const [i, j, g] of segs) {
    if (!g) continue;
    const A = nodes[i];
    const B = nodes[j];
    const T = (B.f - A.f) / 30;
    const gp = g.p.filter((r) => r[0] >= A.f && r[0] <= B.f);
    if (gp.length < 4) continue;
    const tt = gp.map((r) => (r[0] - A.f) / 30);
    const wA = A.kind === 'serve' ? 0.8 : A.player !== null ? 0.35 : 1.2;
    const wB = B.player !== null ? 0.35 : 1.2;
    const residualFn = (x: number[]) => {
      const samples = simulateFlight(x.slice(0, 3) as Vec3, x.slice(3) as Vec3, [...tt, T]);
      const out: number[] = [];
      gp.forEach((r, k) => {
        const [pu, pv] = project(
          samples[k].position[0], samples[k].position[1], samples[k].position[2],
        );
        out.push((pu - r[1]) / 2.0, (pv - r[2]) / 2.0);
      });
      for (let k = 0; k < 3; k++) out.push((x[k] - A.P[k]) / wA);
      const end = samples[samples.length - 1].position;
      for (let k = 0; k < 3; k++) out.push((end[k] - B.P[k]) / wB);
      return out;
    };
    const { x } = lmSolve(residualFn, [...A.P, ...shoot(A.P, B.P, T)], 25, false);
    const end = simulateFlight(x.slice(0, 3) as Vec3, x.slice(3) as Vec3, [T])[0].position;
    if (!est.has(i)) est.set(i, []);
    if (!est.has(j)) est.set(j, []);
    est.get(i)!.push(x.slice(0, 3) as Vec3);
    est.get(j)!.push(end);
  }
  for (const [i, list] of est) {
    if (nodes[i].kind === 'floor') continue;
    const P = [0, 1, 2].map(
      (k) => list.reduce((s, q) => s + q[k], 0) / list.length,
    ) as Vec3;
    P[2] = Math.min(3.7, Math.max(0.25, P[2]));
    nodes[i].P = P;
    if (nodes[i].kind === 'serve')
      nodes[i].P[1] = srvSign * Math.max(Math.abs(P[1]), 9.2);
  }

  // Flights between nodes; ball sampled per frame with state.
  const flightsOut: ReconFlight[] = [];
  const ball: Vec3[] = Array.from({ length: n }, () => [NaN, NaN, NaN]);
  const bst = new Array(n).fill(0);
  for (const [i, j, g] of segs) {
    const A = nodes[i];
    const B = nodes[j];
    const T = (B.f - A.f) / 30;
    const v = shoot(A.P, B.P, T);
    const fr: number[] = [];
    for (let f = Math.ceil(A.f - fa); f <= Math.floor(B.f - fa); f++)
      if (f >= 0 && f < n) fr.push(f);
    if (fr.length) {
      const samples = simulateFlight(
        A.P, v, fr.map((f) => Math.max(0, (f + fa - A.f) / 30)),
      );
      if (!g && Math.hypot(...v) > 25) {
        for (const f of fr) bst[f] = 0; // implausible hidden stretch: untracked
      } else {
        fr.forEach((f, k) => {
          ball[f] = samples[k].position;
          bst[f] = 2;
        });
      }
      if (g)
        for (const f of fr)
          if (f + fa >= g.f0 && f + fa <= g.f1) bst[f] = 1;
    }
    const Pz = simulateFlight(
      A.P, v, Array.from({ length: 24 }, (_, k) => (T * k) / 23),
    );
    let flightRms: number | null = null;
    if (g) {
      const gp = g.p.filter((r) => r[0] >= A.f && r[0] <= B.f);
      if (gp.length) {
        const samples = simulateFlight(A.P, v, gp.map((r) => (r[0] - A.f) / 30));
        flightRms = rms(gp.map((r, k) => {
          const [pu, pv] = project(
            samples[k].position[0], samples[k].position[1], samples[k].position[2],
          );
          return Math.hypot(pu - r[1], pv - r[2]);
        }));
      }
    }
    const vend = simulateFlight(A.P, v, [T])[0].velocity;
    flightsOut.push({
      a: i, b: j, obs: !!g, n: g ? g.p.length : 0, rms: flightRms,
      v0: Math.hypot(...v), v1: Math.hypot(...vend),
      zmax: Math.max(...Pz.map((s) => s.position[2])),
      vz0: v[2], dir: Math.sign(B.P[1] - A.P[1]),
    });
  }
  if (nodes.length) {
    const s = nodes[0];
    const f0 = Math.floor(s.f - fa);
    for (let f = 0; f <= Math.min(n - 1, Math.max(0, f0)); f++) {
      ball[f] = [s.P[0], s.P[1], s.P[2] - 0.9];
      bst[f] = 3;
    }
    if (nodes[nodes.length - 1].kind === 'floor') {
      const fl = Math.ceil(nodes[nodes.length - 1].f - fa);
      for (let f = Math.max(0, fl); f < n; f++) {
        ball[f] = [...nodes[nodes.length - 1].P];
        bst[f] = 2;
      }
    }
  }

  // Classify contacts (build.py order/geometry rules; Italian labels
  // as exported by 06_esporta.py — the viewer keys poses off them).
  let touch = 0;
  let lastteam: string | null = null;
  let prevtype = '';
  nodes.forEach((nd, idx) => {
    if (nd.kind === 'serve') {
      nd.type = 'battuta';
      lastteam = nd.team;
      touch = 0;
      prevtype = 'battuta';
      return;
    }
    if (nd.kind === 'floor') { nd.type = 'a terra'; return; }
    if (nd.kind === 'lost') { nd.type = 'palla persa di vista'; return; }
    if (nd.team !== lastteam) { touch = 1; lastteam = nd.team; }
    else touch += 1;
    const fout = idx < flightsOut.length ? flightsOut[idx] : null;
    const crosses = !!fout && nodes[fout.b].P[1] * nd.P[1] < 0;
    const z = nd.P[2];
    let ty: string;
    if (touch === 1) {
      if (Math.abs(nd.P[1]) < 1.2 && z > 2.0 &&
          (prevtype === 'attacco' || prevtype === 'pallonetto/free ball'))
        ty = 'muro';
      else ty = prevtype === 'battuta' ? 'ricezione' : 'difesa';
      if (crosses && ty !== 'muro' && z > 2.0 && Math.abs(nd.P[1]) < 3) ty = 'attacco';
    } else if (touch === 2) {
      ty = !crosses ? 'alzata' : 'attacco di seconda';
    } else ty = 'attacco';
    if (ty === 'attacco' && fout && !(z > 1.9 && fout.v0 > 9 && fout.vz0 < 3.0))
      ty = crosses ? 'pallonetto/free ball' : touch >= 3 ? 'attacco' : ty;
    if (touch > 3) ty = 'tocco';
    if (!nd.obs) ty = 'tocco (stimato)';
    nd.type = ty;
    prevtype = ty;
    if (ty === 'muro') touch = 0;
  });

  let reason = 'Azione finale non tracciata: vincitore letto dal tabellone.';
  if (nodes.length) {
    const e = nodes[nodes.length - 1];
    if (e.kind === 'floor') {
      const [x, y] = e.P;
      const side = y > 0 ? 'B' : 'R';
      const inside = Math.abs(x) <= 4.6 && Math.abs(y) <= 9.1;
      const lastc = [...nodes].reverse()
        .find((nd) => nd.kind === 'contact' || nd.kind === 'serve')!.team;
      const nm = { R: 'rosso', B: 'blu' } as const;
      if (inside && side !== winner)
        reason = `Palla a terra nel campo ${nm[side]} (punto di caduta stimato). Coerente col tabellone.`;
      else if (!inside && lastc !== winner)
        reason = `Palla a terra fuori dal campo dopo l'ultimo tocco ${nm[lastc]} (punto di caduta stimato). Coerente col tabellone.`;
      else
        reason = 'Il finale ricostruito non spiega il punto: vincitore letto dal tabellone.';
    }
  }
  return {
    t0, n, players, nodes, flights: flightsOut, ball, bst,
    server, winner, score, reason,
  };
}

// ---------------------------------------------------------------- export

export interface ExportInput {
  cal: Calibration;
  title: string;
  teams?: { R: { name: string }; B: { name: string } };
  sourceNote?: string;
  /** Segment start in match seconds; frame 0 of flights/players. */
  segmentStartMatch: number;
  pre?: number;
  post?: number;
  firstServer?: 'R' | 'B';
  exclude?: ExcludeZone[];
  videoName?: string;
}

export interface RallyQuality {
  index: number;
  obs: number;
  est: number;
  lost: number;
  pl: number;
  events: number;
  players: number;
}

const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

/**
 * 06_esporta.py equivalent over the marked rallies that fall inside the
 * processed segment. Rallies outside the segment or without times are
 * reported missing, never invented. vt/vf: vt is always the rally
 * window start in source-file seconds (t0 - videoOffset, offset may
 * be 0), vf is 0 — W5 replay seeks the friend's own video file to
 * vt + rally time, no joined rally clips needed. meta.sourceVideo
 * names that file so the replay can ask for it again after reload.
 */
export function exportData(
  input: ExportInput,
  flights: Flight[],
  playerFramesByRally: Map<number, PlayerFrame[]>,
  rows: RallyRow[],
  videoOffset = 0,
  onRally?: (done: number, total: number) => void,
): { data: unknown; quality: RallyQuality[]; skipped: string[] } {
  const pre = input.pre ?? 3.5;
  const post = input.post ?? 2.5;
  const out: unknown[] = [];
  const quality: RallyQuality[] = [];
  const skipped: string[] = [];
  const missing: { after: number; text: string }[] = [];
  let timedIndex = -1;
  rows.forEach((row, ri) => {
    if (row.start === null || row.end === null) {
      missing.push({
        after: out.length - 1,
        text: `Qui manca 1 scambio (${row.score})${row.note ? `: ${row.note}.` : '.'}`,
      });
      return;
    }
    timedIndex++;
    const playerFrames = playerFramesByRally.get(ri);
    if (!playerFrames) {
      skipped.push(`Rally ${ri + 1}: no player detections stored for its window.`);
      missing.push({ after: out.length - 1, text: `Qui manca 1 scambio (${row.score}).` });
      return;
    }
    const server: 'R' | 'B' =
      timedIndex === 0
        ? input.firstServer ?? 'R'
        : (rows[ri - 1]?.winner as 'R' | 'B') || 'R';
    const t0 = Math.max(input.segmentStartMatch, row.start - pre);
    const fa = Math.round((t0 - input.segmentStartMatch) * 30);
    const fb = fa + Math.round((row.end + post - t0) * 30);
    let d: ReconRally;
    try {
      d = buildRally(input.cal, flights, playerFrames, {
        fa, fb, t0, pre, server,
        winner: row.winner as 'R' | 'B', score: row.score,
        exclude: input.exclude,
      });
    } catch (e) {
      skipped.push(`Rally ${ri + 1}: reconstruction failed (${String(e)}).`);
      missing.push({ after: out.length - 1, text: `Qui manca 1 scambio (${row.score}).` });
      return;
    }
    const dur = d.n / 30;
    const cnt = { R: 0, B: 0 };
    const pl = d.players.map((p) => {
      cnt[p.team]++;
      return {
        team: p.team,
        id: `${p.team}${cnt[p.team]}`,
        col: [Math.round(p.col[2]), Math.round(p.col[1]), Math.round(p.col[0])],
        x: p.x.map((v) => round(v)),
        y: p.y.map((v) => round(v)),
        o: p.o.map((v) => (v ? '1' : '0')).join(''),
      };
    });
    const ev = d.nodes.map((nd, k) => {
      let type = nd.type;
      if (type === 'tocco (stimato)' && k > 0 && d.nodes[k - 1].kind === 'serve')
        type = 'ricezione (stimata)';
      const fo = k < d.flights.length ? d.flights[k] : null;
      return {
        t: round((nd.f - fa) / 30, 3),
        type,
        kind: nd.kind,
        team: nd.team,
        pl: nd.player === null ? -1 : nd.player,
        x: round(nd.P[0]), y: round(nd.P[1]), z: round(nd.P[2]),
        obs: nd.obs,
        v: !fo || nd.kind === 'floor' || nd.kind === 'lost' || fo.v0 > 30
          ? null : round(fo.v0, 1),
      };
    });
    const bp = d.ball.map((p) =>
      Number.isNaN(p[0]) ? null : p.map((v) => round(v)),
    );
    const s = d.bst.join('');
    const f0 = ev.length ? Math.floor(ev[0].t * 30) : 0;
    const span = d.bst.slice(f0);
    const frac = (state: number) =>
      span.length ? span.filter((v) => v === state).length / span.length : 0;
    const q = {
      obs: Math.round(100 * frac(1)),
      est: Math.round(100 * frac(2)),
      lost: 0,
      pl: pl.length
        ? Math.round(
            100 *
              pl.reduce(
                (sum, p) => sum + [...p.o].filter((c) => c === '1').length / p.o.length,
                0,
              ) / pl.length,
          )
        : 0,
    };
    q.lost = 100 - q.obs - q.est;
    const sc = row.score.split('-').map(Number);
    const be = [sc[0] - (row.winner === 'R' ? 1 : 0), sc[1] - (row.winner === 'B' ? 1 : 0)];
    out.push({
      t0: round(d.t0), dur: round(dur, 3),
      vt: round(t0 - videoOffset, 3), vf: 0,
      server: d.server, winner: d.winner, score: sc, before: be,
      reason: d.reason, pl, ball: { p: bp, s }, ev, q,
      rms: d.flights.map((f) => (f.rms === null ? null : round(f.rms, 1))),
    });
    quality.push({
      index: ri, obs: q.obs, est: q.est, lost: q.lost, pl: q.pl,
      events: ev.length, players: pl.length,
    });
    onRally?.(out.length, rows.length);
  });

  const centre = cameraCentre(input.cal);
  // target = C - 10 * R[2] (scene at negative depth), as 06_esporta.py
  const R = rodrigues(input.cal.rvec);
  const tgt = centre.map((c, i) => round(c - 10 * R[2][i], 3));
  const net = input.cal.net_height ?? 2.24;
  const fin = out.length
    ? (out[out.length - 1] as { score: number[] }).score
    : [0, 0];
  const notes = [
    `<b>Fonte.</b> ${input.sourceNote ?? 'Una sola camera fissa.'} Ricostruzione nel browser (W4): stessi algoritmi della pipeline desktop. I contatti sono datati dai cambi di traiettoria della palla, non dal suono.`,
    "<b>Osservato.</b> La palla è stata rilevata nei fotogrammi e una traiettoria con gravità e resistenza dell'aria la segue. <b>Stimato.</b> Tratto ricostruito tra due punti osservati, o prolungato oltre l'ultimo rilevamento.",
    "<b>Profondità.</b> Con una camera sola la distanza della palla viene dalla curvatura della parabola e dalla posizione delle giocatrici. L'errore non è misurato: aspettati mezzo metro nei tratti lunghi e di più in quelli brevi e veloci.",
    "<b>Altezze e velocità</b> sono stime (≈), non misure. Il coefficiente di resistenza dell'aria è assunto, non misurato.",
    "<b>Giocatrici.</b> La posizione dei piedi sul campo viene da un rilevamento automatico a 6 Hz. Corpi e gesti sono animazioni generiche scelte in base al tipo di tocco, non la posa reale. Una figura trasparente indica una posizione interpolata o mantenuta.",
    "<b>Numeri di maglia.</b> Non letti. Le sigle R1…R6 e B1…B6 sono identificativi di tracciamento validi solo dentro lo scambio. L'assegnazione di squadra vicino alla rete usa la regola maglia rossa contro non rossa, tarata sulla palestra demo.",
    "<b>Tipo di tocco.</b> Ricezione, alzata, attacco e muro sono dedotti dall'ordine dei tocchi e dalla geometria e possono essere sbagliati. Schiacciate e muri veloci spesso non sono tracciati.",
    `<b>Punteggio e vincitore</b> vengono dall'elenco scambi compilato a mano guardando il video (${fin[0]}-${fin[1]} a fine tratto). ${out.length} scambi su ${rows.length} sono ricostruiti.`,
    `<b>Campo.</b> 18×9 m, rete a ${String(net).replace('.', ',')} m. «Camera reale» mostra la scena dal punto di ripresa calcolato.`,
  ];
  const meta = {
    title: input.title,
    fps: 30,
    phz: 10,
    net,
    videos: input.videoName ? [input.videoName] : [],
    sourceVideo: input.videoName ?? null,
    teams: input.teams ?? { R: { name: 'Rosso' }, B: { name: 'Blu' } },
    cam: {
      pos: centre.map((v) => round(v, 3)),
      tgt,
      fov: round((2 * Math.atan(input.cal.height / 2 / input.cal.f) * 180) / Math.PI),
    },
    notes,
    missing,
  };
  return { data: { meta, rallies: out }, quality, skipped };
}

