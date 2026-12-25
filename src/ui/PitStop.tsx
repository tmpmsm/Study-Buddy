export function PitStop({ minutes, ideasTonight }: { minutes: number; ideasTonight: number }) {
  return (
    <section className="card pitstop" aria-label="Pit stop">
      <span className="pitstop-icon" aria-hidden="true">
        ☕
      </span>
      <h2>{minutes} minutes in. Pit stop?</h2>
      <p>You've learned {ideasTonight} {ideasTonight === 1 ? 'idea' : 'ideas'} tonight. Your brain stores them better after a break. Keep going if you like.</p>
    </section>
  );
}
