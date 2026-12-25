// The app controller: wires domain, storage and AI together for the screens.
// Data lives in a ref, so the feed can be composed synchronously; `bump` re-renders.

import type Anthropic from '@anthropic-ai/sdk';
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createClient } from '../ai/client';
import { costGBP, type Usage } from '../ai/cost';
import * as realGenerate from '../ai/generate';
import { createPrefetcher, fingerprint } from '../ai/prefetch';
import { loadLibrary, type Library } from '../content/library';
import { evaluateBadges, type BadgeId } from '../domain/badges';
import { pickTrailNext } from '../domain/feed';
import { monthKey, nightKey } from '../domain/night';
import { applyEvent, currentStreak, type GameEvent } from '../domain/points';
import { touchSession, type SessionState } from '../domain/session';
import { scheduleAfterQuiz } from '../domain/srs';
import { isTrackOver, startTrack, suggestNextTrack, trackNight as nightOfTrack, TRACK_NIGHTS } from '../domain/track';
import type { AiPaused, FeedItem, NightStats, Progress, Settings, Story, SubjectId, TrackState } from '../domain/types';
import { exportBackup, importBackup, type BackupFile } from '../storage/backup';
import { openDb, type SBDB } from '../storage/db';
import {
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
  openDeeper(story: Story): Promise<void>;
  onActivity(): void;
  settings: Settings;
  saveSettings(s: Settings): Promise<void>;
  lastAiError: string | null;
  spendThisMonth: number;
  exportBackup(): Promise<BackupFile>;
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
  lastAiError: string | null;
  paused: AiPaused | null;
  backupReminderNight: string | null;
  // In memory only.
  shown: ShownItem[];
  pending: BadgeId[];
  deeperLoading: boolean;
}

async function loadStore(db: SBDB, keep?: Pick<Store, 'shown' | 'pending'>): Promise<Store> {
  const [settings, track, progress, nights, ai, badges, session, quizRun, spend, lastAiError, paused, reminder] =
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

    const store = () => {
      const s = storeRef.current;
      if (!s) throw new Error('Study Buddy is still loading.');
      return s;
    };
    const subjectOf = (s: Store) => s.track?.current.subject ?? null;
    const tonightItems = (s: Store) => itemsOn(s.shown, tonight());
    const isPausedForKey = (s: Store) => !!s.paused && s.paused.keyHash === fingerprint(s.settings.apiKey);

    /** Picks up what the prefetcher wrote: new stories, errors, pause and spend. */
    async function refreshAi(s: Store): Promise<void> {
      const [ai, lastAiError, paused, spend] = await Promise.all([
        allAiStories(s.db),
        getMeta<string | null>(s.db, 'lastAiError'),
        getMeta<AiPaused | null>(s.db, 'aiPausedReason'),
        getMeta<Record<string, number>>(s.db, 'spend'),
      ]);
      if (storeRef.current !== s) return;
      const changed =
        ai.length !== s.ai.length ||
        (lastAiError ?? null) !== s.lastAiError ||
        (paused?.keyHash ?? null) !== (s.paused?.keyHash ?? null) ||
        JSON.stringify(spend ?? {}) !== JSON.stringify(s.spend);
      if (!changed) return;
      Object.assign(s, { ai, lastAiError: lastAiError ?? null, paused: paused ?? null, spend: spend ?? {} });
      bump();
    }

    /** Runs the prefetcher in the background. The feed never waits on it, and it may reject. */
    function kick(): void {
      const s = storeRef.current;
      if (!s?.track) return;
      const run = prefetcherFor(s.db).run({
        apiKey: s.settings.apiKey,
        track: s.track,
        night: tonight(),
        seen: seenIds(s.progress.values(), tonightItems(s)),
      });
      quietly(run.catch(() => {}).then(() => refreshAi(s)));
    }

    async function writeNight(s: Store, e: GameEvent): Promise<void> {
      const night = tonight();
      const n = applyEvent(tonightStats(s.nights.get(night), night, subjectOf(s)), e, new Date(now()).getHours());
      s.nights.set(night, n);
      await putNight(s.db, n);
    }

    async function writeProgress(s: Store, p: Progress): Promise<void> {
      s.progress.set(p.storyId, p);
      await putProgress(s.db, p);
    }

    async function checkBadges(s: Store): Promise<void> {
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
      s.badges = [...s.badges, ...earned];
      s.pending = [...s.pending, ...earned];
      await setMeta(s.db, 'badges', s.badges);
    }

    async function addSpend(s: Store, usage: Usage): Promise<void> {
      const month = monthKey(tonight());
      const stored = (await getMeta<Record<string, number>>(s.db, 'spend')) ?? {};
      s.spend = { ...stored, [month]: (stored[month] ?? 0) + costGBP(usage) };
      await setMeta(s.db, 'spend', s.spend);
    }

    function deeperState(s: Store | null, isOnline: boolean): DeeperState {
      if (!s || !s.settings.apiKey || isPausedForKey(s) || !isOnline) return 'unavailable';
      return s.deeperLoading ? 'loading' : 'idle';
    }

    return {
      kick,
      deeperState,
      loadMore(): void {
        const s = storeRef.current;
        const subject = s && subjectOf(s);
        if (!s || !subject) return;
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
      },
      dismissBadge(id: BadgeId): void {
        const s = store();
        s.pending = s.pending.filter((b) => b !== id);
        bump();
      },
      async pickTrack(subject: SubjectId): Promise<void> {
        const s = store();
        const night = tonight();
        s.track = startTrack(s.track, subject, night);
        await saveTrack(s.db, s.track);
        const n = s.nights.get(night);
        if (n) {
          const updated = tonightStats(n, night, subject);
          s.nights.set(night, updated);
          await putNight(s.db, updated);
        }
        bump();
        kick();
      },
      async onStoryRead(story: Story, pageMs: number[]): Promise<void> {
        const s = store();
        const { progress, proper } = recordRead(s.progress.get(story.id), story, pageMs, tonight(), now());
        await writeProgress(s, progress);
        if (proper) {
          await writeNight(s, { type: 'read' });
          await checkBadges(s);
        }
        bump();
      },
      async onQuizAnswer(story: Story, correct: boolean): Promise<void> {
        const s = store();
        const night = tonight();
        const before = s.progress.get(story.id) ?? { ...blankProgress(story, now()), readNight: night };
        await writeProgress(s, scheduleAfterQuiz(before, correct, night));
        await writeNight(s, { type: 'quiz', correct });
        s.quizRunAllTime = correct ? s.quizRunAllTime + 1 : 0;
        await setMeta(s.db, 'quizRunAllTime', s.quizRunAllTime);
        await checkBadges(s);
        bump();
      },
      async toggleSave(story: Story): Promise<void> {
        const s = store();
        const p = s.progress.get(story.id) ?? blankProgress(story, now());
        await writeProgress(s, { ...p, saved: !p.saved });
        bump();
      },
      async openDeeper(story: Story): Promise<void> {
        const s = store();
        if (deeperState(s, navigator.onLine !== false) !== 'idle') return;
        s.deeperLoading = true;
        bump();
        try {
          const lib = getLibrary();
          const seenTopics = [...lib.byId.values(), ...s.ai].map((x) => x.topic);
          const reply = await gen().generateDeeper(clientFor(s.settings.apiKey), { story, seenTopics });
          if (reply.usage) await addSpend(s, reply.usage);
          if (!reply.ok || storeRef.current !== s) return;

          await putAiStory(s.db, reply.story);
          s.ai = [...s.ai, reply.story];
          // Right after the source story's item (its latest showing), or at the end.
          const at = s.shown.findLastIndex((x) => storyOf(x.item)?.id === story.id);
          const entry: ShownItem = { item: { kind: 'story', story: reply.story }, night: tonight() };
          s.shown = at < 0 ? [...s.shown, entry] : [...s.shown.slice(0, at + 1), entry, ...s.shown.slice(at + 1)];

          const p = s.progress.get(story.id) ?? blankProgress(story, now());
          if (!p.deeperOpened) {
            await writeProgress(s, { ...p, deeperOpened: true });
            await writeNight(s, { type: 'deeper' });
            await checkBadges(s);
          }
        } catch {
          // A failed call inserts nothing; the button simply comes back.
        } finally {
          s.deeperLoading = false;
          bump();
        }
      },
      onActivity(): void {
        const s = storeRef.current;
        if (!s) return;
        s.session = touchSession(s.session, now());
        quietly(setMeta(s.db, 'session', s.session));
      },
      async saveSettings(next: Settings): Promise<void> {
        const s = store();
        s.settings = next;
        await saveSettings(s.db, next);
        bump();
        kick();
      },
      async exportBackup(): Promise<BackupFile> {
        const s = store();
        s.settings = { ...s.settings, lastExportNight: tonight() };
        await saveSettings(s.db, s.settings);
        bump();
        return exportBackup(s.db);
      },
      async importBackup(raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
        const s = store();
        const result = await importBackup(s.db, raw);
        if (result.ok) {
          storeRef.current = await loadStore(s.db, s);
          bump();
          kick();
        }
        return result;
      },
      async resetAll(): Promise<void> {
        const s = store();
        await clearAll(s.db);
        storeRef.current = await loadStore(s.db);
        bump();
      },
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let db: SBDB | null = null;
    openDb(optsRef.current.dbName)
      .then(async (opened) => {
        db = opened;
        if (cancelled) return;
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

  const s = storeRef.current;
  const night = tonight();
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
    exportBackup: engine.exportBackup,
    importBackup: engine.importBackup,
    resetAll: engine.resetAll,
    nights: s ? [...s.nights.values()].sort((a, b) => a.night.localeCompare(b.night)) : [],
    progress: s ? [...s.progress.values()] : [],
    unlockedBadges: s?.badges ?? [],
  };
}
