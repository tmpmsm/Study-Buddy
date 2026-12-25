import type Anthropic from '@anthropic-ai/sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as generate from '../../src/ai/generate';
import { createPrefetcher, type PrefetchState } from '../../src/ai/prefetch';
import { loadLibrary } from '../../src/content/library';
import { SUBJECTS } from '../../src/domain/subjects';
import type { Progress, Story, StorySubject, SubjectId } from '../../src/domain/types';
import type { SBDB } from '../../src/storage/db';
import { allAiStories, getMeta, putAiStory, putProgress, saveSettings, setMeta } from '../../src/storage/repo';
import { defaults, freshDb, prog, story as baseStory } from '../storage/fixtures';

const library = loadLibrary();
const client = {} as Anthropic;
const usage = { input_tokens: 1000, output_tokens: 1000 };
const NIGHT = '2026-12-25';

const trail = library.trails.psychology!;
const allLibraryIdsFor = (s: SubjectId) =>
  new Set([...library.trails[s]!, ...library.crossovers[s]!].map((x) => x.id));
/** Every trail story is seen; the library crossovers are not. */
const trailSeen = () => new Set(trail.map((s) => s.id));

let count = 0;
function aiStory(subject: StorySubject, extra: Partial<Story> = {}): Story {
  count += 1;
  return {
    ...baseStory,
    id: `ai-${count}`,
    topic: `AI topic ${count}`,
    subject,
    linkedFrom: undefined,
    createdAt: count,
    ...extra,
  };
}

function stubs() {
  return {
    generateTrailStory: vi.fn(
      async (_c: Anthropic, a: Parameters<typeof generate.generateTrailStory>[1]): Promise<generate.GenResult> => ({
        ok: true,
        story: aiStory(a.subject),
        usage,
      }),
    ),
    generateCrossover: vi.fn(
      async (_c: Anthropic, a: Parameters<typeof generate.generateCrossover>[1]): Promise<generate.GenResult> => ({
        ok: true,
        story: aiStory(a.to, { crossover: true, linkedFrom: a.fromTopic }),
        usage,
      }),
    ),
    generateNews: vi.fn<typeof generate.generateNews>(async () => ({
      ok: true,
      stories: [aiStory('news'), aiStory('news')],
      usage,
    })),
    generateDeeper: vi.fn<typeof generate.generateDeeper>(),
  };
}

let db: SBDB;
let gen: ReturnType<typeof stubs>;
let clientFor: ReturnType<typeof vi.fn<(key: string) => Anthropic>>;
let pf: ReturnType<typeof createPrefetcher>;

const state: PrefetchState = {
  apiKey: 'key',
  track: { current: { subject: 'psychology', startNight: '2026-12-21' }, history: [] },
  night: NIGHT,
  seen: new Set<string>(),
};
const needsTrail = (): PrefetchState => ({ ...state, seen: allLibraryIdsFor('psychology') });
const psychTrail = async () => (await allAiStories(db)).filter((s) => s.subject === 'psychology' && !s.crossover);

beforeEach(async () => {
  db = await freshDb();
  gen = stubs();
  clientFor = vi.fn((_key: string) => client);
  pf = createPrefetcher({ db, library, generate: gen as unknown as typeof generate, clientFor, now: () => 0 });
});

describe('prefetch', () => {
  it('does nothing without a key', async () => {
    await pf.run({ ...needsTrail(), apiKey: '' });
    expect(clientFor).not.toHaveBeenCalled();
    expect(gen.generateTrailStory).not.toHaveBeenCalled();
    expect(gen.generateNews).not.toHaveBeenCalled();
  });

  it('leaves the trail alone while the library has three unseen', async () => {
    await pf.run(state);
    expect(clientFor).toHaveBeenCalledWith('key');
    expect(gen.generateTrailStory).not.toHaveBeenCalled();
    expect(gen.generateCrossover).not.toHaveBeenCalled();
  });

  it('counts unseen library and AI stories together', async () => {
    await putAiStory(db, aiStory('psychology'));
    await pf.run({ ...state, seen: new Set(trail.slice(1).map((s) => s.id)) });
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(1);
  });

  it('fills three trail stories and fetches news once a night', async () => {
    await pf.run(needsTrail());
    expect(await psychTrail()).toHaveLength(3);
    expect(gen.generateDeeper).not.toHaveBeenCalled();
    expect(gen.generateNews).toHaveBeenCalledTimes(1);
    expect((await allAiStories(db)).filter((s) => s.subject === 'news')).toHaveLength(2);
    expect(await getMeta(db, 'newsNight')).toBe(NIGHT);
    await pf.run(needsTrail());
    expect(gen.generateNews).toHaveBeenCalledTimes(1);
    await pf.run({ ...needsTrail(), night: '2026-12-26' });
    expect(gen.generateNews).toHaveBeenCalledTimes(2);
  });

  it('passes every known topic for the repeat check, the subject\'s in the prompt, and the last five trail topics', async () => {
    await pf.run(needsTrail());
    const [first, second] = gen.generateTrailStory.mock.calls.map((c) => c[1]);
    expect(first.recentTopics).toEqual(trail.slice(-5).map((s) => s.topic));
    expect(first.allTopics).toEqual(expect.arrayContaining([...library.byId.values()].map((s) => s.topic)));
    const psychTopics = [...library.byId.values()].filter((s) => s.subject === 'psychology').map((s) => s.topic);
    expect([...first.seenTopics].sort()).toEqual([...psychTopics].sort());
    const made = (await psychTrail()).sort((a, b) => a.createdAt - b.createdAt)[0];
    expect(second.recentTopics).toEqual([...trail.slice(-4).map((s) => s.topic), made.topic]);
    expect(second.seenTopics[0]).toBe(made.topic); // most recent first
    expect(second.allTopics).toContain(made.topic);
  });

  it('caps the prompt topics at 150, most recent first, keeping the full list for the repeat check', async () => {
    for (let i = 0; i < 200; i++) await putAiStory(db, aiStory('psychology', { topic: `Old psych ${i}`, createdAt: 1000 + i }));
    await putAiStory(db, aiStory('economics', { topic: 'Econ idea', createdAt: 5000 }));
    await pf.run({ ...needsTrail(), seen: new Set([...allLibraryIdsFor('psychology'), ...(await allAiStories(db)).map((s) => s.id)]) });
    const call = gen.generateTrailStory.mock.calls[0][1];
    expect(call.seenTopics).toHaveLength(150);
    expect(call.seenTopics[0]).toBe('Old psych 199');
    expect(call.seenTopics).not.toContain('Econ idea');
    expect(call.allTopics).toContain('Econ idea');
    expect(call.allTopics).toContain('Old psych 0');
  });

  it('sends a crossover the topics of both subjects, and news only the last 30 nights of news', async () => {
    const now = Date.UTC(2026, 11, 25, 21);
    pf = createPrefetcher({ db, library, generate: gen as unknown as typeof generate, clientFor, now: () => now });
    await putAiStory(db, aiStory('news', { topic: 'Recent news', createdAt: now - 29 * 86_400_000 }));
    await putAiStory(db, aiStory('news', { topic: 'Old news', createdAt: now - 31 * 86_400_000 }));
    await pf.run({ ...state, seen: allLibraryIdsFor('psychology') });
    const cross = gen.generateCrossover.mock.calls[0][1];
    const known = [...library.byId.values(), ...(await allAiStories(db))];
    const subjects = new Set(cross.seenTopics.map((t) => known.find((s) => s.topic === t)?.subject));
    expect([...subjects].every((x) => x === 'psychology' || x === cross.to)).toBe(true);
    expect(subjects).toContain(cross.to);
    const news = gen.generateNews.mock.calls[0][1];
    expect(news.seenTopics).toEqual(['Recent news']);
    expect(news.allTopics).toEqual(expect.arrayContaining(['Recent news', 'Old news']));
  });

  it("makes no calls once tonight's spend has reached the cap", async () => {
    await setMeta(db, 'spendNight', { night: NIGHT, gbp: 0.5 });
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).not.toHaveBeenCalled();
    expect(gen.generateCrossover).not.toHaveBeenCalled();
    expect(gen.generateNews).not.toHaveBeenCalled();
    expect(await getMeta(db, 'lastAiError')).toBeUndefined();
  });

  it('stops at the cap partway through a run, counting failures too', async () => {
    const costly = { input_tokens: 0, output_tokens: 30_000 }; // about 24p a call
    gen.generateTrailStory.mockResolvedValueOnce({ ok: false, reason: 'invalid', usage: costly });
    gen.generateTrailStory.mockResolvedValue({ ok: true, story: aiStory('psychology'), usage: costly });
    await pf.run(needsTrail());
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(3);
    expect(gen.generateCrossover).not.toHaveBeenCalled();
    expect(gen.generateNews).not.toHaveBeenCalled();
    expect((await getMeta<{ night: string; gbp: number }>(db, 'spendNight'))!.gbp).toBeGreaterThanOrEqual(0.5);
  });

  it('starts a new night with a fresh spend cap', async () => {
    await setMeta(db, 'spendNight', { night: '2026-12-24', gbp: 3 });
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(3);
    expect(await getMeta(db, 'spendNight')).toEqual({ night: NIGHT, gbp: expect.any(Number) });
  });

  it('orders recent topics by when they were read', async () => {
    const read = (s: Story, readNight: string): Progress => ({ ...prog, storyId: s.id, readNight, lastSeenAt: 1 });
    await putProgress(db, read(trail[0], '2026-12-24'));
    await pf.run(needsTrail());
    expect(gen.generateTrailStory.mock.calls[0][1].recentTopics.at(-1)).toBe(trail[0].topic);
  });

  it('writes a crossover into an enabled neighbour, rotating by night', async () => {
    const seen = allLibraryIdsFor('psychology');
    const neighbours = SUBJECTS.psychology.neighbours;
    const days = Date.UTC(2026, 11, 25) / 86_400_000;
    await pf.run({ ...state, seen });
    expect(gen.generateCrossover).toHaveBeenCalledTimes(1);
    expect(gen.generateCrossover.mock.calls[0][1]).toMatchObject({
      from: 'psychology',
      to: neighbours[days % 3],
      fromTopic: trail[0].topic,
    });
    await pf.run({ ...state, seen });
    expect(gen.generateCrossover).toHaveBeenCalledTimes(1); // one is ready
  });

  it('uses the last read trail topic and skips disabled neighbours', async () => {
    const [off1, off2, on] = SUBJECTS.psychology.neighbours;
    await saveSettings(db, { ...defaults, disabledSubjects: [off1, off2] });
    await putProgress(db, { ...prog, storyId: trail[3].id, readNight: '2026-12-22' });
    await putProgress(db, { ...prog, storyId: trail[1].id, readNight: '2026-12-23' });
    await pf.run(needsTrail());
    expect(gen.generateCrossover.mock.calls[0][1]).toMatchObject({ to: on, fromTopic: trail[1].topic });
  });

  it('ignores a ready crossover into a disabled subject, as the feed does', async () => {
    const target = library.crossovers.psychology![0].subject as SubjectId;
    await saveSettings(db, { ...defaults, disabledSubjects: [target] });
    await pf.run({ ...state, seen: trailSeen() });
    expect(gen.generateCrossover).toHaveBeenCalledTimes(1);
    expect(gen.generateCrossover.mock.calls[0][1].to).not.toBe(target);
  });

  it('skips the crossover when every neighbour is disabled', async () => {
    await saveSettings(db, { ...defaults, disabledSubjects: [...SUBJECTS.psychology.neighbours] });
    await pf.run(needsTrail());
    expect(gen.generateCrossover).not.toHaveBeenCalled();
    expect(gen.generateNews).toHaveBeenCalledTimes(1);
  });

  it('adds up spend for the month, including failed calls', async () => {
    gen.generateTrailStory.mockResolvedValue({ ok: false, reason: 'invalid', usage });
    await setMeta(db, 'spend', { '2026-11': 1 });
    await pf.run({ ...state, seen: trailSeen() });
    const spend = (await getMeta<Record<string, number>>(db, 'spend'))!;
    const perCall = ((1000 * 2 + 1000 * 10) / 1_000_000) * 0.79;
    expect(spend['2026-11']).toBe(1);
    expect(spend['2026-12']).toBeCloseTo(perCall * 3); // two trail tries and the news
    expect((await getMeta<{ night: string; gbp: number }>(db, 'spendNight'))!.gbp).toBeCloseTo(perCall * 3);
  });

  it('pauses on a rejected key until the key changes', async () => {
    gen.generateTrailStory.mockResolvedValue({ ok: false, reason: 'auth', usage });
    await pf.run(needsTrail());
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(1);
    expect(gen.generateCrossover).not.toHaveBeenCalled();
    expect(gen.generateNews).not.toHaveBeenCalled();
    expect(await getMeta(db, 'lastAiError')).toBe('Claude rejected the key. Check it in Settings.');
    expect(JSON.stringify(await getMeta(db, 'aiPausedReason'))).toContain('auth');
    expect(JSON.stringify(await getMeta(db, 'aiPausedReason'))).not.toContain('"key"');
    await pf.run({ ...needsTrail(), apiKey: 'new-key' });
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['rate', 'Claude is busy. Will try again soon.'],
    ['network', "Couldn't reach Claude. Will try again soon."],
    ['other', "Claude didn't work just now. Will try again soon."],
  ] as const)('stops the run on %s and clears the message after a success', async (reason, message) => {
    gen.generateTrailStory.mockResolvedValueOnce({ ok: false, reason });
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(1);
    expect(gen.generateNews).not.toHaveBeenCalled();
    expect(await getMeta(db, 'lastAiError')).toBe(message);
    await pf.run(needsTrail());
    expect(await psychTrail()).toHaveLength(3);
    expect(await getMeta(db, 'lastAiError')).toBeNull();
  });

  it.each(['invalid', 'duplicate', 'refusal'] as const)('tries a %s slot twice, then moves on', async (reason) => {
    gen.generateTrailStory.mockResolvedValue({ ok: false, reason });
    gen.generateCrossover.mockResolvedValue({ ok: false, reason });
    gen.generateNews.mockResolvedValue({ ok: false, reason });
    await pf.run(needsTrail());
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(2);
    expect(gen.generateCrossover).toHaveBeenCalledTimes(2);
    expect(gen.generateNews).toHaveBeenCalledTimes(2);
    expect(await getMeta(db, 'newsNight')).toBe(NIGHT); // two failures use up tonight's news
  });

  const failing = { ok: false, reason: 'invalid' } as const;

  it('stops asking for news after two failures, across runs', async () => {
    gen.generateNews.mockResolvedValue({ ok: false, reason: 'other' });
    await pf.run(state);
    expect(await getMeta(db, 'newsNight')).toBeUndefined();
    await pf.run(state);
    expect(await getMeta(db, 'newsNight')).toBe(NIGHT);
    await pf.run(state);
    expect(gen.generateNews).toHaveBeenCalledTimes(2);
  });

  it('counts a network failure that was still billed', async () => {
    // The news fallback: the search was paid for, then the connection dropped.
    gen.generateNews.mockResolvedValue({ ok: false, reason: 'network', usage });
    for (let i = 0; i < 3; i++) await pf.run(state);
    expect(gen.generateNews).toHaveBeenCalledTimes(2);
    expect(await getMeta(db, 'aiFailures')).toEqual({ night: NIGHT, trail: 0, crossover: 0, news: 2 });
    expect(await getMeta(db, 'newsNight')).toBe(NIGHT);
  });

  it.each(['rate', 'network'] as const)('does not count %s failures, so news still arrives later', async (reason) => {
    for (let i = 0; i < 3; i++) gen.generateNews.mockResolvedValueOnce({ ok: false, reason });
    for (let i = 0; i < 3; i++) await pf.run(state);
    expect(await getMeta(db, 'aiFailures')).toBeUndefined();
    expect(await getMeta(db, 'newsNight')).toBeUndefined();
    await pf.run(state);
    expect(gen.generateNews).toHaveBeenCalledTimes(4);
    expect(await getMeta(db, 'newsNight')).toBe(NIGHT);
    expect((await allAiStories(db)).filter((s) => s.subject === 'news')).toHaveLength(2);
  });

  it.each(['invalid', 'duplicate', 'refusal', 'other'] as const)(
    'stops the trail after four %s failures, across runs',
    async (reason) => {
      gen.generateTrailStory.mockResolvedValue({ ok: false, reason });
      for (let i = 0; i < 6; i++) await pf.run(needsTrail());
      expect(gen.generateTrailStory).toHaveBeenCalledTimes(4);
      // The other slots still get their turn.
      expect(gen.generateCrossover).toHaveBeenCalledTimes(1);
      expect(gen.generateNews).toHaveBeenCalledTimes(1);
    },
  );

  it('stops the crossover after four failures, across runs', async () => {
    gen.generateCrossover.mockResolvedValue(failing);
    for (let i = 0; i < 4; i++) await pf.run(needsTrail());
    expect(gen.generateCrossover).toHaveBeenCalledTimes(4);
    expect(gen.generateNews).toHaveBeenCalledTimes(1);
  });

  it('starts a fresh budget on a new night', async () => {
    gen.generateTrailStory.mockResolvedValue(failing);
    gen.generateNews.mockResolvedValue(failing);
    for (let i = 0; i < 3; i++) await pf.run(needsTrail());
    await pf.run({ ...needsTrail(), night: '2026-12-26' });
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(6);
    expect(gen.generateNews).toHaveBeenCalledTimes(4);
    expect(await getMeta(db, 'aiFailures')).toEqual({ night: '2026-12-26', trail: 2, crossover: 0, news: 2 });
  });

  it.each(['new-key', ''])('clears the pause and its message once the key is "%s"', async (apiKey) => {
    gen.generateTrailStory.mockResolvedValueOnce({ ok: false, reason: 'auth' });
    await pf.run(needsTrail());
    expect(await getMeta(db, 'aiFailures')).toBeUndefined(); // the pause covers it
    // Nothing left to ask for, so only the start of the run can clear them.
    await setMeta(db, 'newsNight', NIGHT);
    await pf.run({ ...state, apiKey });
    expect(await getMeta(db, 'aiPausedReason')).toBeNull();
    expect(await getMeta(db, 'lastAiError')).toBeNull();
  });

  it('runs once at a time', async () => {
    const [a, b] = [pf.run(needsTrail()), pf.run(needsTrail())];
    expect(a).toBe(b);
    await Promise.all([a, b]);
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(3);
    expect(gen.generateNews).toHaveBeenCalledTimes(1);
    await pf.run({ ...needsTrail(), night: '2026-12-26' }); // free again
    expect(gen.generateNews).toHaveBeenCalledTimes(2);
  });
});

describe('prefetch guard', () => {
  it('stops before writing once the caller says its data is out of date', async () => {
    let current = true;
    gen.generateTrailStory.mockImplementation(async (_c, a) => {
      current = false;
      return { ok: true, story: aiStory(a.subject), usage };
    });
    await expect(pf.run({ ...needsTrail(), isCurrent: () => current })).rejects.toThrow();
    expect(await allAiStories(db)).toEqual([]);
    expect(await getMeta(db, 'spend')).toBeUndefined();
    expect(gen.generateTrailStory).toHaveBeenCalledTimes(1);
  });

  it('idle() waits for the run in flight and never rejects', async () => {
    let release!: () => void;
    gen.generateTrailStory.mockImplementation(
      () => new Promise((resolve) => (release = () => resolve({ ok: false, reason: 'network' }))),
    );
    const run = pf.run(needsTrail());
    let settled = false;
    const idle = pf.idle().then(() => (settled = true));
    await vi.waitFor(() => expect(gen.generateTrailStory).toHaveBeenCalled());
    expect(settled).toBe(false);
    release();
    await run;
    await idle;
    expect(settled).toBe(true);
    await expect(pf.idle()).resolves.toBeUndefined();
  });
});
