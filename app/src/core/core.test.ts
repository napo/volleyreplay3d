import { describe, expect, it } from 'vitest';
import { completeStep, configWarnings, type ProjectState } from './project';
import { makeProjector } from './geometry';
import { parseRalliesCsv, validateRallies, writeRalliesCsv } from './rallies';
import { suggestIdentities } from './numbers';
import { formatBytes, formatDuration, parseSavedProject, starterConfig, titleFromFilename, type NewMatchProject } from './newMatch';

describe('step invalidation', () => {
  it('marks downstream steps stale when calibration is redone', () => {
    let s: ProjectState = { name: 'demo', steps: {} };
    s = completeStep(s, 'calibration');
    s = completeStep(s, 'ball');
    s = completeStep(s, 'calibration');
    expect(s.steps.calibration?.state).toBe('done');
    expect(s.steps.ball?.state).toBe('stale');
  });
});

describe('config warnings', () => {
  it('flags out pointing at the published demo', () => {
    const w = configWarnings({ title: 'x', video: 'v.mp4', video_offset: 0, start: 0, end: 10, out: '../../docs' });
    expect(w.some((x) => x.includes('overwrite'))).toBe(true);
  });
});

describe('camera projection', () => {
  it('projects the demo net top above the court centre', () => {
    const project = makeProjector({
      width: 1280, height: 720, f: 865.0896, k1: -0.330887, k2: 0.135009,
      rvec: [-0.518218, 1.78447, 1.91722], tvec: [-0.01652, -0.73777, -17.35364],
    });
    const centre = project(0, 0, 0);
    const netTop = project(0, 0, 2.24);
    expect(netTop[1]).toBeLessThan(centre[1]);
    expect(centre[0]).toBeGreaterThan(400);
    expect(centre[0]).toBeLessThan(880);
  });
});

describe('rallies csv', () => {
  it('round-trips and validates score progression', () => {
    const rows = parseRalliesCsv('start,end,winner,score,note\n129.0,140.5,R,1-0,\n,,B,1-1,not reconstructed\n');
    expect(rows).toHaveLength(2);
    expect(rows[1].start).toBeNull();
    expect(validateRallies(rows)).toEqual([]);
    expect(parseRalliesCsv(writeRalliesCsv(rows))).toEqual(rows);
  });
  it('warns on a score jump', () => {
    const rows = parseRalliesCsv('start,end,winner,score,note\n0,5,R,2-0,\n10,15,R,4-0,\n');
    expect(validateRallies(rows).some((w) => w.includes('previous + 1'))).toBe(true);
  });
});

describe('identity suggestions', () => {
  it('suggests one identity for one label only', () => {
    const identities = [{ id: 1, team: 'B' as const, number: 17, name: '', feats: [[0.1, 0.1, 0.1, 0.2, 0.2, 0.4, 0.8, 0.6, 0.5]] }];
    const near = [0.11, 0.1, 0.1, 0.2, 0.21, 0.4, 0.8, 0.6, 0.5];
    const alsoNear = [0.13, 0.1, 0.1, 0.2, 0.2, 0.4, 0.8, 0.6, 0.5];
    const out = suggestIdentities(identities, [
      { label: 'B1', team: 'B', feat: near },
      { label: 'B2', team: 'B', feat: alsoNear },
    ]);
    expect(Object.keys(out)).toEqual(['B1']);
    expect(out.B1.identity.number).toBe(17);
  });
});

import { simulateFlight } from './physics';

describe('ball-flight physics (golden values from pipeline/phys.py)', () => {
  it('matches the Python integrator on a serve-like flight', () => {
    const out = simulateFlight([0, -9, 2.5], [0.5, 12, 4.5], [0, 0.5, 1.0]);
    const expectedP = [
      [0, -9, 2.5],
      [0.229283, -3.4972, 3.403177],
      [0.425414, 1.209928, 1.898049],
    ];
    const expectedV = [
      [0.5, 12, 4.5],
      [0.422362, 10.136687, -0.727129],
      [0.363624, 8.726983, -5.181366],
    ];
    out.forEach((s, i) => {
      s.position.forEach((x, j) => expect(x).toBeCloseTo(expectedP[i][j], 6));
      s.velocity.forEach((x, j) => expect(x).toBeCloseTo(expectedV[i][j], 6));
    });
  });
});

describe('new match starter config (WEB.md W1)', () => {
  const project: NewMatchProject = {
    title: 'set1', videoName: 'set1.mp4', videoSize: 123, videoType: 'video/mp4',
    duration: 1694.54, width: 1280, height: 720, savedAt: '2026-12-20T00:00:00Z',
  };
  it('matches pipeline/cfg.py fields with safe defaults', () => {
    const cfg = starterConfig(project);
    expect(cfg).toMatchObject({
      title: 'set1', video: 'set1.mp4', video_offset: 0, start: 0, end: 1694.5,
      work: 'work', out: 'out', calib: 'calib.json', rallies: 'rallies.csv',
    });
    expect(cfg?.teams?.R.name).toBe('Red');
    expect(cfg?.teams?.B.name).toBe('Blue');
    expect(configWarnings(cfg!)).toEqual([]);
  });
  it('refuses to invent an end when duration is unknown', () => {
    expect(starterConfig({ ...project, duration: null })).toBeNull();
    expect(starterConfig({ ...project, duration: Infinity })).toBeNull();
  });
  it('derives titles and formats metadata', () => {
    expect(titleFromFilename('my.match.v2.webm')).toBe('my.match.v2');
    expect(titleFromFilename('/tmp/set1.mp4')).toBe('set1');
    expect(formatBytes(1536)).toBe('1.5 kB');
    expect(formatDuration(754.2)).toBe('12:34');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('unknown');
  });
  it('parses only sane persisted metadata', () => {
    expect(parseSavedProject(JSON.stringify(project))).toEqual(project);
    expect(parseSavedProject('{"videoName":3}')).toBeNull();
    expect(parseSavedProject('not json')).toBeNull();
    expect(parseSavedProject(null)).toBeNull();
  });
});
