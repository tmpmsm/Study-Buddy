// Points and nightly stats. Learning scores; raw scrolling doesn't.

import { addNights } from './night';
import type { NightStats, SubjectId } from './types';

export const POINTS = { read: 10, quizRight: 25, quizWrong: 5, deeper: 5 };
export const MIN_MS_PER_PAGE = 1500;

export type GameEvent = { type: 'read' } | { type: 'quiz'; correct: boolean } | { type: 'deeper' };

export function emptyNight(night: string, track: SubjectId | null): NightStats {
  return {
    night,
    points: 0,
    ideasRead: 0,
    quizRight: 0,
    quizWrong: 0,
    deeperOpened: 0,
    firstQuizResult: null,
    bestRunRight: 0,
    currentRunRight: 0,
    readHours: [],
    trackSubject: track,
  };
}

/** Every page was seen, and the story as a whole wasn't swiped straight past. */
export function isProperRead(pageMs: number[], pageCount: number): boolean {
  const total = pageMs.reduce((sum, ms) => sum + ms, 0);
  return (
    pageMs.length === pageCount &&
    pageMs.every((ms) => ms > 0) &&
    total >= MIN_MS_PER_PAGE * pageCount
  );
}

export function applyEvent(n: NightStats, e: GameEvent, hour: number): NightStats {
  switch (e.type) {
    case 'read':
      return {
        ...n,
        points: n.points + POINTS.read,
        ideasRead: n.ideasRead + 1,
        readHours: [...n.readHours, hour],
      };
    case 'quiz': {
      const run = e.correct ? n.currentRunRight + 1 : 0;
      return {
        ...n,
        points: n.points + (e.correct ? POINTS.quizRight : POINTS.quizWrong),
        quizRight: n.quizRight + (e.correct ? 1 : 0),
        quizWrong: n.quizWrong + (e.correct ? 0 : 1),
        firstQuizResult: n.firstQuizResult ?? (e.correct ? 'right' : 'wrong'),
        currentRunRight: run,
        bestRunRight: Math.max(n.bestRunRight, run),
      };
    }
    case 'deeper':
      return { ...n, points: n.points + POINTS.deeper, deeperOpened: n.deeperOpened + 1 };
  }
}

/** Nights in a row with an idea read or a quiz answered. Tonight not done yet doesn't break it. */
export function currentStreak(nights: NightStats[], today: string): number {
  const read = new Set(nights.filter((n) => n.ideasRead > 0 || n.quizRight + n.quizWrong > 0).map((n) => n.night));
  let night = read.has(today) ? today : addNights(today, -1);
  let streak = 0;
  while (read.has(night)) {
    streak++;
    night = addNights(night, -1);
  }
  return streak;
}
