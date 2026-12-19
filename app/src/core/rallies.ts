// rallies.csv parsing, validation and writing. Pure module.
// Format: start,end,winner,score,note — times are match times, winner is
// R (left in the image) or B (right), score after the rally as R-B.
// A row without times marks a rally that exists but is not reconstructed.

export interface RallyRow {
  start: number | null;
  end: number | null;
  winner: 'R' | 'B' | '';
  score: string;
  note: string;
}

export function parseRalliesCsv(text: string): RallyRow[] {
  const rows: RallyRow[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('start,')) continue;
    const cells = splitCsvLine(line);
    const num = (v: string) => (v === '' || v === undefined ? null : Number(v));
    rows.push({
      start: num(cells[0]),
      end: num(cells[1]),
      winner: (cells[2] as 'R' | 'B') || '',
      score: cells[3] ?? '',
      note: cells[4] ?? '',
    });
  }
  return rows;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells;
}

export function writeRalliesCsv(rows: RallyRow[]): string {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = rows.map((r) =>
    [r.start?.toFixed(1) ?? '', r.end?.toFixed(1) ?? '', r.winner, r.score, esc(r.note)].join(','),
  );
  return ['start,end,winner,score,note', ...lines].join('\n') + '\n';
}

export function validateRallies(rows: RallyRow[]): string[] {
  const warnings: string[] = [];
  let prevEnd = -Infinity;
  let prevScore: [number, number] | null = null;
  rows.forEach((r, i) => {
    const label = `Rally ${i + 1}`;
    if (r.start !== null && r.end !== null) {
      if (r.end <= r.start) warnings.push(`${label}: end is not after start.`);
      if (r.end - r.start > 90) warnings.push(`${label}: longer than 90 s, check the marks.`);
      if (r.start < prevEnd) warnings.push(`${label}: overlaps the previous rally.`);
      prevEnd = Math.max(prevEnd, r.end);
    }
    if (!r.winner) warnings.push(`${label}: no winner.`);
    const m = /^(\d+)-(\d+)$/.exec(r.score);
    if (!m) warnings.push(`${label}: score is not in R-B format.`);
    else {
      const score: [number, number] = [Number(m[1]), Number(m[2])];
      if (prevScore && r.winner) {
        const expected: [number, number] = [...prevScore];
        expected[r.winner === 'R' ? 0 : 1] += 1;
        if (score[0] !== expected[0] || score[1] !== expected[1])
          warnings.push(`${label}: score ${r.score} is not previous + 1 for ${r.winner}.`);
      }
      prevScore = score;
    }
  });
  return warnings;
}
