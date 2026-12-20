import { useCallback, useEffect, useRef, useState } from 'react';
import { parseRalliesCsv, validateRallies, writeRalliesCsv, type RallyRow } from '../core/rallies';
import { useI18n } from './i18n';

// Rallies screen (phase 1): port of tools/scambi.html to React.
// Load the match video and config.json, mark rally start/end in match time
// (file time + video_offset), pick the point winner, review candidates from
// 04_candidati.py, and download rallies.csv. Work autosaves in localStorage.

interface Candidate {
  n: string;
  start: number;
  end: number;
  flights: string;
  done: boolean;
}

const STORAGE_KEY = 'vr3d-rallies';
const r1 = (t: number) => Math.round(t * 10) / 10;
const fmt = (t: number) => {
  if (!isFinite(t)) return '—';
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
};
const parseScore = (s: string): [number, number] | null => {
  const m = /^(\d+)-(\d+)$/.exec(s.trim());
  return m ? [Number(m[1]), Number(m[2])] : null;
};

export default function Rallies({ videoFile = null }: { videoFile?: File | null }) {
  const { t } = useI18n();
  const vidRef = useRef<HTMLVideoElement>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [offset, setOffset] = useState(0);
  const [teamNames, setTeamNames] = useState({ R: '', B: '' });
  const [rows, setRows] = useState<RallyRow[]>([]);
  const [cands, setCands] = useState<Candidate[]>([]);
  const [sel, setSel] = useState(-1);
  const [winner, setWinnerState] = useState<'R' | 'B' | null>(null);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [score, setScore] = useState('');
  const [note, setNote] = useState('');
  const [playing, setPlaying] = useState(false);
  const [clock, setClock] = useState(0); // file time, seconds
  const [duration, setDuration] = useState(0);
  const previewUntil = useRef<number | null>(null);

  const matchTime = clock + offset;

  // Restore autosaved work once.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved) {
        setRows(saved.rows || []);
        setCands(saved.cands || []);
        if (typeof saved.offset === 'number') setOffset(saved.offset);
      }
    } catch {
      /* fresh start */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ rows, cands, offset }));
    } catch {
      /* storage may be unavailable */
    }
  }, [rows, cands, offset]);

  const baseScore = useCallback((): [number, number] => {
    const upto = sel >= 0 ? sel : rows.length;
    for (let i = upto - 1; i >= 0; i--) {
      const p = parseScore(rows[i].score);
      if (p) return p;
    }
    return [0, 0];
  }, [rows, sel]);

  const setWinner = useCallback(
    (w: 'R' | 'B' | null) => {
      setWinnerState(w);
      if (w) {
        const [a, b] = baseScore();
        setScore(w === 'R' ? `${a + 1}-${b}` : `${a}-${b + 1}`);
      }
    },
    [baseScore],
  );

  const seekMatch = useCallback(
    (t: number) => {
      const vid = vidRef.current;
      if (vid && isFinite(vid.duration))
        vid.currentTime = Math.max(0, Math.min(vid.duration, t - offset));
    },
    [offset],
  );

  const preview = useCallback(() => {
    const s = parseFloat(start);
    const e = parseFloat(end);
    if (!isFinite(s)) return;
    seekMatch(s - 1.5);
    previewUntil.current = isFinite(e) ? e + 1 : null;
    vidRef.current?.play().catch(() => {});
  }, [start, end, seekMatch]);

  const clearCurrent = useCallback(() => {
    setStart('');
    setEnd('');
    setNote('');
    setScore('');
    setSel(-1);
    setWinnerState(null);
  }, []);

  const addRow = useCallback(
    (missing: boolean) => {
      if (!winner) return;
      const s = missing ? null : parseFloat(start);
      const e = missing ? null : parseFloat(end);
      if (!missing && (s === null || e === null || !isFinite(s) || !isFinite(e) || e <= s)) return;
      const row: RallyRow = {
        start: s === null ? null : r1(s),
        end: e === null ? null : r1(e),
        winner,
        score: score.trim(),
        note: note.trim(),
      };
      setRows((prev) => {
        const next = sel >= 0 ? prev.map((r, i) => (i === sel ? row : r)) : [...prev, row];
        return next.sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
      });
      clearCurrent();
    },
    [winner, start, end, score, note, sel, clearCurrent],
  );

  const loadRow = (i: number) => {
    const r = rows[i];
    setSel(i);
    setStart(r.start === null ? '' : String(r.start));
    setEnd(r.end === null ? '' : String(r.end));
    setNote(r.note || '');
    setWinnerState(r.winner || null);
    setScore(r.score);
    if (r.start !== null) seekMatch(r.start - 1.5);
  };

  // Keyboard: I/O mark, 1/2 winner, Enter adds, space plays, arrows seek.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      const vid = vidRef.current;
      const k = e.key.toLowerCase();
      if (k === ' ') {
        e.preventDefault();
        if (vid) (vid.paused ? vid.play().catch(() => {}) : vid.pause());
      } else if (k === 'i') setStart(String(r1(matchTime)));
      else if (k === 'o') setEnd(String(r1(matchTime)));
      else if (k === '1') setWinner('R');
      else if (k === '2') setWinner('B');
      else if (k === 'enter') addRow(false);
      else if (vid && k === 'arrowleft') vid.currentTime -= e.shiftKey ? 5 : 1;
      else if (vid && k === 'arrowright') vid.currentTime += e.shiftKey ? 5 : 1;
      else if (vid && k === ',') vid.currentTime -= 1 / 30;
      else if (vid && k === '.') vid.currentTime += 1 / 30;
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [matchTime, setWinner, addRow]);

  const onVideoFile = (f: File | undefined) => {
    if (f) setVideoUrl(URL.createObjectURL(f));
  };

  // W1: a video picked on the Projects screen is loaded here automatically;
  // the file picker above still overrides it.
  useEffect(() => {
    if (!videoFile) return;
    const url = URL.createObjectURL(videoFile);
    setVideoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [videoFile]);
  const onConfigFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const c = JSON.parse(await f.text());
      if (c.video_offset != null) setOffset(Number(c.video_offset) || 0);
      if (c.teams)
        setTeamNames({ R: c.teams.R?.name || '', B: c.teams.B?.name || '' });
    } catch {
      /* unreadable config: keep manual offset */
    }
  };
  const onCandidatesFile = async (f: File | undefined) => {
    if (!f) return;
    const lines = (await f.text()).split(/\r?\n/).filter((l) => l.trim());
    const head = lines.shift()?.split(',').map((h) => h.trim()) ?? [];
    const col = (name: string) => head.indexOf(name);
    setCands(
      lines
        .map((l) => l.split(','))
        .map((cells) => ({
          n: cells[col('n')] ?? '',
          start: parseFloat(cells[col('start')]),
          end: parseFloat(cells[col('end')]),
          flights: cells[col('voli')] ?? '',
          done: false,
        }))
        .filter((c) => isFinite(c.start) && isFinite(c.end)),
    );
  };
  const onRowsFile = async (f: File | undefined) => {
    if (!f) return;
    if (rows.length && !window.confirm(t('Replace the marked rallies with the ones in the file?'))) return;
    setRows(parseRalliesCsv(await f.text()));
    setSel(-1);
  };

  const pickCandidate = (i: number) => {
    const c = cands[i];
    setSel(-1);
    setStart(String(r1(c.start)));
    setEnd(String(r1(c.end)));
    setNote('');
    setCands((prev) => prev.map((x, j) => (j === i ? { ...x, done: true } : x)));
    seekMatch(c.start - 1.5);
    previewUntil.current = c.end + 1;
    vidRef.current?.play().catch(() => {});
  };

  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([writeRalliesCsv(rows)], { type: 'text/csv' }));
    a.download = 'rallies.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const warnings = validateRallies(rows);
  // validateRallies (core, untranslated) emits known English templates;
  // parse the dynamic parts back out and re-render through t().
  const translateWarning = (w: string): string => {
    let m = /^Rally (\d+): score (\S+) is not previous \+ 1 for (\S+)\.$/.exec(w);
    if (m)
      return t('Rally {n}: score {score} is not previous + 1 for {winner}.', {
        n: m[1], score: m[2], winner: m[3],
      });
    m = /^Rally (\d+): (.+)$/.exec(w);
    if (m) return t('Rally {n}: {detail}', { n: m[1], detail: t(m[2]) });
    return t(w);
  };
  const pct = (matchT: number) =>
    duration ? Math.max(0, Math.min(100, ((matchT - offset) / duration) * 100)) : 0;

  return (
    <section className="rallies">
      <style>{css}</style>
      <h2>{t('Rallies')}</h2>
      <div className="r-row">
        <label>
          {t('Video')} <input type="file" accept="video/*" onChange={(e) => onVideoFile(e.target.files?.[0])} />
        </label>
        <label>
          config.json{' '}
          <input type="file" accept=".json,application/json" onChange={(e) => onConfigFile(e.target.files?.[0])} />
        </label>
        <label>
          {t('video offset (s)')}{' '}
          <input
            type="number"
            step="0.1"
            value={offset}
            onChange={(e) => setOffset(parseFloat(e.target.value) || 0)}
            title={t('video_offset in config.json: match time = file time + offset')}
          />
        </label>
      </div>

      {videoUrl ? (
        <video
          ref={vidRef}
          src={videoUrl}
          playsInline
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => {
            setClock(e.currentTarget.currentTime);
            if (previewUntil.current !== null && e.currentTarget.currentTime + offset >= previewUntil.current) {
              e.currentTarget.pause();
              previewUntil.current = null;
            }
          }}
        />
      ) : (
        <p className="r-hint">
          {videoFile ? <>{t('Video')} <code>{videoFile.name}</code> {t('from the Projects screen is loading.')}{' '} </> : <>{t('Load the match video.')}{' '}</>}
          {t('If the file is a cut that starts later, also load config.json (or type the offset): saved times are match times, as in rallies.csv. Mark with')}{' '}
          <kbd>I</kbd> {t('the rally start (first ball flight, serve toss included) and')} <kbd>O</kbd>{' '}
          {t('the end (last flight), pick who won the point, then')} <kbd>Enter</kbd>{' '}
          {t('adds the row.')}
        </p>
      )}

      <div
        className="r-marks"
        title={t('Green: marked rallies. Orange: candidates. Click to seek.')}
        onClick={(e) => {
          const vid = vidRef.current;
          if (!vid || !duration) return;
          const rect = e.currentTarget.getBoundingClientRect();
          vid.currentTime = ((e.clientX - rect.left) / rect.width) * duration;
        }}
      >
        {cands.map((c, i) => (
          <div key={`c${i}`} className="r-cand" style={{ left: `${pct(c.start)}%` }} />
        ))}
        {rows.map(
          (r, i) =>
            r.start !== null &&
            r.end !== null && (
              <div
                key={`r${i}`}
                className="r-span"
                style={{ left: `${pct(r.start)}%`, width: `${Math.max(0.3, pct(r.end) - pct(r.start))}%` }}
              />
            ),
        )}
        <div className="r-playhead" style={{ left: `${duration ? (clock / duration) * 100 : 0}%` }} />
      </div>

      <div className="r-row">
        <button
          aria-label={playing ? t('Pause') : t('Play')}
          title={playing ? t('Pause') : t('Play')}
          onClick={() => {
            const vid = vidRef.current;
            if (vid) (vid.paused ? vid.play().catch(() => {}) : vid.pause());
          }}
        >
          {playing ? '⏸' : '▶'}
        </button>
        {[-5, -1, -1 / 30, 1 / 30, 1, 5].map((d) => (
          <button
            key={d}
            aria-label={t('Step {delta}', {
              delta: d === -1 / 30 ? '−1f' : d === 1 / 30 ? '+1f' : `${d > 0 ? '+' : '−'}${Math.abs(d)}s`,
            })}
            onClick={() => {
              const vid = vidRef.current;
              if (vid) vid.currentTime += d;
            }}
          >
            {d === -1 / 30 ? '−1f' : d === 1 / 30 ? '+1f' : `${d > 0 ? '+' : '−'}${Math.abs(d)}s`}
          </button>
        ))}
        <input
          className="r-seek"
          aria-label={t('Seek')}
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={duration ? clock / duration : 0}
          onChange={(e) => {
            const vid = vidRef.current;
            if (vid && duration) vid.currentTime = Number(e.target.value) * duration;
          }}
        />
        <span className="r-clock">
          {t('{match} match · {file} file', { match: fmt(matchTime), file: fmt(clock) })}
        </span>
        <label>
          {t('speed')}{' '}
          <select
            defaultValue="1"
            onChange={(e) => {
              if (vidRef.current) vidRef.current.playbackRate = parseFloat(e.target.value);
            }}
          >
            {[0.25, 0.5, 1, 1.5, 2, 4].map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
        </label>
      </div>

      <h3>{t('Current rally')}</h3>
      <div className="r-row">
        <button onClick={() => setStart(String(r1(matchTime)))}>
          {t('Start')} <kbd>I</kbd>
        </button>
        <input type="number" step="0.1" placeholder={t('start')} value={start} onChange={(e) => setStart(e.target.value)} />
        <button onClick={() => setEnd(String(r1(matchTime)))}>
          {t('End')} <kbd>O</kbd>
        </button>
        <input type="number" step="0.1" placeholder={t('end')} value={end} onChange={(e) => setEnd(e.target.value)} />
        <button onClick={preview}>{t('Preview')}</button>
      </div>
      <div className="r-row">
        <span>{t('Point to')}</span>
        <button className="r-winR" aria-pressed={winner === 'R'} onClick={() => setWinner('R')}>
          R · {teamNames.R || t('Red')}
        </button>
        <button className="r-winB" aria-pressed={winner === 'B'} onClick={() => setWinner('B')}>
          B · {teamNames.B || t('Blue')}
        </button>
        <label>
          {t('score after')}{' '}
          <input type="text" size={6} placeholder="0-0" value={score} onChange={(e) => setScore(e.target.value)} />
        </label>
        <label>
          {t('note')}{' '}
          <input type="text" placeholder={t('optional')} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="r-row">
        <button className="r-pri" disabled={!winner} onClick={() => addRow(false)}>
          {sel >= 0 ? t('Save rally') : t('Add rally')} <kbd>Enter</kbd>
        </button>
        <button disabled={!winner} onClick={() => addRow(true)}>
          {t('Non-reconstructible rally')}
        </button>
        <button onClick={clearCurrent}>{t('Clear')}</button>
      </div>
      <p className="r-hint">
{t('R is the team on the left of the image, B on the right. “Non-reconstructible” adds a row without times: the rally exists but the ball is not tracked.')}
      </p>

      <h3>{t('Candidates from 04_candidati.py')}</h3>
      <div className="r-row">
        <label>
          candidati.csv{' '}
          <input type="file" accept=".csv,text/csv" onChange={(e) => onCandidatesFile(e.target.files?.[0])} />
        </label>
      </div>
      {cands.length === 0 ? (
        <p className="r-hint">
{t('No candidates loaded. Letters say which flights were found: T serve toss, X long flight over the net, x short pass, b/r flight in the right/left court. A group without T or X is often a ball returned to the server.')}
        </p>
      ) : (
        cands.map((c, i) => (
          <div key={i} className="r-candwrap">
            <button className={c.done ? 'r-candrow r-done' : 'r-candrow'} onClick={() => pickCandidate(i)}>
              <span>{c.n}</span>
              <span>
                {c.start.toFixed(1)}–{c.end.toFixed(1)} · {c.flights}
              </span>
              <span>{c.done ? '✓' : ''}</span>
            </button>
            <button
              title={t('Discard candidate')}
              onClick={() => setCands((prev) => prev.map((x, j) => (j === i ? { ...x, done: true } : x)))}
            >
              {t('discard')}
            </button>
          </div>
        ))
      )}

      <h3>{t('Marked rallies')} {rows.length ? `(${rows.length})` : ''}</h3>
      <div className="r-row">
        <label>
          {t('existing rallies.csv')}{' '}
          <input type="file" accept=".csv,text/csv" onChange={(e) => onRowsFile(e.target.files?.[0])} />
        </label>
      </div>
      <table className="r-table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t('start–end')}</th>
            <th>{t('point')}</th>
            <th>{t('score')}</th>
            <th>{t('note')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={i === sel ? 'r-sel' : ''} onClick={() => loadRow(i)}>
              <td>{i + 1}</td>
              <td>
                {r.start === null ? (
                  <span className="r-miss">{t('non-reconstructible')}</span>
                ) : (
                  `${r.start.toFixed(1)}–${r.end?.toFixed(1)}`
                )}
              </td>
              <td className={r.winner === 'R' ? 'r-wR' : 'r-wB'}>{r.winner}</td>
              <td>{r.score}</td>
              <td>{r.note}</td>
              <td>
                <button
                  title={t('Delete row')}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRows((prev) => prev.filter((_, j) => j !== i));
                    setSel(-1);
                  }}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {warnings.length > 0 && <div className="r-warn">{warnings.map(translateWarning).join('\n')}</div>}

      <h3>rallies.csv</h3>
      <textarea className="r-csv" readOnly spellCheck={false} value={writeRalliesCsv(rows)} />
      <div className="r-row">
        <button className="r-pri" onClick={download}>
          {t('Download rallies.csv')}
        </button>
        <button onClick={() => navigator.clipboard.writeText(writeRalliesCsv(rows))}>{t('Copy')}</button>
        <button
          onClick={() => {
            if (window.confirm(t('Clear rallies and candidates?'))) {
              setRows([]);
              setCands([]);
              clearCurrent();
            }
          }}
        >
          {t('Clear all')}
        </button>
      </div>
      <p className="r-hint">
{t('Work autosaves in this browser. Put the downloaded file in the match folder, then run 05_giocatrici.py.')}
      </p>
    </section>
  );
}

const css = `
.rallies video { width: 100%; max-height: 52vh; background: #05080f; display: block; }
.rallies h3 { font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: #93a0b8; margin: 18px 0 6px; }
.r-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin: 6px 0; }
.r-row label { color: #93a0b8; }
.r-row button, .r-candwrap button {
  background: #242a34; color: #e8ebf0; border: 1px solid #39424f; border-radius: 6px;
  padding: 6px 10px; font: inherit; cursor: pointer;
}
.r-row button:disabled { opacity: .45; cursor: default; }
.r-pri { background: #ffd23f !important; color: #1a1400 !important; border-color: #ffd23f !important; font-weight: 600; }
.r-winR[aria-pressed="true"] { background: #e2536a; border-color: #e2536a; color: #fff; font-weight: 700; }
.r-winB[aria-pressed="true"] { background: #5b9bff; border-color: #5b9bff; color: #fff; font-weight: 700; }
.r-row input[type=number], .r-row input[type=text], .r-row select {
  background: #242a34; color: #e8ebf0; border: 1px solid #39424f; border-radius: 5px; padding: 5px 7px; font: inherit;
}
.r-row input[type=number] { width: 92px; }
.r-seek { flex: 1; min-width: 160px; }
.r-clock { font-weight: 650; min-width: 190px; font-variant-numeric: tabular-nums; }
.r-marks { position: relative; height: 22px; background: #0a0f1a; cursor: pointer; margin-top: 6px; }
.r-span { position: absolute; top: 5px; height: 12px; border-radius: 3px; background: rgba(79,208,138,.55); }
.r-cand { position: absolute; top: 2px; width: 2px; height: 18px; background: rgba(240,164,75,.8); }
.r-playhead { position: absolute; top: 0; width: 2px; height: 22px; background: #ffd23f; }
.r-hint { color: #93a0b8; font-size: 12.5px; margin: 6px 0; }
.r-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.r-table th { color: #93a0b8; text-align: left; padding: 3px 4px; }
.r-table td { padding: 3px 4px; border-top: 1px solid #2a303b; }
.r-table tbody tr { cursor: pointer; }
.r-table tbody tr:hover { background: #242a34; }
.r-table tr.r-sel { background: #242a34; outline: 1px solid #ffd23f; }
.r-wR { color: #e2536a; font-weight: 700; }
.r-wB { color: #5b9bff; font-weight: 700; }
.r-miss { color: #f0a44b; }
.r-warn { color: #f0a44b; font-size: 12.5px; white-space: pre-line; margin-top: 6px; }
.r-csv { width: 100%; height: 130px; background: #242a34; color: #e8ebf0; border: 1px solid #39424f;
  border-radius: 6px; font: 12px/1.35 ui-monospace, Menlo, Consolas, monospace; padding: 8px; box-sizing: border-box; }
.r-candwrap { display: grid; grid-template-columns: 1fr auto; gap: 6px; align-items: center; margin: 2px 0; }
.r-candrow { display: grid; grid-template-columns: 34px 1fr auto; gap: 6px; text-align: left; }
.r-done { opacity: .45; }
.rallies kbd { background: #242a34; border: 1px solid #39424f; border-bottom-width: 2px; border-radius: 4px;
  padding: 0 5px; font: 12px ui-monospace, monospace; }
`;
