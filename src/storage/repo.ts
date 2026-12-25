// Typed reads and writes, so the rest of the app never touches store names.

import { monthKey } from '../domain/night';
import type { NightStats, Progress, Settings, SpendNight, Story, TrackState } from '../domain/types';
import type { SBDB } from './db';

export type MetaKey =
  | 'settings'
  | 'track'
  | 'badges'
  | 'session'
  | 'quizRunAllTime'
  | 'spend'
  | 'spendNight'
  | 'newsNight'
  | 'aiPausedReason'
  | 'aiFailures'
  | 'lastAiError'
  | 'backupReminderNight';

export async function getMeta<T>(db: SBDB, key: MetaKey): Promise<T | undefined> {
  return (await db.get('meta', key)) as T | undefined;
}

export async function setMeta(db: SBDB, key: MetaKey, v: unknown): Promise<void> {
  await db.put('meta', v, key);
}

export function defaultSettings(): Settings {
  return { apiKey: '', disabledSubjects: [], fontScale: 1, lastExportNight: null };
}

export async function getSettings(db: SBDB): Promise<Settings> {
  return (await getMeta<Settings>(db, 'settings')) ?? defaultSettings();
}

export function saveSettings(db: SBDB, s: Settings): Promise<void> {
  return setMeta(db, 'settings', s);
}

export async function getTrack(db: SBDB): Promise<TrackState | null> {
  return (await getMeta<TrackState>(db, 'track')) ?? null;
}

export function saveTrack(db: SBDB, t: TrackState): Promise<void> {
  return setMeta(db, 'track', t);
}

export function getProgress(db: SBDB, id: string): Promise<Progress | undefined> {
  return db.get('progress', id);
}

export function allProgress(db: SBDB): Promise<Progress[]> {
  return db.getAll('progress');
}

export async function putProgress(db: SBDB, p: Progress): Promise<void> {
  await db.put('progress', p);
}

export function getNight(db: SBDB, night: string): Promise<NightStats | undefined> {
  return db.get('nights', night);
}

export async function putNight(db: SBDB, n: NightStats): Promise<void> {
  await db.put('nights', n);
}

export function allNights(db: SBDB): Promise<NightStats[]> {
  return db.getAll('nights');
}

export async function putAiStory(db: SBDB, s: Story): Promise<void> {
  await db.put('stories', s);
}

export function allAiStories(db: SBDB): Promise<Story[]> {
  return db.getAll('stories');
}

/** What the key has been billed: it stays on the device through a reset or an import. */
export const SPEND_KEYS: MetaKey[] = ['spend', 'spendNight'];

/** Empties every store, except the spend records. */
export async function clearAll(db: SBDB): Promise<void> {
  const tx = db.transaction(['stories', 'progress', 'nights', 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  const kept = await Promise.all(SPEND_KEYS.map((key) => meta.get(key)));
  await Promise.all([
    tx.objectStore('stories').clear(),
    tx.objectStore('progress').clear(),
    tx.objectStore('nights').clear(),
    meta.clear(),
    ...SPEND_KEYS.flatMap((key, i) => (kept[i] === undefined ? [] : [meta.put(kept[i], key)])),
    tx.done,
  ]);
}

/**
 * Adds a call's cost to its month and to the night, in one transaction, so two callers
 * can't lose each other's update.
 */
export async function addSpend(
  db: SBDB,
  night: string,
  gbp: number,
): Promise<{ spend: Record<string, number>; spendNight: SpendNight }> {
  const tx = db.transaction('meta', 'readwrite');
  const meta = tx.objectStore('meta');
  const [stored, storedNight] = await Promise.all([meta.get('spend'), meta.get('spendNight')]);
  const spend = (stored as Record<string, number> | undefined) ?? {};
  const month = monthKey(night);
  const tonight = storedNight as SpendNight | undefined;
  const next = { ...spend, [month]: (spend[month] ?? 0) + gbp };
  const spendNight = { night, gbp: (tonight?.night === night ? tonight.gbp : 0) + gbp };
  await Promise.all([meta.put(next, 'spend'), meta.put(spendNight, 'spendNight'), tx.done]);
  return { spend: next, spendNight };
}
