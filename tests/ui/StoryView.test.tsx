import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Story } from '../../src/domain/types';
import { isProperRead } from '../../src/domain/points';
import { StoryView } from '../../src/ui/StoryView';

const s3pages: Story = {
  id: 's1',
  subject: 'psychology',
  topic: 'Social proof',
  linkedFrom: 'Bystander effect',
  hook: 'Why do we copy strangers?',
  explain: ['When unsure, we look at what others do.'],
  takeaway: 'Crowds can be wrong too.',
  quiz: { question: 'Q?', answer: 'A', wrong: ['B', 'C'] },
  source: { kind: 'claude', label: 'Written by Claude', checkQuery: 'social proof & conformity' },
  origin: 'ai',
  createdAt: 0,
};

const props = { onRead: () => {}, onSave: () => {}, saved: false, deeperState: 'idle' as const, onDeeper: () => {} };
const setup = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
const next = () => screen.getByTestId('tap-next');
const prev = () => screen.getByTestId('tap-prev');

/** A stand-in IntersectionObserver, so tests can scroll the story on and off screen. */
function fakeObserver() {
  let notify: IntersectionObserverCallback = () => {};
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: IntersectionObserverCallback) {
        notify = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  return (ratio: number) =>
    act(() => notify([{ intersectionRatio: ratio } as IntersectionObserverEntry], {} as IntersectionObserver));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('StoryView', () => {
  it('pages through hook, explain and takeaway, then reports the read once', async () => {
    const user = setup();
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    expect(screen.getByText(s3pages.hook)).toBeVisible();
    expect(screen.getByText(`Linked to: ${s3pages.linkedFrom}`)).toBeVisible();
    wait(2000);
    await user.click(next());
    expect(screen.getByText(s3pages.explain[0])).toBeVisible();
    wait(2000);
    await user.click(next());
    expect(screen.getByText(s3pages.takeaway)).toBeVisible();
    wait(2000);
    await user.click(next()); // already last: no-op
    expect(onRead).toHaveBeenCalledTimes(1);
    const pageMs: number[] = onRead.mock.calls[0][0];
    expect(pageMs).toHaveLength(3);
    expect(isProperRead(pageMs, 3)).toBe(true);
    expect(screen.getByRole('link', { name: /check this/i })).toHaveAttribute(
      'href',
      `https://www.google.com/search?q=${encodeURIComponent(s3pages.source.checkQuery!)}`,
    );
    expect(screen.getByRole('link', { name: /check this/i })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: /check this/i })).toHaveAttribute('target', '_blank');
  });

  it('gives a dense pageMs with zeros for pages passed instantly, which is not a proper read', () => {
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    fireEvent.click(next());
    fireEvent.click(next());
    wait(10_000);
    const pageMs: number[] = onRead.mock.calls[0][0];
    expect(Object.keys(pageMs)).toHaveLength(3);
    expect(pageMs.slice(0, 2)).toEqual([0, 0]);
    expect(isProperRead(pageMs, 3)).toBe(false);
  });

  it('waits long enough on the last page to count a quick-ish but complete read', () => {
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    wait(1000);
    fireEvent.click(next());
    wait(1000);
    fireEvent.click(next());
    wait(2400);
    expect(onRead).not.toHaveBeenCalled();
    wait(200);
    expect(isProperRead(onRead.mock.calls[0][0], 3)).toBe(true);
  });

  it('only times a story while it is on screen', () => {
    const scrollTo = fakeObserver();
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    wait(60_000); // still off screen
    scrollTo(1);
    wait(2000);
    fireEvent.click(next());
    wait(2000);
    fireEvent.click(next());
    wait(2000);
    expect(onRead.mock.calls[0][0]).toEqual([2000, 2000, 1500]);
  });

  it('reports nothing when left before the read counts', () => {
    const scrollTo = fakeObserver();
    const onRead = vi.fn();
    const { unmount } = render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    scrollTo(1);
    wait(2000);
    fireEvent.click(next());
    wait(2000);
    fireEvent.click(next());
    wait(300);
    scrollTo(0);
    wait(60_000);
    unmount();
    expect(onRead).not.toHaveBeenCalled();
  });

  it('picks up where it left off on a revisit, and reports one proper read', () => {
    const scrollTo = fakeObserver();
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    scrollTo(1);
    wait(2000);
    fireEvent.click(next());
    wait(2000);
    fireEvent.click(next());
    wait(300);
    scrollTo(0);
    wait(60_000);
    scrollTo(1);
    wait(1200);
    scrollTo(0);
    scrollTo(1);
    wait(10_000);
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(onRead.mock.calls[0][0]).toEqual([2000, 2000, 1500]);
    expect(isProperRead(onRead.mock.calls[0][0], 3)).toBe(true);
  });

  it('pauses the clock while the app is in the background', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const onRead = vi.fn();
    render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    wait(2000);
    hidden.mockReturnValue(true);
    fireEvent(document, new Event('visibilitychange'));
    wait(60_000);
    hidden.mockReturnValue(false);
    fireEvent(document, new Event('visibilitychange'));
    fireEvent.click(next());
    wait(2000);
    fireEvent.click(next());
    wait(2000);
    expect(onRead.mock.calls[0][0]).toEqual([2000, 2000, 1500]);
    hidden.mockRestore();
  });

  it('moves by swipe and arrow keys, ignoring swipes from the left edge', () => {
    const onActivity = vi.fn();
    render(<StoryView {...props} story={s3pages} onActivity={onActivity} />);
    const swipe = (from: number, to: number) => {
      fireEvent.pointerDown(next(), { clientX: from, clientY: 300 });
      fireEvent.pointerUp(next(), { clientX: to, clientY: 305 });
    };
    swipe(10, 200);
    swipe(300, 100);
    expect(screen.getByText(s3pages.explain[0])).toBeVisible();
    fireEvent.click(next()); // the click that trails a swipe is ignored
    expect(screen.getByText(s3pages.explain[0])).toBeVisible();
    swipe(100, 300);
    expect(screen.getByText(s3pages.hook)).toBeVisible();
    fireEvent.keyDown(next(), { key: 'ArrowRight' });
    expect(screen.getByText(s3pages.explain[0])).toBeVisible();
    fireEvent.keyDown(next(), { key: 'ArrowLeft' });
    expect(screen.getByText(s3pages.hook)).toBeVisible();
    expect(onActivity).toHaveBeenCalled();
  });

  it('calls onActivity on every tap', async () => {
    const user = setup();
    const onActivity = vi.fn();
    render(<StoryView {...props} story={s3pages} onActivity={onActivity} />);
    await user.click(next());
    await user.click(prev());
    await user.click(prev());
    expect(onActivity).toHaveBeenCalledTimes(3);
  });

  it('shows myth and rerun pills', () => {
    render(<StoryView {...props} rerun story={{ ...s3pages, style: 'myth' }} />);
    expect(screen.getByText('Myth busted')).toBeVisible();
    expect(screen.getByText('Rerun')).toBeVisible();
  });

  it('saves and goes deeper', async () => {
    const user = setup();
    const onSave = vi.fn();
    const onDeeper = vi.fn();
    render(<StoryView {...props} story={s3pages} onSave={onSave} onDeeper={onDeeper} />);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByRole('button', { name: 'Go deeper' }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onDeeper).toHaveBeenCalledTimes(1);
  });

  it('says so briefly when going deeper fails, and clears it on the next try', async () => {
    const user = setup();
    const onDeeper = vi.fn(async () => 'failed' as const);
    render(<StoryView {...props} story={s3pages} onDeeper={onDeeper} />);
    expect(screen.queryByText("Couldn't go deeper. Try later.")).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Go deeper' }));
    expect(await screen.findByText("Couldn't go deeper. Try later.")).toBeVisible();
    onDeeper.mockResolvedValueOnce('added' as never);
    await user.click(screen.getByRole('button', { name: 'Go deeper' }));
    await act(async () => {});
    expect(screen.queryByText("Couldn't go deeper. Try later.")).toBeNull();
  });

  it('disables Go deeper with a reason when unavailable', () => {
    render(<StoryView {...props} story={s3pages} deeperState="unavailable" />);
    const button = screen.getByRole('button', { name: 'Go deeper' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'Needs a connection and a Claude key');
    const caption = screen.getByText('Needs a connection and a Claude key');
    expect(caption).toBeVisible();
    expect(button).toHaveAttribute('aria-describedby', caption.id);
  });

  it('hides Share when unsupported, and shares hook and takeaway when supported', async () => {
    const { unmount } = render(<StoryView {...props} story={s3pages} />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    unmount();
    const user = setup();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    render(<StoryView {...props} story={s3pages} />);
    await user.click(screen.getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledWith({
      title: s3pages.topic,
      text: `${s3pages.hook} — ${s3pages.takeaway}`,
    });
    delete (navigator as { share?: unknown }).share;
  });

  it.each([
    ['https://example.com/a', true],
    ['http://example.com/a', false],
    ['javascript:alert(1)', false],
  ])('links a web source url %s only if https', (url, linked) => {
    render(<StoryView {...props} story={{ ...s3pages, source: { kind: 'web', label: 'Example News', url } }} />);
    fireEvent.click(next());
    fireEvent.click(next());
    expect(screen.getByText(/^Example News/)).toBeVisible();
    expect(screen.queryByRole('link') !== null).toBe(linked);
  });

  it('labels a library source', () => {
    render(<StoryView {...props} story={{ ...s3pages, source: { kind: 'library', label: 'Library', checkQuery: 'x' } }} />);
    fireEvent.click(next());
    fireEvent.click(next());
    expect(screen.getByText(/Study Buddy library/)).toHaveTextContent('Study Buddy library · Check this');
  });

  it('stops the clock while paused, and carries on after', async () => {
    const onRead = vi.fn();
    const { rerender } = render(<StoryView {...props} story={s3pages} onRead={onRead} />);
    const show = (paused: boolean) => rerender(<StoryView {...props} story={s3pages} onRead={onRead} paused={paused} />);
    const user = setup();
    await user.click(next());
    await user.click(next());
    show(true);
    wait(60_000);
    expect(onRead).not.toHaveBeenCalled();
    show(false);
    wait(10_000);
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(onRead.mock.calls[0][0].reduce((a: number, b: number) => a + b, 0)).toBeLessThan(60_000);
  });
});
