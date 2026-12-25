import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { nightLabel } from '../domain/night';
import { subjectColor } from '../domain/subjects';
import type { Story } from '../domain/types';

export interface QuizViewProps {
  story: Story;
  options: string[];
  /** The night the idea was read. */
  night: string;
  today: string;
  onAnswer(correct: boolean): void;
}

export function QuizView({ story, options, night, today, onAnswer }: QuizViewProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const locked = useRef(false);
  const { question, answer } = story.quiz;

  function pick(option: string) {
    if (locked.current) return;
    locked.current = true;
    setPicked(option);
    onAnswer(option === answer);
  }

  function mark(option: string) {
    if (picked === null) return '';
    if (option === answer) return ' right';
    return option === picked ? ' wrong' : '';
  }

  return (
    <section
      className="card quiz"
      style={{ '--glow': subjectColor(story.subject) } as CSSProperties}
      aria-label="Quick check"
    >
      <span className="pill pill-accent">{`Quick check · From ${nightLabel(night, today)}`}</span>
      <h2>{question}</h2>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          className={`quiz-option${mark(option)}`}
          aria-label={option}
          disabled={picked !== null}
          onClick={() => pick(option)}
        >
          {option}
        </button>
      ))}
      {/* Words as well as colour, so the result doesn't depend on seeing red or green. */}
      <p role="status">{picked === null ? '' : picked === answer ? 'Right!' : `Not quite. It’s ${answer}.`}</p>
    </section>
  );
}
