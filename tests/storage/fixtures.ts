import type { NightStats, Progress, Settings, Story, TrackState } from '../../src/domain/types';
import { openDb } from '../../src/storage/db';

let count = 0;
export const freshDb = () => openDb(`test-${Date.now()}-${count++}`);

export const defaults: Settings = { apiKey: '', disabledSubjects: [], fontScale: 1, lastExportNight: null };

export const prog: Progress = {
  storyId: 's1',
  subject: 'psychology',
  readNight: '2026-12-20',
  box: 1,
  dueNight: '2026-12-23',
  saved: true,
  deeperOpened: false,
  lastSeenAt: 1000,
  lastQuizNight: null,
};

export const night: NightStats = {
  night: '2026-12-20',
  points: 30,
  ideasRead: 2,
  quizRight: 1,
  quizWrong: 0,
  deeperOpened: 0,
  firstQuizResult: 'right',
  bestRunRight: 1,
  currentRunRight: 1,
  readHours: [23, 0],
  trackSubject: 'psychology',
};

export const track: TrackState = {
  current: { subject: 'psychology', startNight: '2026-12-21' },
  history: [{ subject: 'history', startNight: '2026-12-14' }],
};

export const story: Story = {
  id: 'ai-1',
  subject: 'news',
  topic: 'A topic',
  linkedFrom: 'Another topic',
  hook: 'A hook',
  explain: ['One', 'Two'],
  takeaway: 'A takeaway',
  quiz: { question: 'Q?', answer: 'A', wrong: ['B', 'C'] },
  source: { kind: 'web', label: 'Example', url: 'https://example.com' },
  origin: 'ai',
  createdAt: 1000,
};
