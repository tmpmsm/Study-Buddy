import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as generateModule from '../../src/ai/generate';
import { fingerprint } from '../../src/ai/prefetch';
import { useStudyBuddy } from '../../src/app/useStudyBuddy';
import { loadLibrary } from '../../src/content/library';
import type { FeedItem, Story } from '../../src/domain/types';
import { openDb } from '../../src/storage/db';
import { addNights } from '../../src/domain/night';
import { emptyNight } from '../../src/domain/points';
import { getMeta, getSettings, putNight, saveSettings, setMeta } from '../../src/storage/repo';

type Gen = typeof generateModule;

const library = loadLibrary();
const trail = library.trails.psychology!;
const NIGHT_MS = 86_400_000;
const START = new Date('2026-12-25T21:00:00').getTime();
const PROPER = [2000, 2000, 2000, 2000];
const SKIM = [100, 100, 100, 100];
const usage = { input_tokens: 1000, output_tokens: 1000 };

let dbCount = 0;
const newDbName = () => `sb-${Date.now()}-${dbCount++}`;

function offline() {
  const fail = async () => ({ ok: false as const, reason: 'network' as const });
  return {
    generateTrailStory: vi.fn<Gen['generateTrailStory']>(fail),
    generateCrossover: vi.fn<Gen['generateCrossover']>(fail),
    generateNews: vi.fn<Gen['generateNews']>(fail),
    generateDeeper: vi.fn<Gen['generateDeeper']>(fail),
  };
}
const asGen = (g: ReturnType<typeof offline>) => g as unknown as Gen;

function deeperStory(source: Story): Story {
  return { ...source, id: `ai-deeper-${source.id}`, topic: `Deeper on ${source.topic}`, origin: 'ai', linkedFrom: source.topic, createdAt: 1 };
}

function setup(opts: { dbName?: string; now?: () => number; generate?: ReturnType<typeof offline> } = {}) {
  const gen = opts.generate ?? offline();
  const dbName = opts.dbName ?? newDbName();
  const hook = renderHook(() =>
    useStudyBuddy({ dbName, now: opts.now ?? (() => START), rand: () => 0, generate: asGen(gen) }),
  );
  return { ...hook, gen, dbName };
}

async function ready(result: { current: ReturnType<typeof useStudyBuddy> }) {
  await waitFor(() => expect(result.current.ready).toBe(true));
}

async function withKey(dbName: string, apiKey = 'sk-test') {
  const db = await openDb(dbName);
  await saveSettings(db, { ...(await getSettings(db)), apiKey });
  db.close();
}

/** Nights with something read, ending last night. */
async function activeNights(dbName: string, count: number) {
  const db = await openDb(dbName);
  for (let i = 1; i <= count; i++) await putNight(db, { ...emptyNight(addNights('2026-12-25', -i), null), ideasRead: 1 });
  db.close();
}

const storyIds = (items: FeedItem[], kind: FeedItem['kind']) =>
  items.filter((i) => i.kind === kind).map((i) => (i as { story: Story }).story.id);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useStudyBuddy', () => {
  it('Review Focus 1 + 2: works offline with no key, scores proper reads only, and never stalls', async () => {
    const { result, gen } = setup();
    await ready(result);
    expect(result.current.needsTrackPick).toBe(true);
    expect(result.current.suggestedTrack).toBe('psychology');
    expect(result.current.track).toBeNull();
    expect(result.current.deeperState).toBe('unavailable');

    await act(() => result.current.pickTrack('psychology'));
    expect(result.current.needsTrackPick).toBe(false);
    expect(result.current.suggestedTrack).toBeNull();
    expect(result.current.week).toBe(1);
    expect(result.current.trackNight).toBe(1);
    act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(3);
    expect(result.current.items[0]).toMatchObject({ kind: 'story', story: { subject: 'psychology', origin: 'library' } });
    expect(result.current.lastAiError).toBeNull();

    // Library stories are four pages, so a proper read times four pages.
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    expect(result.current.pointsTonight).toBe(10);
    await act(() => result.current.onStoryRead(trail[1], SKIM));
    expect(result.current.pointsTonight).toBe(10);
    expect(result.current.streak).toBe(1);
    expect(result.current.progress.find((p) => p.storyId === trail[1].id)?.readNight).toBe('2026-12-25');
    expect(result.current.nights[0]).toMatchObject({ night: '2026-12-25', ideasRead: 1, trackSubject: 'psychology' });

    for (let i = 0; i < 20; i++) act(() => result.current.loadMore());
    const items = result.current.items;
    expect(items).toHaveLength(63);
    expect(items.every((i) => i !== undefined)).toBe(true);
    // Fresh stories never repeat, there's no backup nag on a first night, and reruns take over at the end.
    const fresh = storyIds(items, 'story');
    expect(new Set(fresh).size).toBe(fresh.length);
    expect(items.filter((i) => i.kind === 'backup-reminder')).toHaveLength(0);
    expect(items.at(-1)!.kind).toBe('rerun');
    expect(result.current.noNewStories).toBe(true);
    expect(result.current.lastAiError).toBeNull();
    // No key: the AI is never asked.
    expect(gen.generateTrailStory).not.toHaveBeenCalled();
  });

  it('asks a due quiz as the 4th item the next night, and scores the answer', async () => {
    const dbName = newDbName();
    const first = setup({ dbName });
    await ready(first.result);
    await act(() => first.result.current.pickTrack('psychology'));
    act(() => first.result.current.loadMore());
    await act(() => first.result.current.onStoryRead(trail[0], PROPER));
    first.unmount();

    const { result } = setup({ dbName, now: () => START + NIGHT_MS });
    await ready(result);
    expect(result.current.needsTrackPick).toBe(false);
    expect(result.current.trackNight).toBe(2);
    expect(result.current.pointsTonight).toBe(0);
    expect(result.current.streak).toBe(1);
    act(() => result.current.loadMore());
    act(() => result.current.loadMore());
    const items = result.current.items;
    expect(items[3]).toMatchObject({ kind: 'quiz', story: { id: trail[0].id } });
    expect((items[3] as { options: string[] }).options.sort()).toEqual([trail[0].quiz.answer, ...trail[0].quiz.wrong].sort());
    expect(storyIds(items, 'story')).not.toContain(trail[0].id);
    expect(items.filter((i) => i.kind === 'quiz')).toHaveLength(1);

    await act(() => result.current.onQuizAnswer(trail[0], true));
    expect(result.current.pointsTonight).toBe(25);
    expect(result.current.progress.find((p) => p.storyId === trail[0].id)).toMatchObject({ box: 1, lastQuizNight: '2026-12-26' });
    expect(result.current.pendingBadges).toContain('pole-position');
    expect(result.current.unlockedBadges).toContain('pole-position');
    act(() => result.current.dismissBadge('pole-position'));
    expect(result.current.pendingBadges).not.toContain('pole-position');
    const db = await openDb(dbName);
    expect(await getMeta(db, 'quizRunAllTime')).toBe(1);
    db.close();
  });

  it('needs a new track after 7 nights, suggesting a different subject', async () => {
    const dbName = newDbName();
    const first = setup({ dbName });
    await ready(first.result);
    await act(() => first.result.current.pickTrack('psychology'));
    first.unmount();

    const late = setup({ dbName, now: () => START + 6 * NIGHT_MS });
    await ready(late.result);
    expect(late.result.current.needsTrackPick).toBe(false);
    expect(late.result.current.trackNight).toBe(7);
    late.unmount();

    const { result } = setup({ dbName, now: () => START + 9 * NIGHT_MS });
    await ready(result);
    expect(result.current.needsTrackPick).toBe(true);
    expect(result.current.trackNight).toBe(7);
    expect(result.current.suggestedTrack).not.toBeNull();
    expect(result.current.suggestedTrack).not.toBe('psychology');

    await act(() => result.current.pickTrack('history'));
    expect(result.current.needsTrackPick).toBe(false);
    expect(result.current.track).toEqual({
      current: { subject: 'history', startNight: '2027-01-03' },
      history: [{ subject: 'psychology', startNight: '2026-12-25' }],
    });
    expect(result.current.week).toBe(2);
    expect(result.current.trackNight).toBe(1);
    act(() => result.current.loadMore());
    expect(result.current.items[0]).toMatchObject({ kind: 'story', story: { subject: 'history' } });
  });

  it('saves stories and reruns saved ones first', async () => {
    const { result } = setup();
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    await act(() => result.current.onStoryRead(trail[1], PROPER));
    await act(() => result.current.toggleSave(trail[1]));
    expect(result.current.saved(trail[1].id)).toBe(true);
    expect(result.current.saved(trail[0].id)).toBe(false);
    await act(() => result.current.toggleSave(trail[0]));
    await act(() => result.current.toggleSave(trail[0]));
    expect(result.current.saved(trail[0].id)).toBe(false);

    for (let i = 0; i < 6; i++) act(() => result.current.loadMore());
    const reruns = storyIds(result.current.items, 'rerun');
    expect(reruns.slice(0, 2)).toEqual([trail[1].id, trail[0].id]);
  });

  it('shows one pit stop after 30 minutes of use, with its numbers filled in', async () => {
    let now = START;
    const { result } = setup({ now: () => now });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    for (let m = 0; m <= 31; m += 5) {
      now = START + m * 60_000;
      act(() => result.current.onActivity());
    }
    now = START + 31 * 60_000;
    act(() => result.current.onActivity());
    act(() => result.current.loadMore());
    expect(result.current.items[0]).toEqual({ kind: 'pitstop', minutes: 31, ideasTonight: 1 });
    act(() => result.current.loadMore());
    expect(result.current.items.filter((i) => i.kind === 'pitstop')).toHaveLength(1);
  });

  it('shows the backup reminder at most once a night, even after a restart, and not after an export', async () => {
    const dbName = newDbName();
    await activeNights(dbName, 7);
    const first = setup({ dbName });
    await ready(first.result);
    await act(() => first.result.current.pickTrack('psychology'));
    for (let i = 0; i < 3; i++) act(() => first.result.current.loadMore());
    expect(first.result.current.items.filter((i) => i.kind === 'backup-reminder')).toHaveLength(1);
    // Let the fire-and-forget write land.
    await waitFor(async () => {
      const db = await openDb(dbName);
      const night = await getMeta(db, 'backupReminderNight');
      db.close();
      expect(night).toBe('2026-12-25');
    });
    first.unmount();

    const again = setup({ dbName });
    await ready(again.result);
    for (let i = 0; i < 3; i++) act(() => again.result.current.loadMore());
    expect(again.result.current.items.some((i) => i.kind === 'backup-reminder')).toBe(false);
    again.unmount();

    const exported = setup({ dbName, now: () => START + NIGHT_MS });
    await ready(exported.result);
    const file = await act(() => exported.result.current.exportBackup());
    expect(file?.app).toBe('study-buddy');
    expect(exported.result.current.settings.lastExportNight).toBe('2026-12-26');
    for (let i = 0; i < 3; i++) act(() => exported.result.current.loadMore());
    expect(exported.result.current.items.some((i) => i.kind === 'backup-reminder')).toBe(false);
  });

  it('waits for 7 nights with activity before the first backup reminder', async () => {
    const dbName = newDbName();
    await activeNights(dbName, 6);
    const { result } = setup({ dbName });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    for (let i = 0; i < 3; i++) act(() => result.current.loadMore());
    expect(result.current.items.some((i) => i.kind === 'backup-reminder')).toBe(false);
    // Tonight's first proper read makes the seventh.
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    for (let i = 0; i < 3; i++) act(() => result.current.loadMore());
    expect(result.current.items.filter((i) => i.kind === 'backup-reminder')).toHaveLength(1);
  });

  it('rejects a bad backup and keeps data; resets to a first run', async () => {
    const { result } = setup();
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    const bad = await act(() => result.current.importBackup({ app: 'other' }));
    expect(bad).toEqual({ ok: false, error: "This isn't a Study Buddy backup." });
    expect(result.current.pointsTonight).toBe(10);

    const file = await act(() => result.current.exportBackup());
    await act(() => result.current.resetAll());
    expect(result.current.needsTrackPick).toBe(true);
    expect(result.current.track).toBeNull();
    expect(result.current.items).toEqual([]);
    expect(result.current.pointsTonight).toBe(0);
    expect(result.current.progress).toEqual([]);

    expect(await act(() => result.current.importBackup(file))).toEqual({ ok: true });
    expect(result.current.pointsTonight).toBe(10);
    expect(result.current.track?.current.subject).toBe('psychology');
  });

  it('an import waits for the prefetch in flight, then shows a fresh feed from the imported data', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const gen = offline();
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => (release = resolve));
    const order: string[] = [];
    gen.generateTrailStory.mockImplementationOnce(async () => {
      await blocked;
      order.push('prefetch settled');
      return { ok: true, story: { ...trail[0], id: 'ai-stale', topic: 'Stale', origin: 'ai' as const, createdAt: 1 }, usage };
    });
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('history'));
    const file = await act(() => result.current.prepareBackup());
    await act(() => result.current.pickTrack('psychology'));
    for (const s of trail) await act(() => result.current.onStoryRead(s, SKIM));
    act(() => result.current.loadMore());
    await waitFor(() => expect(gen.generateTrailStory).toHaveBeenCalledTimes(1));
    expect(result.current.items).toHaveLength(3);

    let imported: Promise<unknown> = Promise.resolve();
    act(() => {
      imported = result.current.importBackup(file).then(() => void order.push('imported'));
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(order).toEqual([]); // still waiting for the prefetch
    release();
    await act(async () => void (await imported));
    expect(order).toEqual(['prefetch settled', 'imported']);

    expect(result.current.items).toEqual([]);
    expect(result.current.track?.current.subject).toBe('history');
    expect(result.current.progress).toEqual([]);
    act(() => result.current.loadMore());
    expect(result.current.items[0]).toMatchObject({ kind: 'story', story: { subject: 'history' } });
    const db = await openDb(dbName);
    const stories = await db.getAll('stories');
    db.close();
    expect(stories.map((x) => x.id)).not.toContain('ai-stale');
  });

  it('Review Focus 2: with a key and Claude failing, the error shows and the feed carries on', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const { result, gen } = setup({ dbName });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    act(() => result.current.loadMore());
    await waitFor(() => expect(result.current.lastAiError).toBe("Couldn't reach Claude. Will try again soon."));
    // The library trail is still full, so tonight's news is what gets asked for.
    expect(gen.generateNews).toHaveBeenCalled();
    for (let i = 0; i < 5; i++) act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(18);
    expect(result.current.deeperState).toBe('idle');
  });

  it('survives a prefetcher that rejects', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const gen = offline();
    gen.generateNews.mockImplementation(async () => {
      throw new Error('boom');
    });
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    act(() => result.current.loadMore());
    await waitFor(() => expect(gen.generateNews).toHaveBeenCalled());
    act(() => result.current.loadMore());
    expect(result.current.items).toHaveLength(6);
    // The run settled and the next one starts afresh.
    await waitFor(() => expect(gen.generateNews).toHaveBeenCalledTimes(2));
  });

  it('shows prefetched AI stories once the library trail runs out', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const gen = offline();
    let n = 0;
    gen.generateTrailStory.mockImplementation(async () => ({
      ok: true,
      story: { ...trail[0], id: `ai-trail-${++n}`, topic: `AI ${n}`, origin: 'ai' as const, createdAt: n },
      usage,
    }));
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    for (const s of trail) await act(() => result.current.onStoryRead(s, SKIM));
    expect(result.current.noNewStories).toBe(true);
    act(() => result.current.loadMore());
    await waitFor(() => expect(gen.generateTrailStory).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.spendThisMonth).toBeGreaterThan(0));
    await waitFor(() => expect(result.current.noNewStories).toBe(false));
    for (let i = 0; i < 2; i++) act(() => result.current.loadMore());
    expect(storyIds(result.current.items, 'story')).toEqual(expect.arrayContaining(['ai-trail-1', 'ai-trail-2']));
  });

  it('opens a deeper story right after its source, scoring once per story', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const gen = offline();
    gen.generateDeeper.mockImplementation(async (_c, a) => ({
      ok: true,
      story: deeperStory(a.story),
      usage,
    }));
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    act(() => result.current.loadMore());
    const before = result.current.items.map((i) => i);
    const source = (before[1] as { story: Story }).story;

    expect(await act(() => result.current.openDeeper(source))).toBe('added');
    const items = result.current.items;
    expect(items).toHaveLength(4);
    expect(items[2]).toEqual({ kind: 'story', story: deeperStory(source) });
    expect([items[0], items[1], items[3]]).toEqual(before);
    expect(result.current.deeperState).toBe('idle');
    expect(result.current.pointsTonight).toBe(5);
    expect(result.current.progress.find((p) => p.storyId === source.id)?.deeperOpened).toBe(true);
    expect(result.current.spendThisMonth).toBeGreaterThan(0);
    const { seenTopics, allTopics } = gen.generateDeeper.mock.calls[0]![1];
    expect(seenTopics).toContain(trail[5].topic);
    const psych = new Set([...library.byId.values()].filter((x) => x.subject === 'psychology').map((x) => x.topic));
    expect(seenTopics.every((t) => psych.has(t))).toBe(true);
    expect(allTopics!.length).toBeGreaterThanOrEqual(library.byId.size);

    // Again on the same story: another story, no more points.
    gen.generateDeeper.mockImplementationOnce(async () => ({ ok: true, story: { ...deeperStory(source), id: 'x2', topic: 'x2' }, usage }));
    await act(() => result.current.openDeeper(source));
    expect(result.current.items).toHaveLength(5);
    expect(result.current.pointsTonight).toBe(5);
  });

  it('a failed deeper call goes back to idle and inserts nothing', async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const { result, gen } = setup({ dbName });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    act(() => result.current.loadMore());
    expect(await act(() => result.current.openDeeper(trail[0]))).toBe('failed');
    expect(gen.generateDeeper).toHaveBeenCalledTimes(1);
    expect(result.current.items).toHaveLength(3);
    expect(result.current.deeperState).toBe('idle');
    expect(result.current.pointsTonight).toBe(0);
  });

  it('a rejected key on Go deeper pauses the AI and says why, as the prefetcher does', async () => {
    const dbName = newDbName();
    await withKey(dbName, 'sk-bad');
    const gen = offline();
    gen.generateDeeper.mockResolvedValue({ ok: false, reason: 'auth' });
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    expect(await act(() => result.current.openDeeper(trail[0]))).toBe('failed');
    expect(result.current.lastAiError).toBe('Claude rejected the key. Check it in Settings.');
    expect(result.current.deeperState).toBe('unavailable');
    const db = await openDb(dbName);
    expect(await getMeta(db, 'aiPausedReason')).toEqual({ reason: 'auth', keyHash: fingerprint('sk-bad') });
    db.close();
  });

  it("deeper is unavailable once tonight's AI limit is reached, until the next night", async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const db = await openDb(dbName);
    await setMeta(db, 'spendNight', { night: '2026-12-25', gbp: 0.5 });
    db.close();
    const first = setup({ dbName });
    await ready(first.result);
    expect(first.result.current.deeperState).toBe('unavailable');
    expect(first.result.current.aiLimitReached).toBe(true);
    await act(() => first.result.current.pickTrack('psychology'));
    act(() => first.result.current.loadMore());
    expect(first.result.current.items).toHaveLength(3); // the feed carries on from the library
    await act(() => first.result.current.openDeeper(trail[0]));
    expect(first.gen.generateDeeper).not.toHaveBeenCalled();
    first.unmount();

    const { result } = setup({ dbName, now: () => START + NIGHT_MS });
    await ready(result);
    expect(result.current.deeperState).toBe('idle');
    expect(result.current.aiLimitReached).toBe(false);
  });

  it("a deeper call's cost counts towards tonight's limit", async () => {
    const dbName = newDbName();
    await withKey(dbName);
    const gen = offline();
    gen.generateDeeper.mockImplementation(async (_c, a) => ({
      ok: true,
      story: deeperStory(a.story),
      usage: { input_tokens: 0, output_tokens: 70_000 }, // about 55p
    }));
    const { result } = setup({ dbName, generate: gen });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    act(() => result.current.loadMore());
    await act(() => result.current.openDeeper(trail[0]));
    expect(result.current.deeperState).toBe('unavailable');
    expect(result.current.aiLimitReached).toBe(true);
  });

  it('deeper is unavailable when the AI is paused for this key, or offline', async () => {
    const dbName = newDbName();
    await withKey(dbName, 'sk-bad');
    const db = await openDb(dbName);
    await setMeta(db, 'aiPausedReason', { reason: 'auth', keyHash: fingerprint('sk-bad') });
    db.close();
    const { result, gen } = setup({ dbName });
    await ready(result);
    expect(result.current.deeperState).toBe('unavailable');
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.openDeeper(trail[0]));
    expect(gen.generateDeeper).not.toHaveBeenCalled();

    // A new key lifts the pause.
    await act(() => result.current.saveSettings({ ...result.current.settings, apiKey: 'sk-good' }));
    await waitFor(() => expect(result.current.deeperState).toBe('idle'));

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current.deeperState).toBe('unavailable');
  });

  it('scores only the first proper read of a story', async () => {
    const { result } = setup();
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    await act(() => result.current.onStoryRead(trail[0], PROPER));
    expect(result.current.pointsTonight).toBe(10);
    expect(result.current.nights[0].ideasRead).toBe(1);
  });

  it('scores a proper read after a skim, and schedules its first quiz', async () => {
    const { result } = setup();
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(() => result.current.onStoryRead(trail[1], SKIM));
    expect(result.current.pointsTonight).toBe(0);
    await act(() => result.current.onStoryRead(trail[1], PROPER));
    expect(result.current.pointsTonight).toBe(10);
    expect(result.current.progress.find((p) => p.storyId === trail[1].id)).toMatchObject({
      readNight: '2026-12-25',
      dueNight: '2026-12-26',
    });
    await act(() => result.current.onStoryRead(trail[1], PROPER));
    expect(result.current.pointsTonight).toBe(10);
  });

  it('scores a quiz answer once a night', async () => {
    const dbName = newDbName();
    const first = setup({ dbName });
    await ready(first.result);
    await act(() => first.result.current.pickTrack('psychology'));
    await act(() => first.result.current.onStoryRead(trail[0], PROPER));
    first.unmount();

    const { result } = setup({ dbName, now: () => START + NIGHT_MS });
    await ready(result);
    await act(() => result.current.onQuizAnswer(trail[0], true));
    await act(() => result.current.onQuizAnswer(trail[0], false));
    expect(result.current.pointsTonight).toBe(25);
    expect(result.current.progress.find((p) => p.storyId === trail[0].id)?.box).toBe(1);
  });

  it('a reset during a scoring write leaves the database empty', async () => {
    const dbName = newDbName();
    const { result } = setup({ dbName });
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    await act(async () => {
      const read = result.current.onStoryRead(trail[0], PROPER);
      const reset = result.current.resetAll();
      await Promise.all([read, reset]);
    });
    expect(result.current.pointsTonight).toBe(0);
    expect(result.current.progress).toEqual([]);
    const db = await openDb(dbName);
    const counts = await Promise.all(
      (['stories', 'progress', 'nights', 'meta'] as const).map((store) => db.count(store)),
    );
    db.close();
    expect(counts).toEqual([0, 0, 0, 0]);
  });

  it('a failing action resolves, and warns without story text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = setup();
    await ready(result);
    await act(() => result.current.pickTrack('psychology'));
    const broken = { ...trail[0], explain: undefined } as unknown as Story;
    await act(async () => {
      await expect(result.current.onStoryRead(broken, PROPER)).resolves.toBeUndefined();
      await expect(result.current.toggleSave(null as unknown as Story)).resolves.toBeUndefined();
    });
    expect(warn).toHaveBeenCalled();
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).not.toContain(trail[0].hook);
    expect(logged).not.toContain(trail[0].id);
  });

  it('rolls over to a new night at 4am while open', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      let now = START;
      const { result } = setup({ now: () => now });
      // Testing Library's waitFor polls with setInterval, which is faked here.
      await vi.waitFor(() => expect(result.current.ready).toBe(true));
      await act(() => result.current.pickTrack('psychology'));
      await act(() => result.current.onStoryRead(trail[0], PROPER));
      expect(result.current.pointsTonight).toBe(10);
      now = new Date('2026-12-26T03:59:00').getTime();
      act(() => vi.advanceTimersByTime(60_000));
      expect(result.current.pointsTonight).toBe(10);
      now = new Date('2026-12-26T04:01:00').getTime();
      act(() => vi.advanceTimersByTime(60_000));
      expect(result.current.pointsTonight).toBe(0);
      expect(result.current.trackNight).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('prepareBackup builds a file without counting as an export; markExported records it', async () => {
    const { result } = setup();
    await ready(result);
    let file: unknown;
    await act(async () => void (file = await result.current.prepareBackup()));
    expect(file).toMatchObject({ app: 'study-buddy' });
    expect(result.current.settings.lastExportNight).toBeNull();
    await act(() => result.current.markExported());
    expect(result.current.settings.lastExportNight).toBe('2026-12-25');
  });
});
