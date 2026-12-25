import { describe, expect, it } from 'vitest';
import {
  MIN_MS_PER_PAGE,
  POINTS,
  applyEvent,
  currentStreak,
  emptyNight,
  isProperRead,
} from '../../src/domain/points';
import type { NightStats } from '../../src/domain/types';

const night = (key: string, ideasRead: number): NightStats => ({
  ...emptyNight(key, null),
  ideasRead,
});

describe('point values', () => {
  it('match the spec', () => {
    expect(POINTS).toEqual({ read: 10, quizRight: 25, quizWrong: 5, deeper: 5 });
    expect(MIN_MS_PER_PAGE).toBe(1500);
  });
});

describe('isProperRead', () => {
  it('needs every page seen for long enough', () => {
    expect(isProperRead([2000, 1800, 1600], 3)).toBe(true);
    expect(isProperRead([200, 200, 200], 3)).toBe(false); // swiped straight past
    expect(isProperRead([3000, 3000], 3)).toBe(false); // didn't see every page
    expect(isProperRead([4000, 4000, 0], 3)).toBe(false); // one page never shown
    expect(isProperRead([1500, 1500, 1500], 3)).toBe(true);
  });
});

describe('emptyNight', () => {
  it('starts at zero', () => {
    expect(emptyNight('2026-12-24', null)).toEqual({
      night: '2026-12-24',
      points: 0,
      ideasRead: 0,
      quizRight: 0,
      quizWrong: 0,
      deeperOpened: 0,
      firstQuizResult: null,
      bestRunRight: 0,
      currentRunRight: 0,
      readHours: [],
      trackSubject: null,
    });
  });
});

describe('applyEvent', () => {
  it('scores reads and quizzes', () => {
    let n = emptyNight('2026-12-24', 'psychology');
    n = applyEvent(n, { type: 'read' }, 23);
    n = applyEvent(n, { type: 'quiz', correct: true }, 23);
    n = applyEvent(n, { type: 'quiz', correct: false }, 2);
    expect(n).toMatchObject({
      points: 40,
      ideasRead: 1,
      quizRight: 1,
      quizWrong: 1,
      firstQuizResult: 'right',
      bestRunRight: 1,
      currentRunRight: 0,
    });
    expect(n.readHours).toEqual([23]);
  });

  it('scores going deeper', () => {
    const n = applyEvent(emptyNight('2026-12-24', null), { type: 'deeper' }, 22);
    expect(n).toMatchObject({ points: 5, deeperOpened: 1 });
  });

  it('keeps the best run and the first quiz result', () => {
    let n = emptyNight('2026-12-24', null);
    for (const correct of [false, true, true, false, true]) {
      n = applyEvent(n, { type: 'quiz', correct }, 22);
    }
    expect(n).toMatchObject({ firstQuizResult: 'wrong', bestRunRight: 2, currentRunRight: 1 });
  });

  it('does not change the night it is given', () => {
    const before = emptyNight('2026-12-24', null);
    applyEvent(before, { type: 'read' }, 22);
    applyEvent(before, { type: 'quiz', correct: true }, 22);
    expect(before).toEqual(emptyNight('2026-12-24', null));
  });
});

describe('currentStreak', () => {
  it('counts yesterday\'s run when today is not read yet', () => {
    expect(currentStreak([night('2026-12-22', 1), night('2026-12-23', 1)], '2026-12-24')).toBe(2);
    expect(currentStreak([night('2026-12-21', 1), night('2026-12-23', 1)], '2026-12-24')).toBe(1);
    expect(currentStreak([night('2026-12-20', 1)], '2026-12-24')).toBe(0);
  });

  it('includes today once read, and ignores nights with no ideas', () => {
    expect(currentStreak([night('2026-12-23', 1), night('2026-12-24', 2)], '2026-12-24')).toBe(2);
    expect(currentStreak([night('2026-12-23', 0)], '2026-12-24')).toBe(0);
    expect(currentStreak([], '2026-12-24')).toBe(0);
  });

  it('counts a night with only quiz answers, right or wrong', () => {
    const quizNight = (key: string, quizRight: number, quizWrong: number): NightStats => ({
      ...night(key, 0),
      quizRight,
      quizWrong,
    });
    expect(
      currentStreak([night('2026-12-22', 1), quizNight('2026-12-23', 1, 0), quizNight('2026-12-24', 0, 1)], '2026-12-24'),
    ).toBe(3);
    expect(currentStreak([night('2026-12-22', 1), quizNight('2026-12-23', 0, 0)], '2026-12-24')).toBe(0);
  });
});
