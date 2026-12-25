import { describe, expect, it } from 'vitest';
import { BADGES, evaluateBadges, type BadgeInput } from '../../src/domain/badges';
import { addNights } from '../../src/domain/night';
import { emptyNight } from '../../src/domain/points';
import { SUBJECT_IDS } from '../../src/domain/subjects';
import type { NightStats, Progress, SubjectId, TrackEntry } from '../../src/domain/types';

const TODAY = '2026-12-24';
const base: BadgeInput = { nights: [], progress: [], tracks: [], today: TODAY, quizRunAllTime: 0 };

const night = (key: string, extra: Partial<NightStats> = {}): NightStats => ({
  ...emptyNight(key, null),
  ...extra,
});

/** `count` nights in a row from `start`. */
const run = (start: string, count: number, extra: Partial<NightStats> = {}): NightStats[] =>
  Array.from({ length: count }, (_, i) => night(addNights(start, i), { ideasRead: 1, ...extra }));

const streak = (count: number) => run(addNights(TODAY, 1 - count), count);

const deeper = (count: number): Progress[] =>
  Array.from({ length: count }, (_, i) => ({
    storyId: `s${i}`,
    subject: 'maths',
    readNight: TODAY,
    box: 0,
    dueNight: null,
    saved: false,
    deeperOpened: true,
    lastSeenAt: 0,
    lastQuizNight: null,
  }));

const week: TrackEntry = { subject: 'maths', startNight: '2026-12-01' };
const cleanWeek = run(week.startNight, 7, { quizRight: 1 });

/** One week per subject, a month apart, each read on `count` of its nights. */
const seasons = (subjects: SubjectId[], count: number) => {
  const tracks = subjects.map((subject, i) => ({ subject, startNight: addNights('2026-01-01', i * 14) }));
  const nights = tracks.flatMap((t) => run(t.startNight, count, { trackSubject: t.subject }));
  return { tracks, nights };
};

const earned = (input: Partial<BadgeInput>) => evaluateBadges({ ...base, ...input }, []);

describe('BADGES', () => {
  it('lists every badge with copy', () => {
    expect(BADGES.map((b) => b.id)).toEqual([
      'streak-7',
      'streak-30',
      'streak-100',
      'elephant',
      'deep-diver',
      'night-owl',
      'pole-position',
      'fastest-lap',
      'grand-slam',
      'polymath',
    ]);
  });
});

describe('evaluateBadges', () => {
  it('gives nothing for a fresh start', () => {
    expect(earned({})).toEqual([]);
  });

  it('gives streak badges at 7, 30 and 100 nights', () => {
    expect(earned({ nights: streak(6) })).not.toContain('streak-7');
    expect(earned({ nights: streak(7) })).toContain('streak-7');
    expect(earned({ nights: streak(7) })).not.toContain('streak-30');
    expect(earned({ nights: streak(30) })).toContain('streak-30');
    expect(earned({ nights: streak(100) })).toContain('streak-100');
  });

  it('does not return a badge twice', () => {
    const nights = streak(7);
    expect(evaluateBadges({ ...base, nights }, ['streak-7'])).not.toContain('streak-7');
  });

  it('gives elephant for 25 quizzes right in a row', () => {
    expect(earned({ quizRunAllTime: 24 })).not.toContain('elephant');
    expect(earned({ quizRunAllTime: 25 })).toContain('elephant');
  });

  it('gives deep-diver for 10 stories opened deeper', () => {
    expect(earned({ progress: deeper(9) })).not.toContain('deep-diver');
    expect(earned({ progress: deeper(10) })).toContain('deep-diver');
  });

  it('gives night-owl for reading at 2am or 3am', () => {
    expect(earned({ nights: [night(TODAY, { readHours: [23, 1, 4] })] })).not.toContain('night-owl');
    expect(earned({ nights: [night(TODAY, { readHours: [2] })] })).toContain('night-owl');
    expect(earned({ nights: [night(TODAY, { readHours: [3] })] })).toContain('night-owl');
  });

  it('gives pole-position for a right first quiz', () => {
    expect(earned({ nights: [night(TODAY, { firstQuizResult: 'wrong' })] })).not.toContain('pole-position');
    expect(earned({ nights: [night(TODAY, { firstQuizResult: 'right' })] })).toContain('pole-position');
  });

  it('gives fastest-lap for 5 right in a row in one night', () => {
    expect(earned({ nights: [night(TODAY, { bestRunRight: 4 })] })).not.toContain('fastest-lap');
    expect(earned({ nights: [night(TODAY, { bestRunRight: 5 })] })).toContain('fastest-lap');
  });

  it('gives grand-slam for a perfect track week', () => {
    expect(earned({ tracks: [week], nights: cleanWeek })).toContain('grand-slam');
  });

  it('withholds grand-slam for a missed night, a wrong answer or a night without a quiz', () => {
    const spoiled: Partial<NightStats>[] = [{ ideasRead: 0 }, { quizWrong: 1 }, { quizRight: 0 }];
    for (const flaw of spoiled) {
      const nights = cleanWeek.map((n, i) => (i === 6 ? { ...n, ...flaw } : n));
      expect(earned({ tracks: [week], nights })).not.toContain('grand-slam');
    }
    // seven perfect nights that straddle the track week don't count
    const late = run(addNights(week.startNight, 1), 7, { quizRight: 1 });
    expect(earned({ tracks: [week], nights: late })).not.toContain('grand-slam');
  });

  it('gives polymath for a completed week in every subject', () => {
    expect(earned(seasons(SUBJECT_IDS, 5))).toContain('polymath');
  });

  it('withholds polymath for short weeks, a missing subject or a mismatched track', () => {
    expect(earned(seasons(SUBJECT_IDS, 4))).not.toContain('polymath');
    expect(earned(seasons(SUBJECT_IDS.slice(1), 7))).not.toContain('polymath');
    const { tracks, nights } = seasons(SUBJECT_IDS, 5);
    const other = nights.map((n) => (n.trackSubject === 'maths' ? { ...n, trackSubject: null } : n));
    expect(earned({ tracks, nights: other })).not.toContain('polymath');
  });
});
