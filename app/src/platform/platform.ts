// Platform adapter: the only module that knows whether the app runs on the
// web or inside the Tauri desktop shell. Screens talk to this interface.

export interface ProjectInfo {
  dir: string;
  has_config: boolean;
  has_calib: boolean;
  has_rallies: boolean;
  has_numbers: boolean;
  /** Raw config.json contents, when present. */
  config: string | null;
  /** Raw app.json contents (saved step state), when present. */
  app_state: string | null;
}

export interface ModelStatus {
  present: boolean;
  path: string;
  url: string;
  bytes: number;
  sha256: string;
  licence: string;
}

export interface PersonBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  score: number;
}

export interface Platform {
  kind: 'web' | 'desktop';
  /** Inspect a match folder on disk (desktop only). */
  projectInfo(matchDir: string): Promise<ProjectInfo>;
  /** Persist the step state as app.json in the match folder (desktop only). */
  writeAppState(matchDir: string, contents: string): Promise<void>;
  /**
   * Run one Python pipeline step in a match folder (desktop only).
   * Output lines stream to onLog as they arrive; the resolved log holds the
   * full output either way.
   */
  runPipelineStep(
    matchDir: string,
    script: string,
    onLog?: (line: string) => void,
  ): Promise<{ ok: boolean; log: string }>;
  /** Cancel the running pipeline step; false when nothing was running. */
  cancelStep(): Promise<boolean>;
  /** YOLOX model presence in the match folder (desktop only). */
  modelStatus(matchDir: string): Promise<ModelStatus>;
  /** Download the model after the coach's click; SHA-256 verified. */
  downloadModel(matchDir: string): Promise<ModelStatus>;
  /** Parity probe: Rust YOLOX detection at one match instant. */
  detectPersons(matchDir: string, matchTime: number): Promise<PersonBox[]>;
  /** Probe a video file with ffmpeg (desktop only). */
  probeVideo(path: string): Promise<string>;
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

const WEB_MSG =
  'Processing runs on the desktop app; the web covers the click steps and the replay.';

export const platform: Platform = {
  kind: isTauri() ? 'desktop' : 'web',

  async projectInfo(matchDir) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ProjectInfo>('project_info', { matchDir });
  },

  async writeAppState(matchDir, contents) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('write_app_state', { matchDir, contents });
  },

  async runPipelineStep(matchDir, script, onLog) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    let unlisten: (() => void) | undefined;
    if (onLog) {
      const { listen } = await import('@tauri-apps/api/event');
      unlisten = await listen<string>('pipeline-log', (event) => onLog(event.payload));
    }
    try {
      return await invoke<{ ok: boolean; log: string }>('run_pipeline_step', {
        matchDir,
        script,
      });
    } finally {
      unlisten?.();
    }
  },

  async cancelStep() {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<boolean>('cancel_pipeline_step');
  },

  async probeVideo(path) {
    if (!isTauri()) throw new Error('Video probing runs on the desktop app.');
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke('probe_video', { path });
  },

  async detectPersons(matchDir, matchTime) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<PersonBox[]>('detect_persons_at', { matchDir, matchTime });
  },

  async modelStatus(matchDir) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ModelStatus>('model_status', { matchDir });
  },

  async downloadModel(matchDir) {
    if (!isTauri()) throw new Error(WEB_MSG);
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke<ModelStatus>('download_model', { matchDir });
  },
};
