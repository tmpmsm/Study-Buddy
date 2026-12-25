// Keeps a few AI stories ready in the background, so the feed never waits.

import type Anthropic from '@anthropic-ai/sdk';
import type { Library } from '../content/library';
import { pickCrossover } from '../domain/feed';
import { nightsBetween } from '../domain/night';
import { SUBJECTS } from '../domain/subjects';
import type { AiFailures, AiPaused, SpendNight, Story, StorySubject, SubjectId, TrackState } from '../domain/types';
import type { SBDB } from '../storage/db';
import { addSpend as addSpendTo, allAiStories, allProgress, getMeta, getSettings, putAiStory, setMeta, type MetaKey } from '../storage/repo';
import { atSpendCap, costGBP, type Usage } from './cost';
import type { GenFail } from './generate';
import { promptTopics } from './prompts';

export interface PrefetchDeps {
  db: SBDB;
  library: Library;
  generate: typeof import('./generate');
  clientFor: (key: string) => Anthropic;
  now: () => number;
}

export interface PrefetchState {
  apiKey: string;
  track: TrackState;
  night: string;
  seen: Set<string>;
  /** False once the caller's data has gone (e.g. a reset): the run then stops before writing. */
  isCurrent?: () => boolean;
}

const TRAIL_READY = 3;
const ATTEMPTS = 2;
const RECENT_TOPICS = 5;
/** News topics older than this are left out of the news prompt. */
const NEWS_TOPIC_MS = 30 * 86_400_000;
/** Billed but unusable calls allowed per night, so a slot that keeps failing stops costing money. */
const NIGHTLY_FAILURES = { trail: 4, crossover: 4, news: 2 };

type Slot = keyof typeof NIGHTLY_FAILURES;

export const AUTH_MESSAGE = 'Claude rejected the key. Check it in Settings.';
const STOP_MESSAGES = {
  rate: 'Claude is busy. Will try again soon.',
  network: "Couldn't reach Claude. Will try again soon.",
  other: "Claude didn't work just now. Will try again soon.",
};

/** FNV-1a: enough to tell one key from another. crypto.subtle isn't always there. */
export function fingerprint(key: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

type Result = { ok: true; usage: Usage } | GenFail;

export function createPrefetcher(deps: PrefetchDeps): {
  run(state: PrefetchState): Promise<void>;
  idle(): Promise<void>;
} {
  const { db, library, generate, clientFor } = deps;

  // The current run's guard. Runs are single-flight, so one at a time.
  let isCurrent: () => boolean = () => true;
  function guard(): void {
    if (!isCurrent()) throw new Error('Prefetch run is out of date.');
  }
  async function write(key: MetaKey, v: unknown): Promise<void> {
    guard();
    await setMeta(db, key, v);
  }

  async function addSpend(night: string, usage: Usage): Promise<void> {
    guard();
    await addSpendTo(db, night, costGBP(usage));
  }

  const atCap = async (night: string) => atSpendCap(await getMeta<SpendNight>(db, 'spendNight'), night);

  async function failuresOn(night: string): Promise<AiFailures> {
    const stored = await getMeta<AiFailures>(db, 'aiFailures');
    return stored?.night === night ? stored : { night, trail: 0, crossover: 0, news: 0 };
  }

  const spent = async (night: string, slot: Slot) => (await failuresOn(night))[slot] >= NIGHTLY_FAILURES[slot];

  async function addFailure(night: string, slot: Slot): Promise<void> {
    const failures = await failuresOn(night);
    await write('aiFailures', { ...failures, [slot]: failures[slot] + 1 });
    // News is asked for until newsNight says tonight is done.
    if (slot === 'news' && (await spent(night, slot))) await write('newsNight', night);
  }

  /**
   * Fills one slot, trying again if the reply can't be used. `save` gets a good reply.
   * Returns 'stop' when nothing else should be asked for in this run.
   */
  async function fill<R extends Result>(
    state: PrefetchState,
    slot: Slot,
    call: () => Promise<R>,
    save: (reply: Extract<R, { ok: true }>) => Promise<void>,
  ): Promise<'filled' | 'gave-up' | 'stop'> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      // Tonight's spending limit covers every call: nothing more until the next night.
      if (await atCap(state.night)) return 'stop';
      if (await spent(state.night, slot)) break;
      const reply: Result = await call();
      if (reply.usage) await addSpend(state.night, reply.usage);
      if (reply.ok) {
        await save(reply as Extract<R, { ok: true }>);
        await write('lastAiError', null);
        return 'filled';
      }
      if (reply.reason === 'auth') {
        const paused: AiPaused = { reason: 'auth', keyHash: fingerprint(state.apiKey) };
        await write('aiPausedReason', paused);
        await write('lastAiError', AUTH_MESSAGE);
        return 'stop';
      }
      // Only a call that never got through is free; anything billed uses up the budget.
      const free = !reply.usage && (reply.reason === 'rate' || reply.reason === 'network');
      if (!free) await addFailure(state.night, slot);
      if (reply.reason === 'rate' || reply.reason === 'network' || reply.reason === 'other') {
        await write('lastAiError', STOP_MESSAGES[reply.reason]);
        return 'stop';
      }
    }
    return 'gave-up';
  }

  async function prefetch(state: PrefetchState): Promise<void> {
    const { apiKey, night, seen } = state;
    isCurrent = state.isCurrent ?? (() => true);
    const paused = await getMeta<AiPaused | null>(db, 'aiPausedReason');
    const samePausedKey = paused?.keyHash === fingerprint(apiKey);
    // The rejected key has gone, so its pause and message go too.
    if (paused && !samePausedKey) {
      await write('aiPausedReason', null);
      if ((await getMeta(db, 'lastAiError')) === AUTH_MESSAGE) await write('lastAiError', null);
    }
    if (!apiKey || samePausedKey) return;

    const subject = state.track.current.subject;
    const client = clientFor(apiKey);
    const ai = await allAiStories(db);
    const progress = new Map((await allProgress(db)).map((p) => [p.storyId, p]));
    const libraryTrail = library.trails[subject] ?? [];

    // Every topic goes to the repeat check; a prompt carries only the relevant ones.
    const known = () => [...library.byId.values(), ...ai];
    const allTopics = () => known().map((s) => s.topic);
    const topicsOf = (...subjects: StorySubject[]) => promptTopics(known().filter((s) => subjects.includes(s.subject)));
    const save = async (story: Story) => {
      guard();
      await putAiStory(db, story);
      ai.push(story);
    };

    // The trail for this subject: library order, then AI stories oldest first.
    const trail = () => [
      ...libraryTrail,
      ...ai.filter((s) => s.subject === subject && !s.crossover).sort((a, b) => a.createdAt - b.createdAt),
    ];
    const readAt = (s: Story) => progress.get(s.id)?.readNight ?? '';
    const byReading = (a: Story, b: Story) =>
      readAt(a).localeCompare(readAt(b)) || (progress.get(a.id)?.lastSeenAt ?? 0) - (progress.get(b.id)?.lastSeenAt ?? 0);
    const done = (s: Story) => seen.has(s.id) || readAt(s) !== '';
    // What has been read, then what is queued: a new story follows on from the end.
    const recentTopics = () =>
      [...trail().filter(done).sort(byReading), ...trail().filter((s) => !done(s))]
        .slice(-RECENT_TOPICS)
        .map((s) => s.topic);

    for (let ready = trail().filter((s) => !seen.has(s.id)).length; ready < TRAIL_READY; ready++) {
      const outcome = await fill(
        state,
        'trail',
        () =>
          generate.generateTrailStory(client, {
            subject,
            recentTopics: recentTopics(),
            seenTopics: topicsOf(subject),
            allTopics: allTopics(),
          }),
        (reply) => save(reply.story),
      );
      if (outcome === 'stop') return;
      // Another slot would only ask the same thing again.
      if (outcome === 'gave-up') break;
    }

    // Only crossovers the feed would show: none into a subject that is switched off.
    const { disabledSubjects } = await getSettings(db);
    const enabled = (s: Story) => s.subject === 'news' || !disabledSubjects.includes(s.subject);
    if (!pickCrossover(subject, (library.crossovers[subject] ?? []).filter(enabled), ai.filter(enabled), seen)) {
      const to = await crossoverTarget(subject, night);
      if (to) {
        const lastRead = trail()
          .filter((s) => readAt(s) !== '')
          .sort(byReading)
          .at(-1);
        const fromTopic = (lastRead ?? libraryTrail[0])?.topic ?? SUBJECTS[subject].name;
        const outcome = await fill(
          state,
          'crossover',
          () =>
            generate.generateCrossover(client, {
              from: subject,
              to,
              fromTopic,
              seenTopics: topicsOf(subject, to),
              allTopics: allTopics(),
            }),
          (reply) => save(reply.story),
        );
        if (outcome === 'stop') return;
      }
    }

    if ((await getMeta<string>(db, 'newsNight')) !== night) {
      await fill(
        state,
        'news',
        () => {
          const since = deps.now() - NEWS_TOPIC_MS;
          const recentNews = known().filter((s) => s.subject === 'news' && s.createdAt >= since);
          return generate.generateNews(client, { night, seenTopics: promptTopics(recentNews), allTopics: allTopics() });
        },
        async (reply) => {
          for (const story of reply.stories) await save(story);
          await write('newsNight', night);
        },
      );
    }
  }

  /** Tonight's neighbour: they take turns, leaving out any that are switched off. */
  async function crossoverTarget(subject: SubjectId, night: string): Promise<SubjectId | null> {
    const { disabledSubjects } = await getSettings(db);
    const enabled = SUBJECTS[subject].neighbours.filter((n) => !disabledSubjects.includes(n));
    return enabled.length ? enabled[nightsBetween('1970-01-01', night) % enabled.length] : null;
  }

  let running: Promise<void> | null = null;
  return {
    run(state) {
      running ??= prefetch(state).finally(() => {
        running = null;
      });
      return running;
    },
    /** Settles when no run is in flight. Never rejects. */
    idle() {
      return (running ?? Promise.resolve()).catch(() => {});
    },
  };
}
