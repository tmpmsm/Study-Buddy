import { nightsBetween } from './night';
import { SUBJECT_IDS } from './subjects';
import type { Progress, Story, SubjectId, TrackEntry, TrackState } from './types';

export const TRACK_NIGHTS = 7;

const SUGGESTION_WINDOW_NIGHTS = 28;

/** Which night of the track `night` is, counting from 1. */
export function trackNight(t: TrackEntry, night: string): number {
  return nightsBetween(t.startNight, night) + 1;
}

export function isTrackOver(t: TrackEntry, night: string): boolean {
  return nightsBetween(t.startNight, night) >= TRACK_NIGHTS;
}

export function startTrack(prev: TrackState | null, subject: SubjectId, night: string): TrackState {
  return {
    current: { subject, startNight: night },
    history: prev ? [...prev.history, prev.current] : [],
  };
}

function interestScores(progress: Progress[], storiesById: Map<string, Story>, today: string) {
  const scores = new Map<SubjectId, number>();
  for (const p of progress) {
    if (p.readNight === null) continue;
    const ago = nightsBetween(p.readNight, today);
    if (ago < 0 || ago >= SUGGESTION_WINDOW_NIGHTS) continue;
    const story = storiesById.get(p.storyId);
    if (!story || story.subject === 'news') continue;

    const points = 1 + (p.saved ? 3 : 0) + (p.deeperOpened ? 2 : 0) + (story.crossover ? 2 : 0);
    scores.set(story.subject, (scores.get(story.subject) ?? 0) + points);
  }
  return scores;
}

/** The subject to offer next: the one shown the most interest lately that wasn't just tracked. */
export function suggestNextTrack(input: {
  progress: Progress[];
  storiesById: Map<string, Story>;
  track: TrackState | null;
  disabled: SubjectId[];
  today: string;
}): SubjectId {
  const { progress, storiesById, track, disabled, today } = input;
  const enabled = SUBJECT_IDS.filter((s) => !disabled.includes(s));
  const notCurrent = enabled.filter((s) => s !== track?.current.subject);
  const recent = (track?.history ?? []).slice(-2).map((t) => t.subject);
  let candidates = notCurrent.filter((s) => !recent.includes(s));
  if (candidates.length === 0) candidates = notCurrent;
  if (candidates.length === 0) return enabled[0] ?? SUBJECT_IDS[0];

  const scores = interestScores(progress, storiesById, today);
  const tracked = track ? [...track.history, track.current].map((t) => t.subject) : [];
  // Higher score first, then longest since tracked (-1 = never). The sort is
  // stable, so anything still tied stays in SUBJECT_IDS order.
  return candidates.sort(
    (a, b) =>
      (scores.get(b) ?? 0) - (scores.get(a) ?? 0) || tracked.lastIndexOf(a) - tracked.lastIndexOf(b),
  )[0];
}
