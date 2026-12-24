// Each month is a season, ranked against your own past months.

import { monthKey } from './night';
import type { NightStats } from './types';

export interface SeasonRow {
  rank: number;
  month: string;
  points: number;
  bestNight: number;
  accuracy: number | null;
  nightsRaced: number;
}

export function seasonTable(nights: NightStats[]): SeasonRow[] {
  const months = new Map<string, NightStats[]>();
  for (const n of nights) {
    const month = monthKey(n.night);
    months.set(month, [...(months.get(month) ?? []), n]);
  }

  return [...months]
    .map(([month, raced]) => {
      const right = raced.reduce((sum, n) => sum + n.quizRight, 0);
      const quizzes = right + raced.reduce((sum, n) => sum + n.quizWrong, 0);
      return {
        month,
        points: raced.reduce((sum, n) => sum + n.points, 0),
        bestNight: Math.max(...raced.map((n) => n.points)),
        accuracy: quizzes === 0 ? null : right / quizzes,
        nightsRaced: raced.filter((n) => n.points > 0).length,
      };
    })
    .sort((a, b) => b.points - a.points || b.month.localeCompare(a.month))
    .map((row, i) => ({ rank: i + 1, ...row }));
}
