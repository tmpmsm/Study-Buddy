import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SB } from '../../src/app/useStudyBuddy';
import type { BadgeId } from '../../src/domain/badges';
import { SUBJECT_IDS, subjectName } from '../../src/domain/subjects';
import type { NightStats, Progress } from '../../src/domain/types';
import { defaultSettings } from '../../src/storage/repo';
import { Settings } from '../../src/ui/Settings';
import { TrackPicker } from '../../src/ui/TrackPicker';
import { Trophies } from '../../src/ui/Trophies';

const s = defaultSettings();
const BAD_FILE = "This isn't a Study Buddy backup.";

function makeStub(over: Partial<SB> = {}): SB {
  return {
    ready: true,
    needsTrackPick: false,
    suggestedTrack: null,
    track: { current: { subject: 'history', startNight: '2026-12-21' }, history: [] },
    week: 1,
    trackNight: 1,
    items: [],
    loadMore: vi.fn(),
    streak: 0,
    pointsTonight: 0,
    noNewStories: false,
    pendingBadges: [],
    dismissBadge: vi.fn(),
    saved: () => false,
    deeperState: 'idle',
    pickTrack: vi.fn(async () => {}),
    onStoryRead: vi.fn(async () => {}),
    onQuizAnswer: vi.fn(async () => {}),
    toggleSave: vi.fn(async () => {}),
    openDeeper: vi.fn(async () => {}),
    onActivity: vi.fn(),
    settings: s,
    saveSettings: vi.fn(async () => {}),
    lastAiError: null,
    spendThisMonth: 0,
    exportBackup: vi.fn(async () => null),
    importBackup: vi.fn(async () => ({ ok: false as const, error: BAD_FILE })),
    resetAll: vi.fn(async () => {}),
    nights: [],
    progress: [],
    unlockedBadges: [],
    ...over,
  };
}

const night = (over: Partial<NightStats>): NightStats => ({
  night: '2026-12-01',
  points: 0,
  ideasRead: 0,
  quizRight: 0,
  quizWrong: 0,
  deeperOpened: 0,
  firstQuizResult: null,
  bestRunRight: 0,
  currentRunRight: 0,
  readHours: [],
  trackSubject: null,
  ...over,
});

const settingsScreen = (stub: SB, onClose = vi.fn()) => render(<Settings sb={stub} onClose={onClose} />);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  // Tests add these to the jsdom navigator, which doesn't have them.
  delete (navigator as { share?: unknown }).share;
  delete (navigator as { canShare?: unknown }).canShare;
});

describe('TrackPicker', () => {
  it('puts the suggested subject first and hides disabled ones', async () => {
    const stub = makeStub({ suggestedTrack: 'economics', settings: { ...s, disabledSubjects: ['earth'] } });
    render(<TrackPicker sb={stub} />);
    expect(screen.getByRole('heading', { name: "Pick this week's track" })).toBeVisible();
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveTextContent(/Economics/);
    expect(buttons[0]).toHaveTextContent('Suggested');
    expect(buttons).toHaveLength(9);
    expect(screen.queryByText(/Earth/)).toBeNull();
    await userEvent.click(buttons[0]);
    expect(stub.pickTrack).toHaveBeenCalledWith('economics');
  });

  it('switching early keeps the current subject off the list and can be closed', async () => {
    const stub = makeStub();
    const onClose = vi.fn();
    render(<TrackPicker sb={stub} onClose={onClose} />);
    expect(screen.getByText('Switch track early? Your progress is kept.')).toBeVisible();
    expect(screen.queryByText(subjectName('history'))).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: subjectName('science') }));
    expect(stub.pickTrack).toHaveBeenCalledWith('science');
    expect(onClose).toHaveBeenCalled();
  });
});

describe('Trophies', () => {
  it('shows unlocked badges in colour and locked ones dimmed with their description', () => {
    render(<Trophies sb={makeStub({ unlockedBadges: ['pole-position'] as BadgeId[] })} onClose={() => {}} />);
    expect(screen.getByText(/Pole position/).closest('li')).not.toHaveClass('locked');
    expect(screen.getByText('Race week').closest('li')).toHaveClass('locked');
    expect(screen.getByText('7 nights in a row.')).toBeVisible();
  });

  it('shows subject levels with progress to the next one', () => {
    const progress = Array.from({ length: 6 }, (_, i) => ({ storyId: `p${i}`, subject: 'science', box: 3 }) as Progress);
    render(<Trophies sb={makeStub({ progress })} onClose={() => {}} />);
    const bar = screen.getByRole('progressbar', { name: /^Science/ });
    expect(bar).toHaveAttribute('value', '6');
    expect(bar).toHaveAttribute('max', '15');
    expect(bar.closest('li')).toHaveTextContent('Midfield');
  });

  it('lists seasons with month name, points, best night and accuracy', () => {
    const nights = [
      night({ night: '2026-12-01', points: 30, quizRight: 2, quizWrong: 1 }),
      night({ night: '2026-12-02', points: 50 }),
      night({ night: '2026-11-02', points: 10 }),
    ];
    render(<Trophies sb={makeStub({ nights })} onClose={() => {}} />);
    const [, first, second] = screen.getAllByRole('row');
    expect(within(first).getAllByRole('cell').map((c) => c.textContent)).toEqual(['1', 'December 2026', '80', '50', '67%']);
    expect(within(second).getAllByRole('cell').map((c) => c.textContent)).toEqual(['2', 'November 2026', '10', '10', '–']);
  });
});

describe('Settings', () => {
  it('asks for a key when there is none, and saves it trimmed without showing it elsewhere', async () => {
    const stub = makeStub();
    settingsScreen(stub);
    expect(screen.getByText('Add your Claude key to get new stories.')).toBeVisible();
    expect(screen.getByText('Your key stays on this phone and is only sent to Anthropic.')).toBeVisible();
    const field = screen.getByLabelText('Claude API key');
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'off');
    expect(field).toHaveAttribute('spellcheck', 'false');
    await userEvent.type(field, '  sk-secret  ');
    await userEvent.click(screen.getByRole('button', { name: 'Show key' }));
    expect(field).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide key' }));
    expect(field).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Save key' }));
    expect(stub.saveSettings).toHaveBeenCalledWith({ ...s, apiKey: 'sk-secret' });
    expect(document.body.textContent).not.toContain('sk-secret');
  });

  it('shows the last AI error and the spend', () => {
    settingsScreen(makeStub({ lastAiError: 'Claude key rejected.', spendThisMonth: 1.5 }));
    expect(screen.getByText('Claude key rejected.')).toHaveClass('muted-box');
    expect(screen.getByText('AI spend this month (estimate): £1.50')).toBeVisible();
  });

  it('turns subjects off, but never the current track', async () => {
    const stub = makeStub({ settings: { ...s, disabledSubjects: ['earth'] } });
    settingsScreen(stub);
    expect(screen.getByText("Turned-off subjects won't be suggested as tracks.")).toBeVisible();
    expect(screen.getByRole('checkbox', { name: subjectName('history') })).toBeDisabled();
    expect(screen.getByText("This week's track stays on.")).toBeVisible();
    await userEvent.click(screen.getByRole('checkbox', { name: subjectName('science') }));
    expect(stub.saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({ disabledSubjects: ['earth', 'science'] }));
    await userEvent.click(screen.getByRole('checkbox', { name: subjectName('earth') }));
    expect(stub.saveSettings).toHaveBeenLastCalledWith(expect.objectContaining({ disabledSubjects: [] }));
  });

  it('keeps at least one subject on', () => {
    const disabledSubjects = SUBJECT_IDS.filter((id) => id !== 'maths');
    settingsScreen(makeStub({ track: null, settings: { ...s, disabledSubjects } }));
    expect(screen.getByRole('checkbox', { name: subjectName('maths') })).toBeDisabled();
    expect(screen.getByText('At least one subject stays on.')).toBeVisible();
  });

  it('changes the font size', async () => {
    const stub = makeStub();
    settingsScreen(stub);
    await userEvent.click(screen.getByRole('button', { name: 'Font size 1.3' }));
    expect(stub.saveSettings).toHaveBeenCalledWith({ ...s, fontScale: 1.3 });
  });

  it('resets only on the second tap, then closes', async () => {
    const stub = makeStub();
    const onClose = vi.fn();
    settingsScreen(stub, onClose);
    await userEvent.click(screen.getByRole('button', { name: /reset/i }));
    expect(stub.resetAll).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /tap again/i }));
    expect(stub.resetAll).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows the import error, also for a file that is not JSON', async () => {
    const stub = makeStub();
    settingsScreen(stub);
    await userEvent.upload(screen.getByLabelText(/import backup/i), new File(['{}'], 'x.json'));
    expect(await screen.findByText(BAD_FILE)).toBeVisible();
    expect(stub.importBackup).toHaveBeenLastCalledWith({});
    await userEvent.upload(screen.getByLabelText(/import backup/i), new File(['nope'], 'y.json'));
    expect(stub.importBackup).toHaveBeenLastCalledWith(null);
  });

  it('confirms a good import', async () => {
    settingsScreen(makeStub({ importBackup: async () => ({ ok: true }) }));
    await userEvent.upload(screen.getByLabelText(/import backup/i), new File(['{}'], 'x.json'));
    expect(await screen.findByText('Backup imported.')).toBeVisible();
  });

  const file = { app: 'study-buddy' as const, version: 1 as const, exportedAt: 'x', data: { stories: [], progress: [], nights: [], meta: {} } };
  const exportButton = () => screen.getByRole('button', { name: 'Export backup' });

  it('says when the backup could not be made', async () => {
    settingsScreen(makeStub());
    await userEvent.click(exportButton());
    expect(await screen.findByText("Couldn't make the backup. Try again.")).toBeVisible();
  });

  it('shares the backup as a dated file when the phone can', async () => {
    const share = vi.fn(async (_: ShareData) => {});
    Object.assign(navigator, { share, canShare: () => true });
    settingsScreen(makeStub({ exportBackup: async () => file }));
    await userEvent.click(exportButton());
    expect(await screen.findByText('Backup ready.')).toBeVisible();
    const shared = share.mock.calls[0][0].files![0];
    expect(shared.name).toMatch(/^study-buddy-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('downloads the backup when sharing is not possible', async () => {
    const create = vi.fn((_: Blob) => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    settingsScreen(makeStub({ exportBackup: async () => file }));
    await userEvent.click(exportButton());
    expect(await screen.findByText('Backup ready.')).toBeVisible();
    expect(click).toHaveBeenCalled();
    expect(create).toHaveBeenCalled();
  });

  it('says so when the share sheet is closed', async () => {
    Object.assign(navigator, {
      share: vi.fn(async () => {
        throw new DOMException('closed', 'AbortError');
      }),
      canShare: () => true,
    });
    settingsScreen(makeStub({ exportBackup: async () => file }));
    await userEvent.click(exportButton());
    expect(await screen.findByText('Backup not saved.')).toBeVisible();
  });
});
