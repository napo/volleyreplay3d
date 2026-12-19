// Jersey-number identities: human confirmation with appearance suggestions.
// Automatic number recognition is not reliable at this resolution, so a
// number exists only once a human confirms it. Pure module.

export interface Identity {
  id: number;
  team: 'R' | 'B';
  number: number | null;
  name: string;
  /** Appearance exemplars: hair/torso/legs mean colours, 9 values in 0..1. */
  feats: number[][];
}

export interface NumbersFile {
  identities: Identity[];
  /** rally index -> label (R1..B6) -> identity id */
  assignments: Record<string, Record<string, number>>;
}

export function featureDistance(a: number[], b: number[]): number {
  return Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0));
}

/**
 * Suggest at most one identity per label in a rally: the closest appearance
 * match, only when convincing (distance < 0.22), and never the same identity
 * for two labels — the closest label wins.
 */
export function suggestIdentities(
  identities: Identity[],
  labels: { label: string; team: 'R' | 'B'; feat: number[]; assigned?: number }[],
): Record<string, { identity: Identity; distance: number }> {
  const best: Record<string, { identity: Identity; distance: number }> = {};
  for (const { label, team, feat, assigned } of labels) {
    if (assigned !== undefined) continue;
    let winner: { identity: Identity; distance: number } | null = null;
    for (const identity of identities) {
      if (identity.team !== team || identity.feats.length === 0) continue;
      const d = Math.min(...identity.feats.map((f) => featureDistance(f, feat)));
      if (!winner || d < winner.distance) winner = { identity, distance: d };
    }
    if (winner && winner.distance < 0.22) best[label] = winner;
  }
  const byIdentity = new Map<number, string>();
  for (const [label, s] of Object.entries(best)) {
    const current = byIdentity.get(s.identity.id);
    if (!current || s.distance < best[current].distance) byIdentity.set(s.identity.id, label);
  }
  for (const [label, s] of Object.entries(best)) {
    if (byIdentity.get(s.identity.id) !== label) delete best[label];
  }
  return best;
}
