// Backup file export and import. The API key never leaves the device.

import { z } from 'zod';
import { SUBJECT_IDS } from '../domain/subjects';
import type { NightStats, Progress, Settings, Story, TrackState } from '../domain/types';
import type { SBDB } from './db';
import { defaultSettings, SPEND_KEYS, type MetaKey } from './repo';

export interface BackupFile {
  app: 'study-buddy';
  version: 1;
  exportedAt: string;
  data: {
    stories: Story[];
    progress: Progress[];
    nights: NightStats[];
    meta: Record<string, unknown>;
  };
}

const NOT_OURS = "This isn't a Study Buddy backup.";
const TOO_NEW = 'This backup is from a newer version of Study Buddy.';
const DAMAGED = 'This backup file is damaged.';
const NOT_SAVED = "Couldn't save the backup on this phone.";

// These describe AI calls made from this device with its key, so they never travel in a backup.
const DEVICE_ONLY: MetaKey[] = ['aiPausedReason', 'lastAiError', 'aiFailures', ...SPEND_KEYS];

// Loose objects, so a field this schema doesn't list is restored rather than silently dropped.
const subject = z.enum(SUBJECT_IDS);
const storySubject = z.enum([...SUBJECT_IDS, 'news']);

const story: z.ZodType<Story> = z.looseObject({
  id: z.string(),
  subject: storySubject,
  topic: z.string(),
  linkedFrom: z.string().optional(),
  hook: z.string(),
  explain: z.array(z.string()),
  takeaway: z.string(),
  quiz: z.looseObject({
    question: z.string(),
    answer: z.string(),
    wrong: z.tuple([z.string(), z.string()]),
  }),
  source: z.looseObject({
    kind: z.enum(['library', 'claude', 'web']),
    label: z.string(),
    url: z.string().optional(),
    checkQuery: z.string().optional(),
  }),
  style: z.literal('myth').optional(),
  origin: z.enum(['library', 'ai']),
  crossover: z.boolean().optional(),
  createdAt: z.number(),
});

const progress: z.ZodType<Progress> = z.looseObject({
  storyId: z.string(),
  subject: storySubject,
  readNight: z.string().nullable(),
  box: z.number(),
  dueNight: z.string().nullable(),
  saved: z.boolean(),
  deeperOpened: z.boolean(),
  lastSeenAt: z.number(),
  lastQuizNight: z.string().nullable(),
});

const nightStats: z.ZodType<NightStats> = z.looseObject({
  night: z.string(),
  points: z.number(),
  ideasRead: z.number(),
  quizRight: z.number(),
  quizWrong: z.number(),
  deeperOpened: z.number(),
  firstQuizResult: z.enum(['right', 'wrong']).nullable(),
  bestRunRight: z.number(),
  currentRunRight: z.number(),
  readHours: z.array(z.number()),
  trackSubject: subject.nullable(),
});

const settings: z.ZodType<Settings> = z.looseObject({
  apiKey: z.string(),
  disabledSubjects: z.array(subject),
  fontScale: z.literal([1, 1.15, 1.3]),
  lastExportNight: z.string().nullable(),
});

const trackEntry = z.looseObject({ subject, startNight: z.string() });
const track: z.ZodType<TrackState> = z.looseObject({
  current: trackEntry,
  history: z.array(trackEntry),
});

const backupFile: z.ZodType<BackupFile> = z.object({
  app: z.literal('study-buddy'),
  version: z.literal(1),
  exportedAt: z.string(),
  data: z.object({
    stories: z.array(story),
    progress: z.array(progress),
    nights: z.array(nightStats),
    meta: z.looseObject({ settings: settings.optional(), track: track.optional() }),
  }),
});

const STORES = ['stories', 'progress', 'nights', 'meta'] as const;

export async function exportBackup(db: SBDB): Promise<BackupFile> {
  // One transaction, so the four stores are read at the same moment.
  const tx = db.transaction(STORES, 'readonly');
  const [stories, progress, nights, metaKeys, metaValues] = await Promise.all([
    tx.objectStore('stories').getAll(),
    tx.objectStore('progress').getAll(),
    tx.objectStore('nights').getAll(),
    tx.objectStore('meta').getAllKeys(),
    tx.objectStore('meta').getAll(),
    tx.done,
  ]);

  const meta: Record<string, unknown> = Object.fromEntries(metaKeys.map((key, i) => [key, metaValues[i]]));
  for (const key of DEVICE_ONLY) delete meta[key];
  if (meta.settings) meta.settings = { ...(meta.settings as Settings), apiKey: '' };

  return {
    app: 'study-buddy',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: { stories, progress, nights, meta },
  };
}

/** Replaces everything on the device with the backup, or changes nothing. */
export async function importBackup(
  db: SBDB,
  raw: unknown,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const header = z.looseObject({ app: z.literal('study-buddy'), version: z.unknown() }).safeParse(raw);
  if (!header.success) return { ok: false, error: NOT_OURS };
  const { version } = header.data;
  if (typeof version === 'number' && version > 1) return { ok: false, error: TOO_NEW };

  const file = backupFile.safeParse(raw);
  if (!file.success) return { ok: false, error: DAMAGED };
  try {
    return await replaceAll(db, file.data.data);
  } catch {
    return { ok: false, error: NOT_SAVED };
  }
}

async function replaceAll(
  db: SBDB,
  { stories, progress, nights, meta }: BackupFile['data'],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const tx = db.transaction(STORES, 'readwrite');
  const writes: Promise<unknown>[] = [];
  // Handle each promise as it is made: after an abort they all reject, awaited or not.
  const queue = (p: Promise<unknown>) => {
    p.catch(() => {});
    writes.push(p);
  };
  queue(tx.done);
  const metaStore = tx.objectStore('meta');

  // The backup holds no key or AI state, so carry this device's own across.
  const apiKey = ((await metaStore.get('settings')) as Settings | undefined)?.apiKey ?? '';
  const restored: Record<string, unknown> = { ...meta };
  if (restored.settings || apiKey) {
    restored.settings = { ...((restored.settings as Settings | undefined) ?? defaultSettings()), apiKey };
  }
  for (const key of DEVICE_ONLY) {
    const own = await metaStore.get(key);
    if (own === undefined) delete restored[key];
    else restored[key] = own;
  }

  try {
    for (const name of STORES) queue(tx.objectStore(name).clear());
    for (const s of stories) queue(tx.objectStore('stories').put(s));
    for (const p of progress) queue(tx.objectStore('progress').put(p));
    for (const n of nights) queue(tx.objectStore('nights').put(n));
    for (const [key, value] of Object.entries(restored)) queue(metaStore.put(value, key));
  } catch {
    // A record IndexedDB refuses outright. Without the abort, the writes before it would commit.
    tx.abort();
    return { ok: false, error: DAMAGED };
  }

  await Promise.all(writes);
  return { ok: true };
}
