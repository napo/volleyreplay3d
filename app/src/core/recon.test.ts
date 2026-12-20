// W4 synthetic tests: fit recovery, flight linking, player tracking
// identity, touch typing and export shape, all against the demo
// calibration with scripted ball flights and player boxes.

import { describe, expect, it } from 'vitest';
import { makeProjector, type Calibration } from './geometry';
import { simulateFlight, type Vec3 } from './physics';
import { fitBallistic, fitDrag } from './fit';
import { computeFlights, type CandidateFrame } from './flights';
import { trackPlayers, type PlayerFrame } from './ptrack';
import { exportData } from './recon';

const CAL: Calibration = {
  width: 1280, height: 720, f: 865.0896, k1: -0.330887, k2: 0.135009,
  rvec: [-0.518218, 1.78447, 1.91722], tvec: [-0.01652, -0.73777, -17.35364],
  net_height: 2.24,
};
const project = makeProjector(CAL);

// Scripted rally: B serve -> R reception -> R set -> R attack -> floor in B.
const CONTACTS: { p: Vec3; v: Vec3; dur: number }[] = [
  { p: [-1, 9.6, 2.4], v: [0.3, -13, 3.2], dur: 1.15 }, // serve
  { p: [-1.2, -5.2, 0.9], v: [0.4, 2.2, 5.2], dur: 0.95 }, // reception to setter
  { p: [-0.8, -2.6, 2.2], v: [1.6, 1.4, 3.4], dur: 0.75 }, // set to pin
  { p: [0.6, -1.2, 2.9], v: [-0.6, 11, -2.5], dur: 0.55 }, // attack
];
const PRE = 3.5;
const RALLY_START = 100; // match seconds
const SEG_START = RALLY_START - PRE;
const SERVE_T = PRE + 0.5; // serve contact inside window, seconds

function ballFrames(totalFrames: number): CandidateFrame[] {
  const frames: CandidateFrame[] = Array.from({ length: totalFrames }, () => ({
    balls: [], blobs: [],
  }));
  let t = SERVE_T;
  for (const c of CONTACTS) {
    const count = Math.round(c.dur * 30);
    const times = Array.from({ length: count }, (_, i) => i / 30);
    const samples = simulateFlight(c.p, c.v, times);
    samples.forEach((s, i) => {
      const f = Math.round((t + i / 30) * 30);
      if (f < 0 || f >= totalFrames) return;
      const [u, v] = project(s.position[0], s.position[1], s.position[2]);
      frames[f].balls.push([u, v, 40, 9, 9, 60, 200, 200, 200]);
    });
    t += c.dur;
  }
  return frames;
}

const RED_POS: [number, number][] = [
  [-1.2, -5.2], [-0.8, -2.6], [0.6, -1.2], [2.5, -4], [-3, -3], [1.5, -7.5],
];
const BLUE_POS: [number, number][] = [
  [-1, 9.6], [0.5, 2], [-2, 3], [2.8, 5], [-3.2, 6], [1.8, 8],
];

function playerFrames(totalFrames: number): PlayerFrame[] {
  const frames: PlayerFrame[] = [];
  for (let n = 0; n < totalFrames; n += 5) {
    const boxes: number[][] = [];
    const cols: number[][] = [];
    const add = (pos: [number, number][], col: number[]) => {
      for (const [x, y] of pos) {
        // Slight drift so identity continuity is actually exercised.
        const dx = 0.15 * Math.sin(n / 40 + x);
        const foot = project(x + dx, y, 0);
        const top = project(x + dx, y, 1.75);
        const w = Math.abs(foot[1] - top[1]) * 0.32;
        boxes.push([foot[0] - w / 2, top[1], foot[0] + w / 2, foot[1], 0.9]);
        cols.push(col);
      }
    };
    add(RED_POS, [40, 40, 200]); // BGR red
    add(BLUE_POS, [200, 60, 40]); // BGR blue
    frames.push({ n, boxes, cols });
  }
  return frames;
}

describe('fit', () => {
  it('recovers a synthetic drag flight', () => {
    const p0: Vec3 = [0, -9, 2.5];
    const v0: Vec3 = [0.5, 12, 4.5];
    const frames = Array.from({ length: 25 }, (_, i) => i);
    const uv = simulateFlight(p0, v0, frames.map((f) => f / 30)).map((s) =>
      project(s.position[0], s.position[1], s.position[2]),
    );
    const seed = fitBallistic(CAL, frames, uv)!;
    const fit = fitDrag(CAL, frames, uv, seed.p0, seed.v0)!;
    expect(fit.rms).toBeLessThan(0.05);
    expect(Math.hypot(...fit.p0.map((v, i) => v - p0[i]))).toBeLessThan(0.05);
    expect(Math.hypot(...fit.v0.map((v, i) => v - v0[i]))).toBeLessThan(0.1);
  });
});

describe('flights + tracking + export', () => {
  const totalFrames = Math.round((PRE + 5.5 + 2.5) * 30);
  const flights = computeFlights(CAL, ballFrames(totalFrames));

  it('links candidates into the scripted flights', () => {
    expect(flights.length).toBeGreaterThanOrEqual(3);
    for (const f of flights) expect(f.rms).toBeLessThan(2.6);
  });

  it('tracks 6+6 players with stable identity', () => {
    const { teams } = trackPlayers(CAL, playerFrames(totalFrames));
    for (const team of teams) {
      const alive = team.slots[10].filter((s) => !Number.isNaN(s[0]));
      expect(alive.length).toBe(6);
    }
    // Red slot near reception spot stays near it at the end.
    const last = teams[0].slots[teams[0].slots.length - 1];
    expect(last.some(([x, y]) => Math.hypot(x + 1.2, y + 5.2) < 0.6)).toBe(true);
  });

  it('exports data.json shape with typed touches and quality', () => {
    const rows = [{
      start: RALLY_START + 0.5, end: RALLY_START + 4.4,
      winner: 'R' as const, score: '1-0', note: '',
    }];
    const { data, quality, skipped } = exportData(
      {
        cal: CAL, title: 'Synthetic', segmentStartMatch: SEG_START,
        firstServer: 'B', videoName: 'synthetic.mp4',
      },
      flights,
      new Map([[0, playerFrames(totalFrames)]]),
      rows,
      SEG_START, // offset: file time = match - segment start
    );
    expect(skipped).toEqual([]);
    const d = data as any;
    expect(d.meta.fps).toBe(30);
    expect(d.meta.phz).toBe(10);
    expect(d.meta.cam.pos[0]).toBeCloseTo(-9.8, 0);
    expect(d.rallies).toHaveLength(1);
    const r = d.rallies[0];
    expect(r.server).toBe('B');
    expect(r.winner).toBe('R');
    expect(r.score).toEqual([1, 0]);
    expect(r.before).toEqual([0, 0]);
    expect(r.pl.length).toBeGreaterThanOrEqual(10);
    expect(r.pl[0].o).toMatch(/^[01]+$/);
    expect(r.ball.s).toMatch(/^[0-3]+$/);
    expect(r.ball.p).toHaveLength(r.ball.s.length);
    const types = r.ev.map((e: any) => e.type);
    expect(types[0]).toBe('battuta');
    expect(types).toContain('ricezione');
    expect(types).toContain('alzata');
    expect(types).toContain('attacco');
    expect(quality[0].obs).toBeGreaterThan(40);
    expect(quality[0].obs + quality[0].est + quality[0].lost).toBe(100);
  });
});
