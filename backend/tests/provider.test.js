import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { generate } from '../src/ai/provider.js';
const input = {
  instruction: 'Choose an authorized tool',
  data: {},
  schema: z.strictObject({ tool: z.enum(['metrics', 'feedback']) }),
};
const env = { AI_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture-only' };
test('Gemini receives the server secret in a header and validates structured tool selection', async () => {
  const result = await generate(input, env, async (url, opts) => {
    assert.ok(!String(url).includes(env.GEMINI_API_KEY));
    assert.equal(opts.headers['x-goog-api-key'], env.GEMINI_API_KEY);
    assert.equal(JSON.parse(opts.body).generationConfig.responseJsonSchema.type, 'object');
    return Response.json({
      candidates: [{ content: { parts: [{ text: '{"tool":"metrics"}' }] } }],
      usageMetadata: { totalTokenCount: 12 },
    });
  });
  assert.equal(result.value.tool, 'metrics');
  assert.equal(result.tokens, 12);
});
test('model failure, malformed JSON, quota and invalid selection are visible', async () => {
  for (const [status, text, expected] of [
    [429, '', 429],
    [503, '', 503],
    [200, '{', 502],
    [200, '{"tool":"arbitrary"}', 502],
  ]) {
    await assert.rejects(
      generate(input, env, async () =>
        Response.json({ candidates: [{ content: { parts: [{ text }] } }] }, { status }),
      ),
      { status: expected },
    );
  }
  await assert.rejects(
    generate(input, env, async () => {
      throw new DOMException('timeout', 'TimeoutError');
    }),
    { status: 504 },
  );
});
