/**
 * Gemini prescription reader checks. Gemini is replaced by a local fake
 * `fetch`, so no photo or key is sent anywhere.
 *
 * Run: npm test
 */
import assert from 'node:assert/strict';

import { createReader, readerProvider } from '../src/ai/choose-reader.js';
import { createGeminiReader, DEFAULT_GEMINI_MODEL } from '../src/ai/gemini-reader.js';
import { loadConfig } from '../src/config.js';

const KEY = 'test-gemini-key';
const IMAGE = Buffer.from('fake-image-bytes');

const goodOutput = {
  isPrescription: true,
  doctorName: { value: 'Dr. Example', confidence: 'high' },
  issuedDate: { value: '2026-12-01', confidence: 'high' },
  medicines: [
    {
      name: { value: 'Panadol', confidence: 'high' },
      strength: { value: '500 mg', confidence: 'high' },
      form: { value: 'tablet', confidence: 'high' },
      doseAmount: { value: '1 tablet', confidence: 'high' },
      instructions: { value: 'twice a day', confidence: 'low' },
    },
    {
      name: { value: null, confidence: 'unreadable' },
      strength: { value: null, confidence: 'unreadable' },
      form: { value: null, confidence: 'unreadable' },
      doseAmount: { value: null, confidence: 'unreadable' },
      instructions: { value: null, confidence: 'unreadable' },
    },
  ],
  warnings: [],
};

interface Call {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

function fakeFetch(...replies: { status: number; json?: unknown }[]) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)]!;
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status });
  }) as typeof fetch;
  return { impl, calls };
}

const answer = (text: string, finishReason = 'STOP') => ({
  status: 200,
  json: { candidates: [{ finishReason, content: { parts: [{ text }] } }] },
});

let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`  ok  ${name}`);
}

await check('reads a prescription into review candidates (unreadable rows dropped)', async () => {
  const { impl, calls } = fakeFetch(answer(JSON.stringify(goodOutput)));
  const result = await createGeminiReader(KEY, undefined, impl).read(IMAGE, 'image/jpeg');
  assert.equal(result.status, 'ok');
  if (result.status !== 'ok') return;
  assert.equal(result.extraction.source, 'ai');
  assert.equal(result.extraction.candidates.length, 1);
  const c = result.extraction.candidates[0]!;
  assert.deepEqual([c.name.value, c.strength.value, c.status, c.medicineId], ['Panadol', '500 mg', 'pending', null]);
  assert.equal(c.instructions.confidence, 'low');
  assert.equal(calls.length, 1);
});

await check('sends the key in a header, never in the URL, with JSON output requested', async () => {
  const { impl, calls } = fakeFetch(answer(JSON.stringify(goodOutput)));
  await createGeminiReader(KEY, 'gemini-test-model', impl).read(IMAGE, 'image/png');
  const call = calls[0]!;
  assert.ok(call.url.endsWith('/models/gemini-test-model:generateContent'));
  assert.ok(!call.url.includes(KEY));
  assert.equal(call.headers['x-goog-api-key'], KEY);
  const config = call.body.generationConfig as Record<string, unknown>;
  assert.equal(config.responseMimeType, 'application/json');
  const parts = (call.body.contents as { parts: { inlineData?: { mimeType: string; data: string } }[] }[])[0]!.parts;
  assert.deepEqual(parts[0]!.inlineData, { mimeType: 'image/png', data: IMAGE.toString('base64') });
});

await check('an API error is a plain failure (no retry for 400)', async () => {
  const { impl, calls } = fakeFetch({ status: 400, json: { error: { message: 'bad' } } });
  const result = await createGeminiReader(KEY, undefined, impl).read(IMAGE, 'image/jpeg');
  assert.equal(result.status, 'failed');
  assert.equal(calls.length, 1);
});

await check('busy (503) is retried, then succeeds', async () => {
  const { impl, calls } = fakeFetch({ status: 503 }, answer(JSON.stringify(goodOutput)));
  const result = await createGeminiReader(KEY, undefined, impl).read(IMAGE, 'image/jpeg');
  assert.equal(result.status, 'ok');
  assert.equal(calls.length, 2);
});

await check('a cut-off, blocked or malformed answer is a failure, never a guess', async () => {
  for (const reply of [
    answer(JSON.stringify(goodOutput), 'MAX_TOKENS'),
    answer(JSON.stringify(goodOutput), 'SAFETY'),
    { status: 200, json: { promptFeedback: { blockReason: 'OTHER' } } },
    answer('not json'),
    answer(JSON.stringify({ ...goodOutput, medicines: [{ name: 'Panadol' }] })),
  ]) {
    const { impl } = fakeFetch(reply);
    assert.equal((await createGeminiReader(KEY, undefined, impl).read(IMAGE, 'image/jpeg')).status, 'failed');
  }
});

await check('a photo that is too large is refused without calling Gemini', async () => {
  const { impl, calls } = fakeFetch(answer(JSON.stringify(goodOutput)));
  const result = await createGeminiReader(KEY, undefined, impl).read(Buffer.alloc(15 * 1024 * 1024), 'image/jpeg');
  assert.equal(result.status, 'failed');
  assert.equal(calls.length, 0);
});

await check('choosing the provider: explicit setting, else whichever key is set', () => {
  assert.equal(readerProvider({ AI_PROVIDER: undefined, ANTHROPIC_API_KEY: undefined, GEMINI_API_KEY: undefined, GEMINI_MODEL: undefined }), null);
  assert.equal(readerProvider({ AI_PROVIDER: undefined, ANTHROPIC_API_KEY: undefined, GEMINI_API_KEY: 'g', GEMINI_MODEL: undefined }), 'gemini');
  assert.equal(readerProvider({ AI_PROVIDER: undefined, ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g', GEMINI_MODEL: undefined }), 'claude');
  assert.equal(readerProvider({ AI_PROVIDER: 'gemini', ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g', GEMINI_MODEL: undefined }), 'gemini');
  assert.equal(createReader({ AI_PROVIDER: 'gemini', ANTHROPIC_API_KEY: 'a', GEMINI_API_KEY: 'g', GEMINI_MODEL: undefined })?.provider, 'Gemini');
  assert.equal(createReader({ AI_PROVIDER: undefined, ANTHROPIC_API_KEY: undefined, GEMINI_API_KEY: undefined, GEMINI_MODEL: undefined }), null);
  assert.ok(DEFAULT_GEMINI_MODEL.startsWith('gemini-'));
});

await check('settings: AI_PROVIDER needs its key; bad values stop start-up', () => {
  const base = { DATABASE_URL: 'postgres://x', JWT_SECRET: 'x'.repeat(40) };
  assert.throws(() => loadConfig({ ...base, AI_PROVIDER: 'gemini' }), /GEMINI_API_KEY/);
  assert.throws(() => loadConfig({ ...base, AI_PROVIDER: 'claude' }), /ANTHROPIC_API_KEY/);
  assert.throws(() => loadConfig({ ...base, AI_PROVIDER: 'openai' }), /AI_PROVIDER/);
  assert.throws(() => loadConfig({ ...base, GEMINI_API_KEY: 'g', GEMINI_MODEL: 'bad model/../x' }), /GEMINI_MODEL/);
  const ok = loadConfig({ ...base, AI_PROVIDER: 'Gemini', GEMINI_API_KEY: ' g ' });
  assert.deepEqual([ok.AI_PROVIDER, ok.GEMINI_API_KEY, ok.GEMINI_MODEL], ['gemini', 'g', undefined]);
});

console.log(`\nGemini reader: ${passed} checks passed`);
