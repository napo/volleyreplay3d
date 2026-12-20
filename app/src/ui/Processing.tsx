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

export default function Processing() {
  const desktop = platform.kind === 'desktop';
  const [matchDir, setMatchDir] = useState(() => localStorage.getItem(DIR_KEY) ?? '');
  const [project, setProject] = useState<ProjectState | null>(null);
  const [info, setInfo] = useState<ProjectInfo | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [status, setStatus] = useState(
    desktop
      ? 'Enter the match folder path (for example partite/demo) and open the project.'
      : 'Processing is desktop-only.',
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
      {!desktop && (
        <p className="warn">
          Heavy processing runs on the desktop app, where the Python pipeline can
          read and write the match folder. On the web, calibration, rally marking,
          jersey numbers and the 3D replay work locally; the steps below are listed
          for reference.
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
