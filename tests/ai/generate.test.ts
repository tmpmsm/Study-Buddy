import Anthropic from '@anthropic-ai/sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClient } from '../../src/ai/client';
import {
  generateCrossover,
  generateDeeper,
  generateNews,
  generateTrailStory,
  MODEL,
} from '../../src/ai/generate';
import { SYSTEM_PROMPT } from '../../src/ai/prompts';
import type { Story } from '../../src/domain/types';

const validStory = {
  id: 'from-the-model',
  topic: 'Social proof',
  linkedFrom: 'Conformity',
  hook: 'A queue can sell a sandwich.',
  explain: ['When we are unsure, we copy other people.'],
  takeaway: 'A crowd is a clue, not proof.',
  quiz: { question: 'What is social proof?', answer: 'Copying others', wrong: ['A legal test', 'A maths rule'] },
  checkQuery: 'social proof Cialdini',
};
const newsItem = { ...validStory, topic: 'Rate cut', outlet: 'BBC News', url: 'https://www.bbc.co.uk/news/a' };

const usage = { input_tokens: 100, output_tokens: 50 };
const parsed = (parsed_output: unknown) => ({ stop_reason: 'end_turn', content: [], parsed_output, usage });
const stop = (stop_reason: string) => ({ stop_reason, content: [], parsed_output: null, usage });
const throws = (error: Error) => ({ throws: error });

function fake(...responses: object[]) {
  const requests: any[] = [];
  const client = {
    beta: {
      messages: {
        parse: async (request: unknown) => {
          requests.push(request);
          const next: any = responses[Math.min(requests.length, responses.length) - 1];
          if (next.throws) throw next.throws;
          return next;
        },
      },
    },
  } as unknown as Anthropic;
  return Object.defineProperties(client, {
    requests: { value: requests },
    lastRequest: { get: () => requests[requests.length - 1] },
  }) as Anthropic & { requests: any[]; lastRequest: any };
}

const args = { subject: 'psychology' as const, recentTopics: ['Conformity'], seenTopics: [] as string[] };
const badRequest = () => new Anthropic.BadRequestError(400, {}, 'bad', new Headers());

afterEach(() => vi.useRealTimers());

describe('createClient', () => {
  it('builds a browser client with one retry', () => {
    const client = createClient('sk-test');
    expect(client).toBeInstanceOf(Anthropic);
    expect(client.apiKey).toBe('sk-test');
    expect(client.maxRetries).toBe(1);
  });
});

describe('generateTrailStory', () => {
  it('returns an AI story and sends the agreed request', async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const client = fake(parsed(validStory));
    const ok = await generateTrailStory(client, args);
    const { id: _id, checkQuery, ...content } = validStory;
    expect(ok).toEqual({
      ok: true,
      usage,
      story: {
        ...content,
        id: 'ai-psychology-social-proof-1800000000000',
        subject: 'psychology',
        source: { kind: 'claude', label: 'Written by Claude', checkQuery },
        origin: 'ai',
        createdAt: 1_800_000_000_000,
      },
    });
    expect(MODEL).toBe('claude-sonnet-5-5');
    expect(client.lastRequest).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      fallbacks: 'default',
      betas: ['server-side-fallback-2026-07-01'],
      output_config: { effort: 'low', format: { type: 'json_schema' } },
      system: SYSTEM_PROMPT,
    });
    expect(client.lastRequest.tools).toBeUndefined();
  });

  it('tells the model the recent and seen topics', async () => {
    const client = fake(parsed(validStory));
    await generateTrailStory(client, { ...args, seenTopics: ['Anchoring'] });
    const prompt = JSON.stringify(client.lastRequest.messages);
    expect(prompt).toContain('Conformity');
    expect(prompt).toContain('Anchoring');
  });

  it('discards missing or out-of-limit output, keeping the usage', async () => {
    const invalid = [
      null,
      { ...validStory, hook: 'x'.repeat(200) },
      { ...validStory, quiz: { ...validStory.quiz, wrong: ['Copying others', 'A maths rule'] } },
      { ...validStory, quiz: { ...validStory.quiz, wrong: ['only one'] } },
      { ...validStory, topic: undefined },
    ];
    for (const output of invalid) {
      expect(await generateTrailStory(fake(parsed(output)), args)).toEqual({ ok: false, reason: 'invalid', usage });
    }
  });

  it('discards a topic already seen', async () => {
    const result = await generateTrailStory(fake(parsed({ ...validStory, topic: 'Social Proof ' })), {
      ...args,
      seenTopics: [' social proof'],
    });
    expect(result).toEqual({ ok: false, reason: 'duplicate', usage });
  });

  it('reports a refusal', async () => {
    expect(await generateTrailStory(fake(stop('refusal')), args)).toEqual({ ok: false, reason: 'refusal', usage });
  });

  it.each([
    ['auth', new Anthropic.AuthenticationError(401, {}, 'bad', new Headers())],
    ['auth', new Anthropic.PermissionDeniedError(403, {}, 'no', new Headers())],
    ['rate', new Anthropic.RateLimitError(429, {}, 'slow', new Headers())],
    ['network', new Anthropic.APIConnectionError({ message: 'x' })],
    ['network', new Anthropic.APIConnectionTimeoutError()],
    ['other', badRequest()],
    ['other', new Error('boom')],
  ])('maps errors to %s', async (reason, error) => {
    expect(await generateTrailStory(fake(throws(error)), args)).toEqual({ ok: false, reason });
  });
});

const source: Story = {
  id: 'psy-1',
  subject: 'psychology',
  topic: 'Bystander effect',
  hook: 'h',
  explain: ['e'],
  takeaway: 't',
  quiz: { question: 'q', answer: 'a', wrong: ['b', 'c'] },
  source: { kind: 'library', label: 'Study Buddy library' },
  origin: 'library',
  createdAt: 0,
};

describe('generateCrossover', () => {
  it('writes a crossover in the new subject, linked from the old topic', async () => {
    const client = fake(parsed(validStory));
    const result = await generateCrossover(client, {
      from: 'psychology',
      to: 'economics',
      fromTopic: 'Herd behaviour',
      seenTopics: [],
    });
    expect(result).toMatchObject({
      ok: true,
      story: {
        subject: 'economics',
        crossover: true,
        linkedFrom: 'Herd behaviour',
        origin: 'ai',
        source: { kind: 'claude', label: 'Written by Claude', checkQuery: validStory.checkQuery },
      },
    });
    expect(JSON.stringify(client.lastRequest.messages)).toContain('Herd behaviour');
  });
});

describe('generateDeeper', () => {
  it('stays in the same subject, linked from the story', async () => {
    const result = await generateDeeper(fake(parsed(validStory)), { story: source, seenTopics: [] });
    expect(result).toMatchObject({
      ok: true,
      story: { subject: 'psychology', linkedFrom: 'Bystander effect', origin: 'ai' },
    });
    expect((result as { story: Story }).story.crossover).toBeUndefined();
  });
});

describe('generateNews', () => {
  const news = { night: '2026-12-24', seenTopics: [] as string[] };

  it('returns web-sourced news stories', async () => {
    const client = fake(parsed({ stories: [newsItem, { ...newsItem, topic: 'Snow forecast' }] }));
    const result = await generateNews(client, news);
    expect(result).toMatchObject({
      ok: true,
      usage,
      stories: [
        { subject: 'news', origin: 'ai', topic: 'Rate cut' },
        { subject: 'news', topic: 'Snow forecast' },
      ],
    });
    const [first] = (result as { stories: Story[] }).stories;
    expect(first.source).toEqual({ kind: 'web', label: 'BBC News', url: newsItem.url });
    expect(first).not.toHaveProperty('outlet');
    expect(first).not.toHaveProperty('url');
    expect(first.id).toMatch(/^ai-news-rate-cut-\d+$/);
    expect(client.requests).toHaveLength(1);
    expect(client.lastRequest).toMatchObject({
      model: MODEL,
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 3 }],
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    expect(JSON.stringify(client.lastRequest.messages)).toContain('2026-12-24');
  });

  it('keeps at most two stories', async () => {
    const stories = ['One thing', 'Two things', 'Three things'].map((topic) => ({ ...newsItem, topic }));
    const result = await generateNews(fake(parsed({ stories })), news);
    expect((result as { stories: Story[] }).stories).toHaveLength(2);
  });

  it.each([
    ['no url', { ...newsItem, url: undefined }],
    ['no outlet', { ...newsItem, outlet: ' ' }],
    ['an http url', { ...newsItem, url: 'http://example.com/a' }],
    ['a javascript url', { ...newsItem, url: 'javascript:alert(1)' }],
    ['a non-url', { ...newsItem, url: 'bbc' }],
    ['an overlong hook', { ...newsItem, hook: 'x'.repeat(200) }],
  ])('rejects a story with %s', async (_name, story) => {
    expect(await generateNews(fake(parsed({ stories: [story] })), news)).toEqual({ ok: false, reason: 'invalid', usage });
  });

  it('rejects empty output and refusals', async () => {
    expect(await generateNews(fake(parsed(null)), news)).toMatchObject({ reason: 'invalid' });
    expect(await generateNews(fake(parsed({ stories: [] })), news)).toMatchObject({ reason: 'invalid' });
    expect(await generateNews(fake(stop('refusal')), news)).toMatchObject({ reason: 'refusal' });
  });

  it('drops seen and repeated topics', async () => {
    const stories = [newsItem, { ...newsItem, topic: 'rate cut ' }];
    const one = await generateNews(fake(parsed({ stories })), news);
    expect((one as { stories: Story[] }).stories).toHaveLength(1);
    const none = await generateNews(fake(parsed({ stories })), { ...news, seenTopics: ['Rate Cut'] });
    expect(none).toEqual({ ok: false, reason: 'duplicate', usage });
  });

  const searched = {
    stop_reason: 'end_turn',
    parsed_output: null,
    usage: { ...usage, server_tool_use: { web_search_requests: 2 } },
    content: [
      { type: 'web_search_tool_result', content: [{ type: 'web_search_result', title: 'Rates', url: newsItem.url }] },
      { type: 'text', text: 'The Bank cut rates.' },
    ],
  };

  it('splits into search then format if the API rejects the two together', async () => {
    const client = fake(throws(badRequest()), searched, parsed({ stories: [newsItem] }));
    const result = await generateNews(client, news);
    expect(result).toMatchObject({
      ok: true,
      usage: { input_tokens: 200, output_tokens: 100, server_tool_use: { web_search_requests: 2 } },
    });
    const [, search, format] = client.requests;
    expect(search.tools).toHaveLength(1);
    expect(search.output_config).toEqual({ effort: 'low' });
    expect(format.tools).toBeUndefined();
    expect(format.output_config.format.type).toBe('json_schema');
    expect(JSON.stringify(format.messages)).toContain('The Bank cut rates.');
    expect(JSON.stringify(format.messages)).toContain(newsItem.url);
  });

  it('does not ask for stories when the search found no sources', async () => {
    const client = fake(throws(badRequest()), { ...searched, content: [{ type: 'text', text: 'Nothing.' }] });
    expect(await generateNews(client, news)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(client.requests).toHaveLength(2);
  });

  it('keeps the search usage if the format call fails', async () => {
    const limited = new Anthropic.RateLimitError(429, {}, 'slow', new Headers());
    const result = await generateNews(fake(throws(badRequest()), searched, throws(limited)), news);
    expect(result).toMatchObject({ ok: false, reason: 'rate', usage: { input_tokens: 100 } });
  });

  it('does not split on other errors', async () => {
    const client = fake(throws(new Anthropic.AuthenticationError(401, {}, 'bad', new Headers())));
    expect(await generateNews(client, news)).toEqual({ ok: false, reason: 'auth' });
    expect(client.requests).toHaveLength(1);
  });
});

// The fakes above bypass the SDK, so check against the real one with a canned HTTP reply.
describe('through the real SDK', () => {
  function sdk(text: string, stop_reason = 'end_turn') {
    const bodies: any[] = [];
    const client = new Anthropic({
      apiKey: 'sk-test',
      baseURL: 'https://api.anthropic.com',
      dangerouslyAllowBrowser: true,
      maxRetries: 0,
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return Response.json({
          id: 'msg_1',
          type: 'message',
          role: 'assistant',
          model: MODEL,
          content: [{ type: 'text', text }],
          stop_reason,
          usage,
        });
      },
    });
    return { client, bodies };
  }

  it('sends a JSON schema and reads the story back', async () => {
    const { client, bodies } = sdk(JSON.stringify(validStory));
    expect(await generateTrailStory(client, args)).toMatchObject({ ok: true, story: { topic: 'Social proof' } });
    expect(bodies[0].fallbacks).toBe('default');
    expect(bodies[0].output_config.format.schema.properties.quiz.properties.wrong.type).toBe('array');
  });

  it('keeps usage when the output breaks the limits', async () => {
    const { client } = sdk(JSON.stringify({ ...validStory, hook: 'x'.repeat(200) }));
    expect(await generateTrailStory(client, args)).toEqual({ ok: false, reason: 'invalid', usage });
  });

  it('reports a refusal whose text is not JSON', async () => {
    const { client } = sdk('I cannot help with that.', 'refusal');
    expect(await generateTrailStory(client, args)).toEqual({ ok: false, reason: 'refusal', usage });
  });

  it('treats cut-off JSON as invalid', async () => {
    const { client } = sdk('{"topic": "Soc', 'max_tokens');
    expect(await generateTrailStory(client, args)).toEqual({ ok: false, reason: 'invalid', usage });
  });

  it('builds the news format', async () => {
    const { client } = sdk(JSON.stringify({ stories: [newsItem] }));
    expect(await generateNews(client, { night: '2026-12-24', seenTopics: [] })).toMatchObject({ ok: true });
  });
});
