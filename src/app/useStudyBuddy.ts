// The app controller: wires domain, storage and AI together for the screens.
// Data lives in a ref, so the feed can be composed synchronously; `bump` re-renders.

import type Anthropic from '@anthropic-ai/sdk';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createClient } from '../ai/client';
import { atSpendCap, costGBP } from '../ai/cost';
import * as realGenerate from '../ai/generate';
import { AUTH_MESSAGE, createPrefetcher, fingerprint } from '../ai/prefetch';
import { promptTopics } from '../ai/prompts';
import { loadLibrary, type Library } from '../content/library';
import { evaluateBadges, type BadgeId } from '../domain/badges';
import { pickTrailNext } from '../domain/feed';
import { monthKey, nightKey } from '../domain/night';
import { applyEvent, currentStreak, type GameEvent } from '../domain/points';
import { touchSession, type SessionState } from '../domain/session';
import { scheduleAfterQuiz } from '../domain/srs';
import { isTrackOver, startTrack, suggestNextTrack, trackNight as nightOfTrack, TRACK_NIGHTS } from '../domain/track';
import type { AiPaused, FeedItem, NightStats, Progress, Settings, SpendNight, Story, SubjectId, TrackState } from '../domain/types';
import { exportBackup, importBackup, type BackupFile } from '../storage/backup';
import { openDb, type SBDB } from '../storage/db';
import {
  addSpend,
  allAiStories,
  allNights,
  allProgress,
  clearAll,
  defaultSettings,
  getMeta,
  getSettings,
  getTrack,
  putAiStory,
  putNight,
  putProgress,
  saveSettings,
  saveTrack,
  setMeta,
} from '../storage/repo';
import { composeItems, itemsOn, seenIds, storiesById, storyOf, type ShownItem } from './buildContext';
import { blankProgress, recordRead, tonightStats } from './scoring';

export type DeeperState = 'idle' | 'loading' | 'unavailable';
/** What a Go deeper tap did: added a story, made a call that failed, or made no call. */
export type DeeperOutcome = 'added' | 'failed' | 'skipped';

export interface SB {
  ready: boolean;
  needsTrackPick: boolean;
  suggestedTrack: SubjectId | null;
  track: TrackState | null;
  week: number;
  trackNight: number;
  items: FeedItem[];
  loadMore(): void;
  streak: number;
  pointsTonight: number;
  noNewStories: boolean;
  pendingBadges: BadgeId[];
  dismissBadge(id: BadgeId): void;
  saved(storyId: string): boolean;
  deeperState: DeeperState;
  pickTrack(subject: SubjectId): Promise<void>;
  onStoryRead(story: Story, pageMs: number[]): Promise<void>;
  onQuizAnswer(story: Story, correct: boolean): Promise<void>;
  toggleSave(story: Story): Promise<void>;
  openDeeper(story: Story): Promise<DeeperOutcome>;
  onActivity(): void;
  settings: Settings;
  saveSettings(s: Settings): Promise<void>;
  lastAiError: string | null;
  spendThisMonth: number;
  /** Tonight's AI spending limit is used up: no AI calls until the next night. */
  aiLimitReached: boolean;
  /** Null if the backup couldn't be made. */
  exportBackup(): Promise<BackupFile | null>;
  /** The same file without counting as an export, so it can be ready before the tap. */
  prepareBackup(): Promise<BackupFile | null>;
  /** Records that a prepared file was exported. */
  markExported(): Promise<void>;
  importBackup(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }>;
  resetAll(): Promise<void>;
  nights: NightStats[];
  progress: Progress[];
  unlockedBadges: BadgeId[];
}

export interface StudyBuddyOptions {
  dbName?: string;
  now?: () => number;
  rand?: () => number;
  generate?: typeof import('../ai/generate');
}

const BATCH = 3;
const IMPORT_FAILED = "Couldn't import the backup.";

let libraryCache: Library | null = null;
const getLibrary = () => (libraryCache ??= loadLibrary());

/** Everything the hook keeps in memory. Persisted parts mirror IndexedDB. */
interface Store {
  db: SBDB;
  settings: Settings;
  track: TrackState | null;
  progress: Map<string, Progress>;
  nights: Map<string, NightStats>;
  ai: Story[];
  badges: BadgeId[];
  session: SessionState | null;
  quizRunAllTime: number;
  spend: Record<string, number>;
  spendNight: SpendNight | null;
  lastAiError: string | null;
  paused: AiPaused | null;
  backupReminderNight: string | null;
  // In memory only.
  shown: ShownItem[];
  pending: BadgeId[];
  deeperLoading: boolean;
}

async function loadStore(db: SBDB, keep?: Pick<Store, 'shown' | 'pending'>): Promise<Store> {
  const [settings, track, progress, nights, ai, badges, session, quizRun, spend, spendNight, lastAiError, paused, reminder] =
    await Promise.all([
      getSettings(db),
      getTrack(db),
      allProgress(db),
      allNights(db),
      allAiStories(db),
      getMeta<BadgeId[]>(db, 'badges'),
      getMeta<SessionState | null>(db, 'session'),
      getMeta<number>(db, 'quizRunAllTime'),
      getMeta<Record<string, number>>(db, 'spend'),
      getMeta<SpendNight>(db, 'spendNight'),
      getMeta<string | null>(db, 'lastAiError'),
      getMeta<AiPaused | null>(db, 'aiPausedReason'),
      getMeta<string | null>(db, 'backupReminderNight'),
    ]);
  return {
    db,
    settings,
    track,
    progress: new Map(progress.map((p) => [p.storyId, p])),
    nights: new Map(nights.map((n) => [n.night, n])),
    ai,
    badges: badges ?? [],
    session: session ?? null,
    quizRunAllTime: quizRun ?? 0,
    spend: spend ?? {},
    spendNight: spendNight ?? null,
    lastAiError: lastAiError ?? null,
    paused: paused ?? null,
    backupReminderNight: reminder ?? null,
    shown: keep?.shown ?? [],
    pending: keep?.pending ?? [],
    deeperLoading: false,
  };
}

/** Fire-and-forget writes must never surface as unhandled rejections. */
const quietly = (p: Promise<unknown>) => void p.catch(() => {});

function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

export function useStudyBuddy(opts: StudyBuddyOptions = {}): SB {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const storeRef = useRef<Store | null>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const online = useOnline();

  const now = () => (optsRef.current.now ?? Date.now)();
  const tonight = () => nightKey(new Date(now()));
  const library = getLibrary();

  // Stable for the life of the hook; they read the latest store and options through refs.
  const engine = useMemo(() => {
    const gen = () => optsRef.current.generate ?? realGenerate;
    const clients = new Map<string, Anthropic>();
    const clientFor = (key: string) => {
      let client = clients.get(key);
      if (!client) clients.set(key, (client = createClient(key)));
      return client;
    };
    const prefetcher = {
      instance: null as ReturnType<typeof createPrefetcher> | null,
      db: null as SBDB | null,
    };
    const prefetcherFor = (db: SBDB) => {
      if (prefetcher.db !== db || !prefetcher.instance) {
        prefetcher.db = db;
        prefetcher.instance = createPrefetcher({
          db,
          library: getLibrary(),
          generate: gen(),
          clientFor,
          now,
        });
      }
      return prefetcher.instance;
    };

    // Bumped by a reset or import. An action captures it at its start and writes nothing once
    // it has moved on, so work begun before a reset can't land in the fresh database.
    let generation = 0;
    // True while an import replaces the data: no action starts, and no prefetch run.
    let importing = false;
    class Stale extends Error {}
    interface Ctx {
      s: Store;
      g: number;
    }
    const begin = (): Ctx => {
      const s = storeRef.current;
      if (!s) throw new Error('Study Buddy is still loading.');
      if (importing) throw new Stale();
      return { s, g: generation };
    };
    const live = (c: Ctx) => storeRef.current === c.s && generation === c.g;
    /** Call right before a change: after a reset (or unmount) the rest of the action is skipped. */
    const check = (c: Ctx) => {
      if (!live(c)) throw new Stale();
    };

    /** Actions never reject. Failures log a generic line: no key, no story text. */
    function report(name: string, error: unknown): void {
      if (!(error instanceof Stale)) console.warn(`Study Buddy: ${name} failed.`);
    }
    async function safely<T>(name: string, fallback: T, fn: () => Promise<T>): Promise<T> {
      try {
        return await fn();
      } catch (error) {
        report(name, error);
        return fallback;
      }
    }
    function safelyNow(name: string, fn: () => void): void {
      try {
        fn();
      } catch (error) {
        report(name, error);
      }
    }

    async function recordExport(c: Ctx): Promise<void> {
      check(c);
      c.s.settings = { ...c.s.settings, lastExportNight: tonight() };
      await saveSettings(c.s.db, c.s.settings);
      bump();
    }

    const subjectOf = (s: Store) => s.track?.current.subject ?? null;
    const tonightItems = (s: Store) => itemsOn(s.shown, tonight());
    const isPausedForKey = (s: Store) => !!s.paused && s.paused.keyHash === fingerprint(s.settings.apiKey);
    const isAtSpendCap = (s: Store) => atSpendCap(s.spendNight, tonight());

    /** Picks up what the prefetcher wrote: new stories, errors, pause and spend. */
    async function refreshAi(c: Ctx): Promise<void> {
      const { s } = c;
      const [ai, lastAiError, paused, spend, spendNight] = await Promise.all([
        allAiStories(s.db),
        getMeta<string | null>(s.db, 'lastAiError'),
        getMeta<AiPaused | null>(s.db, 'aiPausedReason'),
        getMeta<Record<string, number>>(s.db, 'spend'),
        getMeta<SpendNight>(s.db, 'spendNight'),
      ]);
      if (!live(c)) return;
      const changed =
        ai.length !== s.ai.length ||
        (lastAiError ?? null) !== s.lastAiError ||
        (paused?.keyHash ?? null) !== (s.paused?.keyHash ?? null) ||
        JSON.stringify(spend ?? {}) !== JSON.stringify(s.spend) ||
        JSON.stringify(spendNight ?? null) !== JSON.stringify(s.spendNight);
      if (!changed) return;
      Object.assign(s, {
        ai,
        lastAiError: lastAiError ?? null,
        paused: paused ?? null,
        spend: spend ?? {},
        spendNight: spendNight ?? null,
      });
      bump();
    }

    /** Runs the prefetcher in the background. The feed never waits on it, and it may reject. */
    function kick(): void {
      const s = storeRef.current;
      if (!s?.track || importing) return;
      const c: Ctx = { s, g: generation };
      const run = prefetcherFor(s.db).run({
        apiKey: s.settings.apiKey,
        track: s.track,
        night: tonight(),
        seen: seenIds(s.progress.values(), tonightItems(s)),
        isCurrent: () => live(c),
      });
      quietly(run.catch(() => {}).then(() => refreshAi(c)));
    }

    async function writeNight(c: Ctx, e: GameEvent): Promise<void> {
      check(c);
      const { s } = c;
      const night = tonight();
      const n = applyEvent(tonightStats(s.nights.get(night), night, subjectOf(s)), e, new Date(now()).getHours());
      s.nights.set(night, n);
      await putNight(s.db, n);
    }

    async function writeProgress(c: Ctx, p: Progress): Promise<void> {
      check(c);
      c.s.progress.set(p.storyId, p);
      await putProgress(c.s.db, p);
    }

    async function checkBadges(c: Ctx): Promise<void> {
      const { s } = c;
      const earned = evaluateBadges(
        {
          nights: [...s.nights.values()],
          progress: [...s.progress.values()],
          tracks: s.track ? [...s.track.history, s.track.current] : [],
          today: tonight(),
          quizRunAllTime: s.quizRunAllTime,
        },
        s.badges,
      );
      if (!earned.length) return;
      check(c);
      s.badges = [...s.badges, ...earned];
      s.pending = [...s.pending, ...earned];
      await setMeta(s.db, 'badges', s.badges);
    }

    function deeperState(s: Store | null, isOnline: boolean): DeeperState {
      if (!s || !s.settings.apiKey || isPausedForKey(s) || isAtSpendCap(s) || !isOnline) return 'unavailable';
      return s.deeperLoading ? 'loading' : 'idle';
    }

    return {
      kick,
      deeperState,
      isAtSpendCap,
      loadMore(): void {
        safelyNow('loadMore', () => {
          const s = storeRef.current;
          const subject = s && subjectOf(s);
          if (!s || !subject || importing) return;
          const night = tonight();
          const out = composeItems(
            {
              tonight: night,
              now: now(),
              library: getLibrary(),
              aiStories: s.ai,
              progress: s.progress,
              shown: s.shown,
              subject,
              disabled: s.settings.disabledSubjects,
              session: s.session,
              ideasTonight: s.nights.get(night)?.ideasRead ?? 0,
              lastExportNight: s.settings.lastExportNight,
              backupReminderNight: s.backupReminderNight,
              activeNights: [...s.nights.values()].filter(
                (n) => n.ideasRead + n.quizRight + n.quizWrong + n.deeperOpened > 0,
              ).length,
              rand: optsRef.current.rand ?? Math.random,
            },
            BATCH,
          );
          s.shown = [...s.shown, ...out.added];
          if (out.session !== s.session) {
            s.session = out.session;
            quietly(setMeta(s.db, 'session', s.session));
          }
          if (out.backupReminderNight !== s.backupReminderNight) {
            s.backupReminderNight = out.backupReminderNight;
            quietly(setMeta(s.db, 'backupReminderNight', s.backupReminderNight));
          }
          bump();
          kick();
        });
      },
      dismissBadge(id: BadgeId): void {
        safelyNow('dismissBadge', () => {
          const s = storeRef.current;
          if (!s) return;
          s.pending = s.pending.filter((b) => b !== id);
          bump();
        });
      },
      pickTrack: (subject: SubjectId) =>
        safely('pickTrack', undefined, async () => {
          const c = begin();
          const { s } = c;
          const night = tonight();
          s.track = startTrack(s.track, subject, night);
          await saveTrack(s.db, s.track);
          const n = s.nights.get(night);
          if (n) {
            check(c);
            const updated = tonightStats(n, night, subject);
            s.nights.set(night, updated);
            await putNight(s.db, updated);
          }
          bump();
          kick();
        }),
      onStoryRead: (story: Story, pageMs: number[]) =>
        safely('onStoryRead', undefined, async () => {
          const c = begin();
          const { progress, scores } = recordRead(c.s.progress.get(story.id), story, pageMs, tonight(), now());
          await writeProgress(c, progress);
          if (scores) {
            await writeNight(c, { type: 'read' });
            await checkBadges(c);
          }
          bump();
        }),
      onQuizAnswer: (story: Story, correct: boolean) =>
        safely('onQuizAnswer', undefined, async () => {
          const c = begin();
          const { s } = c;
          const night = tonight();
          const before = s.progress.get(story.id) ?? { ...blankProgress(story, now()), readNight: night };
          if (before.lastQuizNight === night) return; // Already answered tonight.
          await writeProgress(c, scheduleAfterQuiz(before, correct, night));
          await writeNight(c, { type: 'quiz', correct });
          check(c);
          s.quizRunAllTime = correct ? s.quizRunAllTime + 1 : 0;
          await setMeta(s.db, 'quizRunAllTime', s.quizRunAllTime);
          await checkBadges(c);
          bump();
        }),
      toggleSave: (story: Story) =>
        safely('toggleSave', undefined, async () => {
          const c = begin();
          const p = c.s.progress.get(story.id) ?? blankProgress(story, now());
          await writeProgress(c, { ...p, saved: !p.saved });
          bump();
        }),
      openDeeper: (story: Story) =>
        safely<DeeperOutcome>('openDeeper', 'failed', async () => {
          const c = begin();
          const { s } = c;
          if (deeperState(s, navigator.onLine !== false) !== 'idle') return 'skipped';
          s.deeperLoading = true;
          bump();
          try {
            const known = [...getLibrary().byId.values(), ...s.ai];
            const reply = await gen().generateDeeper(clientFor(s.settings.apiKey), {
              story,
              seenTopics: promptTopics(known.filter((x) => x.subject === story.subject)),
              allTopics: known.map((x) => x.topic),
            });
            if (reply.usage) {
              check(c);
              const { spend, spendNight } = await addSpend(s.db, tonight(), costGBP(reply.usage));
              if (live(c)) Object.assign(s, { spend, spendNight });
            }
            if (!reply.ok) {
              if (reply.reason === 'auth') {
                // The same pause and message as the prefetcher: no more calls with this key.
                check(c);
                s.paused = { reason: 'auth', keyHash: fingerprint(s.settings.apiKey) };
                s.lastAiError = AUTH_MESSAGE;
                await setMeta(s.db, 'aiPausedReason', s.paused);
                await setMeta(s.db, 'lastAiError', s.lastAiError);
              }
              return 'failed';
            }

            check(c);
            await putAiStory(s.db, reply.story);
            check(c);
            s.ai = [...s.ai, reply.story];
            // Right after the source story's item (its latest showing), or at the end.
            const at = s.shown.findLastIndex((x) => storyOf(x.item)?.id === story.id);
            const entry: ShownItem = { item: { kind: 'story', story: reply.story }, night: tonight() };
            s.shown = at < 0 ? [...s.shown, entry] : [...s.shown.slice(0, at + 1), entry, ...s.shown.slice(at + 1)];

            const p = s.progress.get(story.id) ?? blankProgress(story, now());
            if (!p.deeperOpened) {
              await writeProgress(c, { ...p, deeperOpened: true });
              await writeNight(c, { type: 'deeper' });
              await checkBadges(c);
            }
            return 'added';
          } finally {
            // Success or failure, the button comes back; a failure has inserted nothing.
            s.deeperLoading = false;
            if (live(c)) bump();
          }
        }),
      onActivity(): void {
        safelyNow('onActivity', () => {
          const s = storeRef.current;
          if (!s || importing) return;
          s.session = touchSession(s.session, now());
          quietly(setMeta(s.db, 'session', s.session));
        });
      },
      saveSettings: (next: Settings) =>
        safely('saveSettings', undefined, async () => {
          const c = begin();
          c.s.settings = next;
          await saveSettings(c.s.db, next);
          bump();
          kick();
        }),
      exportBackup: () =>
        safely<BackupFile | null>('exportBackup', null, async () => {
          const c = begin();
          const file = await exportBackup(c.s.db);
          // Only a backup that was actually made counts as an export.
          await recordExport(c);
          return file;
        }),
      prepareBackup: () => safely<BackupFile | null>('prepareBackup', null, async () => exportBackup(begin().s.db)),
      markExported: () => safely('markExported', undefined, () => recordExport(begin())),
      importBackup: (raw: unknown) =>
        safely<{ ok: true } | { ok: false; error: string }>('importBackup', { ok: false, error: IMPORT_FAILED }, async () => {
          const { s } = begin();
          // As for a reset: stop work in flight first, so nothing lands in the imported data.
          importing = true;
          generation++;
          try {
            await prefetcherFor(s.db).idle();
            const result = await importBackup(s.db, raw);
            // Imported data starts a fresh feed; after a failure the old one carries on.
            storeRef.current = await loadStore(s.db, result.ok ? undefined : s);
            return result;
          } finally {
            importing = false;
            bump();
            kick();
          }
        }),
      resetAll: () =>
        safely('resetAll', undefined, async () => {
          const { s } = begin();
          // Stop everything first: no action or prefetch run may write after the clear.
          generation++;
          storeRef.current = null;
          try {
            await prefetcherFor(s.db).idle();
            await clearAll(s.db);
          } finally {
            storeRef.current = await loadStore(s.db);
            bump();
          }
        }),
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let db: SBDB | null = null;
    openDb(optsRef.current.dbName)
      .then(async (opened) => {
        if (cancelled) {
          opened.close();
          return;
        }
        db = opened;
        const loaded = await loadStore(opened);
        if (cancelled) return;
        storeRef.current = loaded;
        bump();
        engine.kick();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      storeRef.current = null;
      db?.close();
    };
  }, [engine]);

  // The night turns over at 4am. Look once a minute, so tonight's numbers reset while open.
  const shownNight = useRef<string | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      if (shownNight.current !== null && tonight() !== shownNight.current) bump();
    }, 60_000);
    return () => clearInterval(timer);
    // `tonight` reads the latest options through a ref.
  }, []);

  const s = storeRef.current;
  const night = tonight();
  shownNight.current = night;
  const track = s?.track ?? null;
  const subject = track?.current.subject ?? null;
  const needsTrackPick = !!s && (!track || isTrackOver(track.current, night));
  const byId = s ? storiesById(library, s.ai) : null;

  return {
    ready: !!s,
    needsTrackPick,
    suggestedTrack:
      s && needsTrackPick
        ? suggestNextTrack({
            progress: [...s.progress.values()],
            storiesById: byId!,
            track,
            disabled: s.settings.disabledSubjects,
            today: night,
          })
        : null,
    track,
    week: track ? track.history.length + 1 : 0,
    trackNight: track ? Math.min(nightOfTrack(track.current, night), TRACK_NIGHTS) : 0,
    items: s ? s.shown.map((x) => x.item) : [],
    loadMore: engine.loadMore,
    streak: s ? currentStreak([...s.nights.values()], night) : 0,
    pointsTonight: s?.nights.get(night)?.points ?? 0,
    noNewStories:
      !!s &&
      !!subject &&
      pickTrailNext(subject, library.trails[subject] ?? [], s.ai, seenIds(s.progress.values(), itemsOn(s.shown, night))) ===
        null,
    pendingBadges: s?.pending ?? [],
    dismissBadge: engine.dismissBadge,
    saved: (id: string) => !!s?.progress.get(id)?.saved,
    deeperState: engine.deeperState(s, online),
    pickTrack: engine.pickTrack,
    onStoryRead: engine.onStoryRead,
    onQuizAnswer: engine.onQuizAnswer,
    toggleSave: engine.toggleSave,
    openDeeper: engine.openDeeper,
    onActivity: engine.onActivity,
    settings: s?.settings ?? defaultSettings(),
    saveSettings: engine.saveSettings,
    lastAiError: s?.lastAiError ?? null,
    spendThisMonth: s?.spend[monthKey(night)] ?? 0,
    aiLimitReached: !!s && engine.isAtSpendCap(s),
    exportBackup: engine.exportBackup,
    prepareBackup: engine.prepareBackup,
    markExported: engine.markExported,
    importBackup: engine.importBackup,
    resetAll: engine.resetAll,
    nights: s ? [...s.nights.values()].sort((a, b) => a.night.localeCompare(b.night)) : [],
    progress: s ? [...s.progress.values()] : [],
    unlockedBadges: s?.badges ?? [],
  };
}
