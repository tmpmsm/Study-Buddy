import { describe, expect, it } from 'vitest';
import { loadLibrary } from '../../src/content/library';
import { LibraryFileSchema, StoryInputSchema } from '../../src/content/schema';
import { SUBJECT_IDS, SUBJECTS } from '../../src/domain/subjects';
import type { SubjectId } from '../../src/domain/types';

const valid = {
  id: 'bystander-effect',
  topic: 'The bystander effect',
  hook: 'Why does a crowd help less than one person?',
  explain: ['The more people watch, the less each one feels responsible.'],
  takeaway: 'More onlookers can mean less help.',
  quiz: {
    question: 'What tends to happen to helping as the crowd grows?',
    answer: 'It drops',
    wrong: ['It rises', 'It stays the same'],
  },
  checkQuery: 'bystander effect Darley Latane',
};

describe('StoryInputSchema', () => {
  it('accepts a valid story', () => {
    expect(StoryInputSchema.parse(valid)).toEqual(valid);
    expect(StoryInputSchema.parse({ ...valid, style: 'myth', linkedFrom: 'x' }).style).toBe('myth');
  });

  it('rejects a wrong option that matches the answer, ignoring case', () => {
    expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, wrong: [valid.quiz.answer, 'x'] } })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, wrong: ['IT DROPS', 'x'] } })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, wrong: ['Same', 'same'] } })).toThrow();
  });

  it('enforces the length limits and id format', () => {
    expect(() => StoryInputSchema.parse({ ...valid, hook: 'x'.repeat(121) })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, topic: 'ab' })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, topic: 'x'.repeat(61) })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, explain: [] })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, explain: ['a', 'b', 'c'] })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, explain: ['x'.repeat(321)] })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, takeaway: 'x'.repeat(111) })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, question: 'x'.repeat(121) } })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, quiz: { ...valid.quiz, answer: 'x'.repeat(81) } })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, checkQuery: 'x'.repeat(81) })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, id: 'Not Kebab' })).toThrow();
    expect(() => StoryInputSchema.parse({ ...valid, style: 'fact' })).toThrow();
  });
});

describe('LibraryFileSchema', () => {
  const trail = Array.from({ length: 12 }, (_, i) => ({ ...valid, id: `s-${i}`, topic: `Topic ${i}` }));
  const crossover = { ...valid, id: 'x-1', topic: 'Crossover', subject: 'politics' };

  it('needs 12 trail stories and a crossover with a subject', () => {
    expect(() => LibraryFileSchema.parse({ subject: 'psychology', trail, crossovers: [crossover] })).not.toThrow();
    expect(() => LibraryFileSchema.parse({ subject: 'psychology', trail: trail.slice(1), crossovers: [crossover] })).toThrow();
    expect(() => LibraryFileSchema.parse({ subject: 'psychology', trail, crossovers: [] })).toThrow();
    expect(() => LibraryFileSchema.parse({ subject: 'psychology', trail, crossovers: [{ ...crossover, subject: undefined }] })).toThrow();
    expect(() => LibraryFileSchema.parse({ subject: 'nope', trail, crossovers: [crossover] })).toThrow();
  });
});

describe('loadLibrary', () => {
  const lib = loadLibrary();

  it('loads the five starter subjects', () => {
    expect(Object.keys(lib.trails)).toEqual(
      expect.arrayContaining(['psychology', 'philosophy', 'economics', 'history', 'politics']),
    );
  });

  it('has a trail for every subject', () => {
    expect(Object.keys(loadLibrary().trails).sort()).toEqual([...SUBJECT_IDS].sort());
  });

  it('has linked trails and crossovers into neighbouring subjects', () => {
    for (const [subject, trail] of Object.entries(lib.trails)) {
      expect(trail.length).toBeGreaterThanOrEqual(12);
      trail.forEach((s, i) => {
        expect(s.subject).toBe(subject);
        if (i > 0) expect(s.linkedFrom).toBe(trail[i - 1].topic);
      });
      expect(lib.crossovers[subject as SubjectId]!.length).toBeGreaterThanOrEqual(1);
      for (const x of lib.crossovers[subject as SubjectId]!) {
        expect(x.crossover).toBe(true);
        expect(SUBJECTS[subject as SubjectId].neighbours).toContain(x.subject);
        expect(trail.map((s) => s.topic)).toContain(x.linkedFrom);
      }
      const all = [...trail, ...lib.crossovers[subject as SubjectId]!];
      expect(all.some((s) => s.style === 'myth')).toBe(true);
    }
  });

  it('has unique ids and topics across the library', () => {
    const ids = [...lib.byId.keys()];
    const count = Object.values(lib.trails).flat().length + Object.values(lib.crossovers).flat().length;
    expect(ids).toHaveLength(count);
    const topics = [...lib.byId.values()].map((s) => s.topic.toLowerCase());
    expect(new Set(topics).size).toBe(topics.length);
  });

  it('marks stories as library stories with a check query', () => {
    for (const s of lib.byId.values()) {
      expect(s.origin).toBe('library');
      expect(s.createdAt).toBe(0);
      expect(s.source.kind).toBe('library');
      expect(s.source.label).toBe('Study Buddy library');
      expect(s.source.checkQuery).toBeTruthy();
    }
  });

  it('maps a file onto stories', () => {
    const file = {
      subject: 'psychology',
      trail: Array.from({ length: 12 }, (_, i) => ({ ...valid, id: `s-${i}`, topic: `Topic ${i}` })),
      crossovers: [{ ...valid, id: 'x-1', topic: 'Crossover', linkedFrom: 'Topic 3', subject: 'politics' }],
    };
    const one = loadLibrary({ './library/psychology.json': { default: file } });
    expect(one.trails.psychology![0]).toEqual({
      id: 's-0',
      subject: 'psychology',
      topic: 'Topic 0',
      hook: valid.hook,
      explain: valid.explain,
      takeaway: valid.takeaway,
      quiz: valid.quiz,
      source: { kind: 'library', label: 'Study Buddy library', checkQuery: valid.checkQuery },
      origin: 'library',
      createdAt: 0,
    });
    expect(one.crossovers.psychology![0]).toMatchObject({ subject: 'politics', crossover: true, linkedFrom: 'Topic 3' });
    expect(one.byId.size).toBe(13);
  });

  it('names the file and the problem when a file is invalid', () => {
    const bad = { subject: 'psychology', trail: [{ ...valid, hook: 'x'.repeat(121) }], crossovers: [] };
    expect(() => loadLibrary({ './library/psychology.json': { default: bad } })).toThrow(
      /psychology\.json.*trail\.0\.hook/s,
    );
  });

  it('rejects a duplicate id across files', () => {
    const file = (subject: string) => ({
      subject,
      trail: Array.from({ length: 12 }, (_, i) => ({ ...valid, id: `s-${i}`, topic: `${subject} ${i}` })),
      crossovers: [{ ...valid, id: `x-${subject}`, topic: `x ${subject}`, subject: 'politics' }],
    });
    expect(() =>
      loadLibrary({ './library/a.json': { default: file('psychology') }, './library/b.json': { default: file('economics') } }),
    ).toThrow(/b\.json.*s-0/s);
  });
});
