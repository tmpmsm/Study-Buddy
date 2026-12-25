import { describe, expect, it } from 'vitest';
import {
  addSpend, allAiStories, allNights, allProgress, clearAll, getMeta, getNight, getProgress, getSettings, getTrack,
  putAiStory, putNight, putProgress, saveSettings, saveTrack, setMeta,
} from '../../src/storage/repo';
import { defaults, freshDb, night, prog, story, track } from './fixtures';

describe('repo', () => {
  it('creates the four stores at version 1', async () => {
    const db = await freshDb();
    expect(db.version).toBe(1);
    expect([...db.objectStoreNames].sort()).toEqual(['meta', 'nights', 'progress', 'stories']);
  });

  it('returns default settings and no track when empty', async () => {
    const db = await freshDb();
    expect(await getSettings(db)).toEqual(defaults);
    expect(await getTrack(db)).toBeNull();
    expect(await getProgress(db, 'none')).toBeUndefined();
    expect(await getNight(db, '2026-12-20')).toBeUndefined();
  });

  it('round-trips every kind of record', async () => {
    const db = await freshDb();
    await saveSettings(db, { ...defaults, fontScale: 1.15 });
    await saveTrack(db, track);
    await putProgress(db, prog);
    await putNight(db, night);
    await putAiStory(db, story);
    await setMeta(db, 'quizRunAllTime', 7);

    expect(await getSettings(db)).toEqual({ ...defaults, fontScale: 1.15 });
    expect(await getTrack(db)).toEqual(track);
    expect(await getProgress(db, prog.storyId)).toEqual(prog);
    expect(await allProgress(db)).toEqual([prog]);
    expect(await getNight(db, night.night)).toEqual(night);
    expect(await allNights(db)).toEqual([night]);
    expect(await allAiStories(db)).toEqual([story]);
    expect(await getMeta<number>(db, 'quizRunAllTime')).toBe(7);
  });

  it('clearAll empties every store', async () => {
    const db = await freshDb();
    await saveSettings(db, { ...defaults, apiKey: 'sk-x' });
    await putProgress(db, prog);
    await putNight(db, night);
    await putAiStory(db, story);
    await clearAll(db);

    expect(await getSettings(db)).toEqual(defaults);
    expect(await allProgress(db)).toEqual([]);
    expect(await allNights(db)).toEqual([]);
    expect(await allAiStories(db)).toEqual([]);
  });

  it('clearAll keeps the device-only spend records', async () => {
    const db = await freshDb();
    await setMeta(db, 'spend', { '2026-12': 0.3 });
    await setMeta(db, 'spendNight', { night: '2026-12-25', gbp: 0.3 });
    await setMeta(db, 'badges', ['night-owl']);
    await clearAll(db);
    expect(await getMeta(db, 'spend')).toEqual({ '2026-12': 0.3 });
    expect(await getMeta(db, 'spendNight')).toEqual({ night: '2026-12-25', gbp: 0.3 });
    expect(await getMeta(db, 'badges')).toBeUndefined();
  });

  it('adds spend in one transaction, so concurrent adds are all kept', async () => {
    const db = await freshDb();
    await setMeta(db, 'spend', { '2026-11': 1 });
    await Promise.all([addSpend(db, '2026-12-25', 0.5), addSpend(db, '2026-12-25', 0.25), addSpend(db, '2026-12-25', 1)]);
    expect(await getMeta(db, 'spend')).toEqual({ '2026-11': 1, '2026-12': 1.75 });
    expect(await getMeta(db, 'spendNight')).toEqual({ night: '2026-12-25', gbp: 1.75 });
  });

  it("starts tonight's spend afresh on a new night, and returns both totals", async () => {
    const db = await freshDb();
    await addSpend(db, '2026-12-24', 0.4);
    expect(await addSpend(db, '2026-12-25', 0.1)).toEqual({
      spend: { '2026-12': 0.5 },
      spendNight: { night: '2026-12-25', gbp: 0.1 },
    });
  });
});
