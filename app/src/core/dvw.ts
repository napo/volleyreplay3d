// DataVolley .dvw export (DVW1+DVW2, see DVW.md).
//
// Written clean from the documented scout layout in DVW.md (sections,
// semicolon fields, CRLF, 26-field scout rows) — no OpenVolleyScout
// code copied; napo has not decided the AGPL question, so this stays
// a clean write and says so in the file comments.
//
// Honesty rules, same as the rest of the project:
// - jersey numbers come from human-confirmed numeri.json when present;
//   otherwise placeholder numbers 1..6 are used and declared in
//   [3COMMENTS] — never presented as real;
// - evaluations are conservative proxies from outcomes/geometry and
//   are capped below '#' except where the rally outcome proves it
//   (ace, winning attack/block, serve error);
// - generic 'tocco' contacts whose skill is unknown are not invented
//   into a skill row; they are counted in the comments;
// - lineups start from the first rally's tracked players, rotations
//   advance on side-outs, the setter is the player who sets most;
//   no substitutions or libero swaps are invented (DVW3 will let the
//   coach confirm/correct lineups before export).

import type { NumbersFile } from './numbers';

export type TeamId = 'R' | 'B';

export interface DvwEvent {
  t: number;
  type: string;
  kind: string;
  team: TeamId;
  /** Index into rally.pl, -1 when unattributed. */
  pl: number;
  x: number;
  y: number;
  z: number;
  obs: boolean;
  v: number | null;
}

export interface DvwRally {
  t0: number;
  dur: number;
  /** Rally window start in source-file seconds (t0 - video_offset). */
  vt: number;
  vf: number;
  server: TeamId;
  winner: TeamId;
  score: [number, number];
  before: [number, number];
  pl: { team: TeamId; id: string }[];
  ev: DvwEvent[];
  q: { obs: number; est: number; lost: number; pl: number };
}

export interface DvwData {
  meta: {
    title?: string;
    sourceVideo?: string | null;
    videos?: string[];
    teams?: { R: { name: string }; B: { name: string } };
    missing?: { after: number; text: string }[];
  };
  rallies: DvwRally[];
}

export interface DvwOptions {
  /** Which tracked team is DataVolley home ('*'). Default 'R' (left). */
  homeTeam?: TeamId;
  /** Confirmed jersey numbers; absent = declared placeholders. */
  numbers?: NumbersFile | null;
  videoName?: string;
  /** ISO date for [3MATCH]; default today. */
  date?: string;
  setNumber?: number;
}

export interface DvwReport {
  text: string;
  rows: number;
  touches: number;
  points: number;
  skippedGenericContacts: number;
  placeholderNumbers: boolean;
  homeTeam: TeamId;
  finalScore: [number, number];
}

const SKILL: Record<string, string> = {
  battuta: 'S',
  ricezione: 'R',
  'ricezione (stimata)': 'R',
  alzata: 'E',
  attacco: 'A',
  'attacco di seconda': 'A',
  muro: 'B',
  difesa: 'D',
  'pallonetto/free ball': 'F',
};

const other = (t: TeamId): TeamId => (t === 'R' ? 'B' : 'R');

/**
 * DataVolley position zone (1..6) of a court point from the team's own
 * perspective. Court coordinates: y along the court (net y=0, R at
 * y<0, B at y>0), x across. Front row 4-3-2, back row 5-6-1.
 */
export function courtZone(team: TeamId, x: number, y: number): number {
  const front = Math.abs(y) < 3;
  // Lateral third from the team's left: R faces +y (left = -x),
  // B faces -y (left = +x).
  const leftness = team === 'R' ? -x : x;
  const col = leftness > 1.5 ? 0 : leftness < -1.5 ? 2 : 1; // 0 left,1 mid,2 right
  return front ? [4, 3, 2][col] : [5, 6, 1][col];
}

function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(hh)}.${p(mm)}.${p(ss)}`;
}

const clean = (s: string) => s.replace(/[;\r\n]/g, ' ').trim();

interface RosterPlayer {
  number: number;
  name: string;
  confirmed: boolean;
}

export function generateDvw(data: DvwData, options: DvwOptions = {}): DvwReport {
  const home: TeamId = options.homeTeam ?? 'R';
  const away = other(home);
  const marker = (t: TeamId) => (t === home ? '*' : 'a');
  const setNumber = options.setNumber ?? 1;
  const videoName =
    options.videoName ?? data.meta.sourceVideo ?? data.meta.videos?.[0] ?? '';
  const teamName = (t: TeamId) =>
    clean(data.meta.teams?.[t]?.name ?? (t === 'R' ? 'Rosso' : 'Blu'));

  // --- numbers: confirmed identities first, declared placeholders else
  const identities = options.numbers?.identities ?? [];
  const assignments = options.numbers?.assignments ?? {};
  const confirmedByTeam: Record<TeamId, RosterPlayer[]> = { R: [], B: [] };
  for (const idn of identities) {
    if (idn.number != null && idn.number > 0)
      confirmedByTeam[idn.team].push({
        number: idn.number,
        name: clean(idn.name || ''),
        confirmed: true,
      });
  }
  const placeholderNumbers =
    confirmedByTeam.R.length < 6 || confirmedByTeam.B.length < 6;

  /** Number for a tracked label in a rally: confirmed, else label digit. */
  function numberFor(rallyIndex: number, label: string): number {
    const idnId = assignments[String(rallyIndex)]?.[label];
    if (idnId !== undefined) {
      const idn = identities.find((i) => i.id === idnId);
      if (idn?.number != null && idn.number > 0) return idn.number;
    }
    const digit = Number(label.replace(/\D/g, ''));
    return digit >= 1 && digit <= 6 ? digit : 1;
  }

  // --- initial lineups from first rally, rotations on side-out
  function initialLineup(team: TeamId): number[] {
    const first = data.rallies[0];
    const nums: number[] = [];
    if (first) {
      first.pl
        .filter((p) => p.team === team)
        .forEach((p) => {
          const n = numberFor(0, p.id);
          if (!nums.includes(n)) nums.push(n);
        });
    }
    for (let n = 1; nums.length < 6; n++) if (!nums.includes(n)) nums.push(n);
    return nums.slice(0, 6);
  }
  const lineups: Record<TeamId, number[]> = {
    R: initialLineup('R'),
    B: initialLineup('B'),
  };
  const rotate = (l: number[]) => [l[1], l[2], l[3], l[4], l[5], l[0]];

  // Setter = player who sets most (by confirmed/placeholder number).
  const setCounts: Record<TeamId, Map<number, number>> = { R: new Map(), B: new Map() };
  data.rallies.forEach((rally, ri) => {
    for (const ev of rally.ev) {
      if (ev.type !== 'alzata' || ev.pl < 0) continue;
      const p = rally.pl[ev.pl];
      if (!p) continue;
      const n = numberFor(ri, p.id);
      setCounts[p.team].set(n, (setCounts[p.team].get(n) ?? 0) + 1);
    }
  });
  const setterNumber: Record<TeamId, number | null> = { R: null, B: null };
  (['R', 'B'] as TeamId[]).forEach((t) => {
    let best: number | null = null;
    let bestCount = 0;
    for (const [n, c] of setCounts[t])
      if (c > bestCount) {
        best = n;
        bestCount = c;
      }
    setterNumber[t] = best;
  });
  const setterPosition = (t: TeamId): number => {
    const n = setterNumber[t];
    if (n == null) return 1;
    const idx = lineups[t].indexOf(n);
    return idx >= 0 ? idx + 1 : 1;
  };

  // --- conservative evaluations from outcomes (never invented '#')
  function evaluation(rally: DvwRally, i: number): string {
    const ev = rally.ev[i];
    const skill = SKILL[ev.type];
    const rest = rally.ev.slice(i + 1).filter((e) => SKILL[e.type]);
    const next = rest[0];
    const lastContact = rest.length === 0;
    switch (skill) {
      case 'S':
        if (lastContact) return rally.winner === ev.team ? '#' : '=';
        if (next?.type.startsWith('ricezione')) {
          const after = rest.slice(1);
          const setFollows = after.some((e) => e.type === 'alzata' && e.team === next.team);
          const attackFollows = after.some(
            (e) => SKILL[e.type] === 'A' && e.team === next.team,
          );
          if (!setFollows) return '+';
          return attackFollows ? '-' : '!';
        }
        return '!';
      case 'R': {
        if (lastContact) return rally.winner === ev.team ? '!' : '=';
        const setFollows = rest.some((e) => e.type === 'alzata' && e.team === ev.team);
        const attackFollows = rest.some(
          (e) => SKILL[e.type] === 'A' && e.team === ev.team,
        );
        if (setFollows && attackFollows) return '+'; // capped: proxy, not '#'
        return setFollows ? '!' : '-';
      }
      case 'E':
        return '!'; // set quality is a proxy; stay neutral
      case 'A':
        if (lastContact) return rally.winner === ev.team ? '#' : '=';
        if (next?.type === 'muro' && next.team !== ev.team)
          return rally.winner === ev.team ? '!' : '/';
        if (next?.type === 'difesa' && next.team !== ev.team) return '-';
        if (next?.type === 'pallonetto/free ball' && next.team !== ev.team) return '+';
        return '!';
      case 'B':
        if (lastContact) return rally.winner === ev.team ? '#' : '=';
        return '+';
      case 'D': {
        if (lastContact) return rally.winner === ev.team ? '!' : '=';
        if (rest.some((e) => e.type === 'alzata' && e.team === ev.team)) return '+';
        return '-';
      }
      default:
        return '!';
    }
  }

  // --- scout rows
  const scout: string[] = [];
  let touches = 0;
  let points = 0;
  let skippedGeneric = 0;
  const row = (
    code: string,
    videoTime: number,
    startZone = '',
    endZone = '',
    videoFile = 1,
  ): string => {
    const f = new Array<string>(26).fill('');
    f[0] = code;
    f[4] = startZone;
    f[6] = endZone;
    f[7] = fmtClock(videoTime);
    f[8] = String(setNumber);
    f[9] = String(setterPosition(home));
    f[10] = String(setterPosition(away));
    f[11] = String(videoFile);
    f[12] = String(Math.max(0, Math.round(videoTime * 10) / 10));
    lineups[home].forEach((n, i) => (f[14 + i] = String(n)));
    lineups[away].forEach((n, i) => (f[20 + i] = String(n)));
    return f.join(';') + ';';
  };

  let prevSetterPos: Record<TeamId, number> | null = null;
  data.rallies.forEach((rally, ri) => {
    // Setter-position rows when a rotation changed them.
    const sp: Record<TeamId, number> = {
      R: setterPosition('R'),
      B: setterPosition('B'),
    };
    if (!prevSetterPos || prevSetterPos.R !== sp.R || prevSetterPos.B !== sp.B) {
      scout.push(row(`*z${sp[home]}`, rally.vt, '', '', rally.vf + 1));
      scout.push(row(`az${sp[away]}`, rally.vt, '', '', rally.vf + 1));
      prevSetterPos = sp;
    }
    rally.ev.forEach((ev, i) => {
      const skill = SKILL[ev.type];
      if (!skill) {
        if (ev.kind === 'contact') skippedGeneric++;
        return;
      }
      const player = ev.pl >= 0 ? rally.pl[ev.pl] : undefined;
      const number = player
        ? numberFor(ri, player.id)
        : skill === 'S'
          ? // The server is by definition the position-1 player of the
            // serving lineup (declared lineup assumption, see comments).
            lineups[ev.team][0]
          : // unattributed contact: $$ = unknown player, never invented
            null;
      const startZone = courtZone(ev.team, ev.x, ev.y);
      const nextEv = rally.ev.slice(i + 1).find((e) => e.kind !== 'lost');
      const endZone = nextEv ? courtZone(ev.team, nextEv.x, nextEv.y) : startZone;
      const code =
        marker(ev.team) +
        (number === null ? '$$' : String(number).padStart(2, '0')) +
        skill +
        '~' +
        evaluation(rally, i) +
        '~~~' +
        startZone +
        endZone;
      // videoTime = match time - video_offset = vt + rally-relative t
      scout.push(row(code, rally.vt + ev.t, String(startZone), String(endZone), rally.vf + 1));
      touches++;
    });
    const homeScore = home === 'R' ? rally.score[0] : rally.score[1];
    const awayScore = home === 'R' ? rally.score[1] : rally.score[0];
    scout.push(
      row(
        `${marker(rally.winner)}p${String(homeScore).padStart(2, '0')}:${String(awayScore).padStart(2, '0')}`,
        rally.vt + rally.dur,
        '',
        '',
        rally.vf + 1,
      ),
    );
    points++;
    // Side-out: receiving team won -> it rotates before serving.
    if (rally.winner !== rally.server) lineups[rally.winner] = rotate(lineups[rally.winner]);
  });

  // --- rosters
  function roster(team: TeamId): RosterPlayer[] {
    const players = [...confirmedByTeam[team]];
    const used = new Set(players.map((p) => p.number));
    for (const n of initialLineup(team)) {
      if (players.length >= 6) break;
      if (!used.has(n)) {
        players.push({ number: n, name: '', confirmed: false });
        used.add(n);
      }
    }
    return players.sort((a, b) => a.number - b.number);
  }
  function playerRow(team: TeamId, p: RosterPlayer): string {
    const f = new Array<string>(20).fill('');
    f[1] = String(p.number);
    const startPos = initialLineup(team).indexOf(p.number);
    if (startPos >= 0) f[3] = String(startPos + 1); // starting position, set 1
    f[8] = `${team}${p.number}`;
    const parts = p.name.split(' ').filter(Boolean);
    f[9] = parts.slice(1).join(' ') || parts[0] || '';
    f[10] = parts.length > 1 ? parts[0] : '';
    f[13] = '6'; // role unknown — declared, not guessed
    return f.join(';') + ';';
  }

  // --- set checkpoints (score when leader reaches 8/16/21) + final
  const checkpoint = (target: number): string => {
    for (const rally of data.rallies) {
      const [h, a] =
        home === 'R' ? rally.score : [rally.score[1], rally.score[0]];
      if (Math.max(h, a) >= target) return `${h}-${a}`;
    }
    return '';
  };
  const last = data.rallies[data.rallies.length - 1];
  const finalScore: [number, number] = last
    ? home === 'R'
      ? last.score
      : [last.score[1], last.score[0]]
    : [0, 0];
  const durationMin =
    data.rallies.length > 1
      ? Math.max(1, Math.round((last.t0 + last.dur - data.rallies[0].t0) / 60))
      : 0;

  const date = (options.date ?? new Date().toISOString().slice(0, 10))
    .split('-')
    .reverse()
    .join('/');
  const comments = [
    'Generated by VolleyReplay3D (browser reconstruction) from one fixed camera.',
    'Clean write from the documented DataVolley layout (DVW.md); no OpenVolleyScout code copied.',
    placeholderNumbers
      ? 'Jersey numbers are PLACEHOLDERS (tracking labels 1-6), not read from the video. Confirm numbers in the app and re-export.'
      : 'Jersey numbers are human-confirmed in the app.',
    'Evaluations are conservative proxies from rally outcomes/geometry, capped below # unless the outcome proves it.',
    'Unattributed serves are credited to the position-1 player of the serving lineup; other unattributed contacts use $$ (unknown).',
    'Lineups: first rally tracked players, rotations advanced on side-outs, setter = most frequent setter. No substitutions/libero invented; confirm before trusting rotation statistics (DVW3).',
    `Generic contacts without a known skill were omitted, not invented: ${skippedGeneric}.`,
    ...data.rallies.map(
      (r, i) =>
        `Rally ${i + 1}: ball observed ${r.q.obs}% estimated ${r.q.est}% lost ${r.q.lost}%, players ${r.q.pl}% observed.`,
    ),
    ...(data.meta.missing ?? []).map((m) => `Missing rally: ${clean(m.text)}`),
  ];

  const section = (name: string, lines: string[]) => [`[${name}]`, ...lines];
  const lines: string[] = [
    ...section('3DATAVOLLEYSCOUT', ['FILEFORMAT: 2.0;']),
    ...section('3MATCH', [`${date};00.00.00;;;;;;;VolleyReplay3D;;`]),
    ...section('3TEAMS', [
      `HOME;${teamName(home)};0;;;;`,
      `AWAY;${teamName(away)};0;;;;`,
    ]),
    ...section('3MORE', [';;;;;']),
    ...section('3COMMENTS', comments.map((c) => clean(c) + ';')),
    ...section('3SET', [
      `True;${checkpoint(8)};${checkpoint(16)};${checkpoint(21)};${finalScore[0]}-${finalScore[1]};${durationMin};`,
      'False;;;;;0;',
      'False;;;;;0;',
      'False;;;;;0;',
      'False;;;;;0;',
    ]),
    ...section('3PLAYERS-H', roster(home).map((p) => playerRow(home, p))),
    ...section('3PLAYERS-V', roster(away).map((p) => playerRow(away, p))),
    ...section('3ATTACKCOMBINATION', []),
    ...section('3SETTERCALL', []),
    ...section('3WINNINGSYMBOLS', []),
    ...section('3RESERVE', []),
    ...section('3VIDEO', videoName ? [`Camera0=${clean(videoName)}`] : []),
    ...section('3SCOUT', scout),
  ];

  return {
    text: lines.join('\r\n') + '\r\n',
    rows: scout.length,
    touches,
    points,
    skippedGenericContacts: skippedGeneric,
    placeholderNumbers,
    homeTeam: home,
    finalScore,
  };
}
