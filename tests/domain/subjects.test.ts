import { describe, expect, it } from 'vitest';
import { NEWS, SUBJECTS, SUBJECT_IDS, subjectColor, subjectName } from '../../src/domain/subjects';

describe('subjects', () => {
  it('has ten subjects, each with sub-topics and neighbours', () => {
    expect(SUBJECT_IDS).toHaveLength(10);
    for (const id of SUBJECT_IDS) {
      const s = SUBJECTS[id];
      expect(s.id).toBe(id);
      expect(s.neighbours.length).toBeGreaterThanOrEqual(2);
      expect(s.neighbours).not.toContain(id);
      s.neighbours.forEach((n) => expect(SUBJECT_IDS).toContain(n));
      expect(s.subTopics.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('has the agreed neighbours for each subject', () => {
    expect(Object.fromEntries(SUBJECT_IDS.map((id) => [id, SUBJECTS[id].neighbours]))).toEqual({
      psychology: ['politics', 'economics', 'philosophy'],
      philosophy: ['psychology', 'politics', 'science'],
      economics: ['politics', 'history', 'maths'],
      history: ['politics', 'economics', 'language'],
      politics: ['history', 'economics', 'psychology'],
      language: ['history', 'psychology', 'philosophy'],
      science: ['earth', 'tech', 'maths'],
      earth: ['science', 'history', 'economics'],
      tech: ['maths', 'science', 'economics'],
      maths: ['tech', 'science', 'economics'],
    });
  });

  it('gives every subject and the news its own colour', () => {
    expect(new Set(SUBJECT_IDS.map((i) => SUBJECTS[i].color)).size).toBe(10);
    expect(SUBJECT_IDS.map((i) => SUBJECTS[i].color)).not.toContain(NEWS.color);
  });

  it('looks up names and colours, including the news', () => {
    expect(subjectName('economics')).toBe('Economics & money');
    expect(subjectName('news')).toBe('Current affairs');
    expect(subjectColor('economics')).toBe(SUBJECTS.economics.color);
    expect(subjectColor('news')).toBe(NEWS.color);
  });
});
