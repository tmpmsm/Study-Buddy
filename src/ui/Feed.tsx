import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { FeedItem } from '../domain/types';

const NEAR_END = 2;

export interface FeedProps {
  items: FeedItem[];
  onNeedMore(): void;
  /** Called whenever a different item snaps into view: scrolling counts as use. */
  onActivity?(): void;
  renderItem: (item: FeedItem, index: number) => ReactNode;
}

export function Feed({ items, onNeedMore, onActivity, renderItem }: FeedProps) {
  const ref = useRef<HTMLDivElement>(null);
  const askedAt = useRef<number | null>(null);
  const snapped = useRef(0);

  function check() {
    const el = ref.current!;
    const current = el.clientHeight ? Math.round(el.scrollTop / el.clientHeight) : 0;
    if (current !== snapped.current) {
      snapped.current = current;
      onActivity?.();
    }
    if (items.length - 1 - current > NEAR_END || askedAt.current === items.length) return;
    askedAt.current = items.length;
    onNeedMore();
  }

  // A short list may never be scrolled, so look whenever its length changes.
  useEffect(check, [items.length]);

  // Keys ignore position, so inserting an item never remounts the ones after it.
  // The count only separates repeats, such as a second pit stop.
  const seen = new Map<string, number>();
  const keys = items.map((item) => {
    const base = 'story' in item ? `${item.kind}:${item.story.id}` : item.kind;
    const repeat = seen.get(base) ?? 0;
    seen.set(base, repeat + 1);
    return `${base}:${repeat}`;
  });

  return (
    <div ref={ref} className="feed" role="feed" aria-label="Ideas" onScroll={check}>
      {items.map((item, index) => (
        <div className="feed-item" key={keys[index]}>
          {renderItem(item, index)}
        </div>
      ))}
    </div>
  );
}
