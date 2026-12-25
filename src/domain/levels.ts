// Subject levels rise with mastered stories (quizzed right over time), not reads.

import { MASTERED_BOX } from './srs';
import { SUBJECT_IDS } from './subjects';
import type { Progress, SubjectId } from './types';

export const LEVELS = [
  { name: 'Rookie', min: 0 },
  { name: 'Midfield', min: 5 },
  { name: 'Podium', min: 15 },
  { name: 'Race winner', min: 30 },
  { name: 'Champion', min: 60 },
];

export function masteredBySubject(progress: Progress[]): Record<SubjectId, number> {
  const counts = Object.fromEntries(SUBJECT_IDS.map((id) => [id, 0])) as Record<SubjectId, number>;
  for (const p of progress) {
    if (p.subject !== 'news' && p.box >= MASTERED_BOX) counts[p.subject]++;
  }
  return counts;
}

/** The level reached, and the mastered count needed for the next one. */
export function subjectLevel(mastered: number): { name: string; min: number; next: number | null } {
  let i = 0;
  while (i + 1 < LEVELS.length && mastered >= LEVELS[i + 1].min) i++;
  return { ...LEVELS[i], next: LEVELS[i + 1]?.min ?? null };
}
