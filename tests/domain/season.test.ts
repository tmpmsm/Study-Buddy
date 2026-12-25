import { describe, expect, it } from 'vitest';
import { emptyNight } from '../../src/domain/points';
import { seasonTable } from '../../src/domain/season';
import type { NightStats } from '../../src/domain/types';

const night = (key: string, points: number, right = 0, wrong = 0): NightStats => ({
  ...emptyNight(key, null),
  points,
  quizRight: right,
  quizWrong: wrong,
});

describe('seasonTable', () => {
  it('ranks months by points', () => {
    const rows = seasonTable([
      night('2026-11-02', 100),
      night('2026-12-01', 60),
      night('2026-12-02', 70),
    ]);
    expect(rows.map((r) => [r.rank, r.month, r.points, r.bestNight])).toEqual([
      [1, '2026-12', 130, 70],
      [2, '2026-11', 100, 100],
    ]);
  });

  it('puts the later month first on a tie', () => {
    const rows = seasonTable([night('2026-10-01', 50), night('2026-11-01', 50)]);
    expect(rows.map((r) => [r.rank, r.month])).toEqual([
      [1, '2026-11'],
      [2, '2026-10'],
    ]);
  });

  it('works out accuracy and nights raced', () => {
    const [row] = seasonTable([
      night('2026-12-01', 80, 3, 1),
      night('2026-12-02', 0),
      night('2026-12-03', 10),
    ]);
    expect(row).toMatchObject({ accuracy: 0.75, nightsRaced: 2 });
  });

  it('has no accuracy without quizzes', () => {
    expect(seasonTable([night('2026-12-01', 10)])[0].accuracy).toBeNull();
    expect(seasonTable([])).toEqual([]);
  });
});
