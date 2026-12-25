import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SB } from '../../src/app/useStudyBuddy';
import { loadLibrary } from '../../src/content/library';
import { addNights, nightKey, nightLabel } from '../../src/domain/night';
import type { FeedItem, Progress } from '../../src/domain/types';
import { App } from '../../src/ui/App';
import { makeStub } from './stubSB';

const hook = vi.hoisted(() => ({ sb: null as unknown }));
vi.mock('../../src/app/useStudyBuddy', () => ({ useStudyBuddy: () => hook.sb }));

const story = loadLibrary().trails.history![0];

function show(over: Partial<SB>) {
  const stub = makeStub(over);
  hook.sb = stub;
  render(<App />);
  return stub;
}

afterEach(() => vi.useRealTimers());

describe('App wiring', () => {
  it('labels a quiz with the night the story was read, and reports activity then the answer', async () => {
    const today = nightKey(new Date());
    const readNight = addNights(today, -1);
    const calls: string[] = [];
    const item: FeedItem = { kind: 'quiz', story, options: [story.quiz.answer, ...story.quiz.wrong] };
    const stub = show({
      items: [item],
      progress: [{ storyId: story.id, readNight } as Progress],
      onActivity: vi.fn(() => void calls.push('activity')),
      onQuizAnswer: vi.fn(async () => void calls.push('answer')),
    });
    expect(screen.getByText(`Quick check · From ${nightLabel(readNight, today)}`)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: story.quiz.answer }));
    expect(stub.onQuizAnswer).toHaveBeenCalledWith(story, true);
    expect(calls).toEqual(['activity', 'answer']);
  });

  it('shows rerun, pit stop and backup reminder cards', async () => {
    show({
      items: [{ kind: 'rerun', story }, { kind: 'pitstop', minutes: 30, ideasTonight: 4 }, { kind: 'backup-reminder' }],
    });
    expect(screen.getByText('Rerun')).toBeVisible();
    expect(screen.getByRole('heading', { name: '30 minutes in. Pit stop?' })).toBeVisible();
    expect(screen.getByText(/learned 4 ideas tonight/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Back up in Settings' }));
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  });

  it('shows the banner when there are no new stories', () => {
    show({ noNewStories: true });
    expect(screen.getByText('New stories need a connection')).toBeVisible();
  });

  it('has no banner otherwise', () => {
    show({});
    expect(screen.queryByText('New stories need a connection')).toBeNull();
  });

  it('toasts the first pending badge and dismisses it', () => {
    vi.useFakeTimers();
    const stub = show({ pendingBadges: ['pole-position', 'night-owl'] });
    expect(screen.getByText('Pole position')).toBeVisible();
    expect(screen.queryByText('Night race')).toBeNull();
    act(() => void vi.advanceTimersByTime(2500));
    expect(stub.dismissBadge).toHaveBeenCalledWith('pole-position');
  });
});
