import { describe, expect, it } from 'vitest';
import {
  INTERVALS,
  MASTERED_BOX,
  buildQuizOptions,
  dueQuizzes,
  isDue,
  scheduleAfterQuiz,
  scheduleAfterRead,
} from '../../src/domain/srs';
import type { Progress, Story } from '../../src/domain/types';

const story: Story = {
  id: 's1',
  subject: 'history',
  topic: 't',
  hook: 'h',
  explain: ['e'],
  takeaway: 'k',
  quiz: { question: 'q', answer: 'A', wrong: ['B', 'C'] },
  source: { kind: 'library', label: 'l' },
  origin: 'library',
  createdAt: 0,
};

const read = () => scheduleAfterRead(undefined, story, '2026-12-01', 0);

describe('constants', () => {
  it('has the agreed intervals and mastery box', () => {
    expect(INTERVALS).toEqual([1, 3, 7, 16, 35]);
    expect(MASTERED_BOX).toBe(3);
  });
});

describe('scheduleAfterRead', () => {
  it('schedules a first read for the next night', () => {
    expect(read()).toEqual({
      storyId: 's1',
      subject: 'history',
      readNight: '2026-12-01',
      box: 0,
      dueNight: '2026-12-02',
      saved: false,
      deeperOpened: false,
      lastSeenAt: 0,
      lastQuizNight: null,
    });
  });

  it('only updates lastSeenAt on a re-read', () => {
    const p0 = read();
    expect(scheduleAfterRead(p0, story, '2026-12-05', 1)).toEqual({ ...p0, lastSeenAt: 1 });
  });

  it('schedules a saved but unread story on its first read', () => {
    const unread: Progress = { ...read(), readNight: null, dueNight: null, saved: true, deeperOpened: true };
    expect(scheduleAfterRead(unread, story, '2026-12-03', 5)).toEqual({
      ...unread,
      readNight: '2026-12-03',
      dueNight: '2026-12-04',
      lastSeenAt: 5,
    });
  });
});

describe('scheduleAfterQuiz', () => {
  it('moves up a box after a correct answer, capped at 5', () => {
    const p1 = scheduleAfterQuiz(read(), true, '2026-12-02');
    expect(p1).toMatchObject({ box: 1, dueNight: '2026-12-05', lastQuizNight: '2026-12-02' });
    const p2 = scheduleAfterQuiz({ ...p1, box: 4 }, true, '2026-12-10');
    expect(p2).toMatchObject({ box: 5, dueNight: '2027-01-14' }); // +35
    expect(scheduleAfterQuiz({ ...p1, box: 5 }, true, '2026-12-10').box).toBe(5);
  });

  it('goes back to box 0, due the next night, after a wrong answer', () => {
    const p = { ...read(), box: 5 };
    expect(scheduleAfterQuiz(p, false, '2026-12-10')).toMatchObject({
      box: 0,
      dueNight: '2026-12-11',
      lastQuizNight: '2026-12-10',
    });
  });
});

describe('isDue', () => {
  it('is due on and after dueNight', () => {
    const p = { ...read(), dueNight: '2026-12-05' };
    expect(isDue(p, '2026-12-04')).toBe(false);
    expect(isDue(p, '2026-12-05')).toBe(true);
    expect(isDue(p, '2026-12-06')).toBe(true);
  });

  it('is never due without a dueNight', () => {
    expect(isDue({ ...read(), dueNight: null }, '2030-01-01')).toBe(false);
  });
});

describe('dueQuizzes', () => {
  const item = (storyId: string, dueNight: string | null, lastQuizNight: string | null = null): Progress => ({
    ...read(),
    storyId,
    dueNight,
    lastQuizNight,
  });

  it('returns due items, most overdue first, without reordering the input', () => {
    const input = [item('b', '2026-12-08'), item('c', '2026-12-10'), item('a', '2026-12-01')];
    expect(dueQuizzes(input, '2026-12-10').map((p) => p.storyId)).toEqual(['a', 'b', 'c']);
    expect(input.map((p) => p.storyId)).toEqual(['b', 'c', 'a']);
  });

  it('excludes unscheduled, not-yet-due and already-quizzed-tonight items', () => {
    const input = [
      item('unscheduled', null),
      item('future', '2026-12-11'),
      item('tonight', '2026-12-09', '2026-12-10'),
      item('earlier', '2026-12-09', '2026-12-09'),
    ];
    expect(dueQuizzes(input, '2026-12-10').map((p) => p.storyId)).toEqual(['earlier']);
  });
});

describe('buildQuizOptions', () => {
  const quiz = { question: 'q', answer: 'A', wrong: ['B', 'C'] as [string, string] };

  it('contains the answer and both wrong options', () => {
    expect([...buildQuizOptions(quiz, () => 0.99)].sort()).toEqual(['A', 'B', 'C']);
  });

  it('shuffles using rand', () => {
    expect(buildQuizOptions(quiz, () => 0.99)).toEqual(['A', 'B', 'C']);
    expect(buildQuizOptions(quiz, () => 0)).toEqual(['B', 'C', 'A']);
  });
});
