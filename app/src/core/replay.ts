// Pure helpers for the 3D replay screen (W5): synced source video,
// quality badges and event labels. No DOM here; the screen and the
// viewer own playback. Observed/estimated/lost stay distinct, as
// everywhere in the project — nothing is relabelled as observed.

export interface RallyQualityLike {
  obs: number;
  est: number;
  lost: number;
  pl: number;
}

export interface QualityBadge {
  key: 'obs' | 'est' | 'lost' | 'pl';
  label: string;
  percent: number;
}

/** Badges for one rally, in the order the published viewer shows them. */
export function qualityBadges(q: RallyQualityLike | undefined | null): QualityBadge[] {
  if (!q) return [];
  const pct = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
  return [
    { key: 'obs', label: 'Ball observed', percent: pct(q.obs) },
    { key: 'est', label: 'Ball estimated', percent: pct(q.est) },
    { key: 'lost', label: 'Ball lost', percent: pct(q.lost) },
    { key: 'pl', label: 'Players detected', percent: pct(q.pl) },
  ];
}

// Event types are stored with the pipeline's Italian labels (data.json
// compatibility); the app UI is English, so display translates them.
// Unknown labels pass through unchanged rather than being invented.
const EVENT_LABELS: Record<string, string> = {
  battuta: 'Serve',
  'battuta (stimata)': 'Serve (estimated)',
  ricezione: 'Reception',
  'ricezione (stimata)': 'Reception (estimated)',
  alzata: 'Set',
  attacco: 'Attack',
  'attacco di seconda': 'Second-ball attack',
  muro: 'Block',
  difesa: 'Dig',
  'pallonetto/free ball': 'Tip / free ball',
  tocco: 'Touch',
  'tocco (stimato)': 'Touch (estimated)',
  'a terra': 'Ball down',
  'palla persa di vista': 'Ball lost from view',
};

export function eventLabel(type: string): string {
  return EVENT_LABELS[type] ?? type;
}

/**
 * Where the footage element must be for rally time t: the rally window
 * starts at vt in its video file (source file for browser
 * reconstructions, joined rally file for the published demo).
 */
export function syncTarget(vt: number, t: number): number {
  return Math.max(0, vt + t);
}

/** Signed sync error in seconds: footage clock minus expected. */
export function syncError(videoTime: number, vt: number, t: number): number {
  return videoTime - syncTarget(vt, t);
}

/**
 * True when this data.json came from the browser reconstruction, whose
 * vt points into the friend's own source video (vf is always 0 and
 * meta.sourceVideo names the file), not into joined rally clips.
 */
export function isSourceVideoData(data: any): boolean {
  return typeof data?.meta?.sourceVideo === 'string' && data.meta.sourceVideo.length > 0;
}

/** Download filename for one exported rally clip. */
export function clipFilename(title: string, rallyIndex: number, ext: string): string {
  const stem = (title || 'volleyreplay3d')
    .replace(/\.[^.]+$/, '')
    .replace(/[^\w-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'volleyreplay3d';
  return `${stem}-rally-${rallyIndex + 1}.${ext.replace(/^\./, '')}`;
}
