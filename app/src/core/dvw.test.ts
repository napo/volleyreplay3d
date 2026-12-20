import { describe, expect, it } from 'vitest';
import { courtZone, generateDvw, type DvwData } from './dvw';
import { computeFlow, plainError } from './flow';

// Strict checker mirroring the documented layout in DVW.md: sections,
// CRLF, 26-field scout rows, action-code shape, score sequence and
// videoTime monotonicity. This is the DVW1/2 acceptance we can run
// without OpenVolleyScout (its roundtrip is DVW4).
function checkDvw(text: string) {
  expect(text.includes('\r\n')).toBe(true);
  expect(text.replace(/\r\n/g, '').includes('\n')).toBe(false);
  const sections = new Map<string, string[]>();
  let current = '';
  for (const line of text.split('\r\n')) {
    if (!line) continue;
    const m = line.match(/^\[(3[A-Z-]+)\]$/);
    if (m) {
      current = m[1];
      sections.set(current, []);
    } else sections.get(current)?.push(line);
  }
  for (const s of [
    '3DATAVOLLEYSCOUT', '3MATCH', '3TEAMS', '3SET', '3PLAYERS-H',
    '3PLAYERS-V', '3VIDEO', '3SCOUT',
  ])
    expect(sections.has(s), `missing [${s}]`).toBe(true);
  expect(sections.get('3TEAMS')).toHaveLength(2);
  expect(sections.get('3PLAYERS-H')!.length).toBeGreaterThanOrEqual(6);
  expect(sections.get('3PLAYERS-V')!.length).toBeGreaterThanOrEqual(6);
  const scout = sections.get('3SCOUT')!;
  let lastVideoTime = -1;
  const points: string[] = [];
  for (const line of scout) {
    const f = line.split(';');
    expect(f.length, line).toBeGreaterThanOrEqual(26);
    expect(f[7]).toMatch(/^\d{2}\.\d{2}\.\d{2}$/);
    expect(f[8]).toBe('1');
    expect(f[11]).toBe('1');
    const vt = Number(f[12]);
    expect(Number.isFinite(vt)).toBe(true);
    expect(vt).toBeGreaterThanOrEqual(lastVideoTime - 0.001);
    lastVideoTime = Math.max(lastVideoTime, vt);
    expect(f.slice(14, 20).every((n) => /^\d+$/.test(n))).toBe(true);
    expect(f.slice(20, 26).every((n) => /^\d+$/.test(n))).toBe(true);
    if (/^[*a]p\d+:\d+$/.test(f[0])) points.push(f[0]);
    else if (/^[*a]z\d+$/.test(f[0])) continue;
    else expect(f[0]).toMatch(/^[*a](\d{2}|\$\$)[SREADBF]~[#+\-!/=]~~~[1-6][1-6]$/);
  }
  return { sections, scout, points };
}

function demoData(): DvwData {
  const pl = [
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ team: 'R' as const, id: `R${n}` })),
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ team: 'B' as const, id: `B${n}` })),
  ];
  const ev = (
    t: number, type: string, team: 'R' | 'B', plIdx: number, x = 0, y = 0,
  ) => ({ t, type, kind: type === 'battuta' ? 'serve' : 'contact', team, pl: plIdx, x, y, z: 1, obs: true, v: 10 });
  return {
    meta: {
      title: 'Test',
      sourceVideo: 'match.mp4',
      teams: { R: { name: 'Rosso' }, B: { name: 'Blu' } },
    },
    rallies: [
      {
        t0: 100, dur: 8, vt: 10, vf: 0, server: 'R', winner: 'R',
        score: [1, 0], before: [0, 0], pl,
        ev: [
          ev(1, 'battuta', 'R', 0, 2, -10),
          ev(2, 'ricezione', 'B', 6, 1, 6),
          ev(3, 'alzata', 'B', 7, 0, 1),
          ev(3.5, 'attacco', 'B', 8, -2, 1),
          ev(4, 'difesa', 'R', 1, -1, -5),
          ev(5, 'alzata', 'R', 2, 0, -1),
          ev(5.5, 'attacco', 'R', 3, 2, -1),
          ev(6, 'tocco', 'B', -1, 0, 4),
        ],
        q: { obs: 65, est: 17, lost: 18, pl: 64 },
      },
      {
        // Ace: serve is the only contact, serving team wins.
        t0: 130, dur: 5, vt: 40, vf: 0, server: 'R', winner: 'R',
        score: [2, 0], before: [1, 0], pl,
        ev: [ev(1, 'battuta', 'R', 0, 2, -10)],
        q: { obs: 90, est: 10, lost: 0, pl: 80 },
      },
      {
        // Side-out: B receives and wins -> B rotates, then serves.
        t0: 160, dur: 6, vt: 70, vf: 0, server: 'R', winner: 'B',
        score: [2, 1], before: [2, 0], pl,
        ev: [
          ev(1, 'battuta', 'R', 0, 2, -10),
          ev(2, 'ricezione', 'B', 6, 1, 6),
          ev(3, 'alzata', 'B', 7, 0, 1),
          ev(3.5, 'attacco', 'B', 8, -2, 1),
        ],
        q: { obs: 70, est: 20, lost: 10, pl: 70 },
      },
    ],
  };
}

describe('dvw export', () => {
  it('produces a strict-layout file with matching score sequence', () => {
    const report = generateDvw(demoData(), { date: '2026-12-20' });
    const { points, sections } = checkDvw(report.text);
    expect(points).toEqual(['*p01:00', '*p02:00', 'ap02:01']);
    expect(report.points).toBe(3);
    expect(report.finalScore).toEqual([2, 1]);
    expect(report.placeholderNumbers).toBe(true);
    expect(report.skippedGenericContacts).toBe(1);
    expect(sections.get('3VIDEO')).toEqual(['Camera0=match.mp4']);
    expect(report.text).toContain('PLACEHOLDERS');
    expect(report.text).toContain('no OpenVolleyScout code copied');
  });

  it('grades ace # and caps reception proxy below #', () => {
    const { scout } = checkDvw(generateDvw(demoData()).text);
    const codes = scout.map((l) => l.split(';')[0]);
    expect(codes.some((c) => /^\*01S~#/.test(c))).toBe(true); // ace
    const receptions = codes.filter((c) => /^[*a]\d\dR/.test(c));
    expect(receptions.length).toBeGreaterThan(0);
    expect(receptions.every((c) => !c.includes('#'))).toBe(true);
    expect(receptions).toContain('a01R~+~~~63'); // start zone 6, end at setter zone 3
  });

  it('uses confirmed numbers and rotates on side-out', () => {
    const numbers = {
      identities: [
        { id: 1, team: 'R' as const, number: 17, name: 'Ada Bianchi', feats: [] },
        ...[2, 3, 4, 5, 6].map((n) => ({
          id: n, team: 'R' as const, number: n + 10, name: '', feats: [],
        })),
        ...[1, 2, 3, 4, 5, 6].map((n) => ({
          id: 10 + n, team: 'B' as const, number: n + 20, name: '', feats: [],
        })),
      ],
      assignments: {
        '0': { R1: 1, R2: 2, R3: 3, R4: 4, R5: 5, R6: 6, B1: 11, B2: 12, B3: 13, B4: 14, B5: 15, B6: 16 },
      },
    };
    const data = demoData();
    // Fourth rally: B serves after its side-out rotation.
    data.rallies.push({
      ...data.rallies[2], t0: 190, vt: 100, server: 'B', winner: 'B',
      score: [2, 2], before: [2, 1],
      ev: data.rallies[2].ev.slice(0, 1).map((e) => ({ ...e, team: 'B' as const, pl: 6, y: 10 })),
    });
    const report = generateDvw(data, { numbers });
    const { scout, sections } = checkDvw(report.text);
    expect(report.placeholderNumbers).toBe(false);
    expect(report.text).not.toContain('PLACEHOLDERS');
    expect(sections.get('3PLAYERS-H')!.some((l) => l.split(';')[1] === '17')).toBe(true);
    // First serve is by confirmed #17, not placeholder 1.
    expect(scout.some((l) => l.startsWith('*17S'))).toBe(true);
    // Point row of rally 3 still carries the pre-rotation lineup;
    // rally 4 rows (after B side-out) carry the rotated one:
    // initial B lineup 21..26 -> 22,23,24,25,26,21 in fields 20..25.
    const points = scout.filter((l) => /^[*a]p/.test(l));
    expect(points[2].split(';').slice(20, 26)).toEqual(['21', '22', '23', '24', '25', '26']);
    expect(points[3].split(';').slice(20, 26)).toEqual(['22', '23', '24', '25', '26', '21']);
  });

  it('maps court positions to position zones from team perspective', () => {
    expect(courtZone('R', 0, -1)).toBe(3); // front middle
    expect(courtZone('R', -3, -1)).toBe(4); // R left = -x
    expect(courtZone('R', 3, -6)).toBe(1); // back right (server)
    expect(courtZone('B', 3, 1)).toBe(4); // B left = +x
    expect(courtZone('B', -3, 6)).toBe(1);
  });
});

describe('friend flow', () => {
  it('shows done steps and the next step, including video re-pick', () => {
    const fresh = computeFlow({
      projectSaved: false, videoLoaded: false, calibration: false,
      rallies: false, ballCandidates: false, playerDetections: false,
      reconstruction: false,
    });
    expect(fresh.next?.id).toBe('video');
    const resumed = computeFlow({
      projectSaved: true, videoLoaded: false, calibration: true,
      rallies: true, ballCandidates: true, playerDetections: false,
      reconstruction: false,
    });
    expect(resumed.steps.find((s) => s.id === 'calibration')?.done).toBe(true);
    expect(resumed.next?.id).toBe('video');
    expect(resumed.next?.hint).toContain('same video file again');
    const ready = computeFlow({
      projectSaved: true, videoLoaded: true, calibration: true,
      rallies: true, ballCandidates: true, playerDetections: true,
      reconstruction: true,
    });
    expect(ready.next?.id).toBe('publish');
  });

  it('translates known failures into plain language', () => {
    expect(plainError('QuotaExceededError')).toContain('ran out of storage');
    expect(plainError('Failed to fetch')).toContain('CORS');
    expect(plainError('No calibration saved')).toContain('Calibration');
    expect(plainError('Cancelled.')).toContain('Nothing was lost');
    expect(plainError('something else')).toBe('something else');
  });
});
