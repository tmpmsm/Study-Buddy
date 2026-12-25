import { useRef } from 'react';
import type { SB } from '../app/useStudyBuddy';
import { SUBJECT_IDS, subjectColor, subjectName } from '../domain/subjects';
import type { SubjectId } from '../domain/types';

export interface TrackPickerProps {
  sb: SB;
  /** Given when switching early, from the top bar. */
  onClose?(): void;
}

export function TrackPicker({ sb, onClose }: TrackPickerProps) {
  const picked = useRef(false);
  const suggested = sb.suggestedTrack;
  // Switching to the subject you're already on would only restart the week.
  const current = onClose ? sb.track?.current.subject : undefined;
  const subjects = SUBJECT_IDS.filter((s) => s !== current && !sb.settings.disabledSubjects.includes(s)).sort(
    (a, b) => Number(b === suggested) - Number(a === suggested),
  );

  async function pick(subject: SubjectId) {
    if (picked.current) return; // A double tap would start two weeks.
    picked.current = true;
    await sb.pickTrack(subject);
    onClose?.();
  }

  return (
    <>
      <h1>Pick this week's track</h1>
      {onClose && <p className="muted">Switch track early? Your progress is kept.</p>}
      {subjects.map((subject) => (
        <button
          key={subject}
          type="button"
          className="button track-option"
          style={{ color: subjectColor(subject) }}
          aria-label={subject === suggested ? `${subjectName(subject)}, suggested` : subjectName(subject)}
          onClick={() => void pick(subject)}
        >
          {subjectName(subject)}
          {subject === suggested && <span className="pill pill-accent">Suggested</span>}
        </button>
      ))}
      {onClose && (
        <button type="button" className="button" aria-label="Keep current track" onClick={onClose}>
          Keep current track
        </button>
      )}
    </>
  );
}
