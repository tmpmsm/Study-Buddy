import { subjectColor, subjectName } from '../domain/subjects';
import type { SubjectId } from '../domain/types';

export interface TopBarProps {
  week: number;
  subject: SubjectId;
  trackNight: number;
  streak: number;
  pointsTonight: number;
  onOpenTrophies(): void;
  onOpenSettings(): void;
  onChangeTrack(): void;
}

export function TopBar(props: TopBarProps) {
  const name = subjectName(props.subject);
  return (
    <header className="topbar">
      <p className="topbar-status" data-testid="topbar-status">
        Week {props.week} ·{' '}
        <button
          type="button"
          className="topbar-subject"
          style={{ color: subjectColor(props.subject) }}
          aria-label={`Change track from ${name}`}
          onClick={props.onChangeTrack}
        >
          {name}
        </button>{' '}
        · Night {props.trackNight}/7{' '}
        <span role="img" aria-label="streak">
          🔥
        </span>
        {props.streak}{' '}
        <span role="img" aria-label="points tonight">
          ⭐
        </span>
        {props.pointsTonight}
      </p>
      <button type="button" className="icon-button" aria-label="Trophies" onClick={props.onOpenTrophies}>
        🏆
      </button>
      <button type="button" className="icon-button" aria-label="Settings" onClick={props.onOpenSettings}>
        ⚙️
      </button>
    </header>
  );
}
