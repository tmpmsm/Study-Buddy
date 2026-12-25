import { useEffect, useId, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { isProperRead, MIN_MS_PER_PAGE } from '../domain/points';
import { subjectColor, subjectName } from '../domain/subjects';
import type { Story } from '../domain/types';

const SWIPE_PX = 40;
const DEEPER_UNAVAILABLE = 'Needs a connection and a Claude key';
const DEEPER_FAILED = "Couldn't go deeper. Try later.";

export interface StoryViewProps {
  story: Story;
  rerun?: boolean;
  onRead(pageMs: number[]): void;
  onSave(): void;
  saved: boolean;
  deeperState: 'idle' | 'loading' | 'unavailable';
  /** May resolve to 'failed', to show that the call didn't work. */
  onDeeper(): void | Promise<unknown>;
  onActivity?(): void;
  /** True while something covers the feed, so the time doesn't count as reading. */
  paused?: boolean;
}

/**
 * Times each page while the story is on screen. Reports once: when the last page
 * has had long enough to be read, or as the story leaves the screen if the read
 * already counts. Leaving earlier only pauses, so a revisit carries on.
 */
function useReadTimer(pageCount: number, onRead: (pageMs: number[]) => void, paused: boolean) {
  const rootRef = useRef<HTMLElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;

  const [timer] = useState(() => {
    const pageMs: number[] = new Array(pageCount).fill(0);
    const last = pageCount - 1;
    let page = 0;
    let onScreen = false;
    let covered = false;
    let since: number | null = null;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let reported = false;

    function stop() {
      clearTimeout(timeout);
      if (since !== null) pageMs[page] += Date.now() - since;
      since = null;
    }
    function report() {
      stop();
      if (reported) return;
      reported = true;
      onReadRef.current([...pageMs]);
    }
    function start() {
      if (since !== null || !onScreen || covered || document.hidden) return;
      since = Date.now();
      if (page !== last || reported) return;
      // Long enough for the whole story to count, never less than one page's worth.
      const before = pageMs.slice(0, last).reduce((sum, ms) => sum + ms, 0);
      const needed = Math.max(MIN_MS_PER_PAGE, MIN_MS_PER_PAGE * pageCount - before);
      timeout = setTimeout(report, Math.max(0, needed - pageMs[last]));
    }
    return {
      turnTo(next: number) {
        stop();
        page = next;
        start();
      },
      setOnScreen(visible: boolean) {
        onScreen = visible;
        if (visible) {
          start();
          return;
        }
        stop();
        if (isProperRead(pageMs, pageCount)) report();
      },
      setHidden(hidden: boolean) {
        if (hidden) stop();
        else start();
      },
      setCovered(next: boolean) {
        covered = next;
        if (next) stop();
        else start();
      },
    };
  });

  useEffect(() => timer.setCovered(paused), [timer, paused]);

  useEffect(() => {
    const onVisibility = () => timer.setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVisibility);

    // The feed keeps off-screen stories mounted, so being mounted isn't being seen.
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === 'undefined') {
      timer.setOnScreen(true);
    } else {
      observer = new IntersectionObserver(
        (entries) => timer.setOnScreen(entries[entries.length - 1].intersectionRatio >= 0.6),
        { threshold: [0, 0.6] },
      );
      observer.observe(rootRef.current!);
    }
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      timer.setOnScreen(false);
    };
  }, [timer]);

  return { rootRef, turnTo: timer.turnTo };
}

function SourceLine({ story }: { story: Story }) {
  const { kind, label, url, checkQuery } = story.source;
  if (kind === 'web') {
    return (
      <p className="story-source">
        {label}
        {url?.startsWith('https://') && (
          <>
            {' · '}
            <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open source: ${label}`}>
              {url}
            </a>
          </>
        )}
      </p>
    );
  }
  return (
    <p className="story-source">
      {kind === 'claude' ? 'Written by Claude' : 'Study Buddy library'}
      {' · '}
      <a
        href={`https://www.google.com/search?q=${encodeURIComponent(checkQuery ?? story.topic)}`}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Check this on Google"
      >
        Check this
      </a>
    </p>
  );
}

export function StoryView({
  story,
  rerun,
  onRead,
  onSave,
  saved,
  deeperState,
  onDeeper,
  onActivity,
  paused = false,
}: StoryViewProps) {
  const pages = [story.hook, ...story.explain, story.takeaway];
  const last = pages.length - 1;
  const [page, setPage] = useState(0);
  const { rootRef, turnTo } = useReadTimer(pages.length, onRead, paused);
  const press = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const captionId = useId();
  const [deeperFailed, setDeeperFailed] = useState(false);

  function goDeeper() {
    setDeeperFailed(false);
    void Promise.resolve(onDeeper()).then((outcome) => setDeeperFailed(outcome === 'failed'));
  }

  function move(step: 1 | -1) {
    const next = page + step;
    if (next < 0 || next > last) return;
    setPage(next);
    turnTo(next);
  }

  function onPointerDown(e: PointerEvent) {
    swiped.current = false;
    const guard = parseFloat(getComputedStyle(e.currentTarget).getPropertyValue('--edge-guard')) || 24;
    // A swipe from the very edge is the iOS back gesture, not ours.
    const fromEdge = e.clientX - rootRef.current!.getBoundingClientRect().left < guard;
    press.current = fromEdge ? null : { x: e.clientX, y: e.clientY };
  }

  function onPointerUp(e: PointerEvent) {
    const from = press.current;
    press.current = null;
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(e.clientY - from.y)) return;
    swiped.current = true;
    onActivity?.();
    move(dx < 0 ? 1 : -1);
  }

  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    onActivity?.();
    move(e.key === 'ArrowRight' ? 1 : -1);
  }

  function tap(step: 1 | -1) {
    if (!swiped.current) move(step);
    swiped.current = false;
  }

  function share() {
    // Rejects when the share sheet is closed without sharing: nothing to do.
    navigator.share({ title: story.topic, text: `${story.hook} — ${story.takeaway}` }).catch(() => {});
  }

  return (
    <article
      ref={rootRef}
      className="story"
      style={{ '--glow': subjectColor(story.subject) } as CSSProperties}
      aria-label={story.topic}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onClickCapture={() => onActivity?.()}
    >
      <div className="story-ticks" role="img" aria-label={`Page ${page + 1} of ${pages.length}`}>
        {pages.map((_, i) => (
          <i key={i} className={i <= page ? 'on' : undefined} />
        ))}
      </div>

      <div className="story-body" onPointerDown={onPointerDown} onPointerUp={onPointerUp}>
        <div className="story-inner">
          <div className="story-page" key={page}>
            {page === 0 ? (
              <>
                <div className="story-pills">
                  <span className="pill pill-subject">{subjectName(story.subject)}</span>
                  {story.style === 'myth' && <span className="pill">Myth busted</span>}
                  {rerun && <span className="pill">Rerun</span>}
                </div>
                {story.linkedFrom && <p className="muted">{`Linked to: ${story.linkedFrom}`}</p>}
                <h2>{story.hook}</h2>
              </>
            ) : (
              <p className={page === last ? 'story-takeaway' : undefined}>{pages[page]}</p>
            )}
            {page === last && <SourceLine story={story} />}
          </div>
          <button
            type="button"
            className="tap tap-prev"
            data-testid="tap-prev"
            aria-label="Previous page"
            onClick={() => tap(-1)}
          />
          <button
            type="button"
            className="tap tap-next"
            data-testid="tap-next"
            aria-label="Next page"
            onClick={() => tap(1)}
          />
        </div>
      </div>

      <div className="story-actions">
        <button type="button" className="action" aria-label={saved ? 'Saved' : 'Save'} aria-pressed={saved} onClick={onSave}>
          {saved ? '♥ Saved' : '♡ Save'}
        </button>
        <button
          type="button"
          className="action"
          aria-label="Go deeper"
          aria-busy={deeperState === 'loading'}
          aria-describedby={deeperState === 'unavailable' ? captionId : undefined}
          title={deeperState === 'unavailable' ? DEEPER_UNAVAILABLE : undefined}
          disabled={deeperState !== 'idle'}
          onClick={goDeeper}
        >
          {deeperState === 'loading' ? 'Loading…' : '＋ Go deeper'}
        </button>
        {typeof navigator.share === 'function' && (
          <button type="button" className="action" aria-label="Share" onClick={share}>
            ↗ Share
          </button>
        )}
        {/* Shown as text too: a phone never shows the tooltip. */}
        {deeperState === 'unavailable' && (
          <p id={captionId} className="action-caption">
            {DEEPER_UNAVAILABLE}
          </p>
        )}
        {deeperFailed && deeperState !== 'unavailable' && (
          <p className="action-caption" role="status">
            {DEEPER_FAILED}
          </p>
        )}
      </div>
    </article>
  );
}
