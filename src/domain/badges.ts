// The badge cabinet. Copy is kept short and plain so it is easy to read.

import { addNights } from './night';
import { currentStreak } from './points';
import { SUBJECT_IDS } from './subjects';
import type { NightStats, Progress, TrackEntry } from './types';

export type BadgeId =
  | 'streak-7'
  | 'streak-30'
  | 'streak-100'
  | 'elephant'
  | 'deep-diver'
  | 'night-owl'
  | 'pole-position'
  | 'fastest-lap'
  | 'grand-slam'
  | 'polymath';

export interface BadgeInput {
  nights: NightStats[];
  progress: Progress[];
  tracks: TrackEntry[]; // history + current
  today: string;
  quizRunAllTime: number;
}

export const BADGES: { id: BadgeId; emoji: string; name: string; description: string }[] = [
  { id: 'streak-7', emoji: '🔥', name: 'Race week', description: '7 nights in a row.' },
  { id: 'streak-30', emoji: '🏎️', name: 'Full stint', description: '30 nights in a row.' },
  { id: 'streak-100', emoji: '💯', name: 'Century run', description: '100 nights in a row.' },
  { id: 'elephant', emoji: '🐘', name: 'Elephant memory', description: '25 quiz answers right in a row.' },
  { id: 'deep-diver', emoji: '🤿', name: 'Deep diver', description: 'Go deeper on 10 stories.' },
  { id: 'night-owl', emoji: '🦉', name: 'Night race', description: 'Read a story after 2am.' },
  { id: 'pole-position', emoji: '🥇', name: 'Pole position', description: 'First quiz of the night, nailed.' },
  { id: 'fastest-lap', emoji: '⏱️', name: 'Fastest lap', description: '5 right in a row in one night.' },
  { id: 'grand-slam', emoji: '🏆', name: 'Grand slam', description: 'A perfect week. Read and quiz every night, no misses.' },
  { id: 'polymath', emoji: '🌍', name: 'World tour', description: 'Finish a week in every subject.' },
];

/** The stats for each night of a track week; undefined where nothing happened. */
function weekOf(track: TrackEntry, byNight: Map<string, NightStats>): (NightStats | undefined)[] {
  return Array.from({ length: 7 }, (_, i) => byNight.get(addNights(track.startNight, i)));
}

/** Badges earned now that aren't already in `unlocked`. */
export function evaluateBadges(input: BadgeInput, unlocked: BadgeId[]): BadgeId[] {
  const { nights, progress, tracks, today, quizRunAllTime } = input;
  const byNight = new Map(nights.map((n) => [n.night, n]));
  const streak = currentStreak(nights, today);

  const earned: Record<BadgeId, boolean> = {
    'streak-7': streak >= 7,
    'streak-30': streak >= 30,
    'streak-100': streak >= 100,
    elephant: quizRunAllTime >= 25,
    'deep-diver': progress.filter((p) => p.deeperOpened).length >= 10,
    'night-owl': nights.some((n) => n.readHours.some((h) => h === 2 || h === 3)),
    'pole-position': nights.some((n) => n.firstQuizResult === 'right'),
    'fastest-lap': nights.some((n) => n.bestRunRight >= 5),
    'grand-slam': tracks.some((t) =>
      weekOf(t, byNight).every(
        (n) => n !== undefined && n.ideasRead > 0 && n.quizRight > 0 && n.quizWrong === 0,
      ),
    ),
    polymath: SUBJECT_IDS.every((subject) =>
      tracks.some(
        (t) =>
          t.subject === subject &&
          weekOf(t, byNight).filter((n) => n && n.ideasRead > 0 && n.trackSubject === subject)
            .length >= 5,
      ),
    ),
  };

  return BADGES.map((b) => b.id).filter((id) => earned[id] && !unlocked.includes(id));
}
