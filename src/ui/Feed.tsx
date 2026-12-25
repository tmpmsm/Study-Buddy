import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { FeedItem } from '../domain/types';

const NEAR_END = 2;

export interface FeedProps {
  items: FeedItem[];
  onNeedMore(): void;
  renderItem: (item: FeedItem, index: number) => ReactNode;
}

export function Feed({ items, onNeedMore, renderItem }: FeedProps) {
  const ref = useRef<HTMLDivElement>(null);
  const askedAt = useRef<number | null>(null);

  function check() {
    const el = ref.current!;
    const current = el.clientHeight ? Math.round(el.scrollTop / el.clientHeight) : 0;
    if (items.length - 1 - current > NEAR_END || askedAt.current === items.length) return;
    askedAt.current = items.length;
    onNeedMore();
  }

  // A short list may never be scrolled, so look whenever its length changes.
  useEffect(check, [items.length]);

  return (
    <div ref={ref} className="feed" role="feed" aria-label="Ideas" onScroll={check}>
      {items.map((item, index) => (
        <div className="feed-item" key={`${item.kind}:${'story' in item ? item.story.id : ''}:${index}`}>
          {renderItem(item, index)}
        </div>
      ))}
    </div>
  );
}
