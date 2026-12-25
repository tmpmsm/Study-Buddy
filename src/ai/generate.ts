// Asks Claude for new stories. Anything that doesn't pass the story checks is discarded.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { StoryInputSchema } from '../content/schema';
import { toStory, type StoryMeta } from '../content/toStory';
import type { Story, StorySubject, SubjectId } from '../domain/types';
import type { Usage } from './cost';
import { crossoverPrompt, deeperPrompt, formatNewsPrompt, newsPrompt, SYSTEM_PROMPT, trailPrompt } from './prompts';

export const MODEL = 'claude-sonnet-5-5';

export type GenFail = {
  ok: false;
  reason: 'auth' | 'rate' | 'network' | 'refusal' | 'invalid' | 'duplicate' | 'other';
  usage?: Usage;
};
export type GenResult = { ok: true; story: Story; usage: Usage } | GenFail;
type NewsResult = { ok: true; stories: Story[]; usage: Usage } | GenFail;

// What we ask Claude for. Structured outputs can't express the quiz tuple, so `wrong` is an
// array here; StoryInputSchema still checks the reply. The id is ours to choose.
const quiz = StoryInputSchema.shape.quiz.shape;
const OutputSchema = StoryInputSchema.omit({ id: true }).extend({
  quiz: z.object({
    question: quiz.question,
    answer: quiz.answer,
    wrong: z.array(quiz.wrong.def.items[0]).length(2),
  }),
});
const NewsOutputSchema = z.object({
  stories: z
    .array(OutputSchema.omit({ linkedFrom: true, style: true }).extend({ outlet: z.string(), url: z.string() }))
    .min(1)
    .max(2),
});

const NewsSourceSchema = z.object({
  outlet: z.string().trim().min(1),
  url: z.url({ protocol: /^https$/ }),
});

// The SDK's own parser throws on a bad reply, which would hide refusals and lose the usage.
// This one hands back the raw data (or null) and we check it ourselves.
function outputFormat(schema: z.ZodType) {
  return {
    ...betaZodOutputFormat(schema),
    parse: (text: string): unknown => {
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    },
  };
}

interface Ask {
  prompt: string;
  schema?: z.ZodType;
  search?: boolean;
}

function ask(client: Anthropic, { prompt, schema, search }: Ask) {
  return client.beta.messages.parse({
    model: MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', ...(schema ? { format: outputFormat(schema) } : {}) },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: prompt }],
    ...(search ? { tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }] } : {}),
  });
}

type Reply = Awaited<ReturnType<typeof ask>>;

function failure(error: unknown, usage?: Usage): GenFail {
  let reason: GenFail['reason'] = 'other';
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) reason = 'auth';
  else if (error instanceof Anthropic.RateLimitError) reason = 'rate';
  else if (error instanceof Anthropic.APIConnectionError) reason = 'network';
  return { ok: false, reason, ...(usage ? { usage } : {}) };
}

const normalise = (topic: string) => topic.trim().toLowerCase();

const slug = (topic: string) =>
  topic
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function buildStory(output: unknown, subject: StorySubject, source: StoryMeta['source'], crossover = false): Story | null {
  if (!output || typeof output !== 'object') return null;
  const createdAt = Date.now();
  const topic = 'topic' in output && typeof output.topic === 'string' ? output.topic : '';
  const id = ['ai', subject, slug(topic), createdAt].filter(Boolean).join('-');
  const checked = StoryInputSchema.safeParse({ ...output, id });
  if (!checked.success) return null;
  return toStory(checked.data, { subject, source, origin: 'ai', createdAt, crossover });
}

interface StoryRequest {
  prompt: string;
  subject: StorySubject;
  seenTopics: string[];
  linkedFrom?: string;
  crossover?: boolean;
}

async function generateStory(client: Anthropic, request: StoryRequest): Promise<GenResult> {
  let reply: Reply;
  try {
    reply = await ask(client, { prompt: request.prompt, schema: OutputSchema });
  } catch (error) {
    return failure(error);
  }
  const { usage } = reply;
  if (reply.stop_reason === 'refusal') return { ok: false, reason: 'refusal', usage };

  const story = buildStory(
    reply.parsed_output,
    request.subject,
    (checkQuery) => ({ kind: 'claude', label: 'Written by Claude', checkQuery }),
    request.crossover,
  );
  if (!story) return { ok: false, reason: 'invalid', usage };
  if (request.seenTopics.map(normalise).includes(normalise(story.topic))) {
    return { ok: false, reason: 'duplicate', usage };
  }
  return { ok: true, story: request.linkedFrom ? { ...story, linkedFrom: request.linkedFrom } : story, usage };
}

export function generateTrailStory(
  client: Anthropic,
  a: { subject: SubjectId; recentTopics: string[]; seenTopics: string[] },
): Promise<GenResult> {
  return generateStory(client, {
    prompt: trailPrompt(a.subject, a.recentTopics, a.seenTopics),
    subject: a.subject,
    seenTopics: a.seenTopics,
  });
}

export function generateCrossover(
  client: Anthropic,
  a: { from: SubjectId; to: SubjectId; fromTopic: string; seenTopics: string[] },
): Promise<GenResult> {
  return generateStory(client, {
    prompt: crossoverPrompt(a.from, a.to, a.fromTopic, a.seenTopics),
    subject: a.to,
    seenTopics: a.seenTopics,
    linkedFrom: a.fromTopic,
    crossover: true,
  });
}

export function generateDeeper(client: Anthropic, a: { story: Story; seenTopics: string[] }): Promise<GenResult> {
  return generateStory(client, {
    prompt: deeperPrompt(a.story, a.seenTopics),
    subject: a.story.subject,
    seenTopics: a.seenTopics,
    linkedFrom: a.story.topic,
  });
}

function addUsage(a: Usage, b: Usage): Usage {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (b.cache_read_input_tokens ?? 0),
    server_tool_use: {
      web_search_requests:
        (a.server_tool_use?.web_search_requests ?? 0) + (b.server_tool_use?.web_search_requests ?? 0),
    },
  };
}

function buildNews(output: unknown, seenTopics: string[], usage: Usage): NewsResult {
  const invalid: GenFail = { ok: false, reason: 'invalid', usage };
  const list = output && typeof output === 'object' && 'stories' in output ? output.stories : null;
  if (!Array.isArray(list) || list.length === 0) return invalid;

  const seen = new Set(seenTopics.map(normalise));
  const stories: Story[] = [];
  for (const item of list.slice(0, 2)) {
    const from = NewsSourceSchema.safeParse(item);
    if (!from.success) return invalid;
    const { outlet: label, url } = from.data;
    const story = buildStory(item, 'news', () => ({ kind: 'web', label, url }));
    if (!story) return invalid;
    if (seen.has(normalise(story.topic))) continue;
    seen.add(normalise(story.topic));
    stories.push(story);
  }
  return stories.length > 0 ? { ok: true, stories, usage } : { ok: false, reason: 'duplicate', usage };
}

/** The fallback for news: one call to search, then one to shape what it found. */
async function searchThenFormat(client: Anthropic, prompt: string, seenTopics: string[]): Promise<NewsResult> {
  let usage: Usage | undefined;
  try {
    const found = await ask(client, { prompt, search: true });
    usage = found.usage;
    if (found.stop_reason === 'refusal') return { ok: false, reason: 'refusal', usage };

    const notes: string[] = [];
    const sources: string[] = [];
    for (const block of found.content) {
      if (block.type === 'text') notes.push(block.text);
      // A failed search has an error object here instead of a list.
      if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
        sources.push(...block.content.map((r) => `${r.title}: ${r.url}`));
      }
    }

    // With no sources, any url in the reply would be made up.
    if (sources.length === 0) return { ok: false, reason: 'invalid', usage };

    const shaped = await ask(client, {
      prompt: formatNewsPrompt(prompt, notes.join(''), sources),
      schema: NewsOutputSchema,
    });
    usage = addUsage(usage, shaped.usage);
    if (shaped.stop_reason === 'refusal') return { ok: false, reason: 'refusal', usage };
    return buildNews(shaped.parsed_output, seenTopics, usage);
  } catch (error) {
    return failure(error, usage);
  }
}

export async function generateNews(
  client: Anthropic,
  a: { night: string; seenTopics: string[] },
): Promise<NewsResult> {
  const prompt = newsPrompt(a.night, a.seenTopics);
  let reply: Reply;
  try {
    reply = await ask(client, { prompt, schema: NewsOutputSchema, search: true });
  } catch (error) {
    // The API may not allow web search and a fixed format in one request.
    if (error instanceof Anthropic.BadRequestError) return searchThenFormat(client, prompt, a.seenTopics);
    return failure(error);
  }
  const { usage } = reply;
  if (reply.stop_reason === 'refusal') return { ok: false, reason: 'refusal', usage };
  return buildNews(reply.parsed_output, a.seenTopics, usage);
}
