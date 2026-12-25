import { useEffect, useRef, useState } from 'react';
import { useStudyBuddy, type SB } from '../app/useStudyBuddy';
import { nightKey } from '../domain/night';
import type { FeedItem } from '../domain/types';
import { BadgeToast } from './BadgeToast';
import { Feed } from './Feed';
import { PitStop } from './PitStop';
import { QuizView } from './QuizView';
import { Settings } from './Settings';
import { StoryView } from './StoryView';
import { TopBar } from './TopBar';
import { TrackPicker } from './TrackPicker';
import { Trophies } from './Trophies';

type Sheet = 'trophies' | 'settings' | 'track';

const SHEET_NAMES: Record<Sheet, string> = {
  trophies: 'Trophies',
  settings: 'Settings',
  track: 'Change track',
};

function renderItem(sb: SB, item: FeedItem, paused: boolean, openSettings: () => void) {
  switch (item.kind) {
    case 'story':
    case 'rerun': {
      const { story } = item;
      return (
        <StoryView
          story={story}
          rerun={item.kind === 'rerun'}
          onRead={(pageMs) => void sb.onStoryRead(story, pageMs)}
          onSave={() => void sb.toggleSave(story)}
          saved={sb.saved(story.id)}
          deeperState={sb.deeperState}
          onDeeper={() => void sb.openDeeper(story)}
          onActivity={sb.onActivity}
          paused={paused}
        />
      );
    }
    case 'quiz': {
      const { story, options } = item;
      const today = nightKey(new Date());
      return (
        <QuizView
          story={story}
          options={options}
          night={sb.progress.find((p) => p.storyId === story.id)?.readNight ?? today}
          today={today}
          onAnswer={(correct) => {
            sb.onActivity();
            void sb.onQuizAnswer(story, correct);
          }}
        />
      );
    }
    case 'pitstop':
      return <PitStop minutes={item.minutes} ideasTonight={item.ideasTonight} />;
    case 'backup-reminder':
      return (
        <section className="card" aria-label="Backup reminder">
          <h2>Keep your progress safe</h2>
          <p>Save a backup now and then.</p>
          <button type="button" className="button" aria-label="Back up in Settings" onClick={openSettings}>
            Back up in Settings
          </button>
        </section>
      );
  }
}

export function App() {
  const sb = useStudyBuddy();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const { fontScale } = sb.settings;
  const sheetRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  // The week can end while the track sheet is open; the full picker takes over.
  const trackSheetOver = sheet === 'track' && sb.needsTrackPick;
  const open = !sb.ready || trackSheetOver ? null : sheet;

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
  }, [fontScale]);

  useEffect(() => {
    if (trackSheetOver) setSheet(null); // So it can't come back after the pick.
  }, [trackSheetOver]);

  // Focus goes into a sheet and back to whatever opened it. Escape closes it.
  useEffect(() => {
    if (!open) {
      opener.current?.focus();
      opener.current = null;
      return;
    }
    sheetRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSheet(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!sb.ready) {
    return (
      <main className="screen">
        <h1>Study Buddy</h1>
        <p className="muted">Loading…</p>
      </main>
    );
  }

  const close = () => setSheet(null);
  const openSheet = (next: Sheet) => {
    opener.current = document.activeElement as HTMLElement | null;
    setSheet(next);
  };
  // Nothing behind a sheet can be tapped or read out. (React 18 has no `inert` prop.)
  const behind = open ? { inert: '' } : {};
  const badge = sb.pendingBadges[0];

  return (
    <>
      {sb.needsTrackPick ? (
        <main className="screen" {...behind}>
          <TrackPicker sb={sb} onRestore={() => openSheet('settings')} />
        </main>
      ) : (
        // Stays mounted under a sheet, so the feed keeps its place.
        <main className="app" {...behind}>
          <TopBar
            week={sb.week}
            subject={sb.track!.current.subject}
            trackNight={sb.trackNight}
            streak={sb.streak}
            pointsTonight={sb.pointsTonight}
            onOpenTrophies={() => openSheet('trophies')}
            onOpenSettings={() => openSheet('settings')}
            onChangeTrack={() => openSheet('track')}
          />
          {sb.noNewStories && (
            <p className="banner" role="status">
              New stories need a connection
            </p>
          )}
          {/* Asks for the first cards itself, as soon as it shows an empty list. */}
          <Feed
            items={sb.items}
            onNeedMore={sb.loadMore}
            onActivity={sb.onActivity}
            renderItem={(item) => renderItem(sb, item, open !== null, () => openSheet('settings'))}
          />
        </main>
      )}

      {open && (
        <div
          ref={sheetRef}
          className="screen sheet"
          role="dialog"
          aria-modal="true"
          aria-label={SHEET_NAMES[open]}
          tabIndex={-1}
        >
          {open === 'trophies' && <Trophies sb={sb} onClose={close} />}
          {open === 'settings' && <Settings sb={sb} onClose={close} />}
          {open === 'track' && <TrackPicker sb={sb} onClose={close} />}
        </div>
      )}

      {badge && <BadgeToast badge={badge} onDone={() => sb.dismissBadge(badge)} />}
    </>
  );
}
