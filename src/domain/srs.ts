// Spaced repetition: each read story sits in a box, and higher boxes wait longer.

import { addNights } from './night';
import type { Progress, Quiz, Story } from './types';

export const INTERVALS = [1, 3, 7, 16, 35];
export const MASTERED_BOX = 3;
const MAX_BOX = 5;

/** A first read schedules the first quiz. A re-read leaves the schedule alone. */
export function scheduleAfterRead(
  p: Progress | undefined,
  story: Story,
  night: string,
  now: number,
): Progress {
  if (p && p.readNight !== null) return { ...p, lastSeenAt: now };

  return {
    saved: false,
    deeperOpened: false,
    lastQuizNight: null,
    ...p,
    storyId: story.id,
    subject: story.subject,
    readNight: night,
    box: 0,
    dueNight: addNights(night, INTERVALS[0]),
    lastSeenAt: now,
  };
}

export function scheduleAfterQuiz(p: Progress, correct: boolean, night: string): Progress {
  const box = correct ? Math.min(p.box + 1, MAX_BOX) : 0;
  const wait = INTERVALS[Math.min(box, INTERVALS.length - 1)];
  return { ...p, box, dueNight: addNights(night, wait), lastQuizNight: night };
}

export function isDue(p: Progress, night: string): boolean {
  // Night keys are YYYY-MM-DD, so string order is date order.
  return p.dueNight !== null && p.dueNight <= night;
}

/** Quizzes to ask on `night`, most overdue first. Each is asked once a night. */
export function dueQuizzes(progress: Progress[], night: string): Progress[] {
  return progress
    .filter((p) => isDue(p, night) && p.lastQuizNight !== night)
    .sort((a, b) => a.dueNight!.localeCompare(b.dueNight!));
}

/** The answer and both wrong options, shuffled (Fisher–Yates). */
export function buildQuizOptions(q: Quiz, rand: () => number): string[] {
  const options = [q.answer, ...q.wrong];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
