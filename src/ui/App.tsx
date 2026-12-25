import { useEffect, useState } from 'react';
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
          <button type="button" className="button" aria-label="Export backup" onClick={openSettings}>
            Export backup
          </button>
        </section>
      );
  }
}

export function App() {
  const sb = useStudyBuddy();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const { fontScale } = sb.settings;

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', String(fontScale));
  }, [fontScale]);

  if (!sb.ready) {
    return (
      <main className="screen">
        <h1>Study Buddy</h1>
        <p className="muted">Loading…</p>
      </main>
    );
  }

  const close = () => setSheet(null);
  // The week can end while the track sheet is open; the full picker takes over.
  const open = sheet === 'track' && sb.needsTrackPick ? null : sheet;
  const badge = sb.pendingBadges[0];

  return (
    <>
      {sb.needsTrackPick ? (
        <main className="screen">
          <TrackPicker sb={sb} />
        </main>
      ) : (
        // Stays mounted under a sheet, so the feed keeps its place.
        <main className="app">
          <TopBar
            week={sb.week}
            subject={sb.track!.current.subject}
            trackNight={sb.trackNight}
            streak={sb.streak}
            pointsTonight={sb.pointsTonight}
            onOpenTrophies={() => setSheet('trophies')}
            onOpenSettings={() => setSheet('settings')}
            onChangeTrack={() => setSheet('track')}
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
            renderItem={(item) => renderItem(sb, item, open !== null, () => setSheet('settings'))}
          />
        </main>
      )}

      {open && (
        <div className="screen sheet" role="dialog" aria-modal="true" aria-label={SHEET_NAMES[open]}>
          {open === 'trophies' && <Trophies sb={sb} onClose={close} />}
          {open === 'settings' && <Settings sb={sb} onClose={close} />}
          {open === 'track' && <TrackPicker sb={sb} onClose={close} />}
        </div>
      )}

      {badge && <BadgeToast badge={badge} onDone={() => sb.dismissBadge(badge)} />}
    </>
  );
}
