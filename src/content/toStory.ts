// Turns a validated story input into a Story. Shared by the library and the AI.

import type { Source, Story, StorySubject } from '../domain/types';
import type { StoryInput } from './schema';

export interface StoryMeta {
  subject: StorySubject;
  source: (checkQuery: string) => Source;
  origin: Story['origin'];
  createdAt: number;
  crossover?: boolean;
}

export function toStory(input: StoryInput, { subject, source, origin, createdAt, crossover }: StoryMeta): Story {
  const { checkQuery, ...rest } = input;
  return {
    ...rest,
    subject,
    source: source(checkQuery),
    origin,
    createdAt,
    ...(crossover ? { crossover: true } : {}),
  };
}
