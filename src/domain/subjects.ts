import type { StorySubject, SubjectId } from './types';

export interface Subject {
  id: SubjectId;
  name: string;
  color: string;
  subTopics: string[];
  neighbours: SubjectId[];
}

export const SUBJECT_IDS: SubjectId[] = [
  'psychology',
  'philosophy',
  'economics',
  'history',
  'politics',
  'language',
  'science',
  'earth',
  'tech',
  'maths',
];

// Colours are picked to stay readable as text on the dark theme.
export const SUBJECTS: Record<SubjectId, Subject> = {
  psychology: {
    id: 'psychology',
    name: 'Psychology & self improvement',
    color: '#ff7eb6',
    subTopics: [
      'cognitive biases',
      'bystander effect',
      'social proof',
      'conformity & groupthink',
      'memory & attention',
      'habit formation',
      'motivation',
      'learned helplessness',
      'decision making',
    ],
    neighbours: ['politics', 'economics', 'philosophy'],
  },
  philosophy: {
    id: 'philosophy',
    name: 'Philosophy',
    color: '#b9a0ff',
    subTopics: [
      'Stoicism',
      'ethics',
      'free will',
      'logic',
      'big thinkers',
    ],
    neighbours: ['psychology', 'politics', 'science'],
  },
  economics: {
    id: 'economics',
    name: 'Economics & money',
    color: '#8fd65a',
    subTopics: [
      'supply & demand',
      'inflation',
      'interest rates',
      'game theory',
      'behavioural economics',
      'recessions',
      'inequality',
    ],
    neighbours: ['politics', 'history', 'maths'],
  },
  history: {
    id: 'history',
    name: 'History & civilisations',
    color: '#cfa983',
    subTopics: [
      'Mesopotamia',
      'Byzantine/Ottoman/Mongol/Persian empires',
      'Han dynasty',
      'Aztec & Maya',
      'Reformation',
      'Meiji Restoration',
      'history of world trade',
    ],
    neighbours: ['politics', 'economics', 'language'],
  },
  politics: {
    id: 'politics',
    name: 'Politics & government',
    color: '#ff6b5e',
    subTopics: [
      'ideologies',
      'democracy vs authoritarianism',
      'electoral systems',
      'separation of powers',
      'populism',
      'propaganda',
      'the welfare state',
    ],
    neighbours: ['history', 'economics', 'psychology'],
  },
  language: {
    id: 'language',
    name: 'Language & literature',
    color: '#f4d35e',
    subTopics: [
      'word origins',
      'how languages evolve',
      'linguistics',
      'Shakespeare',
      'code-switching',
      'modern poetry',
    ],
    neighbours: ['history', 'psychology', 'philosophy'],
  },
  science: {
    id: 'science',
    name: 'Science',
    color: '#4cc9f0',
    subTopics: [
      'genetics',
      'evolution',
      'neuroscience',
      'human body & health',
      'immunology',
      'quantum mechanics',
      'thermodynamics',
      'space & astrophysics',
    ],
    neighbours: ['earth', 'tech', 'maths'],
  },
  earth: {
    id: 'earth',
    name: 'Earth & planet',
    color: '#2ed9a8',
    subTopics: [
      'climate',
      'glaciers',
      'oceans',
      'natural hazards',
      'atmosphere',
      'geology',
      'planetary geology',
    ],
    neighbours: ['science', 'history', 'economics'],
  },
  tech: {
    id: 'tech',
    name: 'Technology & AI',
    color: '#6c8cff',
    subTopics: [
      'AI',
      'machine learning',
      'algorithms',
      'cybersecurity',
      'cryptography',
      'blockchain',
      'cloud',
      'how computers work',
    ],
    neighbours: ['maths', 'science', 'economics'],
  },
  maths: {
    id: 'maths',
    name: 'Maths & engineering',
    color: '#ff9f43',
    subTopics: [
      'probability',
      'clever maths ideas',
      'F1 & motorsport tech',
      'how engines work',
      'how bridges work',
      'how everyday things work',
    ],
    neighbours: ['tech', 'science', 'economics'],
  },
};

/** Current affairs runs alongside the weekly subjects, so it isn't one of them. */
export const NEWS = { name: 'Current affairs', color: '#d5dbe6' };

export function subjectName(s: StorySubject): string {
  return s === 'news' ? NEWS.name : SUBJECTS[s].name;
}

export function subjectColor(s: StorySubject): string {
  return s === 'news' ? NEWS.color : SUBJECTS[s].color;
}
