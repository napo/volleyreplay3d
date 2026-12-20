import { plainError } from '../core/flow';
import { useEffect, useRef, useState } from 'react';
import {
  STEPS,
  completeStep,
  configWarnings,
  type MatchConfig,
  type ProjectState,
  type StepDef,
  type StepId,
  type StepState,
} from '../core/project';
import { platform, type ModelStatus, type ProjectInfo } from '../platform/platform';
import {
  backgroundSampleTimes,
  ballCandidates,
  medianBackground,
  thresholdMap,
} from '../core/ball';
import { extractFrameStream, extractFrames, probeVideoFile } from '../platform/frames';
import { frameTiles, medianJerseyColour } from '../core/detect';
import { computeFlights, type CandidateFrame } from '../core/flights';
import { exportData, type RallyQuality } from '../core/recon';
import type { PlayerFrame } from '../core/ptrack';
import type { Calibration } from '../core/geometry';
import type { RallyRow } from '../core/rallies';
import {
  MODEL_BYTES, MODEL_LICENCE, MODEL_SHA256, MODEL_URL, PLAYERS_KEY,
  cacheModel, cachedModel, downloadModel, idbGet, idbPut,
} from '../platform/modelStore';

// Processing screen (phase 3): open a match folder, see where the pipeline
// stands, run the Python steps with a live log, resume after closing.
// State persists as app.json in the match folder (desktop) with a
// localStorage fallback; the folder format itself is unchanged.

const DIR_KEY = 'vr3d-match-dir';
const STATE_KEY = 'vr3d-processing-state';

const BADGE: Record<StepState, string> = {
  todo: 'todo',
  running: 'running',
  done: 'done',
  stale: 'stale — redo',
  failed: 'failed',
};

function fmtSeconds(s?: number): string {
  if (s == null) return '';
  if (s < 60) return `${s.toFixed(1)} s`;
  return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
}

function baseName(dir: string): string {
  return dir.replace(/[/\\]+$/, '').split(/[/\\]/).pop() || dir;
}

/** A step left 'running' in saved state means the app closed mid-run. */
function sanitize(state: ProjectState): ProjectState {
  const steps = { ...state.steps };
  for (const id of Object.keys(steps) as StepId[]) {
    if (steps[id]?.state === 'running')
      steps[id] = { state: 'failed', note: 'interrupted (app closed while running)' };
  }
  return { ...state, steps };
}

export default function Processing({ videoFile }: { videoFile: File | null }) {
  const desktop = platform.kind === 'desktop';
  const [matchDir, setMatchDir] = useState(() => localStorage.getItem(DIR_KEY) ?? '');
  const [project, setProject] = useState<ProjectState | null>(null);
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [status, setStatus] = useState(
    desktop
      ? 'Enter the match folder path (for example partite/demo) and open the project.'
      : 'Browser processing (W2-W4): ball, players and reconstruction run locally on the picked video.',
  );
  const [log, setLog] = useState<string[]>([]);
  const [running, setRunning] = useState<StepId | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [model, setModel] = useState<ModelStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [probeTime, setProbeTime] = useState('300');
  const [probing, setProbing] = useState(false);

  const projectRef = useRef<ProjectState | null>(null);
  const dirRef = useRef(matchDir);
  const startedAt = useRef(0);
  const cancelRequested = useRef(false);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [log]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(
      () => setElapsed((Date.now() - startedAt.current) / 1000),
      250,
    );
    return () => clearInterval(timer);
  }, [running]);

  const appendLog = (line: string) => setLog((prev) => [...prev, line]);

  /** Set state, mirror it to localStorage and (desktop) app.json. */
  const updateProject = (next: ProjectState) => {
    projectRef.current = next;
    setProject(next);
    const contents = JSON.stringify(next, null, 2);
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ dir: dirRef.current, state: next }));
    } catch {
      /* storage full/blocked: app.json is the real copy on desktop */
    }
    if (desktop) {
      platform.writeAppState(dirRef.current, contents).catch((e) =>
        appendLog(`[app] could not write app.json: ${String(e)}`),
      );
    }
  };

  const downloadModel = async () => {
    setDownloading(true);
    try {
      const next = await platform.downloadModel(dirRef.current);
      setModel(next);
      appendLog(`[app] model downloaded and verified: ${next.path}`);
    } catch (e) {
      appendLog(`[app] model download failed: ${String(e)}`);
    } finally {
      setDownloading(false);
    }
  };

  const probe = async () => {
    const t = Number(probeTime);
    if (!Number.isFinite(t)) return;
    setProbing(true);
    try {
      const boxes = await platform.detectPersons(dirRef.current, t);
      appendLog(`[probe] Rust detection at match time ${t}s: ${boxes.length} persons`);
      for (const b of boxes) {
        appendLog(
          `[probe]   ${b.x0.toFixed(1)} ${b.y0.toFixed(1)} ${b.x1.toFixed(1)} ${b.y1.toFixed(1)} ${b.score.toFixed(3)}`,
        );
      }
    } catch (e) {
      appendLog(`[probe] failed: ${String(e)}`);
    } finally {
      setProbing(false);
    }
  };

  const openProject = async () => {
    const dir = matchDir.trim();
    if (!dir) return;
    dirRef.current = dir;
    localStorage.setItem(DIR_KEY, dir);
    setStatus('Opening…');
    try {
      const found = await platform.projectInfo(dir);
      setInfo(found);
      platform.modelStatus(dir).then(setModel).catch(() => setModel(null));

      const notes: string[] = [];
      if (!found.has_config) notes.push('No config.json in this folder — is it a match folder?');
      if (found.config) {
        try {
          notes.push(...configWarnings(JSON.parse(found.config) as MatchConfig));
        } catch {
          notes.push('config.json is not valid JSON.');
        }
      }
      setWarnings(notes);

      let state: ProjectState | null = null;
      if (found.app_state) {
        try {
          state = sanitize(JSON.parse(found.app_state) as ProjectState);
        } catch {
          appendLog('[app] app.json is not valid JSON; starting from the files present.');
        }
      }
      if (!state) {
        try {
          const saved = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null');
          if (saved?.dir === dir && saved.state) state = sanitize(saved.state as ProjectState);
        } catch {
          /* ignore broken fallback */
        }
      }
      if (!state) {
        // No saved state: infer from the files that already exist.
        state = { name: baseName(dir), steps: {} };
        if (found.has_calib) state.steps.calibration = { state: 'done', note: 'calib.json present' };
        if (found.has_rallies) state.steps.rallies = { state: 'done', note: 'rallies.csv present' };
        if (found.has_numbers) state.steps.numbers = { state: 'done', note: 'numeri.json present' };
      }
      state.name = state.name || baseName(dir);
      updateProject(state);
      setStatus(
        `Project ${state.name} open. ` +
          (found.app_state ? 'State restored from app.json.' : 'State inferred from files present.'),
      );
    } catch (e) {
      setProject(null);
      projectRef.current = null;
      setStatus(`Could not open: ${String(e)}`);
    }
  };

  const stateOf = (id: StepId): StepState => project?.steps[id]?.state ?? 'todo';

  const nextScriptStep = (): StepDef | undefined =>
    STEPS.find(
      (s) =>
        s.script &&
        ['todo', 'stale', 'failed'].includes(
          projectRef.current?.steps[s.id]?.state ?? 'todo',
        ),
    );

  /** Run one script step. Resolves true when it finished ok. */
  const runStep = async (def: StepDef): Promise<boolean> => {
    const current = projectRef.current;
    if (!current || !def.script || running) return false;
    cancelRequested.current = false;
    setRunning(def.id);
    setElapsed(0);
    startedAt.current = Date.now();
    updateProject({
      ...current,
      steps: { ...current.steps, [def.id]: { state: 'running' } },
    });
    appendLog(`\n[app] ${def.title} — python3 ../../pipeline/${def.script}`);
    try {
      const res = await platform.runPipelineStep(dirRef.current, def.script, appendLog);
      const seconds = (Date.now() - startedAt.current) / 1000;
      const latest = projectRef.current ?? current;
      if (res.ok) {
        updateProject(completeStep(latest, def.id, seconds));
        appendLog(`[app] ${def.title} done in ${fmtSeconds(seconds)}.`);
        return true;
      }
      if (cancelRequested.current) {
        updateProject({
          ...latest,
          steps: { ...latest.steps, [def.id]: { state: 'todo', note: 'cancelled' } },
        });
        appendLog(`[app] ${def.title} cancelled.`);
      } else {
        updateProject({
          ...latest,
          steps: {
            ...latest.steps,
            [def.id]: { state: 'failed', seconds, note: 'see log' },
          },
        });
        appendLog(`[app] ${def.title} FAILED after ${fmtSeconds(seconds)} — see log above.`);
      }
      return false;
    } catch (e) {
      const latest = projectRef.current ?? current;
      updateProject({
        ...latest,
        steps: { ...latest.steps, [def.id]: { state: 'failed', note: String(e) } },
      });
      appendLog(`[app] ${def.title} could not start: ${String(e)}`);
      return false;
    } finally {
      setRunning(null);
    }
  };

  const runNext = async () => {
    const def = nextScriptStep();
    if (def) await runStep(def);
    else setStatus('No script step left to run.');
  };

  const runAll = async () => {
    // Sequential: each success may mark downstream steps stale, and the loop
    // picks them up in pipeline order. Stops at the first failure/cancel.
    for (;;) {
      const def = nextScriptStep();
      if (!def) {
        appendLog('[app] All script steps are done.');
        return;
      }
      if (!(await runStep(def))) return;
    }
  };

  const cancel = async () => {
    cancelRequested.current = true;
    const was = await platform.cancelStep().catch(() => false);
    appendLog(was ? '[app] Cancelling…' : '[app] Nothing was running.');
  };

  const toggleClickStep = (def: StepDef) => {
    const current = projectRef.current;
    if (!current || running) return;
    if (stateOf(def.id) === 'done') {
      updateProject({
        ...current,
        steps: { ...current.steps, [def.id]: { state: 'todo' } },
      });
    } else {
      updateProject(completeStep(current, def.id));
    }
  };

  return (
    <section className="processing">
      <style>{`
        .processing .bar { display: flex; gap: .5rem; flex-wrap: wrap; align-items: center; margin: .6rem 0; }
        .processing input[type=text] { flex: 1 1 320px; padding: .45rem .6rem; border-radius: 6px;
          border: 1px solid #3a4356; background: #141a26; color: inherit; }
        .processing button { padding: .45rem .8rem; border-radius: 6px; border: 1px solid #3a4356;
          background: #1d2638; color: inherit; cursor: pointer; }
        .processing button:disabled { opacity: .45; cursor: default; }
        .processing .warn { color: #f0b35e; margin: .3rem 0; }
        .processing table { border-collapse: collapse; width: 100%; margin: .6rem 0; }
        .processing td { padding: .4rem .6rem; border-bottom: 1px solid #262f42; vertical-align: middle; }
        .processing .badge { display: inline-block; padding: .1rem .55rem; border-radius: 999px;
          font-size: .82em; border: 1px solid #3a4356; white-space: nowrap; }
        .processing .badge.done { background: #173d2a; border-color: #2c6e4c; }
        .processing .badge.running { background: #173a5e; border-color: #2f639e; }
        .processing .badge.stale { background: #4a3413; border-color: #8a6420; }
        .processing .badge.failed { background: #4d1d24; border-color: #8a3240; }
        .processing .muted { opacity: .65; font-size: .9em; }
        .processing pre { background: #0b0f17; border: 1px solid #262f42; border-radius: 8px;
          padding: .7rem .9rem; height: 300px; overflow: auto; white-space: pre-wrap;
          font-size: .85em; line-height: 1.45; }
      `}</style>
      <h2>Processing</h2>
      {!desktop && <WebBall videoFile={videoFile} appendLog={appendLog} />}
      {!desktop && <WebPlayers videoFile={videoFile} appendLog={appendLog} />}
      {!desktop && <WebRecon videoFile={videoFile} appendLog={appendLog} />}
      {!desktop && (
        <p className="warn">
          The steps below are the desktop Python pipeline, listed for reference.
          On the web, ball candidates, player detection and reconstruction above
          run locally in your browser on the picked video.
        </p>
      )}
      <div className="bar">
        <input
          type="text"
          placeholder="Match folder, e.g. partite/demo"
          value={matchDir}
          disabled={!desktop || !!running}
          onChange={(e) => setMatchDir(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && openProject()}
        />
        <button disabled={!desktop || !!running || !matchDir.trim()} onClick={openProject}>
          Open project
        </button>
        <button disabled={!desktop || !project || !!running} onClick={runNext}>
          Run next
        </button>
        <button disabled={!desktop || !project || !!running} onClick={runAll}>
          Run all remaining
        </button>
        {running && <button onClick={cancel}>Cancel</button>}
      </div>
      <p className="muted">{status}</p>
      {warnings.map((w) => (
        <p key={w} className="warn">⚠ {w}</p>
      ))}
      {info && (
        <p className="muted">
          Files: config.json {info.has_config ? '✓' : '—'} · calib.json{' '}
          {info.has_calib ? '✓' : '—'} · rallies.csv {info.has_rallies ? '✓' : '—'} ·
          numeri.json {info.has_numbers ? '✓' : '—'}
        </p>
      )}
      {desktop && info && model && (
        <p className="muted">
          Person-detection model (YOLOX-s):{' '}
          {model.present ? (
            <>present in the match folder ✓</>
          ) : (
            <>
              not downloaded yet. One click fetches it from the official Megvii
              release ({(model.bytes / 1e6).toFixed(1)} MB, licence {model.licence}),
              verifies its SHA-256, and saves it in the match folder. Nothing is
              downloaded until you click.{' '}
              <button disabled={downloading} onClick={downloadModel}>
                {downloading ? 'Downloading…' : 'Download model'}
              </button>
            </>
          )}
        </p>
      )}
      {desktop && info && model?.present && (
        <div className="bar">
          <span className="muted">Parity probe at match time (s):</span>
          <input
            type="text"
            style={{ flex: '0 1 110px' }}
            value={probeTime}
            onChange={(e) => setProbeTime(e.target.value)}
          />
          <button disabled={probing} onClick={probe}>
            {probing ? 'Detecting…' : 'Detect persons (Rust)'}
          </button>
        </div>
      )}
      <table>
        <tbody>
          {STEPS.map((def) => {
            const entry = project?.steps[def.id];
            const state = entry?.state ?? 'todo';
            return (
              <tr key={def.id}>
                <td>
                  {def.title}
                  {def.script && <div className="muted">{def.script}</div>}
                  {!def.script && <div className="muted">click step</div>}
                </td>
                <td>
                  <span className={`badge ${state}`}>{BADGE[state]}</span>
                  {state === 'running' && running === def.id && (
                    <span className="muted"> {fmtSeconds(elapsed)}</span>
                  )}
                  {state !== 'running' && entry?.seconds != null && (
                    <span className="muted"> {fmtSeconds(entry.seconds)}</span>
                  )}
                  {entry?.note && <div className="muted">{entry.note}</div>}
                </td>
                <td>
                  {def.script ? (
                    <button
                      disabled={!desktop || !project || !!running}
                      onClick={() => runStep(def)}
                    >
                      Run
                    </button>
                  ) : (
                    <button disabled={!project || !!running} onClick={() => toggleClickStep(def)}>
                      {state === 'done' ? 'Mark todo' : 'Mark done'}
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <pre ref={logRef}>{log.length ? log.join('\n') : 'Pipeline log will appear here.'}</pre>
    </section>
  );
}


const BALL_STORAGE_KEY = 'vr3d-ball-candidates';

/** First marked rally window in file time, if rallies were marked. */
function firstRallyWindow(): { start: number; end: number } | null {
  try {
    const saved = JSON.parse(localStorage.getItem('vr3d-rallies') || 'null');
    const row = saved?.rows?.find(
      (r: { start: number | null; end: number | null }) => r.start != null && r.end != null,
    );
    if (!row) return null;
    const offset = typeof saved.offset === 'number' ? saved.offset : 0;
    return { start: Math.max(0, row.start - offset), end: row.end - offset };
  } catch {
    return null;
  }
}

interface BallSummary {
  frames: number;
  candidates: number;
  blobs: number;
  seconds: number;
  width: number;
  height: number;
  start: number;
  end: number;
  stored: boolean;
}

/**
 * W2 browser ball candidates: median background from 60 sampled frames,
 * then every frame of the chosen segment at 30 fps through the same
 * differencing as pipeline/02_palla.py. Results persist in localStorage
 * for the reconstruction phase (W4); the video never leaves the machine.
 */
function WebBall({
  videoFile,
  appendLog,
}: {
  videoFile: File | null;
  appendLog: (line: string) => void;
}) {
  const rally = firstRallyWindow();
  const [start, setStart] = useState(rally ? String(Math.round(rally.start)) : '0');
  const [end, setEnd] = useState(rally ? String(Math.round(rally.end)) : '60');
  const [runningBall, setRunningBall] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; phase: string } | null>(
    null,
  );
  const [summary, setSummary] = useState<BallSummary | null>(null);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const run = async () => {
    if (!videoFile || runningBall) return;
    const t0 = Math.max(0, Number(start) || 0);
    const t1 = Math.max(t0 + 0.1, Number(end) || t0 + 60);
    setError('');
    setSummary(null);
    setRunningBall(true);
    const abort = new AbortController();
    abortRef.current = abort;
    const started = performance.now();
    try {
      const info = await probeVideoFile(videoFile);
      void info;
      // Median background: 60 frames spread over the segment, as
      // 01_sfondo.py spreads them over the match (identical when the
      // segment is the whole match; sampling outside the segment would
      // poison the median if the file contains cuts).
      const bgTimes =
        t1 - t0 > 20
          ? backgroundSampleTimes(t0, t1)
          : Array.from({ length: 60 }, (_, i) => t0 + (i * (t1 - t0)) / 59);
      setProgress({ done: 0, total: bgTimes.length, phase: 'background frames' });
      const bgBatch = await extractFrames(videoFile, bgTimes, {
        signal: abort.signal,
        onProgress: (done, total) => setProgress({ done, total, phase: 'background frames' }),
      });
      const bg = medianBackground(bgBatch.frames, bgBatch.width, bgBatch.height);
      const thr = thresholdMap(bg, bgBatch.width, bgBatch.height);
      appendLog(
        `[web] median background from ${bgBatch.frames.length} frames (${bgBatch.width}x${bgBatch.height})`,
      );

      const fps = 30;
      const count = Math.max(1, Math.round((t1 - t0) * fps));
      const times = Array.from({ length: count }, (_, i) => t0 + i / fps);
      setProgress({ done: 0, total: count, phase: 'ball candidates' });
      const perFrame: { t: number; balls: number[][]; blobs: number[][] }[] = [];
      let candidates = 0;
      let blobsTotal = 0;
      let prev2: Uint8Array | null = null;
      let prev1: Uint8Array | null = null;
      let done = 0;
      for await (const item of extractFrameStream(videoFile, times, { signal: abort.signal })) {
        const { balls, blobs } = ballCandidates(
          item.frame, bg, thr, prev2, item.width, item.height,
        );
        candidates += balls.length;
        blobsTotal += blobs.length;
        const r2 = (v: number) => Math.round(v * 100) / 100;
        perFrame.push({
          t: r2(item.time),
          balls: balls.map((b) => [
            r2(b.cx), r2(b.cy), b.area, b.w, b.h, r2(b.meanDiff),
            r2(b.meanBgr[0]), r2(b.meanBgr[1]), r2(b.meanBgr[2]),
          ]),
          blobs: blobs.map((b) => [b.x, b.y, b.w, b.h, b.area]),
        });
        prev2 = prev1;
        prev1 = item.frame;
        done++;
        if (done % 15 === 0 || done === count) {
          setProgress({ done, total: count, phase: 'ball candidates' });
          // Yield so progress paints and Cancel stays clickable.
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      const seconds = (performance.now() - started) / 1000;
      let stored = true;
      try {
        localStorage.setItem(
          BALL_STORAGE_KEY,
          JSON.stringify({
            videoName: videoFile.name, start: t0, end: t1, fps,
            width: bgBatch.width, height: bgBatch.height, frames: perFrame,
          }),
        );
      } catch {
        stored = false; // quota: summary still shown, data not persisted
      }
      const result: BallSummary = {
        frames: count, candidates, blobs: blobsTotal, seconds,
        width: bgBatch.width, height: bgBatch.height, start: t0, end: t1, stored,
      };
      setSummary(result);
      appendLog(
        `[web] ball candidates: ${candidates} in ${count} frames ` +
          `(${(candidates / count).toFixed(2)}/frame), ${blobsTotal} person blobs, ` +
          `${seconds.toFixed(1)} s (${(count / seconds).toFixed(1)} frames/s effective)`,
      );
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        appendLog('[web] ball candidates cancelled.');
        setError(plainError('Cancelled.'));
      } else {
        setError(plainError(String(e instanceof Error ? e.message : e)));
        appendLog(`[web] ball candidates failed: ${String(e)}`);
      }
    } finally {
      setRunningBall(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  if (!videoFile) {
    return (
      <p className="warn">
        Pick your match video on the Projects screen first; then ball candidates
        can run here, entirely in your browser.
      </p>
    );
  }
  return (
    <div>
      <p className="muted">
        Ball candidates in the browser (W2) on <code>{videoFile.name}</code>: median
        background, then every frame of the segment at 30 fps, same differencing as
        the desktop pipeline. Segment in file seconds
        {rally ? ' (prefilled with your first marked rally)' : ' (default: first minute)'}.
        Seeking is slow: expect well under real time on a whole set.
      </p>
      <div className="bar">
        <span className="muted">from</span>
        <input type="text" style={{ flex: '0 1 80px' }} value={start}
          disabled={runningBall} onChange={(e) => setStart(e.target.value)} />
        <span className="muted">to</span>
        <input type="text" style={{ flex: '0 1 80px' }} value={end}
          disabled={runningBall} onChange={(e) => setEnd(e.target.value)} />
        <span className="muted">s</span>
        <button disabled={runningBall} onClick={run}>
          {runningBall ? 'Finding…' : 'Find ball candidates (browser)'}
        </button>
        {runningBall && <button onClick={() => abortRef.current?.abort()}>Cancel</button>}
      </div>
      {progress && (
        <p className="muted">
          {progress.phase}: {progress.done}/{progress.total}{' '}
          <progress value={progress.done} max={progress.total} />
        </p>
      )}
      {error && <p className="warn">{error}</p>}
      {summary && (
        <p>
          Done: <b>{summary.candidates} ball candidates</b> in {summary.frames} frames (
          {(summary.candidates / summary.frames).toFixed(2)}/frame), {summary.blobs} person
          blobs, {summary.width}x{summary.height}, segment {summary.start}–{summary.end} s, in{' '}
          {summary.seconds.toFixed(1)} s ({(summary.frames / summary.seconds).toFixed(1)}{' '}
          frames/s effective).{' '}
          {summary.stored
            ? 'Saved in this browser for the reconstruction phase.'
            : 'Too large for browser storage: summary only, candidates not saved.'}
        </p>
      )}
    </div>
  );
}

interface PlayersSummary {
  threads: number;
  isolated: boolean;
  frames: number;
  persons: number;
  seconds: number;
  width: number;
  height: number;
  start: number;
  end: number;
  stored: boolean;
}

/**
 * W3 browser player detection: YOLOX-s via onnxruntime-web (WASM
 * threads when coi-serviceworker isolation is active, else 1 thread),
 * 6 fps like pipeline step 5,
 * median jersey colour per box. The model is never bundled or fetched
 * silently: source/size/licence are shown, download is one click, and
 * because GitHub release assets send no CORS headers the guided
 * download-then-pick route is offered alongside. Bytes are SHA-256
 * verified and cached in IndexedDB; results persist there for W4.
 */
function WebPlayers({
  videoFile,
  appendLog,
}: {
  videoFile: File | null;
  appendLog: (line: string) => void;
}) {
  const rally = firstRallyWindow();
  const [start, setStart] = useState(rally ? String(Math.round(rally.start)) : '0');
  const [end, setEnd] = useState(rally ? String(Math.round(rally.end)) : '60');
  const [modelReady, setModelReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [summary, setSummary] = useState<PlayersSummary | null>(null);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    cachedModel().then((m) => setModelReady(!!m)).catch(() => setModelReady(false));
  }, []);

  const tryDownload = async () => {
    setBusy('download');
    setError('');
    try {
      await downloadModel((received, total) =>
        setProgress({ done: received, total }),
      );
      setModelReady(true);
      appendLog('[web] YOLOX model downloaded, SHA-256 verified, cached in this browser.');
    } catch (e) {
      setError(plainError(String(e instanceof Error ? e.message : e)));
    } finally {
      setBusy('');
      setProgress(null);
    }
  };

  const pickModel = async (file: File) => {
    setBusy('verify');
    setError('');
    try {
      await cacheModel(await file.arrayBuffer());
      setModelReady(true);
      appendLog('[web] YOLOX model verified (SHA-256) and cached in this browser.');
    } catch (e) {
      setError(plainError(String(e instanceof Error ? e.message : e)));
    } finally {
      setBusy('');
    }
  };

  const run = async () => {
    if (!videoFile || busy) return;
    const t0 = Math.max(0, Number(start) || 0);
    const t1 = Math.max(t0 + 0.1, Number(end) || t0 + 60);
    setError('');
    setSummary(null);
    setBusy('detect');
    const abort = new AbortController();
    abortRef.current = abort;
    const started = performance.now();
    try {
      const bytes = await cachedModel();
      if (!bytes) throw new Error('Model not cached yet — download or pick it first.');
      const { loadSession, detectPersonsInFrame, currentThreadInfo } =
        await import('../platform/detectWeb');
      const threadState = currentThreadInfo();
      const session = await loadSession(bytes);
      const fps = 6; // pipeline step 5: every 5th frame at 30 fps
      const count = Math.max(1, Math.round((t1 - t0) * fps));
      const times = Array.from({ length: count }, (_, i) => t0 + i / fps);
      setProgress({ done: 0, total: count });
      const perFrame: { t: number; boxes: number[][]; cols: number[][] }[] = [];
      let persons = 0;
      let width = 0;
      let height = 0;
      let done = 0;
      for await (const item of extractFrameStream(videoFile, times, { signal: abort.signal })) {
        width = item.width;
        height = item.height;
        const boxes = await detectPersonsInFrame(
          session, item.frame, item.width, item.height, frameTiles(item.width, item.height),
        );
        persons += boxes.length;
        const r2 = (v: number) => Math.round(v * 100) / 100;
        perFrame.push({
          t: r2(item.time),
          boxes: boxes.map((b) => [r2(b.x0), r2(b.y0), r2(b.x1), r2(b.y1), Math.round(b.score * 1000) / 1000]),
          cols: boxes.map((b) =>
            medianJerseyColour(item.frame, item.width, item.height, b).map(r2),
          ),
        });
        done++;
        setProgress({ done, total: count });
        await new Promise((r) => setTimeout(r, 0)); // paint + Cancel
      }
      const seconds = (performance.now() - started) / 1000;
      let stored = true;
      try {
        await idbPut(PLAYERS_KEY, {
          videoName: videoFile.name, start: t0, end: t1, fps, width, height, frames: perFrame,
        });
      } catch {
        stored = false; // IndexedDB quota: summary only, declared below
      }
      setSummary({
        threads: threadState.threads,
        isolated: threadState.isolated,
        frames: count, persons, seconds, width, height, start: t0, end: t1, stored,
      });
      appendLog(
        `[web] persons: ${persons} in ${count} frames (${(persons / count).toFixed(2)}/frame) ` +
          `at 6 fps, ${seconds.toFixed(1)} s (${(count / seconds).toFixed(2)} frames/s effective), ` +
          `${threadState.threads} WASM thread(s), cross-origin isolated: ${threadState.isolated}`,
      );
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') {
        appendLog('[web] player detection cancelled.');
        setError(plainError('Cancelled.'));
      } else {
        setError(plainError(String(e instanceof Error ? e.message : e)));
        appendLog(`[web] player detection failed: ${String(e)}`);
      }
    } finally {
      setBusy('');
      setProgress(null);
      abortRef.current = null;
    }
  };

  if (!videoFile) return null; // WebBall already explains picking a video
  return (
    <div>
      <p className="muted">
        Player detection in the browser (W3) on <code>{videoFile.name}</code>: YOLOX-s
        person model at 6 fps, same tiles/decode/NMS and jersey colours as the desktop
        pipeline. WASM threads run when this page is cross-origin isolated (a service
        worker adds the headers GitHub Pages cannot; first visit reloads once),
        otherwise it falls back to one thread — either way expect well under real time.
      </p>
      {modelReady === false && (
        <div>
          <p className="muted">
            The model is not in this browser yet. It is the official Megvii YOLOX-s
            file, {(MODEL_BYTES / 1e6).toFixed(1)} MB, licence {MODEL_LICENCE}, from{' '}
            <code>{MODEL_URL}</code>. Nothing downloads until you click; the file is
            verified against SHA-256 <code>{MODEL_SHA256.slice(0, 12)}…</code> and
            cached in this browser for every match. GitHub usually blocks direct
            browser downloads of release files, so the guided route may be needed:
            download the file from the link, then pick it here.
          </p>
          <div className="bar">
            <button disabled={!!busy} onClick={tryDownload}>
              {busy === 'download' ? 'Downloading…' : 'Download model (one click)'}
            </button>
            <a href={MODEL_URL} target="_blank" rel="noreferrer">
              Official download link
            </a>
            <label className="muted">
              Pick downloaded yolox_s.onnx{' '}
              <input
                type="file"
                accept=".onnx"
                disabled={!!busy}
                onChange={(e) => e.target.files?.[0] && pickModel(e.target.files[0])}
              />
            </label>
          </div>
        </div>
      )}
      {modelReady && (
        <div className="bar">
          <span className="muted">from</span>
          <input type="text" style={{ flex: '0 1 80px' }} value={start}
            disabled={!!busy} onChange={(e) => setStart(e.target.value)} />
          <span className="muted">to</span>
          <input type="text" style={{ flex: '0 1 80px' }} value={end}
            disabled={!!busy} onChange={(e) => setEnd(e.target.value)} />
          <span className="muted">s</span>
          <button disabled={!!busy} onClick={run}>
            {busy === 'detect' ? 'Detecting…' : 'Detect persons (browser)'}
          </button>
          {busy === 'detect' && (
            <button onClick={() => abortRef.current?.abort()}>Cancel</button>
          )}
          <span className="muted">model cached ✓</span>
        </div>
      )}
      {progress && (
        <p className="muted">
          {busy === 'download' ? 'downloading model' : 'detecting persons'}:{' '}
          {progress.done}/{progress.total}{' '}
          <progress value={progress.done} max={progress.total} />
        </p>
      )}
      {error && <p className="warn">{error}</p>}
      {summary && (
        <p>
          Done: <b>{summary.persons} person detections</b> in {summary.frames} frames (
          {(summary.persons / summary.frames).toFixed(2)}/frame) at 6 fps,{' '}
          {summary.width}x{summary.height}, segment {summary.start}–{summary.end} s, in{' '}
          {summary.seconds.toFixed(1)} s ({(summary.frames / summary.seconds).toFixed(2)}{' '}
          frames/s effective, {summary.threads} WASM thread(s), cross-origin isolated:{' '}
          {summary.isolated ? 'yes' : 'no'}).{' '}
          {summary.stored
            ? 'Boxes and jersey colours saved in this browser for the reconstruction phase.'
            : 'Too large for browser storage: summary only, detections not saved.'}
        </p>
      )}
    </div>
  );
}

interface StoredSegment {
  videoName: string;
  start: number;
  end: number;
  fps: number;
  width: number;
  height: number;
  frames: any[];
}

/**
 * W4 browser reconstruction: stored W2 ball candidates + W3 player
 * detections + calibration (vr3d-calib) + marked rallies (vr3d-rallies)
 * -> data.json, same algorithms as pipeline steps 3+6. Result persists
 * in IndexedDB (vr3d-reconstruction) for the Replay screen and can be
 * downloaded. Coordinates are scaled from stored video pixels to
 * calibration pixels; times are file seconds plus the rally offset.
 */
function WebRecon({
  videoFile,
  appendLog,
}: {
  videoFile: File | null;
  appendLog: (line: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [quality, setQuality] = useState<RallyQuality[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [result, setResult] = useState<unknown>(null);
  const cancelRef = useRef(false);

  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setQuality(null);
    setSkipped([]);
    cancelRef.current = false;
    const started = performance.now();
    try {
      const ball = JSON.parse(
        localStorage.getItem(BALL_STORAGE_KEY) || 'null',
      ) as StoredSegment | null;
      const players = await idbGet<StoredSegment>(PLAYERS_KEY).catch(() => null);
      const cal = JSON.parse(localStorage.getItem('vr3d-calib') || 'null') as Calibration | null;
      const ralliesSaved = JSON.parse(localStorage.getItem('vr3d-rallies') || 'null');
      const rows: RallyRow[] = ralliesSaved?.rows ?? [];
      const offset: number = typeof ralliesSaved?.offset === 'number' ? ralliesSaved.offset : 0;
      if (!ball) throw new Error('No ball candidates saved — run Find ball candidates first.');
      if (!players) throw new Error('No player detections saved — run Detect persons first.');
      if (!cal) throw new Error('No calibration saved — calibrate (or load calib.json) first.');
      if (!rows.some((r) => r.start !== null))
        throw new Error('No marked rallies — mark rallies first.');

      const segStart = Math.max(ball.start, players.start);
      const segEnd = Math.min(ball.end, players.end);
      if (segEnd - segStart < 2)
        throw new Error('Ball and player segments barely overlap; run both on the same segment.');
      appendLog(
        `[web] reconstructing segment ${segStart.toFixed(1)}-${segEnd.toFixed(1)} s (file time), offset ${offset} s`,
      );

      // Ball candidate frames in calibration pixels, segment frame numbers.
      const sx = cal.width / ball.width;
      const sy = cal.height / ball.height;
      const totalFrames = Math.round((segEnd - segStart) * 30);
      const candFrames: CandidateFrame[] = Array.from({ length: totalFrames }, () => ({
        balls: [], blobs: [],
      }));
      for (const fr of ball.frames) {
        const idx = Math.round((fr.t - segStart) * 30);
        if (idx < 0 || idx >= totalFrames) continue;
        candFrames[idx] = {
          balls: fr.balls.map((b: number[]) => [
            b[0] * sx, b[1] * sy, b[2] * sx * sy, b[3] * sx, b[4] * sy,
            b[5], b[6], b[7], b[8],
          ]),
          blobs: fr.blobs.map((b: number[]) => [
            b[0] * sx, b[1] * sy, b[2] * sx, b[3] * sy, b[4] * sx * sy,
          ]),
        };
      }
      setProgress('linking ball flights…');
      await new Promise((r) => setTimeout(r, 0));
      const flights = computeFlights(cal, candFrames, (done, total) => {
        if (cancelRef.current) throw new Error('Cancelled.');
        setProgress(`linking ball flights… ${done}/${total} frames`);
      });
      appendLog(`[web] ${flights.length} ball flights linked`);

      // Player detections per rally window, calibration pixels.
      const psx = cal.width / players.width;
      const psy = cal.height / players.height;
      const byRally = new Map<number, PlayerFrame[]>();
      rows.forEach((row, ri) => {
        if (row.start === null || row.end === null) return;
        const winStartFile = row.start - 3.5 - offset;
        const winEndFile = row.end + 2.5 - offset;
        const frames: PlayerFrame[] = players.frames
          .filter((fr: any) => fr.t >= winStartFile && fr.t <= winEndFile)
          .map((fr: any) => ({
            n: Math.round((fr.t - winStartFile) * 30),
            boxes: fr.boxes.map((b: number[]) => [
              b[0] * psx, b[1] * psy, b[2] * psx, b[3] * psy, b[4],
            ]),
            cols: fr.cols,
          }));
        if (frames.length >= 3) byRally.set(ri, frames);
      });

      setProgress('reconstructing rallies…');
      await new Promise((r) => setTimeout(r, 0));
      const { data, quality: q, skipped: sk } = exportData(
        {
          cal,
          title: videoFile ? videoFile.name.replace(/\.[^.]+$/, '') : 'Browser reconstruction',
          segmentStartMatch: segStart + offset,
          videoName: videoFile?.name,
        },
        flights,
        byRally,
        rows,
        offset,
        (done, total) => {
          if (cancelRef.current) throw new Error('Cancelled.');
          setProgress(`reconstructing rallies… ${done}/${total}`);
        },
      );
      const seconds = (performance.now() - started) / 1000;
      await idbPut('vr3d-reconstruction', {
        data, quality: q, createdAt: new Date().toISOString(),
      }).catch(() => appendLog('[web] reconstruction too large for IndexedDB; download it.'));
      setResult(data);
      setQuality(q);
      setSkipped(sk);
      appendLog(
        `[web] reconstruction done in ${seconds.toFixed(1)} s: ${q.length} rallies, ` +
          q.map((r) => `#${r.index + 1} obs ${r.obs}% est ${r.est}% lost ${r.lost}%`).join('; '),
      );
    } catch (e) {
      const message = String(e instanceof Error ? e.message : e);
      setError(plainError(message));
      appendLog(`[web] reconstruction failed: ${message}`);
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  const download = () => {
    if (!result) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(result)], { type: 'application/json' }),
    );
    a.download = 'data.json';
    a.click();
  };

  if (!videoFile) return null;
  return (
    <div>
      <p className="muted">
        Reconstruction in the browser (W4): joins the saved ball candidates and
        player detections with your calibration and marked rallies into the same
        data.json the desktop pipeline writes — flights, contacts, touch types,
        observed/estimated/lost quality per rally. Team assignment near the net
        uses the red-vs-non-red jersey rule tuned to the demo gym; block
        detection is weak, as on desktop.
      </p>
      <div className="bar">
        <button disabled={busy} onClick={run}>
          {busy ? 'Reconstructing…' : 'Reconstruct (browser)'}
        </button>
        {busy && <button onClick={() => { cancelRef.current = true; }}>Cancel</button>}
        {result !== null && <button onClick={download}>Download data.json</button>}
        {result !== null && (
          <span className="muted">saved — open it from the 3D replay screen</span>
        )}
      </div>
      {progress && <p className="muted">{progress}</p>}
      {error && <p className="warn">{error}</p>}
      {skipped.map((s) => (
        <p key={s} className="warn">{s}</p>
      ))}
      {quality && (
        <table>
          <tbody>
            {quality.map((r) => (
              <tr key={r.index}>
                <td>Rally {r.index + 1}</td>
                <td>ball observed {r.obs}% · estimated {r.est}% · lost {r.lost}%</td>
                <td>players {r.players} ({r.pl}% observed)</td>
                <td>{r.events} events</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
