// Project format and processing-step state machine.
// Pure module: no DOM, no platform knowledge. A match stays a folder like
// partite/demo (config.json, calib.json, rallies.csv, numeri.json, work/,
// out/), so the Python pipeline and the checklist keep working unchanged.

export type StepId =
  | 'calibration'
  | 'background'
  | 'ball'
  | 'flights'
  | 'candidates'
  | 'rallies'
  | 'players'
  | 'export'
  | 'video'
  | 'numbers';

export interface StepDef {
  id: StepId;
  title: string;
  /** Python pipeline script, when the step is computed rather than clicked. */
  script?: string;
  /** Steps that must be redone when this step's output changes. */
  invalidates: StepId[];
  /** Heavy computation: desktop only until the Rust/WASM core exists. */
  desktopOnly: boolean;
}

export const STEPS: StepDef[] = [
  { id: 'calibration', title: 'Calibration', desktopOnly: false,
    invalidates: ['background', 'ball', 'flights', 'candidates', 'players', 'export', 'video', 'numbers'] },
  { id: 'background', title: 'Background', script: '01_sfondo.py', desktopOnly: true,
    invalidates: ['ball', 'flights', 'candidates', 'players', 'export', 'video'] },
  { id: 'ball', title: 'Ball candidates', script: '02_palla.py', desktopOnly: true,
    invalidates: ['flights', 'candidates', 'export', 'video'] },
  { id: 'flights', title: 'Ball flights', script: '03_voli.py', desktopOnly: true,
    invalidates: ['candidates', 'export', 'video'] },
  { id: 'candidates', title: 'Rally candidates', script: '04_candidati.py', desktopOnly: true,
    invalidates: [] },
  { id: 'rallies', title: 'Mark rallies', desktopOnly: false,
    invalidates: ['players', 'export', 'video', 'numbers'] },
  { id: 'players', title: 'Player detection', script: '05_giocatrici.py', desktopOnly: true,
    invalidates: ['export', 'numbers'] },
  { id: 'export', title: 'Export 3D data', script: '06_esporta.py', desktopOnly: true,
    invalidates: ['numbers'] },
  { id: 'video', title: 'Cut rally videos', script: '07_video.py', desktopOnly: true,
    invalidates: [] },
  { id: 'numbers', title: 'Jersey numbers', desktopOnly: false, invalidates: [] },
];

export type StepState = 'todo' | 'running' | 'done' | 'stale' | 'failed';

export interface ProjectState {
  name: string;
  steps: Partial<Record<StepId, { state: StepState; seconds?: number; note?: string }>>;
}

/** Mark a step done and every step it invalidates as stale (if it was done). */
export function completeStep(state: ProjectState, id: StepId, seconds?: number): ProjectState {
  const def = STEPS.find((s) => s.id === id);
  const steps = { ...state.steps, [id]: { state: 'done' as StepState, seconds } };
  for (const other of def?.invalidates ?? []) {
    if (steps[other]?.state === 'done') steps[other] = { ...steps[other], state: 'stale' };
  }
  return { ...state, steps };
}

export interface MatchConfig {
  title: string;
  video: string;
  video_offset: number;
  start: number;
  end: number;
  first_server?: 'R' | 'B';
  out?: string;
  teams?: Record<'R' | 'B', { name: string; color: string; jersey: string; trim: string }>;
  [key: string]: unknown;
}

/** Warnings for a config copied from the demo template (see NEW_MATCH.md). */
export function configWarnings(cfg: MatchConfig): string[] {
  const warnings: string[] = [];
  if (cfg.out && cfg.out.replace(/\/$/, '').endsWith('docs'))
    warnings.push('out points at the published demo folder; steps 6-7 would overwrite it.');
  if (!(cfg.end > cfg.start)) warnings.push('end must be after start.');
  if (!cfg.video) warnings.push('No video file set.');
  return warnings;
}
