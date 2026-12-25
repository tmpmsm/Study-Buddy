// The words sent to Claude.

import { SUBJECTS, subjectName } from '../domain/subjects';
import type { Story, SubjectId } from '../domain/types';

export const SYSTEM_PROMPT = `You write tiny "idea stories" for Study Buddy.

The reader is dyslexic and reads late at night. Use short sentences and plain words. Write in UK English.

Each story teaches one idea. Keep within these limits, counted in characters:
- topic: 3 to 60
- hook: up to 120
- explain: 1 or 2 pages, up to 320 each
- takeaway: up to 110
- quiz question: up to 120
- quiz answer and each of the two wrong options: up to 80, and all three different
- checkQuery: up to 80. A web search that would check the facts.

Only state well-established facts. If you are unsure, pick a different idea.
On politics, stay neutral. Explain how things work and how each side sees it. Never take a side.
Add a little light humour now and then.
Never repeat a topic from the list of seen topics.`;

const seen = (topics: string[]) => `Seen topics, never repeat these: ${JSON.stringify(topics)}`;

const area = (subject: SubjectId) => `${subjectName(subject)} (for example ${SUBJECTS[subject].subTopics.join(', ')})`;

export function trailPrompt(subject: SubjectId, recentTopics: string[], seenTopics: string[]): string {
  return [
    `Write the next story in a trail of linked ideas. Subject: ${area(subject)}.`,
    recentTopics.length > 0
      ? `Recent topics in the trail: ${JSON.stringify(recentTopics)}. Pick a new idea that links to one of them, and set linkedFrom to that topic exactly.`
      : 'This starts a new trail, so leave out linkedFrom.',
    seen(seenTopics),
  ].join('\n');
}

export function crossoverPrompt(from: SubjectId, to: SubjectId, fromTopic: string, seenTopics: string[]): string {
  return [
    `The reader has just read about "${fromTopic}" in ${subjectName(from)}.`,
    `Write a crossover story in ${area(to)} that links to that idea.`,
    seen(seenTopics),
  ].join('\n');
}

export function deeperPrompt(story: Story, seenTopics: string[]): string {
  return [
    `The reader wants to go deeper than this ${subjectName(story.subject)} story.`,
    `Topic: ${story.topic}`,
    `It said: ${[story.hook, ...story.explain, story.takeaway].join(' ')}`,
    'Write one story that goes a step further into the same subject.',
    seen(seenTopics),
  ].join('\n');
}

export function newsPrompt(night: string, seenTopics: string[]): string {
  return [
    `Tonight is ${night}. Search the web for important news from the last few days.`,
    'Write 1 or 2 stories, each explaining the idea behind one piece of news.',
    'For each, give outlet (the name of the news outlet) and url (the https address of the article, copied exactly from the search results).',
    seen(seenTopics),
  ].join('\n');
}

export function formatNewsPrompt(prompt: string, found: string, sources: string[]): string {
  return [
    prompt,
    'The search has been done. Use only the notes and sources below.',
    `Notes:\n${found}`,
    `Sources:\n${sources.join('\n')}`,
  ].join('\n\n');
}

/** The most seen topics a prompt carries, so its size stays flat however much has been read. */
export const PROMPT_TOPICS_MAX = 150;

/** The stories' topics for a prompt: most recent first, without repeats, at most PROMPT_TOPICS_MAX. */
export function promptTopics(stories: Iterable<Story>): string[] {
  const topics: string[] = [];
  const seen = new Set<string>();
  for (const s of [...stories].sort((a, b) => b.createdAt - a.createdAt)) {
    const key = s.topic.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    topics.push(s.topic);
    if (topics.length === PROMPT_TOPICS_MAX) break;
  }
  return topics;
}
