// Pure scoring helpers for useStudyBuddy.

import { emptyNight, isProperRead } from '../domain/points';
import { scheduleAfterRead } from '../domain/srs';
import type { NightStats, Progress, Story, SubjectId } from '../domain/types';

/** A record for a story that hasn't been read: used for saving or going deeper first. */
export function blankProgress(story: Story, now: number): Progress {
  return {
    storyId: story.id,
    subject: story.subject,
    readNight: null,
    box: 0,
    dueNight: null,
    saved: false,
    deeperOpened: false,
    lastSeenAt: now,
    lastQuizNight: null,
  };
}

/** Hook, explanation pages, takeaway: the pages StoryView shows. */
export function pageCount(story: Story): number {
  return story.explain.length + 2;
}

/**
 * Any read marks the story seen (readNight set) and updates lastSeenAt. The first proper read
 * scores and schedules the first quiz. A skim doesn't block it: a story that has never been
 * scheduled (dueNight null; every schedule sets one) can still score once.
 */
export function recordRead(
  p: Progress | undefined,
  story: Story,
  pageMs: number[],
  night: string,
  now: number,
): { progress: Progress; scores: boolean } {
  const neverScheduled = !p || p.readNight === null || p.dueNight === null;
  const scores = neverScheduled && isProperRead(pageMs, pageCount(story));
  // scheduleAfterRead treats a set readNight as a re-read, so clear a skim's first.
  if (scores) return { scores, progress: scheduleAfterRead(p && { ...p, readNight: null }, story, night, now) };
  const base = p ?? blankProgress(story, now);
  return { scores, progress: { ...base, readNight: base.readNight ?? night, lastSeenAt: now } };
}

/** Tonight's stats, started if need be, recording tonight's track subject. */
export function tonightStats(n: NightStats | undefined, night: string, track: SubjectId | null): NightStats {
  return { ...(n ?? emptyNight(night, track)), trackSubject: track };
}
