import { describe, expect, it } from 'vitest';
import {
  clipFilename, eventLabel, isSourceVideoData, qualityBadges, syncError, syncTarget,
} from './replay';

describe('replay helpers (W5)', () => {
  it('quality badges keep observed/estimated/lost distinct and clamp', () => {
    const badges = qualityBadges({ obs: 65.4, est: 17, lost: 18, pl: 64 });
    expect(badges.map((b) => [b.key, b.percent])).toEqual([
      ['obs', 65], ['est', 17], ['lost', 18], ['pl', 64],
    ]);
    expect(qualityBadges(null)).toEqual([]);
    expect(qualityBadges({ obs: 140, est: -3, lost: 0, pl: 50 })[0].percent).toBe(100);
  });

  it('event labels translate pipeline Italian, unknown passes through', () => {
    expect(eventLabel('battuta')).toBe('Serve');
    expect(eventLabel('tocco (stimato)')).toBe('Touch (estimated)');
    expect(eventLabel('palla persa di vista')).toBe('Ball lost from view');
    expect(eventLabel('qualcosa')).toBe('qualcosa');
  });

  it('sync target is vt + rally time, never negative', () => {
    expect(syncTarget(33.8, 2.5)).toBeCloseTo(36.3);
    expect(syncTarget(0, 0)).toBe(0);
    expect(syncError(36.34, 33.8, 2.5)).toBeCloseTo(0.04);
  });

  it('source-video data is recognised by meta.sourceVideo', () => {
    expect(isSourceVideoData({ meta: { sourceVideo: 'set1.mp4' } })).toBe(true);
    expect(isSourceVideoData({ meta: { videos: ['rallies1.mp4'] } })).toBe(false);
    expect(isSourceVideoData(null)).toBe(false);
  });

  it('clip filename is filesystem-safe', () => {
    expect(clipFilename('My match!.mp4', 3, 'webm')).toBe('My-match-rally-4.webm');
    expect(clipFilename('', 0, '.mp4')).toBe('volleyreplay3d-rally-1.mp4');
  });
});
