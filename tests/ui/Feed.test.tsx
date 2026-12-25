import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FeedItem } from '../../src/domain/types';
import { Feed } from '../../src/ui/Feed';

const items = (n: number): FeedItem[] =>
  Array.from({ length: n }, (_, i) => ({ kind: 'pitstop', minutes: i, ideasTonight: 0 }));
const renderItem = (_: FeedItem, index: number) => <p>item {index}</p>;

function scrollTo(index: number) {
  const feed = screen.getByRole('feed');
  Object.defineProperty(feed, 'clientHeight', { value: 500, configurable: true });
  feed.scrollTop = index * 500;
  fireEvent.scroll(feed);
}

describe('Feed', () => {
  it('renders every item with its index', () => {
    render(<Feed items={items(3)} onNeedMore={() => {}} renderItem={renderItem} />);
    expect(screen.getAllByText(/^item \d$/)).toHaveLength(3);
    expect(screen.getByText('item 2')).toBeVisible();
  });

  it('asks for more only within 2 items of the end, once per length', () => {
    const onNeedMore = vi.fn();
    const { rerender } = render(<Feed items={items(6)} onNeedMore={onNeedMore} renderItem={renderItem} />);
    scrollTo(2);
    expect(onNeedMore).not.toHaveBeenCalled();
    scrollTo(3);
    scrollTo(4);
    scrollTo(5);
    expect(onNeedMore).toHaveBeenCalledTimes(1);

    rerender(<Feed items={items(9)} onNeedMore={onNeedMore} renderItem={renderItem} />);
    expect(onNeedMore).toHaveBeenCalledTimes(1);
    scrollTo(6);
    expect(onNeedMore).toHaveBeenCalledTimes(2);
  });

  it('asks straight away when the list is already short', () => {
    const onNeedMore = vi.fn();
    const { rerender } = render(<Feed items={items(2)} onNeedMore={onNeedMore} renderItem={renderItem} />);
    rerender(<Feed items={items(2)} onNeedMore={onNeedMore} renderItem={renderItem} />);
    expect(onNeedMore).toHaveBeenCalledTimes(1);
  });

  it('reports activity each time the snapped item changes', () => {
    const onActivity = vi.fn();
    render(<Feed items={items(6)} onNeedMore={() => {}} onActivity={onActivity} renderItem={renderItem} />);
    expect(onActivity).not.toHaveBeenCalled();
    scrollTo(0);
    expect(onActivity).not.toHaveBeenCalled();
    scrollTo(1);
    scrollTo(1);
    expect(onActivity).toHaveBeenCalledTimes(1);
    scrollTo(2);
    scrollTo(1);
    expect(onActivity).toHaveBeenCalledTimes(3);
  });

  it('keeps each item mounted when one is inserted before it', () => {
    const story = (id: string) => ({ kind: 'story', story: { id } }) as FeedItem;
    const render_ = (item: FeedItem) => <p>{'story' in item ? item.story.id : item.kind}</p>;
    const error = vi.spyOn(console, 'error');
    const pit: FeedItem = { kind: 'pitstop', minutes: 30, ideasTonight: 1 };
    const { rerender } = render(<Feed items={[story('a'), story('b'), pit]} onNeedMore={() => {}} renderItem={render_} />);
    const b = screen.getByText('b');
    const stop = screen.getByText('pitstop');
    // A deeper story goes in after "a"; a repeat and a second pit stop arrive at the end.
    rerender(
      <Feed items={[story('a'), story('new'), story('b'), pit, story('a'), pit]} onNeedMore={() => {}} renderItem={render_} />,
    );
    expect(screen.getByText('b')).toBe(b);
    expect(screen.getAllByText('pitstop')[0]).toBe(stop);
    expect(screen.getAllByText('a')).toHaveLength(2);
    expect(error).not.toHaveBeenCalled(); // no duplicate keys
    error.mockRestore();
  });
});
