import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { subjectName } from '../../src/domain/subjects';
import { App } from '../../src/ui/App';

afterEach(() => vi.useRealTimers());

// I1: someone who only swipes up through the feed, never tapping, still gets a pit stop.
describe('App feed scrolling', () => {
  it('counts scrolling as use, so pure scrolling reaches a pit stop after 30 minutes', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-25T21:00:00'));
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole('button', { name: new RegExp(subjectName('science')) }));
    const feed = await screen.findByRole('feed');
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(0));
    Object.defineProperty(feed, 'clientHeight', { value: 500, configurable: true });

    // One card every 4 minutes, by scrolling alone: no taps, swipes or keys.
    for (let i = 1; i <= 12 && !screen.queryByRole('region', { name: 'Pit stop' }); i++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 11, 25, 21, i * 4)));
      act(() => {
        feed.scrollTop = i * 500;
        fireEvent.scroll(feed);
      });
    }
    expect(screen.getByRole('region', { name: 'Pit stop' })).toBeInTheDocument();
  });
});
