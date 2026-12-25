import { vi } from 'vitest';
import type { SB } from '../../src/app/useStudyBuddy';
import { defaultSettings } from '../../src/storage/repo';

export const BAD_FILE = "This isn't a Study Buddy backup.";

/** A ready app with nothing in it, on week one of History. */
export function makeStub(over: Partial<SB> = {}): SB {
  return {
    ready: true,
    needsTrackPick: false,
    suggestedTrack: null,
    track: { current: { subject: 'history', startNight: '2026-12-21' }, history: [] },
    week: 1,
    trackNight: 1,
    items: [],
    loadMore: vi.fn(),
    streak: 0,
    pointsTonight: 0,
    noNewStories: false,
    pendingBadges: [],
    dismissBadge: vi.fn(),
    saved: () => false,
    deeperState: 'idle',
    pickTrack: vi.fn(async () => {}),
    onStoryRead: vi.fn(async () => {}),
    onQuizAnswer: vi.fn(async () => {}),
    toggleSave: vi.fn(async () => {}),
    openDeeper: vi.fn(async () => 'added' as const),
    onActivity: vi.fn(),
    settings: defaultSettings(),
    saveSettings: vi.fn(async () => {}),
    lastAiError: null,
    spendThisMonth: 0,
    aiLimitReached: false,
    exportBackup: vi.fn(async () => null),
    prepareBackup: vi.fn(async () => null),
    markExported: vi.fn(async () => {}),
    importBackup: vi.fn(async () => ({ ok: false as const, error: BAD_FILE })),
    resetAll: vi.fn(async () => {}),
    nights: [],
    progress: [],
    unlockedBadges: [],
    ...over,
  };
}
