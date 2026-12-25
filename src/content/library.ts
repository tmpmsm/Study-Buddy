// Loads the bundled starter library and turns it into Story objects.

import type { Story, StorySubject, SubjectId } from '../domain/types';
import { LibraryFileSchema, type StoryInput } from './schema';
import { toStory } from './toStory';

export interface Library {
  trails: Partial<Record<SubjectId, Story[]>>;
  crossovers: Partial<Record<SubjectId, Story[]>>;
  byId: Map<string, Story>;
}

export const LIBRARY_LABEL = 'Study Buddy library';

function libraryStory(input: StoryInput, subject: StorySubject, crossover: boolean): Story {
  return toStory(input, {
    subject,
    source: (checkQuery) => ({ kind: 'library', label: LIBRARY_LABEL, checkQuery }),
    origin: 'library',
    createdAt: 0,
    crossover,
  });
}

export function loadLibrary(
  files: Record<string, unknown> = import.meta.glob('./library/*.json', { eager: true }),
): Library {
  const lib: Library = { trails: {}, crossovers: {}, byId: new Map() };
  const add = (path: string, story: Story) => {
    if (lib.byId.has(story.id)) throw new Error(`Library file ${path}: duplicate story id "${story.id}"`);
    lib.byId.set(story.id, story);
  };

  for (const [path, mod] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    const data = mod && typeof mod === 'object' && 'default' in mod ? mod.default : mod;
    const parsed = LibraryFileSchema.safeParse(data);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ');
      throw new Error(`Library file ${path} is invalid: ${issues}`);
    }
    const { subject, trail, crossovers } = parsed.data;
    const trailStories = trail.map((s) => libraryStory(s, subject, false));
    const crossStories = crossovers.map(({ subject: to, ...s }) => libraryStory(s, to, true));
    trailStories.forEach((s) => add(path, s));
    crossStories.forEach((s) => add(path, s));
    lib.trails[subject] = [...(lib.trails[subject] ?? []), ...trailStories];
    lib.crossovers[subject] = [...(lib.crossovers[subject] ?? []), ...crossStories];
  }
  return lib;
}
