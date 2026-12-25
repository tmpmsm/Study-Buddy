// The feed composer: decides what tonight's next card is.

import { buildQuizOptions } from './srs';
import type { FeedItem, Story, SubjectId } from './types';

export interface FeedContext {
  itemsTonight: number;
  trailNext: Story | null;
  crossoverNext: Story | null;
  crossoverDoneTonight: boolean;
  trailReadTonight: number;
  newsNext: Story | null;
  newsShownTonight: number;
  dueQuizzes: Story[];
  reruns: Story[];
  fallbackStory: Story;
  pitStopDue: boolean;
  backupReminderDue: boolean;
  rand: () => number;
}

function oldest(stories: Story[]): Story | null {
  return [...stories].sort((a, b) => a.createdAt - b.createdAt)[0] ?? null;
}

/** Library stories in trail order, then the oldest AI story for the subject. */
export function pickTrailNext(
  subject: SubjectId,
  libraryTrail: Story[],
  aiReady: Story[],
  seen: Set<string>,
): Story | null {
  return (
    libraryTrail.find((s) => !seen.has(s.id)) ??
    oldest(aiReady.filter((s) => s.subject === subject && !s.crossover && !seen.has(s.id)))
  );
}

/** Library crossovers first, then the oldest AI one linked from elsewhere. */
export function pickCrossover(
  subject: SubjectId,
  libraryCrossovers: Story[],
  aiReady: Story[],
  seen: Set<string>,
): Story | null {
  return (
    libraryCrossovers.find((s) => !seen.has(s.id)) ??
    // linkedFrom is a bare topic, so it can't be traced back to a subject here.
    oldest(
      aiReady.filter((s) => s.crossover && s.linkedFrom && s.subject !== subject && !seen.has(s.id)),
    )
  );
}

/** The first matching rule wins. There is always a card, so the feed never stalls. */
export function composeNext(ctx: FeedContext): FeedItem {
  const story = (s: Story): FeedItem => ({ kind: 'story', story: s });
  const quiz = (s: Story): FeedItem => ({
    kind: 'quiz',
    story: s,
    options: buildQuizOptions(s.quiz, ctx.rand),
  });
  const news = ctx.newsShownTonight < 2 ? ctx.newsNext : null;

  // The caller fills in the pit stop's numbers.
  if (ctx.pitStopDue) return { kind: 'pitstop', minutes: 0, ideasTonight: 0 };
  if (ctx.backupReminderDue && ctx.itemsTonight >= 5) return { kind: 'backup-reminder' };
  if (ctx.itemsTonight % 4 === 3 && ctx.dueQuizzes.length) return quiz(ctx.dueQuizzes[0]);
  if (news && (ctx.itemsTonight === 2 || ctx.itemsTonight === 9)) return story(news);
  if (!ctx.crossoverDoneTonight && ctx.trailReadTonight >= 8 && ctx.crossoverNext) {
    return story(ctx.crossoverNext);
  }
  if (ctx.trailNext) return story(ctx.trailNext);
  if (ctx.dueQuizzes.length) return quiz(ctx.dueQuizzes[0]);
  if (news) return story(news);
  return { kind: 'rerun', story: ctx.reruns[0] ?? ctx.fallbackStory };
}
