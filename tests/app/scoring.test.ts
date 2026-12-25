import { describe, expect, it } from 'vitest';
import { blankProgress, recordRead, tonightStats } from '../../src/app/scoring';
import { loadLibrary } from '../../src/content/library';
import { emptyNight } from '../../src/domain/points';

const s = loadLibrary().trails.psychology![0];
const NIGHT = '2026-12-25';
const proper = [2000, 2000, 2000, 2000];
const skim = [100, 100, 100, 100];

describe('recordRead', () => {
  it('schedules the first quiz on a proper read', () => {
    const out = recordRead(undefined, s, proper, NIGHT, 5);
    expect(out.scores).toBe(true);
    expect(out.progress).toMatchObject({ storyId: s.id, readNight: NIGHT, dueNight: '2026-12-26', lastSeenAt: 5 });
  });

  it('marks a skim as seen without scheduling a quiz', () => {
    const out = recordRead(undefined, s, skim, NIGHT, 5);
    expect(out.scores).toBe(false);
    expect(out.progress).toMatchObject({ readNight: NIGHT, dueNight: null, box: 0, lastSeenAt: 5 });
  });

  it('needs every page, so a 3-page timing of a 4-page story is not proper', () => {
    expect(recordRead(undefined, s, [2000, 2000, 2000], NIGHT, 5).scores).toBe(false);
  });

  it('a proper read after a skim scores and schedules the first quiz', () => {
    const skimmed = recordRead(undefined, s, skim, '2026-12-20', 1).progress;
    const out = recordRead({ ...skimmed, saved: true }, s, proper, NIGHT, 5);
    expect(out.scores).toBe(true);
    expect(out.progress).toMatchObject({ readNight: NIGHT, dueNight: '2026-12-26', box: 0, saved: true, lastSeenAt: 5 });
    // Skimmed again afterwards: seen, nothing more.
    expect(recordRead(out.progress, s, skim, NIGHT, 6)).toEqual({ scores: false, progress: { ...out.progress, lastSeenAt: 6 } });
  });

  it('leaves the schedule alone on a re-read', () => {
    const p = { ...blankProgress(s, 1), readNight: '2026-12-20', box: 2, dueNight: '2026-12-30' };
    const again = recordRead(p, s, proper, NIGHT, 5);
    expect(again.scores).toBe(false);
    expect(again.progress).toEqual({ ...p, lastSeenAt: 5 });
    expect(recordRead(p, s, skim, NIGHT, 5).progress).toMatchObject({ readNight: '2026-12-20', lastSeenAt: 5 });
  });
});

describe('tonightStats', () => {
  it("starts tonight's stats with the track subject, and keeps it current", () => {
    expect(tonightStats(undefined, NIGHT, 'psychology')).toEqual(emptyNight(NIGHT, 'psychology'));
    const existing = { ...emptyNight(NIGHT, 'psychology'), points: 10 };
    expect(tonightStats(existing, NIGHT, 'history')).toMatchObject({ points: 10, trackSubject: 'history' });
  });
});
