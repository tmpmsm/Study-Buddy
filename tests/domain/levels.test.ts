import { describe, expect, it } from 'vitest';
import { LEVELS, masteredBySubject, subjectLevel } from '../../src/domain/levels';
import { SUBJECT_IDS } from '../../src/domain/subjects';
import type { Progress, StorySubject } from '../../src/domain/types';

const at = (subject: StorySubject, box: number): Progress => ({
  storyId: `${subject}-${box}`,
  subject,
  readNight: '2026-12-01',
  box,
  dueNight: null,
  saved: false,
  deeperOpened: false,
  lastSeenAt: 0,
  lastQuizNight: null,
});

describe('masteredBySubject', () => {
  it('counts mastered stories for every subject, ignoring news', () => {
    const counts = masteredBySubject([
      at('maths', 3),
      at('maths', 5),
      at('maths', 2),
      at('history', 4),
      at('news', 5),
    ]);
    expect(Object.keys(counts).sort()).toEqual([...SUBJECT_IDS].sort());
    expect(counts).toMatchObject({ maths: 2, history: 1, tech: 0 });
  });
});

describe('subjectLevel', () => {
  it('has the five levels', () => {
    expect(LEVELS.map((l) => [l.name, l.min])).toEqual([
      ['Rookie', 0],
      ['Midfield', 5],
      ['Podium', 15],
      ['Race winner', 30],
      ['Champion', 60],
    ]);
  });

  it('finds the level and the next target', () => {
    expect(subjectLevel(0)).toEqual({ name: 'Rookie', min: 0, next: 5 });
    expect(subjectLevel(4).name).toBe('Rookie');
    expect(subjectLevel(5).name).toBe('Midfield');
    expect(subjectLevel(15)).toEqual({ name: 'Podium', min: 15, next: 30 });
    expect(subjectLevel(99)).toEqual({ name: 'Champion', min: 60, next: null });
  });
});
