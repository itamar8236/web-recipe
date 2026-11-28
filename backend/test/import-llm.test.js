import { env } from 'cloudflare:test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callModel, ModelBusyError, ModelUnusableError, QuotaError, VideoRefusedError } from '../src/import/llm.js';

const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const SCHEMA = { type: 'object' };

const respond = (body, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
const interaction = (text) => ({
  status: 'completed',
  steps: [
    { type: 'thought', content: [{ type: 'text', text: 'thinking...' }] },
    { type: 'model_output', content: [{ type: 'text', text }] },
  ],
});
const call = (extra = {}) => callModel({ env, model: 'some-model', prompt: 'the prompt', schema: SCHEMA, ...extra });
const sentBody = () => JSON.parse(fetch.mock.calls[0][1].body);
const quotaResponse = (details, status = 429) => respond({ error: { code: status, status: 'RESOURCE_EXHAUSTED', details } }, status);

// callModel logs every request; this keeps that out of the test output and lets tests read
// it. Held here because reading console.log in the Workers runtime gives a bound copy.
let log;
beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('callModel: the request', () => {
  it('posts to the Interactions API with the key in a header, never in the URL', async () => {
    respond(interaction('{"status":"none"}'));
    await call();
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(url).not.toContain('fake-gemini-key');
    expect(options.method).toBe('POST');
    expect(options.headers['x-goog-api-key']).toBe('fake-gemini-key');
  });

  it('asks for JSON matching the schema and gives the model no tools', async () => {
    respond(interaction('{"status":"none"}'));
    await call();
    const body = sentBody();
    expect(body.model).toBe('some-model');
    expect(body.response_format).toEqual({ type: 'text', mime_type: 'application/json', schema: SCHEMA });
    expect(body.tools).toBeUndefined();
  });

  it('puts the video before the text when it can be sent', async () => {
    respond(interaction('{"status":"none"}'));
    await call({ videoUrl: VIDEO });
    expect(sentBody().input).toEqual([
      { type: 'video', uri: VIDEO },
      { type: 'text', text: 'the prompt' },
    ]);
  });

  it('sends only the text when there is no video', async () => {
    respond(interaction('{"status":"none"}'));
    await call();
    expect(sentBody().input).toEqual([{ type: 'text', text: 'the prompt' }]);
  });

  it('gives the model its URL tool only for a page it must read itself', async () => {
    const opened = interaction('{"status":"none"}');
    opened.steps.unshift({ type: 'url_context_result', result: [{ url: 'https://recipes.example.co.il/salad/', status: 'success' }] });
    respond(opened);
    await call({ pageUrl: 'https://recipes.example.co.il/salad/' });
    expect(sentBody().tools).toEqual([{ type: 'url_context' }]);
    expect(sentBody().input).toEqual([{ type: 'text', text: 'the prompt' }]);
  });

  it.each([[undefined], ['']])('sends nothing when the key is %j', async (key) => {
    respond(interaction('{"status":"none"}'));
    const error = await callModel({ env: { ...env, GEMINI_API_KEY: key }, model: 'm', prompt: 'p', schema: SCHEMA }).catch((e) => e);
    expect(error).toMatchObject({ code: 'llm_error', retryable: false });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('callModel: logging', () => {
  const logged = () => log.mock.calls.map((args) => args.join(' ')).join('\n');

  it('logs the model, the video and the full prompt once, then how long the answer took, and never the key', async () => {
    respond(interaction('{"status":"none"}'));
    await call({ videoUrl: VIDEO });
    expect(log).toHaveBeenCalledTimes(2);
    expect(log.mock.calls[1][0]).toMatch(/^LLM answer: model=some-model in \d+ ms, no usage reported$/);
    expect(logged()).toContain('some-model');
    expect(logged()).toContain(VIDEO);
    expect(logged()).toContain('the prompt');
    expect(logged()).not.toContain('fake-gemini-key');
  });

  it('says when no video was sent', async () => {
    respond(interaction('{"status":"none"}'));
    await call();
    expect(logged()).toContain('video=none');
  });

  it('logs nothing when no request is sent', async () => {
    await callModel({ env: { ...env, GEMINI_API_KEY: '' }, model: 'm', prompt: 'p', schema: SCHEMA }).catch(() => {});
    expect(log).not.toHaveBeenCalled();
  });
});

describe('callModel: reading the answer', () => {
  it('returns the parsed JSON from the model_output step, skipping thoughts', async () => {
    respond(interaction('{"status":"one","language":"he"}'));
    expect(await call()).toEqual({ status: 'one', language: 'he' });
  });

  it('says the page is blocked when Google could not open it either', async () => {
    const PAGE = 'https://recipes.example.co.il/salad/';
    respond({
      status: 'completed',
      steps: [
        { type: 'url_context_call', arguments: { urls: [PAGE] } },
        { type: 'url_context_result', result: [{ url: PAGE, status: 'error' }], is_error: false },
        { type: 'model_output', content: [{ type: 'text', text: '{"status":"none"}' }] },
      ],
    });
    await expect(call({ pageUrl: PAGE })).rejects.toMatchObject({ code: 'source_blocked', retryable: false });
  });

  it('reads the answer when Google opened the page', async () => {
    const PAGE = 'https://recipes.example.co.il/salad/';
    respond({
      status: 'completed',
      steps: [
        { type: 'url_context_result', result: [{ url: PAGE, status: 'success' }] },
        { type: 'model_output', content: [{ type: 'text', text: '{"status":"one"}' }] },
      ],
    });
    expect(await call({ pageUrl: PAGE })).toEqual({ status: 'one' });
  });

  it('refuses an answer when the model never opened the page, so it can’t answer from memory', async () => {
    respond(interaction('{"status":"one"}'));
    await expect(call({ pageUrl: 'https://recipes.example.co.il/salad/' })).rejects.toMatchObject({ code: 'source_blocked' });
  });

  it('joins output split over several text parts', async () => {
    respond({
      status: 'completed',
      steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"status":' }, { type: 'text', text: '"none"}' }] }],
    });
    expect(await call()).toEqual({ status: 'none' });
  });

  it.each(['```json\n{"status":"none"}\n```', '```\n{"status":"none"}\n```', '  {"status":"none"}  '])('reads %j despite the wrapping', async (text) => {
    respond(interaction(text));
    expect(await call()).toEqual({ status: 'none' });
  });

  it.each([
    ['not JSON', interaction('here is your recipe')],
    ['JSON that is not an object', interaction('[1, 2]')],
    ['no output at all', { status: 'completed', steps: [] }],
    ['no steps', { status: 'completed' }],
  ])('fails with a retryable bad_result on %s', async (_, body) => {
    respond(body);
    await expect(call()).rejects.toMatchObject({ code: 'bad_result', retryable: true });
  });

  it.each(['failed', 'incomplete', 'cancelled'])('treats an interaction that is %s as temporary', async (status) => {
    respond({ status, steps: [] });
    await expect(call()).rejects.toMatchObject({ code: 'llm_error', retryable: true });
  });
});

describe('callModel: failures', () => {
  it.each([500, 502, 504])('treats %i as temporary', async (status) => {
    respond({ error: {} }, status);
    await expect(call({ videoUrl: VIDEO })).rejects.toMatchObject({ code: 'llm_error', retryable: true });
  });

  it('reports a 503 as the model being busy, with Google’s reason', async () => {
    respond({ error: { message: 'This model is currently experiencing high demand.' } }, 503);
    const error = await call({ videoUrl: VIDEO }).catch((e) => e);
    expect(error).toBeInstanceOf(ModelBusyError);
    expect(error.detail).toBe('Gemini 503: This model is currently experiencing high demand.');
  });

  // Cloudflare's answer when Google sent nothing back for about 100 s, as plain text.
  it('reports a 524 as the model being busy, so the next model is tried', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('error code: 524', { status: 524 })));
    const error = await call({ videoUrl: VIDEO }).catch((e) => e);
    expect(error).toBeInstanceOf(ModelBusyError);
    expect(error).toMatchObject({ detail: 'Gemini 524: error code: 524' });
  });

  it('gives up on a request that takes too long, so a retry never overlaps it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('timed out', 'TimeoutError'); }));
    await expect(call({ videoUrl: VIDEO })).rejects.toMatchObject({ code: 'llm_error', retryable: true });
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(log.mock.calls.at(-1).join(' ')).toContain('TimeoutError');
  });

  it('logs the status and Google’s error text when a call fails', async () => {
    respond({ error: { message: 'The model is overloaded.' } }, 503);
    await call().catch(() => {});
    const line = log.mock.calls.at(-1).join(' ');
    expect(line).toContain('status=503');
    expect(line).toContain('The model is overloaded.');
    expect(line).not.toContain('fake-gemini-key');
  });

  it('gives the failure a short reason to keep on the import', async () => {
    respond({ error: { message: 'The model is overloaded.' } }, 503);
    expect(await call().catch((e) => e)).toMatchObject({ detail: 'Gemini 503: The model is overloaded.' });
  });

  it('treats a network failure as temporary', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network down'); }));
    await expect(call()).rejects.toMatchObject({ code: 'llm_error', retryable: true });
  });

  it('reports a non-quota 4xx on a call with a video as the video being refused', async () => {
    respond({ error: { code: 400, message: 'Request contains an invalid argument.' } }, 400);
    await expect(call({ videoUrl: VIDEO })).rejects.toBeInstanceOf(VideoRefusedError);
  });

  it.each([400, 401, 403, 404])('reports a %i on a text-only call as the model being unusable, with Google’s reason', async (status) => {
    respond({ error: { code: status, message: 'Something is wrong.' } }, status);
    const error = await call().catch((e) => e);
    expect(error).toBeInstanceOf(ModelUnusableError);
    expect(error.detail).toBe(`Gemini ${status}: Something is wrong.`);
  });

  it.each([
    ['a model that is gone', 404, 'models/some-model is not found for API version v1beta.'],
    ['a key Google does not take', 400, 'API key not valid. Please pass a valid API key.'],
    ['a key that is not allowed', 403, 'Method doesn’t allow unregistered callers (callers without established identity). Please use API Key or other form of API consumer identity to call this API.'],
    ['an unauthenticated call', 401, 'Request had invalid authentication credentials.'],
    ['the API turned off for the project', 403, 'Generative Language API has not been used in project 123 before or it is disabled. SERVICE_DISABLED'],
  ])('reports %s on a call with a video as the model being unusable, not the video', async (_, status, message) => {
    respond({ error: { code: status, message } }, status);
    await expect(call({ videoUrl: VIDEO })).rejects.toBeInstanceOf(ModelUnusableError);
  });
});

describe('callModel: 429', () => {
  const quotaFailure = (violation) => ({ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [violation] });
  const retryInfo = (retryDelay) => ({ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay });
  const quotaError = () => call().catch((e) => e);

  it('recognises a daily limit from its quotaId', async () => {
    quotaResponse([quotaFailure({ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' })]);
    const error = await quotaError();
    expect(error).toBeInstanceOf(QuotaError);
    expect(error.daily).toBe(true);
  });

  it('recognises a daily limit named elsewhere in a violation', async () => {
    quotaResponse([quotaFailure({ quotaMetric: 'generativelanguage.googleapis.com/generate_requests_PerDay' })]);
    expect((await quotaError()).daily).toBe(true);
  });

  // The shape Google answered with in production from 2026-11, with no details at all.
  it('recognises a daily limit named only in the message', async () => {
    const message =
      'Rate limit exceeded for model gemini-3.8-flash (limit: 20 requests per day on Free Tier). Please retry in 10h46m37s or upgrade your tier at https://ai.dev/rate-limit.';
    respond({ error: { message, code: 'too_many_requests' } }, 429);
    expect((await quotaError()).daily).toBe(true);
  });

  it('does not call a per-minute limit named only in the message daily', async () => {
    respond({ error: { message: 'Rate limit exceeded for model gemini-3.8-flash (limit: 5 requests per minute on Free Tier).', code: 'too_many_requests' } }, 429);
    expect((await quotaError()).daily).toBe(false);
  });

  it('does not call a per-minute limit daily', async () => {
    quotaResponse([quotaFailure({ quotaId: 'GenerateRequestsPerMinutePerProjectPerModel-FreeTier' })]);
    expect((await quotaError()).daily).toBe(false);
  });

  it('treats a bare 429 as not daily, waiting 20 seconds', async () => {
    respond({}, 429);
    const error = await quotaError();
    expect(error).toBeInstanceOf(QuotaError);
    expect(error.daily).toBe(false);
    expect(error.retryDelayMs).toBe(20000);
  });

  it('survives a 429 whose body is not JSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('slow down', { status: 429 })));
    expect(await quotaError()).toMatchObject({ daily: false, retryDelayMs: 20000 });
  });

  it('uses the retry delay Google gives', async () => {
    quotaResponse([retryInfo('34.5s')]);
    expect((await quotaError()).retryDelayMs).toBe(34500);
  });

  it('caps the retry delay at 60 seconds', async () => {
    quotaResponse([retryInfo('3600s')]);
    expect((await quotaError()).retryDelayMs).toBe(60000);
  });

  it('is still a quota error, not a video refusal, on a call with a video', async () => {
    respond({}, 429);
    await expect(call({ videoUrl: VIDEO })).rejects.toBeInstanceOf(QuotaError);
  });
});

describe('callModel: streaming', () => {
  // Google's server-sent events, shaped like a real streamed answer (2026-11-28): a
  // keep-alive comment, the interaction, a thought, the output in pieces, then the end.
  const sse = (...events) => events.map((event) => (typeof event === 'string' ? `${event}\n\n` : `event: ${event.event_type}\ndata: ${JSON.stringify(event)}\n\n`)).join('');
  const created = { interaction: { id: 'v1_abc', model: 'some-model' }, event_type: 'interaction.created' };
  const started = (index, type) => ({ index, step: { type }, event_type: 'step.start' });
  const text = (index, piece) => ({ index, delta: { text: piece, type: 'text' }, event_type: 'step.delta' });
  const completed = (status = 'completed', extra = {}) => ({ interaction: { id: 'v1_abc', status, usage: { total_input_tokens: 7, total_output_tokens: 3 }, ...extra }, event_type: 'interaction.completed' });
  const answer = (...pieces) =>
    sse(
      created,
      ': keep-alive',
      started(0, 'thought'),
      { index: 0, delta: { signature: 'abc', type: 'thought_signature' }, event_type: 'step.delta' },
      started(1, 'model_output'),
      ...pieces.map((piece) => text(1, piece)),
      completed(),
      'event: done\ndata: [DONE]',
    );
  // Sends `body` in chunks of `size` characters, so events arrive split across reads.
  const streamed = (body, size = 7) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const bytes = new TextEncoder().encode(body);
        const stream = new ReadableStream({
          start(controller) {
            for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
            controller.close();
          },
        });
        return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
      }),
    );
  const stream = (extra = {}) => call({ videoUrl: VIDEO, stream: true, ...extra });

  it('is off unless asked for', async () => {
    respond(interaction('{"status":"none"}'));
    await call();
    expect(sentBody()).not.toHaveProperty('stream');
    expect(sentBody()).not.toHaveProperty('background');
  });

  it('asks for it in one request and puts the answer back together from its pieces', async () => {
    streamed(answer('{"sta', 'tus":"o', 'ne"}'));
    expect(await stream()).toEqual({ status: 'one' });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(sentBody()).toMatchObject({ stream: true, model: 'some-model' });
    expect(log.mock.calls.at(-1)[0]).toMatch(/^LLM answer: model=some-model in \d+ ms \(streamed\), input tokens 7, output tokens 3$/);
  });

  it('reads events that arrive in one piece or split anywhere', async () => {
    for (const size of [1, 3, 10_000]) {
      streamed(answer('{"status":', '"none"}'), size);
      expect(await stream()).toEqual({ status: 'none' });
    }
  });

  it('reads the URL tool’s result from its streamed step', async () => {
    const opened = { index: 1, delta: { type: 'url_context_result', result: [{ url: 'https://example.com/r', status: 'success' }], is_error: false }, event_type: 'step.delta' };
    streamed(sse(created, started(0, 'url_context_call'), { index: 1, step: { type: 'url_context_result' }, event_type: 'step.start' }, opened, started(2, 'model_output'), text(2, '{"status":"none"}'), completed()));
    expect(await stream({ videoUrl: undefined, pageUrl: 'https://example.com/r' })).toEqual({ status: 'none' });
  });

  it('still refuses a page the URL tool could not open', async () => {
    const blocked = { index: 1, delta: { type: 'url_context_result', result: [{ url: 'https://example.com/r', status: 'error' }] }, event_type: 'step.delta' };
    streamed(sse(created, { index: 1, step: { type: 'url_context_result' }, event_type: 'step.start' }, blocked, started(2, 'model_output'), text(2, '{"status":"none"}'), completed()));
    await expect(stream({ videoUrl: undefined, pageUrl: 'https://example.com/r' })).rejects.toMatchObject({ code: 'source_blocked' });
  });

  it('treats a stream that ends before the answer is complete as temporary', async () => {
    streamed(sse(created, started(0, 'model_output'), text(0, '{"status":')));
    await expect(stream()).rejects.toMatchObject({ code: 'llm_error', retryable: true, detail: 'Gemini stream ended before the answer was complete' });
  });

  it('logs Google’s reasons for a request that failed during the stream', async () => {
    streamed(sse(created, completed('failed', { errors: [{ message: 'Internal', code: 'INTERNAL' }] })));
    await expect(stream()).rejects.toMatchObject({ code: 'llm_error', retryable: true, detail: 'Gemini answered with status failed: [{"message":"Internal","code":"INTERNAL"}]' });
  });

  it('reads an error event as a failed request', async () => {
    streamed(sse(created, { error: { message: 'Overloaded', code: 'UNAVAILABLE' }, event_type: 'error' }));
    await expect(stream()).rejects.toMatchObject({ code: 'llm_error', retryable: true, detail: 'Gemini answered with status failed: [{"message":"Overloaded","code":"UNAVAILABLE"}]' });
  });

  it('reads RESOURCE_EXHAUSTED as a short quota limit', async () => {
    streamed(sse(created, completed('failed', { errors: [{ message: 'There was a problem processing your request.', code: 'RESOURCE_EXHAUSTED' }] })));
    const error = await stream().catch((e) => e);
    expect(error).toBeInstanceOf(QuotaError);
    expect(error.daily).toBe(false);
  });

  it('treats a refused request like any failed call, before any stream', async () => {
    respond({ error: { message: 'high demand' } }, 503);
    await expect(stream()).rejects.toBeInstanceOf(ModelBusyError);
  });
});

describe('callModel: how long it may take', () => {
  const PHOTO = { uri: 'https://generativelanguage.googleapis.com/v1beta/files/p1', mimeType: 'image/jpeg' };
  let timeouts;
  beforeEach(() => {
    timeouts = [];
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      timeouts.push(ms);
      return real(ms);
    });
  });
  const timedOut = () =>
    vi.stubGlobal('fetch', async () => {
      throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    });

  it('gives a photo 3 minutes and anything else 14', async () => {
    respond(interaction('{"status":"none"}'));
    await call({ images: [PHOTO] });
    await call({ videoUrl: VIDEO });
    await call({ videoUrl: VIDEO, stream: true }).catch(() => {});
    expect(timeouts).toEqual([3 * 60 * 1000, 14 * 60 * 1000, 14 * 60 * 1000]);
  });

  it('moves a photo that took too long on to the next model, like a busy one', async () => {
    timedOut();
    const error = await call({ images: [PHOTO], stream: true }).catch((e) => e);
    expect(error).toBeInstanceOf(ModelBusyError);
    expect(error.detail).toBe('some-model took over 180 s on a photo');
  });

  it('keeps a video that took too long a temporary failure', async () => {
    timedOut();
    await expect(call({ videoUrl: VIDEO, stream: true })).rejects.toMatchObject({ code: 'llm_error', retryable: true });
  });

  it('moves a photo on when its stream stops in the middle', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(': keep-alive\n\n'));
            controller.error(new DOMException('The operation was aborted due to timeout', 'TimeoutError'));
          },
        });
        return new Response(stream);
      }),
    );
    await expect(call({ images: [PHOTO], stream: true })).rejects.toBeInstanceOf(ModelBusyError);
  });
});
