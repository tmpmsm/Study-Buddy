import type { SB } from '../app/useStudyBuddy';
import { BADGES } from '../domain/badges';
import { masteredBySubject, subjectLevel } from '../domain/levels';
import { seasonTable } from '../domain/season';
import { SUBJECT_IDS, subjectColor, subjectName } from '../domain/subjects';

function monthName(month: string): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function Trophies({ sb, onClose }: { sb: SB; onClose(): void }) {
  const mastered = masteredBySubject(sb.progress);
  const seasons = seasonTable(sb.nights);

  return (
    <>
      <div className="sheet-head">
        <h1>Trophies</h1>
        <button type="button" className="button" aria-label="Close trophies" onClick={onClose}>
          Close
        </button>
      </div>

      <h2>Badges</h2>
      <ul className="badges">
        {BADGES.map((badge) => {
          const unlocked = sb.unlockedBadges.includes(badge.id);
          return (
            <li key={badge.id} className={unlocked ? undefined : 'locked'}>
              <span className="badge-emoji" aria-hidden="true">
                {badge.emoji}
              </span>
              <div>
                <p>
                  <strong>{badge.name}</strong> {unlocked ? '✓' : '🔒'}
                </p>
                <p>{badge.description}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <h2>Subject levels</h2>
      <ul className="levels">
        {SUBJECT_IDS.map((subject) => {
          const count = mastered[subject];
          const { name, next } = subjectLevel(count);
          return (
            <li key={subject}>
              <strong style={{ color: subjectColor(subject) }}>{subjectName(subject)}</strong>
              <span>
                {name} · {next === null ? 'Top level' : `${count} of ${next} mastered`}
              </span>
              <progress
                aria-label={`${subjectName(subject)} level progress`}
                value={next === null ? 1 : count}
                max={next ?? 1}
              />
            </li>
          );
        })}
      </ul>

      <h2>Season table</h2>
      {seasons.length === 0 ? (
        <p className="muted">No season yet. Read a story to start.</p>
      ) : (
        <table className="season" aria-label="Season table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Month</th>
              <th>Points</th>
              <th>Best night</th>
              <th>Accuracy</th>
            </tr>
          </thead>
          <tbody>
            {seasons.map((row) => (
              <tr key={row.month}>
                <td>{row.rank}</td>
                <td>{monthName(row.month)}</td>
                <td>{row.points}</td>
                <td>{row.bestNight}</td>
                <td>{row.accuracy === null ? '–' : `${Math.round(row.accuracy * 100)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
