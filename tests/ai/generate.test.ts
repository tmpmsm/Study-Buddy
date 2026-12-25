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

  it('checks for repeats against the full topic list, not just the prompt list', async () => {
    const client = fake(parsed(validStory));
    const result = await generateTrailStory(client, { ...args, seenTopics: ['Anchoring'], allTopics: ['Anchoring', 'Social proof'] });
    expect(result).toEqual({ ok: false, reason: 'duplicate', usage });
    expect(JSON.stringify(client.lastRequest.messages)).not.toContain('Social proof');
    const deeper = await generateDeeper(fake(parsed(validStory)), {
      story: { id: 's', topic: 'Conformity', subject: 'psychology', hook: 'h', explain: [], takeaway: 't' } as unknown as Story,
      seenTopics: [],
      allTopics: ['social proof'],
    });
    expect(deeper).toMatchObject({ ok: false, reason: 'duplicate' });
    const cross = await generateCrossover(fake(parsed(validStory)), {
      from: 'economics',
      to: 'psychology',
      fromTopic: 'Prices',
      seenTopics: [],
      allTopics: ['Social Proof'],
    });
    expect(cross).toMatchObject({ ok: false, reason: 'duplicate' });
  });

  it('discards a reply that failed schema enforcement', async () => {
    const reply = { ...parsed(validStory), stop_reason: 'schema_enforcement_failed' };
    expect(await generateTrailStory(fake(reply), args)).toEqual({ ok: false, reason: 'invalid', usage });
  });

  it('treats a paused turn as other', async () => {
    expect(await generateTrailStory(fake(stop('pause_turn')), args)).toEqual({ ok: false, reason: 'other', usage });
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

const hit = (url: string) => ({ type: 'web_search_result', title: 'Page', url });
const results = (...urls: string[]) => ({ type: 'web_search_tool_result', content: urls.map(hit) });
const text = (value: string) => ({ type: 'text', text: value });

// A combined search reply: parsed_output is junk, as the SDK takes it from the first text block.
const found = (output: unknown, urls = [newsItem.url], stop_reason = 'end_turn') => ({
  stop_reason,
  parsed_output: null,
  usage,
  content: [text("I'll search."), results(...urls), text(JSON.stringify(output))],
});

const badRequestSaying = (message: string) =>
  new Anthropic.BadRequestError(400, { type: 'error', error: { type: 'invalid_request_error', message } }, undefined, new Headers());

describe('generateNews', () => {
  const news = { night: '2026-12-24', seenTopics: [] as string[] };
  const second = { ...newsItem, topic: 'Snow forecast', url: 'https://www.bbc.co.uk/news/b' };
  const urls = [newsItem.url, second.url];
  const topics = (result: unknown) => (result as { stories: Story[] }).stories.map((s) => s.topic);

  it('returns web-sourced news stories', async () => {
    const client = fake(found({ stories: [newsItem, second] }, urls));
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
    expect(topics(await generateNews(fake(found({ stories })), news))).toEqual(['One thing', 'Two things']);
  });

  it('keeps the valid stories and drops the bad ones', async () => {
    const stories = [
      { ...newsItem, topic: 'Too long', hook: 'x'.repeat(200) },
      { ...newsItem, topic: 'Made up', url: 'https://example.com/made-up' },
      second,
    ];
    const result = await generateNews(fake(found({ stories }, urls)), news);
    expect(result).toMatchObject({ ok: true });
    expect(topics(result)).toEqual(['Snow forecast']);
  });

  it.each([
    ['no url', { ...newsItem, url: undefined }],
    ['no outlet', { ...newsItem, outlet: ' ' }],
    ['an http url', { ...newsItem, url: 'http://example.com/a' }],
    ['a javascript url', { ...newsItem, url: 'javascript:alert(1)' }],
    ['a non-url', { ...newsItem, url: 'bbc' }],
    ['a url the search did not return', { ...newsItem, url: `${newsItem.url}/` }],
    ['an overlong hook', { ...newsItem, hook: 'x'.repeat(200) }],
  ])('rejects a story with %s', async (_name, story) => {
    const reply = found({ stories: [story] }, [newsItem.url, 'http://example.com/a', 'javascript:alert(1)', 'bbc']);
    expect(await generateNews(fake(reply), news)).toEqual({ ok: false, reason: 'invalid', usage });
  });

  it('rejects empty output and refusals', async () => {
    expect(await generateNews(fake(found(null)), news)).toMatchObject({ reason: 'invalid' });
    expect(await generateNews(fake(found({ stories: [] })), news)).toMatchObject({ reason: 'invalid' });
    expect(await generateNews(fake(stop('refusal')), news)).toMatchObject({ reason: 'refusal' });
  });

  it('treats a paused search as other', async () => {
    const reply = found({ stories: [newsItem] }, urls, 'pause_turn');
    expect(await generateNews(fake(reply), news)).toEqual({ ok: false, reason: 'other', usage });
  });

  it('drops seen and repeated topics', async () => {
    const stories = [newsItem, { ...newsItem, topic: 'rate cut ' }];
    expect(topics(await generateNews(fake(found({ stories })), news))).toHaveLength(1);
    const none = await generateNews(fake(found({ stories })), { ...news, seenTopics: ['Rate Cut'] });
    expect(none).toEqual({ ok: false, reason: 'duplicate', usage });
    const full = await generateNews(fake(found({ stories })), { ...news, allTopics: ['Rate Cut'] });
    expect(full).toEqual({ ok: false, reason: 'duplicate', usage });
  });

  const searched = {
    stop_reason: 'end_turn',
    parsed_output: null,
    usage: { ...usage, server_tool_use: { web_search_requests: 2 } },
    content: [results(newsItem.url), text('The Bank cut rates.')],
  };
  const unsupported = () => badRequestSaying('output_config.format is not supported with these tools');

  it.each([
    'output_config: not allowed with web search',
    'Structured Format cannot be combined',
    'invalid JSON mode',
    'Schema is not compatible with citations',
    'tools cannot be used here',
  ])('splits into search then format on the 400 "%s"', async (message) => {
    const client = fake(throws(badRequestSaying(message)), searched, parsed({ stories: [newsItem] }));
    expect(await generateNews(client, news)).toMatchObject({ ok: true });
    expect(client.requests).toHaveLength(3);
  });

  it('does not split on an unrelated 400', async () => {
    const client = fake(throws(badRequestSaying('Your credit balance is too low')));
    expect(await generateNews(client, news)).toEqual({ ok: false, reason: 'other' });
    expect(client.requests).toHaveLength(1);
  });

  it('searches, then formats what was found', async () => {
    const client = fake(throws(unsupported()), searched, parsed({ stories: [newsItem] }));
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

  it('checks urls against the search in the two-call path too', async () => {
    const client = fake(throws(unsupported()), searched, parsed({ stories: [second] }));
    expect(await generateNews(client, news)).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('does not format a paused search', async () => {
    const client = fake(throws(unsupported()), { ...searched, stop_reason: 'pause_turn' });
    expect(await generateNews(client, news)).toMatchObject({ ok: false, reason: 'other', usage: { input_tokens: 100 } });
    expect(client.requests).toHaveLength(2);
  });

  it('does not ask for stories when the search found no sources', async () => {
    const client = fake(throws(unsupported()), { ...searched, content: [text('Nothing.')] });
    expect(await generateNews(client, news)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(client.requests).toHaveLength(2);
  });

  it('keeps the search usage if the format call fails', async () => {
    const limited = new Anthropic.RateLimitError(429, {}, 'slow', new Headers());
    const result = await generateNews(fake(throws(unsupported()), searched, throws(limited)), news);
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
  function sdk(reply: string | object[], stop_reason = 'end_turn') {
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
          content: typeof reply === 'string' ? [{ type: 'text', text: reply }] : reply,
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

  it.each([
    ['plain', (json: string) => json],
    ['fenced', (json: string) => '```json\n' + json + '\n```'],
    ['prose-wrapped', (json: string) => 'Here are the stories: ' + json + ' Hope that helps!'],
    ['broken-fence', (json: string) => 'Here you go:\n```json\n' + json],
  ])('reads %s news JSON split over blocks after the search', async (_name, wrap) => {
    const json = wrap(JSON.stringify({ stories: [newsItem] }));
    const { client, bodies } = sdk([
      { type: 'text', text: "I'll search for tonight's news." },
      { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'news' } },
      {
        type: 'web_search_tool_result',
        tool_use_id: 'srvtoolu_1',
        content: [{ ...hit(newsItem.url), encrypted_content: 'x', page_age: null }],
      },
      { type: 'text', text: json.slice(0, 40) },
      { type: 'text', text: json.slice(40) },
    ]);
    expect(await generateNews(client, { night: '2026-12-24', seenTopics: [] })).toMatchObject({
      ok: true,
      stories: [{ topic: 'Rate cut' }],
    });
    expect(bodies).toHaveLength(1);
  });
});
