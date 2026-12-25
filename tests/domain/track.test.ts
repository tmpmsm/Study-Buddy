import { describe, expect, it } from 'vitest';
import { SUBJECT_IDS } from '../../src/domain/subjects';
import { TRACK_NIGHTS, isTrackOver, startTrack, suggestNextTrack, trackNight } from '../../src/domain/track';
import type { Progress, Story, StorySubject, SubjectId, TrackState } from '../../src/domain/types';

function story(id: string, subject: StorySubject, crossover?: boolean): Story {
  return {
    id,
    subject,
    topic: id,
    hook: 'h',
    explain: ['e'],
    takeaway: 't',
    quiz: { question: 'q', answer: 'a', wrong: ['b', 'c'] },
    source: { kind: 'library', label: 'l' },
    origin: 'library',
    crossover,
    createdAt: 0,
  };
}

const storiesById = new Map<string, Story>(
  [
    ...SUBJECT_IDS.map((s) => story(s, s)),
    story('news', 'news'),
    story('science-cross', 'science', true),
  ].map((s) => [s.id, s]),
);

function read(id: string, extra: Partial<Progress> = {}): Progress {
  return {
    storyId: id,
    subject: storiesById.get(id)?.subject ?? 'maths',
    readNight: '2026-12-05',
    box: 0,
    dueNight: null,
    saved: false,
    deeperOpened: false,
    lastSeenAt: 0,
    lastQuizNight: null,
    ...extra,
  };
}
const saved = (id: string) => read(id, { saved: true });

const t = startTrack(null, 'psychology', '2026-12-01');

function suggest(
  progress: Progress[],
  extra: { track?: TrackState | null; disabled?: SubjectId[] } = {},
): SubjectId {
  return suggestNextTrack({ progress, storiesById, track: t, disabled: [], today: '2026-12-08', ...extra });
}

const tracked = (...subjects: SubjectId[]): TrackState =>
  subjects.slice(1).reduce((s, id) => startTrack(s, id, '2026-12-01'), startTrack(null, subjects[0], '2026-12-01'));

describe('weekly tracks', () => {
  it('counts nights from 1 and ends after a week', () => {
    expect(TRACK_NIGHTS).toBe(7);
    expect(trackNight(t.current, '2026-12-01')).toBe(1);
    expect(trackNight(t.current, '2026-12-03')).toBe(3);
    expect(isTrackOver(t.current, '2026-12-07')).toBe(false);
    expect(isTrackOver(t.current, '2026-12-08')).toBe(true);
  });

  it('keeps the old track in history', () => {
    expect(t.history).toEqual([]);
    const next = startTrack(t, 'politics', '2026-12-08');
    expect(next.current).toEqual({ subject: 'politics', startNight: '2026-12-08' });
    expect(next.history).toEqual([t.current]);
  });
});

describe('suggestNextTrack', () => {
  it('picks the highest scoring subject that is not disabled', () => {
    const progress = [saved('economics'), read('science')];
    expect(suggest(progress)).toBe('economics');
    expect(suggest(progress, { disabled: ['economics'] })).toBe('science');
  });

  it('with no data takes the least recently tracked, then list order', () => {
    expect(suggestNextTrack({ progress: [], storiesById, track: null, disabled: [], today: 'x' })).toBe('psychology');
    expect(suggest([])).toBe('philosophy');
  });

  it('weights saves 3, deeper 2, crossover 2 on top of 1 per read', () => {
    // philosophy 1+3 = 4 beats history 1+2 = 3, which ties science-cross 1+2 = 3
    const deeper = read('history', { deeperOpened: true });
    expect(suggest([deeper, saved('philosophy')])).toBe('philosophy');
    expect(suggest([read('science-cross'), deeper])).toBe('history');
    expect(suggest([read('science-cross'), read('history'), read('history')])).toBe('science');
  });

  it('only counts the last 28 nights, and skips news and unknown stories', () => {
    expect(suggest([read('maths', { readNight: '2026-11-11' })])).toBe('maths');
    expect(suggest([read('maths', { readNight: '2026-11-10' })])).toBe('philosophy');
    expect(suggest([read('maths', { readNight: '2026-12-09' })])).toBe('philosophy');
    expect(suggest([read('maths', { readNight: null, saved: true })])).toBe('philosophy');
    expect(suggest([saved('news'), saved('gone')])).toBe('philosophy');
  });

  it('excludes the current subject and the last 2 tracks', () => {
    const track = tracked('economics', 'history', 'science', 'psychology');
    const progress = [saved('psychology'), saved('science'), saved('history'), read('economics')];
    expect(suggest(progress, { track })).toBe('economics');
  });

  it('breaks ties by least recently tracked', () => {
    const track = tracked(...SUBJECT_IDS);
    expect(suggest([], { track })).toBe('psychology');
    expect(suggest([], { track: startTrack(track, 'psychology', '2026-12-01') })).toBe('philosophy');
  });

  it('returns psychology when every subject is disabled', () => {
    expect(suggest([saved('science')], { disabled: [...SUBJECT_IDS] })).toBe('psychology');
  });

  it('drops the last-2 rule, then falls back to the first enabled subject', () => {
    const allBut = (...keep: SubjectId[]) => SUBJECT_IDS.filter((s) => !keep.includes(s));
    const track = tracked('history', 'science', 'psychology');
    expect(suggest([], { track, disabled: allBut('history', 'psychology') })).toBe('history');
    expect(suggest([], { track, disabled: allBut('psychology') })).toBe('psychology');
  });
});
