import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Story } from '../../src/domain/types';
import { QuizView } from '../../src/ui/QuizView';

const q: Story = {
  id: 'q1',
  subject: 'science',
  topic: 'Bones',
  hook: 'Hook',
  explain: ['One'],
  takeaway: 'Take',
  quiz: { question: 'How often is bone replaced?', answer: 'A', wrong: ['B', 'C'] },
  source: { kind: 'library', label: 'Library' },
  origin: 'library',
  createdAt: 0,
};

const view = (onAnswer = vi.fn()) =>
  render(<QuizView story={q} options={['A', 'B', 'C']} night="2026-12-21" today="2026-12-24" onAnswer={onAnswer} />);

describe('QuizView', () => {
  it('says when the idea was read', () => {
    view();
    expect(screen.getByText('Quick check · From Monday')).toBeVisible();
    expect(screen.getByText(q.quiz.question)).toBeVisible();
  });

  it('takes one answer and reveals right and wrong', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    view(onAnswer);
    await user.click(screen.getByRole('button', { name: 'B' }));
    expect(onAnswer).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole('button', { name: 'A' }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'A' })).toHaveClass('right');
    expect(screen.getByRole('button', { name: 'B' })).toHaveClass('wrong');
    expect(screen.getByRole('button', { name: 'C' })).not.toHaveClass('right', 'wrong');
    expect(screen.getByRole('status')).toHaveTextContent('Not quite. It’s A.');
  });

  it('confirms a right answer', async () => {
    const user = userEvent.setup();
    const onAnswer = vi.fn();
    view(onAnswer);
    await user.click(screen.getByRole('button', { name: 'A' }));
    expect(onAnswer).toHaveBeenCalledWith(true);
    expect(screen.getByRole('status')).toHaveTextContent('Right!');
  });
});
