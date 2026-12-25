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
 * Any read marks the story seen (readNight set). Only a proper read schedules a quiz.
 * A story first skimmed has no quiz yet, so a later proper read schedules its first one.
 */
export function recordRead(
  p: Progress | undefined,
  story: Story,
  pageMs: number[],
  night: string,
  now: number,
): { progress: Progress; proper: boolean } {
  const proper = isProperRead(pageMs, pageCount(story));
  if (proper) {
    const skimmed = p && p.readNight !== null && p.dueNight === null;
    return { proper, progress: scheduleAfterRead(skimmed ? { ...p, readNight: null } : p, story, night, now) };
  }
  const base = p ?? blankProgress(story, now);
  return { proper, progress: { ...base, readNight: base.readNight ?? night, lastSeenAt: now } };
}

/** Tonight's stats, started if need be, recording tonight's track subject. */
export function tonightStats(n: NightStats | undefined, night: string, track: SubjectId | null): NightStats {
  return { ...(n ?? emptyNight(night, track)), trackSubject: track };
}
