import { afterEach, describe, expect, it, vi } from 'vitest';
import { exportBackup, importBackup } from '../../src/storage/backup';
import type { SBDB } from '../../src/storage/db';
import {
  allAiStories, allNights, allProgress, getMeta, getSettings, getTrack,
  putAiStory, putNight, putProgress, saveSettings, saveTrack, setMeta,
} from '../../src/storage/repo';
import { defaults, freshDb, night, prog, story, track } from './fixtures';

async function filledDb() {
  const db = await freshDb();
  await saveSettings(db, { ...defaults, apiKey: 'sk-secret', fontScale: 1.3 });
  await saveTrack(db, track);
  await putProgress(db, prog);
  await putNight(db, night);
  await putAiStory(db, story);
  await setMeta(db, 'quizRunAllTime', 7);
  return db;
}

const snapshot = async (db: SBDB) => ({
  settings: await getSettings(db),
  track: await getTrack(db),
  progress: await allProgress(db),
  nights: await allNights(db),
  stories: await allAiStories(db),
});

/** What a user's file looks like after saving and re-reading it. */
const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('backup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('leaves the AI pause, last error and spend out of the file', async () => {
    const db = await filledDb();
    await setMeta(db, 'aiPausedReason', 'auth');
    await setMeta(db, 'lastAiError', 'Claude rejected the key');
    await setMeta(db, 'aiFailures', { night: '2026-12-25', trail: 1, crossover: 0, news: 2 });
    await setMeta(db, 'spend', { '2026-12': 0.4 });
    await setMeta(db, 'spendNight', { night: '2026-12-25', gbp: 0.1 });

    const { meta } = (await exportBackup(db)).data;
    expect(meta).not.toHaveProperty('aiPausedReason');
    expect(meta).not.toHaveProperty('lastAiError');
    expect(meta).not.toHaveProperty('aiFailures');
    expect(meta).not.toHaveProperty('spend');
    expect(meta).not.toHaveProperty('spendNight');
  });

  it("ignores another device's AI pause, error and spend, and keeps its own", async () => {
    const file = await exportBackup(await filledDb());
    const foreign = {
      ...file,
      data: {
        ...file.data,
        meta: {
          ...file.data.meta,
          aiPausedReason: 'theirs',
          lastAiError: 'theirs',
          aiFailures: 'theirs',
          spend: { '2026-11': 9 },
          spendNight: 'theirs',
        },
      },
    };

    const clean = await freshDb();
    expect(await importBackup(clean, foreign)).toEqual({ ok: true });
    expect(await getMeta(clean, 'aiPausedReason')).toBeUndefined();
    expect(await getMeta(clean, 'lastAiError')).toBeUndefined();
    expect(await getMeta(clean, 'aiFailures')).toBeUndefined();
    expect(await getMeta(clean, 'spend')).toBeUndefined();
    expect(await getMeta(clean, 'spendNight')).toBeUndefined();

    const paused = await freshDb();
    await setMeta(paused, 'aiPausedReason', 'auth');
    await setMeta(paused, 'lastAiError', 'mine');
    await setMeta(paused, 'aiFailures', 'mine');
    await setMeta(paused, 'spend', { '2026-12': 0.3 });
    await setMeta(paused, 'spendNight', { night: '2026-12-25', gbp: 0.3 });
    expect(await importBackup(paused, foreign)).toEqual({ ok: true });
    expect(await getMeta(paused, 'spend')).toEqual({ '2026-12': 0.3 });
    expect(await getMeta(paused, 'spendNight')).toEqual({ night: '2026-12-25', gbp: 0.3 });
    expect(await getMeta(paused, 'aiPausedReason')).toBe('auth');
    expect(await getMeta(paused, 'lastAiError')).toBe('mine');
    expect(await getMeta(paused, 'aiFailures')).toBe('mine');
  });

  it('changes nothing when a record cannot be written', async () => {
    const file = await exportBackup(await filledDb());
    const db = await filledDb();
    const before = await snapshot(db);
    // Passes the schema, but IndexedDB cannot copy a function, so put throws.
    const bad = { ...file, data: { ...file.data, progress: [{ ...prog, extra: () => 0 }] } };

    expect(await importBackup(db, bad)).toEqual({ ok: false, error: 'This backup file is damaged.' });
    expect(await snapshot(db)).toEqual(before);
  });

  it('reports a storage failure instead of rejecting, and changes nothing', async () => {
    const file = await exportBackup(await filledDb());
    const db = await filledDb();
    const before = await snapshot(db);
    const put = IDBObjectStore.prototype.put;
    // Fail the way a full disk does: the transaction aborts after the writes are queued.
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      const request = put.apply(this, args);
      if (this.name === 'nights') request.addEventListener('success', () => this.transaction.abort());
      return request;
    });

    expect(await importBackup(db, file)).toEqual({ ok: false, error: "Couldn't save the backup on this phone." });
    vi.restoreAllMocks();
    expect(await snapshot(db)).toEqual(before);
  });

  it('never exports the API key', async () => {
    const file = await exportBackup(await filledDb());
    expect(file).toMatchObject({ app: 'study-buddy', version: 1 });
    expect(new Date(file.exportedAt).toISOString()).toBe(file.exportedAt);
    expect(JSON.stringify(file)).not.toContain('sk-secret');
    expect(file.data.meta.settings).toMatchObject({ apiKey: '', fontScale: 1.3 });
  });

  it('restores everything, replacing old data and keeping the local key', async () => {
    const db = await filledDb();
    const db2 = await freshDb();
    await saveSettings(db2, { ...defaults, apiKey: 'sk-mine' });
    await putProgress(db2, { ...prog, storyId: 'old' });
    await setMeta(db2, 'newsNight', '2026-01-01');

    expect(await importBackup(db2, viaJson(await exportBackup(db)))).toEqual({ ok: true });

    expect(await snapshot(db2)).toEqual({ ...(await snapshot(db)), settings: { ...defaults, apiKey: 'sk-mine', fontScale: 1.3 } });
    expect(await getMeta(db2, 'quizRunAllTime')).toBe(7);
    expect(await getMeta(db2, 'newsNight')).toBeUndefined();
  });

  it('keeps the local key when the backup has no settings', async () => {
    const file = await exportBackup(await freshDb());
    const db = await freshDb();
    await saveSettings(db, { ...defaults, apiKey: 'sk-mine' });

    expect(await importBackup(db, file)).toEqual({ ok: true });
    expect((await getSettings(db)).apiKey).toBe('sk-mine');
  });

  it('rejects bad files with a plain message and leaves data untouched', async () => {
    const file = viaJson(await exportBackup(await filledDb()));
    const db = await filledDb();
    const before = await snapshot(db);
    const foreign = "This isn't a Study Buddy backup.";
    const newer = 'This backup is from a newer version of Study Buddy.';
    const damaged = 'This backup file is damaged.';
    const withData = (data: object) => ({ ...file, data: { ...file.data, ...data } });

    const cases: [unknown, string][] = [
      [null, foreign],
      ['nope', foreign],
      [[], foreign],
      [{ app: 'other', version: 1 }, foreign],
      [{ ...file, version: 99 }, newer],
      [{ app: 'study-buddy', version: 2 }, newer],
      [{ ...file, version: '1' }, damaged],
      [{ ...file, data: { progress: 'x' } }, damaged],
      [withData({ progress: [prog, { ...prog, storyId: 5 }] }), damaged],
      [withData({ nights: [{ night: '2026-12-20' }] }), damaged],
      [withData({ stories: [{ ...story, explain: 'x' }] }), damaged],
      [withData({ meta: { settings: { ...defaults, fontScale: 9 } } }), damaged],
      [withData({ meta: { track: { current: null } } }), damaged],
    ];
    for (const [bad, error] of cases) {
      expect(await importBackup(db, bad)).toEqual({ ok: false, error });
      expect(await snapshot(db)).toEqual(before);
    }
  });
});
