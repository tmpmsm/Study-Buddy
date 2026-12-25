import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadgeToast } from '../../src/ui/BadgeToast';
import { PitStop } from '../../src/ui/PitStop';
import { TopBar } from '../../src/ui/TopBar';

afterEach(() => {
  vi.useRealTimers();
});

describe('TopBar', () => {
  it('shows the night at a glance and has its tap targets', async () => {
    const user = userEvent.setup();
    const onOpenTrophies = vi.fn();
    const onOpenSettings = vi.fn();
    const onChangeTrack = vi.fn();
    render(
      <TopBar week={3} subject="psychology" trackNight={4} streak={12} pointsTonight={84}
        onOpenTrophies={onOpenTrophies} onOpenSettings={onOpenSettings} onChangeTrack={onChangeTrack} />,
    );
    expect(screen.getByTestId('topbar-status')).toHaveTextContent(
      'Week 3 · Psychology & self improvement · Night 4/7 🔥12 ⭐84',
    );
    expect(screen.getByRole('img', { name: 'streak' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'points tonight' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /change track/i }));
    await user.click(screen.getByRole('button', { name: 'Trophies' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onChangeTrack).toHaveBeenCalledTimes(1);
    expect(onOpenTrophies).toHaveBeenCalledTimes(1);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });
});

describe('PitStop', () => {
  it('uses the pit stop wording', () => {
    render(<PitStop minutes={30} ideasTonight={14} />);
    const card = screen.getByRole('region', { name: 'Pit stop' });
    expect(card).toHaveTextContent('30 minutes in. Pit stop?');
    expect(card).toHaveTextContent(
      "You've learned 14 ideas tonight. Your brain stores them better after a break. Keep going if you like.",
    );
  });
});

describe('PitStop with one idea', () => {
  it('says "1 idea"', () => {
    render(<PitStop minutes={30} ideasTonight={1} />);
    expect(screen.getByRole('region', { name: 'Pit stop' })).toHaveTextContent("You've learned 1 idea tonight.");
  });
});

describe('BadgeToast', () => {
  it('celebrates for 2.5 seconds, even if the parent re-renders', () => {
    vi.useFakeTimers();
    const onDone = vi.fn();
    const { rerender } = render(<BadgeToast badge="pole-position" onDone={() => onDone()} />);
    expect(screen.getByRole('status')).toHaveTextContent('Pole position');
    act(() => void vi.advanceTimersByTime(2000));
    rerender(<BadgeToast badge="pole-position" onDone={() => onDone()} />);
    act(() => void vi.advanceTimersByTime(499));
    expect(onDone).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});
