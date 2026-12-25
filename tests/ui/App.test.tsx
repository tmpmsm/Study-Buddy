import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { subjectName } from '../../src/domain/subjects';
import { App } from '../../src/ui/App';

// One flow against the real hook and a fake IndexedDB: the tests share the database, in order.
describe('App', () => {
  it('loads, picks a track, shows the feed and keeps it mounted under sheets', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByText('Loading…')).toBeVisible();
    expect(await screen.findByRole('heading', { name: "Pick this week's track" })).toBeVisible();

    await user.click(screen.getByRole('button', { name: new RegExp(subjectName('science')) }));
    const feed = await screen.findByRole('feed');
    await waitFor(() => expect(screen.getAllByRole('article').length).toBeGreaterThan(0));
    expect(screen.getByTestId('topbar-status')).toHaveTextContent('Week 1 · Science · Night 1/7');

    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    expect(screen.getByRole('feed')).toBe(feed);
    await user.click(screen.getByRole('button', { name: 'Font size 1.3' }));
    await waitFor(() => expect(document.documentElement.style.getPropertyValue('--font-scale')).toBe('1.3'));
    await user.click(screen.getByRole('button', { name: 'Close settings' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('feed')).toBe(feed);

    await user.click(screen.getByRole('button', { name: 'Trophies' }));
    expect(screen.getByRole('dialog', { name: 'Trophies' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close trophies' }));

    await user.click(screen.getByRole('button', { name: /change track/i }));
    expect(screen.getByText('Switch track early? Your progress is kept.')).toBeVisible();
    await act(() => user.click(screen.getByRole('button', { name: subjectName('maths') })));
    await waitFor(() => expect(screen.getByTestId('topbar-status')).toHaveTextContent('Week 2 ·'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('after a reset, goes back to the track picker with no sheet open', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('feed');
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Reset everything' }));
    await user.click(screen.getByRole('button', { name: /tap again/i }));
    expect(await screen.findByRole('heading', { name: "Pick this week's track" })).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--font-scale')).toBe('1');
  });
});
