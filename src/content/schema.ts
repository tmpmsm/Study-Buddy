// The shape of a story as written by hand (the library) or by Claude.
// One schema for both, so AI output is held to the same limits.

import { z } from 'zod';
import { SUBJECT_IDS } from '../domain/subjects';
import type { SubjectId } from '../domain/types';

const text = (max: number) => z.string().trim().min(1).max(max);

const QuizSchema = z
  .object({
    question: text(120),
    answer: text(80),
    wrong: z.tuple([text(80), text(80)]),
  })
  .refine(
    (q) => new Set([q.answer, ...q.wrong].map((o) => o.toLowerCase())).size === 3,
    { message: 'Answer and wrong options must all be different' },
  );

export const SubjectIdSchema = z.enum(SUBJECT_IDS as [SubjectId, ...SubjectId[]]);

export const StoryInputSchema = z.object({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'id must be kebab-case'),
  topic: z.string().trim().min(3).max(60),
  linkedFrom: z.string().trim().min(1).optional(),
  hook: text(120),
  explain: z.array(text(320)).min(1).max(2),
  takeaway: text(110),
  quiz: QuizSchema,
  checkQuery: text(80),
  style: z.literal('myth').optional(),
});

export type StoryInput = z.infer<typeof StoryInputSchema>;

export const CrossoverInputSchema = StoryInputSchema.extend({ subject: SubjectIdSchema });

export type CrossoverInput = z.infer<typeof CrossoverInputSchema>;

export const LibraryFileSchema = z.object({
  subject: SubjectIdSchema,
  trail: z.array(StoryInputSchema).min(12),
  crossovers: z.array(CrossoverInputSchema).min(1),
});

export type LibraryFile = z.infer<typeof LibraryFileSchema>;
