// Guided "New match" start (WEB.md W1).
// Pure helpers: no DOM. The browser keeps only project metadata in
// localStorage — never the video bytes — so reopening the app can show the
// saved project and ask the user to pick the same video file again.

import type { MatchConfig } from './project';

/** Metadata about the picked video; this (not the file) is what persists. */
export interface NewMatchProject {
  /** Display title, defaults to the video filename without extension. */
  title: string;
  videoName: string;
  videoSize: number;
  videoType: string;
  /** Seconds, from loadedmetadata; null when the browser cannot tell. */
  duration: number | null;
  width: number | null;
  height: number | null;
  /** ISO timestamp of when the project was created/last updated. */
  savedAt: string;
}

export const NEW_MATCH_STORAGE_KEY = 'vr3d-new-match';

/** "set1.mp4" -> "set1"; "my.match.v2.webm" -> "my.match.v2". */
export function titleFromFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  return stem.trim() || 'New match';
}

export function formatBytes(bytes: number): string {
  if (!isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['kB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i++) {
    value /= 1024;
    unit = units[i];
  }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${unit}`;
}

/** 754.26 -> "12:34"; 3725 -> "1:02:05". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !isFinite(seconds) || seconds < 0) return 'unknown';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/**
 * Starter config.json for a freshly picked video.
 * Field names follow pipeline/cfg.py (video, video_offset, start, end,
 * work, out, calib, rallies, teams) and the partite/demo template, with
 * safe defaults: the whole file is the part to analyse (offset 0,
 * start 0, end = duration) and out is a local "out" folder, never the
 * published demo folder. Returns null when the duration is unknown,
 * because cfg.py requires a numeric end after start.
 */
export function starterConfig(project: NewMatchProject): MatchConfig | null {
  if (project.duration === null || !isFinite(project.duration) || project.duration <= 0)
    return null;
  return {
    title: project.title.trim() || titleFromFilename(project.videoName),
    video: project.videoName,
    video_offset: 0,
    start: 0,
    end: Math.round(project.duration * 10) / 10,
    work: 'work',
    out: 'out',
    calib: 'calib.json',
    rallies: 'rallies.csv',
    source_note: 'One fixed camera.',
    teams: {
      R: { name: 'Red', color: '#e2536a', jersey: '#8c1f2e', trim: '#18181c' },
      B: { name: 'Blue', color: '#5b9bff', jersey: '#1d2f6b', trim: '#cfe0ff' },
    },
  };
}

/** Parse persisted metadata defensively; anything odd means "no project". */
export function parseSavedProject(raw: string | null): NewMatchProject | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<NewMatchProject>;
    if (typeof j.videoName !== 'string' || !j.videoName) return null;
    const num = (v: unknown): number | null =>
      typeof v === 'number' && isFinite(v) ? v : null;
    return {
      title: typeof j.title === 'string' && j.title ? j.title : titleFromFilename(j.videoName),
      videoName: j.videoName,
      videoSize: num(j.videoSize) ?? 0,
      videoType: typeof j.videoType === 'string' ? j.videoType : '',
      duration: num(j.duration),
      width: num(j.width),
      height: num(j.height),
      savedAt: typeof j.savedAt === 'string' ? j.savedAt : '',
    };
  } catch {
    return null;
  }
}
