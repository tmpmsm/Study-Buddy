import { describe, expect, it } from 'vitest';
import {
  buildContext,
  composeItems,
  isBackupReminderDue,
  seenIds,
  type FeedSnapshot,
  type ShownItem,
} from '../../src/app/buildContext';
import { loadLibrary } from '../../src/content/library';
import type { FeedItem, Progress, Story } from '../../src/domain/types';
import { story as baseStory } from '../storage/fixtures';

const library = loadLibrary();
const trail = library.trails.psychology!;
const TONIGHT = '2026-12-25';
const NOW = new Date('2026-12-25T21:00:00').getTime();

function prog(story: Story, extra: Partial<Progress> = {}): Progress {
  return {
    storyId: story.id,
    subject: story.subject,
    readNight: '2026-12-20',
    box: 0,
    dueNight: null,
    saved: false,
    deeperOpened: false,
    lastSeenAt: 0,
    lastQuizNight: null,
    ...extra,
  };
}

function snap(extra: Partial<FeedSnapshot> = {}): FeedSnapshot {
  return {
    tonight: TONIGHT,
    now: NOW,
    library,
    aiStories: [],
    progress: new Map(),
    shown: [],
    subject: 'psychology',
    disabled: [],
    session: null,
    ideasTonight: 0,
    lastExportNight: TONIGHT,
    backupReminderNight: null,
    activeNights: 7,
    rand: () => 0,
    ...extra,
  };
}

const shown = (item: FeedItem, night = TONIGHT): ShownItem => ({ item, night });
const asMap = (ps: Progress[]) => new Map(ps.map((p) => [p.storyId, p]));

describe('seenIds', () => {
  it('holds read stories and stories shown in the given items, but not unread progress', () => {
    const seen = seenIds(
      [prog(trail[0]), prog(trail[1], { readNight: null, saved: true })],
      [{ kind: 'story', story: trail[2] }, { kind: 'pitstop', minutes: 30, ideasTonight: 1 }],
    );
    expect([...seen].sort()).toEqual([trail[0].id, trail[2].id].sort());
  });
});

describe('isBackupReminderDue', () => {
  it('waits for 7 nights with activity before the first reminder', () => {
    expect(isBackupReminderDue(null, null, TONIGHT, 6)).toBe(false);
    expect(isBackupReminderDue(null, null, TONIGHT, 7)).toBe(true);
  });

  it('then comes every 14 nights after the last export or reminder, at most once a night', () => {
    expect(isBackupReminderDue('2026-12-11', null, TONIGHT, 20)).toBe(true);
    expect(isBackupReminderDue('2026-12-12', null, TONIGHT, 20)).toBe(false);
    expect(isBackupReminderDue(null, TONIGHT, TONIGHT, 20)).toBe(false);
    // Not every night until the first export: 14 nights after the last reminder.
    expect(isBackupReminderDue(null, '2026-12-24', TONIGHT, 20)).toBe(false);
    expect(isBackupReminderDue(null, '2026-12-11', TONIGHT, 20)).toBe(true);
    // A reminder after an old export also resets the count.
    expect(isBackupReminderDue('2026-11-01', '2026-12-20', TONIGHT, 20)).toBe(false);
  });
});

describe('buildContext', () => {
  it('skips trail stories that were read or shown tonight', () => {
    const ctx = buildContext(
      snap({ progress: asMap([prog(trail[0])]), shown: [shown({ kind: 'story', story: trail[1] })] }),
    );
    expect(ctx.trailNext?.id).toBe(trail[2].id);
    expect(ctx.itemsTonight).toBe(1);
  });

  it("counts only tonight's items", () => {
    const ctx = buildContext(snap({ shown: [shown({ kind: 'story', story: trail[0] }, '2026-12-24')] }));
    expect(ctx.itemsTonight).toBe(0);
    // Shown last night but never read: it comes round again.
    expect(ctx.trailNext?.id).toBe(trail[0].id);
  });

  it('counts trail, crossover and news stories touched tonight', () => {
    const news: Story = { ...baseStory, id: 'news-1', subject: 'news' };
    const cross = library.crossovers.psychology![0];
    const ctx = buildContext(
      snap({
        aiStories: [news],
        progress: asMap([prog(trail[0], { readNight: TONIGHT }), prog(cross, { readNight: TONIGHT })]),
        shown: [shown({ kind: 'story', story: trail[1] }), shown({ kind: 'story', story: news })],
      }),
    );
    expect(ctx.trailReadTonight).toBe(2);
    expect(ctx.crossoverDoneTonight).toBe(true);
    expect(ctx.newsShownTonight).toBe(1);
    expect(ctx.newsNext).toBeNull();
  });

  it('offers the newest unseen news story', () => {
    const old: Story = { ...baseStory, id: 'news-old', subject: 'news', createdAt: 1 };
    const fresh: Story = { ...baseStory, id: 'news-new', subject: 'news', createdAt: 2 };
    expect(buildContext(snap({ aiStories: [old, fresh] })).newsNext?.id).toBe('news-new');
  });

  it('leaves out crossovers into a switched-off subject', () => {
    const cross = library.crossovers.psychology![0];
    expect(buildContext(snap()).crossoverNext?.id).toBe(cross.id);
    expect(buildContext(snap({ disabled: [cross.subject as 'politics'] })).crossoverNext).toBeNull();
  });

  it('lists due quizzes, most overdue first, not ones already asked tonight', () => {
    const progress = asMap([
      prog(trail[0], { dueNight: '2026-12-24' }),
      prog(trail[1], { dueNight: '2026-12-21' }),
      prog(trail[2], { dueNight: '2026-12-26' }),
    ]);
    expect(buildContext(snap({ progress })).dueQuizzes.map((s) => s.id)).toEqual([trail[1].id, trail[0].id]);
    const asked = shown({ kind: 'quiz', story: trail[1], options: [] });
    expect(buildContext(snap({ progress, shown: [asked] })).dueQuizzes.map((s) => s.id)).toEqual([trail[0].id]);
  });

  it('orders reruns saved first, then oldest seen, and moves ones shown tonight to the back', () => {
    const progress = asMap([
      prog(trail[0], { lastSeenAt: 1 }),
      prog(trail[1], { lastSeenAt: 3, saved: true }),
      prog(trail[2], { lastSeenAt: 2, saved: true }),
      prog(trail[3], { lastSeenAt: 0, readNight: null }),
    ]);
    expect(buildContext(snap({ progress })).reruns.map((s) => s.id)).toEqual([trail[2].id, trail[1].id, trail[0].id]);
    const ctx = buildContext(snap({ progress, shown: [shown({ kind: 'rerun', story: trail[2] })] }));
    expect(ctx.reruns.map((s) => s.id)).toEqual([trail[1].id, trail[0].id, trail[2].id]);
  });

  it('falls back to the library story shown longest ago', () => {
    expect(buildContext(snap()).fallbackStory.id).toBe(trail[0].id);
    const ctx = buildContext(snap({ shown: [shown({ kind: 'rerun', story: trail[0] })] }));
    expect(ctx.fallbackStory.id).toBe(trail[1].id);
  });
});

describe('composeItems', () => {
  it('appends the asked-for number of items, never repeating a trail story', () => {
    const { added } = composeItems(snap(), 3);
    expect(added.map((s) => (s.item as { story: Story }).story.id)).toEqual(trail.slice(0, 3).map((s) => s.id));
    expect(added.every((s) => s.night === TONIGHT)).toBe(true);
  });

  it("fills in the pit stop's numbers and marks it shown", () => {
    const session = { startedAt: NOW - 31 * 60_000, lastActiveAt: NOW - 60_000, pitStopShown: false };
    const out = composeItems(snap({ session, ideasTonight: 7 }), 2);
    expect(out.added[0].item).toEqual({ kind: 'pitstop', minutes: 31, ideasTonight: 7 });
    expect(out.added[1].item.kind).toBe('story');
    expect(out.session?.pitStopShown).toBe(true);
  });

  it('shows the backup reminder once and records the night', () => {
    const five = trail.slice(0, 5).map((s) => shown({ kind: 'story', story: s }));
    const out = composeItems(snap({ lastExportNight: null, shown: five }), 3);
    expect(out.added.map((s) => s.item.kind)).toEqual(['backup-reminder', 'story', 'story']);
    expect(out.backupReminderNight).toBe(TONIGHT);
    const early = composeItems(snap({ lastExportNight: null, shown: five, activeNights: 6 }), 3);
    expect(early.added.some((s) => s.item.kind === 'backup-reminder')).toBe(false);
  });
});
