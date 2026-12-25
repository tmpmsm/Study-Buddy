// Pure feed helpers for useStudyBuddy: what has been seen, and the composer's context.

import type { Library } from '../content/library';
import { composeNext, pickCrossover, pickTrailNext, type FeedContext } from '../domain/feed';
import { nightsBetween } from '../domain/night';
import { markPitStopShown, sessionMinutes, shouldPitStop, type SessionState } from '../domain/session';
import { dueQuizzes } from '../domain/srs';
import type { FeedItem, Progress, Story, SubjectId } from '../domain/types';

/** A feed item and the night it was added on. */
export interface ShownItem {
  item: FeedItem;
  night: string;
}

export interface FeedSnapshot {
  tonight: string;
  now: number;
  library: Library;
  aiStories: Story[];
  progress: Map<string, Progress>;
  shown: ShownItem[];
  subject: SubjectId;
  disabled: SubjectId[];
  session: SessionState | null;
  ideasTonight: number;
  lastExportNight: string | null;
  backupReminderNight: string | null;
  /** Nights with something read, answered or opened, tonight included. */
  activeNights: number;
  rand: () => number;
}

const BACKUP_EVERY_NIGHTS = 14;
const BACKUP_AFTER_ACTIVE_NIGHTS = 7;

export function storyOf(item: FeedItem): Story | null {
  return 'story' in item ? item.story : null;
}

export function itemsOn(shown: ShownItem[], night: string): FeedItem[] {
  return shown.filter((s) => s.night === night).map((s) => s.item);
}

/** Read at some point (a record with readNight), or shown in the given items. */
export function seenIds(progress: Iterable<Progress>, tonightItems: FeedItem[]): Set<string> {
  const seen = new Set<string>();
  for (const p of progress) if (p.readNight !== null) seen.add(p.storyId);
  for (const item of tonightItems) {
    const s = storyOf(item);
    if (s) seen.add(s.id);
  }
  return seen;
}

/**
 * Not before 7 nights with activity. Then every 14 nights after the last export, or the last
 * reminder if that came later, so it never nags night after night.
 */
export function isBackupReminderDue(
  lastExportNight: string | null,
  backupReminderNight: string | null,
  tonight: string,
  activeNights: number,
): boolean {
  if (activeNights < BACKUP_AFTER_ACTIVE_NIGHTS) return false;
  const since = [lastExportNight, backupReminderNight].filter((n): n is string => n !== null).sort().at(-1);
  return since === undefined || nightsBetween(since, tonight) >= BACKUP_EVERY_NIGHTS;
}

export function storiesById(library: Library, ai: Story[]): Map<string, Story> {
  const byId = new Map(library.byId);
  for (const s of ai) byId.set(s.id, s);
  return byId;
}

/** Where each story last appeared in the items (-1 for never), to put the least recent first. */
function lastShownAt(items: FeedItem[]): (s: Story) => number {
  const at = new Map<string, number>();
  items.forEach((item, i) => {
    const s = storyOf(item);
    if (s) at.set(s.id, i);
  });
  return (s) => at.get(s.id) ?? -1;
}

export function buildContext(snap: FeedSnapshot, byId = storiesById(snap.library, snap.aiStories)): FeedContext {
  const { tonight, library, subject, disabled } = snap;
  const tonightItems = itemsOn(snap.shown, tonight);
  const progress = [...snap.progress.values()];
  const seen = seenIds(progress, tonightItems);
  const shownAt = lastShownAt(tonightItems);
  const lookup = (id: string) => byId.get(id);
  const isStory = (s: Story | undefined | null): s is Story => !!s;

  // Stories met tonight: shown in the feed, or read tonight (one opened from elsewhere).
  const touched = new Map<string, Story>();
  for (const item of tonightItems) {
    const s = storyOf(item);
    if (s) touched.set(s.id, s);
  }
  for (const p of progress) {
    const s = p.readNight === tonight ? lookup(p.storyId) : undefined;
    if (s) touched.set(s.id, s);
  }
  const touchedTonight = [...touched.values()];

  const enabledTarget = (s: Story) => s.subject === 'news' || !disabled.includes(s.subject);
  const crossoverNext = pickCrossover(
    subject,
    (library.crossovers[subject] ?? []).filter(enabledTarget),
    snap.aiStories.filter(enabledTarget),
    seen,
  );

  const newsNext =
    snap.aiStories
      .filter((s) => s.subject === 'news' && !seen.has(s.id))
      .sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;

  const quizzedTonight = new Set(tonightItems.filter((i) => i.kind === 'quiz').map((i) => storyOf(i)!.id));
  const due = dueQuizzes(progress, tonight)
    .filter((p) => !quizzedTonight.has(p.storyId))
    .map((p) => lookup(p.storyId))
    .filter(isStory);

  // Saved first, then the rest that were read, oldest seen first. Any already shown tonight go
  // to the back, least recently shown first, so a long night cycles rather than repeats.
  const rerunProgress = progress
    .filter((p) => p.saved || p.readNight !== null)
    .sort((a, b) => Number(b.saved) - Number(a.saved) || a.lastSeenAt - b.lastSeenAt);
  const reruns = rerunProgress
    .map((p) => lookup(p.storyId))
    .filter(isStory)
    .sort((a, b) => shownAt(a) - shownAt(b));

  const libraryTrail = library.trails[subject] ?? [];
  const fallbackPool = libraryTrail.length ? libraryTrail : [...library.byId.values()];
  const fallbackStory = [...fallbackPool].sort((a, b) => shownAt(a) - shownAt(b))[0];

  return {
    itemsTonight: tonightItems.length,
    trailNext: pickTrailNext(subject, libraryTrail, snap.aiStories, seen),
    crossoverNext,
    crossoverDoneTonight: touchedTonight.some((s) => s.crossover),
    trailReadTonight: touchedTonight.filter((s) => s.subject === subject && !s.crossover).length,
    newsNext,
    newsShownTonight: touchedTonight.filter((s) => s.subject === 'news').length,
    dueQuizzes: due,
    reruns,
    fallbackStory,
    pitStopDue: snap.session ? shouldPitStop(snap.session, snap.now) : false,
    backupReminderDue: isBackupReminderDue(snap.lastExportNight, snap.backupReminderNight, tonight, snap.activeNights),
    rand: snap.rand,
  };
}

/** The next `count` items, plus the session and reminder state they leave behind. */
export function composeItems(
  snap: FeedSnapshot,
  count: number,
): { added: ShownItem[]; session: SessionState | null; backupReminderNight: string | null } {
  const byId = storiesById(snap.library, snap.aiStories);
  const added: ShownItem[] = [];
  let { session, backupReminderNight } = snap;

  for (let i = 0; i < count; i++) {
    const ctx = buildContext({ ...snap, shown: [...snap.shown, ...added], session, backupReminderNight }, byId);
    let item = composeNext(ctx);
    if (item.kind === 'pitstop' && session) {
      item = { kind: 'pitstop', minutes: sessionMinutes(session, snap.now), ideasTonight: snap.ideasTonight };
      session = markPitStopShown(session);
    }
    if (item.kind === 'backup-reminder') backupReminderNight = snap.tonight;
    added.push({ item, night: snap.tonight });
  }
  return { added, session, backupReminderNight };
}
