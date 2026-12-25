import { useEffect, useRef } from 'react';
import { BADGES } from '../domain/badges';
import type { BadgeId } from '../domain/badges';

const SHOW_MS = 2500;

export function BadgeToast({ badge, onDone }: { badge: BadgeId; onDone(): void }) {
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    const timer = setTimeout(() => done.current(), SHOW_MS);
    return () => clearTimeout(timer);
  }, [badge]);

  const { emoji, name, description } = BADGES.find((b) => b.id === badge)!;
  return (
    <div className="badge-toast" role="status" key={badge}>
      <span className="badge-toast-emoji" aria-hidden="true">
        {emoji}
      </span>
      <strong>{name}</strong>
      <span>{description}</span>
    </div>
  );
}
