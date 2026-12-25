export type SubjectId =
  | 'psychology'
  | 'philosophy'
  | 'economics'
  | 'history'
  | 'politics'
  | 'language'
  | 'science'
  | 'earth'
  | 'tech'
  | 'maths';
export type StorySubject = SubjectId | 'news';

export interface Quiz {
  question: string;
  answer: string;
  wrong: [string, string];
}

export interface Source {
  kind: 'library' | 'claude' | 'web';
  label: string;
  url?: string;
  checkQuery?: string;
}

export interface Story {
  id: string;
  subject: StorySubject;
  topic: string;
  linkedFrom?: string;
  hook: string;
  explain: string[];
  takeaway: string;
  quiz: Quiz;
  source: Source;
  style?: 'myth';
  origin: 'library' | 'ai';
  crossover?: boolean;
  createdAt: number;
}

export interface Progress {
  storyId: string;
  subject: StorySubject;
  readNight: string | null;
  box: number; // 0..5
  dueNight: string | null;
  saved: boolean;
  deeperOpened: boolean;
  lastSeenAt: number;
  lastQuizNight: string | null;
}

export interface NightStats {
  night: string;
  points: number;
  ideasRead: number;
  quizRight: number;
  quizWrong: number;
  deeperOpened: number;
  firstQuizResult: 'right' | 'wrong' | null;
  bestRunRight: number;
  currentRunRight: number;
  readHours: number[];
  trackSubject: SubjectId | null;
}

export interface TrackEntry {
  subject: SubjectId;
  startNight: string;
}

export interface TrackState {
  current: TrackEntry;
  history: TrackEntry[]; // history excludes current
}

export interface Settings {
  apiKey: string;
  disabledSubjects: SubjectId[];
  fontScale: 1 | 1.15 | 1.3;
  lastExportNight: string | null;
}

/** Why AI calls are stopped. Holds a fingerprint of the key, never the key itself. */
export interface AiPaused {
  reason: 'auth';
  keyHash: string;
}

/** What the AI calls billed on `night` are estimated to have cost. */
export interface SpendNight {
  night: string;
  gbp: number;
}

/** How many billed AI calls have failed on `night`, by the kind of story asked for. */
export interface AiFailures {
  night: string;
  trail: number;
  crossover: number;
  news: number;
}

export type FeedItem =
  | { kind: 'story'; story: Story }
  | { kind: 'rerun'; story: Story }
  | { kind: 'quiz'; story: Story; options: string[] }
  | { kind: 'pitstop'; minutes: number; ideasTonight: number }
  | { kind: 'backup-reminder' };
