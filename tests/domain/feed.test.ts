import { describe, expect, it } from 'vitest';
import { composeNext, pickCrossover, pickTrailNext, type FeedContext } from '../../src/domain/feed';
import type { Story } from '../../src/domain/types';

function story(id: string, over: Partial<Story> = {}): Story {
  return {
    id,
    subject: 'psychology',
    topic: id,
    hook: 'h',
    explain: ['e'],
    takeaway: 't',
    quiz: { question: 'q', answer: 'a', wrong: ['b', 'c'] },
    source: { kind: 'library', label: 'l' },
    origin: 'library',
    createdAt: 0,
    ...over,
  };
}

const A = story('a');
const Q = story('q');
const N = story('n', { subject: 'news', origin: 'ai' });
const X = story('x', { subject: 'economics', crossover: true });
const R = story('r');

const base: FeedContext = {
  itemsTonight: 0,
  trailNext: null,
  crossoverNext: null,
  crossoverDoneTonight: false,
  trailReadTonight: 0,
  newsNext: null,
  newsShownTonight: 0,
  dueQuizzes: [],
  reruns: [],
  fallbackStory: story('fallback'),
  pitStopDue: false,
  backupReminderDue: false,
  rand: () => 0,
};

describe('composeNext', () => {
  it('rule 1: pit stop beats everything, with placeholders for the caller', () => {
    expect(composeNext({ ...base, pitStopDue: true, backupReminderDue: true, itemsTonight: 7, dueQuizzes: [Q], trailNext: A })).toEqual({
      kind: 'pitstop',
      minutes: 0,
      ideasTonight: 0,
    });
  });

  it('rule 2: backup reminder fires only from the fifth item on', () => {
    const ctx = { ...base, backupReminderDue: true, trailNext: A };
    expect(composeNext({ ...ctx, itemsTonight: 5 })).toEqual({ kind: 'backup-reminder' });
    expect(composeNext({ ...ctx, itemsTonight: 4 })).toMatchObject({ kind: 'story', story: A });
  });

  it('rule 3: every fourth item is a due quiz, with options', () => {
    const item = composeNext({ ...base, itemsTonight: 3, trailNext: A, dueQuizzes: [Q] });
    expect(item).toMatchObject({ kind: 'quiz', story: Q });
    expect(item.kind === 'quiz' && [...item.options].sort()).toEqual(['a', 'b', 'c']);
  });

  it('rule 4: news at items 2 and 9, at most twice a night', () => {
    const ctx = { ...base, trailNext: A, newsNext: N };
    expect(composeNext({ ...ctx, itemsTonight: 2 })).toMatchObject({ kind: 'story', story: N });
    expect(composeNext({ ...ctx, itemsTonight: 9 })).toMatchObject({ kind: 'story', story: N });
    expect(composeNext({ ...ctx, itemsTonight: 4 })).toMatchObject({ story: A });
    expect(composeNext({ ...ctx, itemsTonight: 9, newsShownTonight: 2 })).toMatchObject({ story: A });
  });

  it('rule 5: one crossover after eight trail stories', () => {
    const ctx = { ...base, trailReadTonight: 8, trailNext: A, crossoverNext: X };
    expect(composeNext(ctx)).toMatchObject({ kind: 'story', story: X });
    expect(composeNext({ ...ctx, trailReadTonight: 7 })).toMatchObject({ story: A });
    expect(composeNext({ ...ctx, crossoverDoneTonight: true })).toMatchObject({ story: A });
  });

  it('rule 6: the next trail story', () => {
    expect(composeNext({ ...base, trailNext: A })).toMatchObject({ kind: 'story', story: A });
  });

  it('rule 7: a due quiz when the trail has run out', () => {
    expect(composeNext({ ...base, dueQuizzes: [Q], newsNext: N, reruns: [R] })).toMatchObject({ kind: 'quiz', story: Q });
  });

  it('rule 8: news when the trail has run out, at most twice a night', () => {
    const ctx = { ...base, newsNext: N, reruns: [R] };
    expect(composeNext(ctx)).toMatchObject({ kind: 'story', story: N });
    expect(composeNext({ ...ctx, newsShownTonight: 2 })).toMatchObject({ kind: 'rerun', story: R });
  });

  it('rule 9: reruns', () => {
    expect(composeNext({ ...base, reruns: [R] })).toMatchObject({ kind: 'rerun', story: R });
  });

  it('rule 10: never stalls', () => {
    expect(composeNext(base)).toMatchObject({ kind: 'rerun', story: base.fallbackStory });
  });
});

describe('pickTrailNext', () => {
  const L1 = story('l1');
  const L2 = story('l2');
  const ai = (id: string, over: Partial<Story> = {}) => story(id, { origin: 'ai', ...over });
  const AI1 = ai('ai1', { createdAt: 1 });

  it('takes library stories first, in trail order', () => {
    expect(pickTrailNext('psychology', [L1, L2], [AI1], new Set([L1.id]))).toBe(L2);
  });

  it('then the oldest unseen AI story for the subject that is not a crossover', () => {
    const ready = [
      ai('newer', { createdAt: 5 }),
      ai('cross', { crossover: true }),
      ai('other', { subject: 'history' }),
      ai('seen'),
      AI1,
    ];
    expect(pickTrailNext('psychology', [L1, L2], ready, new Set([L1.id, L2.id, 'seen']))).toBe(AI1);
  });

  it('returns null when nothing is left', () => {
    expect(pickTrailNext('psychology', [L1], [], new Set([L1.id]))).toBeNull();
  });
});

describe('pickCrossover', () => {
  const lib = story('lib', { subject: 'economics', crossover: true });
  const ai = (id: string, over: Partial<Story> = {}) =>
    story(id, { origin: 'ai', subject: 'economics', crossover: true, linkedFrom: 'memory', ...over });

  it('takes the first unseen library crossover', () => {
    const lib2 = story('lib2', { crossover: true });
    expect(pickCrossover('psychology', [lib, lib2], [ai('ai1')], new Set())).toBe(lib);
    expect(pickCrossover('psychology', [lib, lib2], [ai('ai1')], new Set(['lib']))).toBe(lib2);
  });

  it('then the oldest unseen linked AI crossover from another subject', () => {
    const oldest = ai('oldest', { createdAt: 1 });
    const ready = [
      ai('newer', { createdAt: 5 }),
      ai('plain', { crossover: false }),
      ai('unlinked', { linkedFrom: undefined }),
      ai('own', { subject: 'psychology' }),
      ai('seen'),
      oldest,
    ];
    expect(pickCrossover('psychology', [lib], ready, new Set(['lib', 'seen']))).toBe(oldest);
  });

  it('returns null when nothing is left', () => {
    expect(pickCrossover('psychology', [lib], [], new Set(['lib']))).toBeNull();
  });
});
