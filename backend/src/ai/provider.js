import { z } from 'zod';
import { HttpError } from '../http.js';

export function providerConfig(env = process.env) {
  const name = env.AI_PROVIDER || 'ollama';
  if (!['ollama', 'gemini'].includes(name)) throw new HttpError(503, 'Unknown AI provider.');
  const model = env.AI_MODEL || (name === 'ollama' ? 'qwen3.5:4b-q4_K_M' : 'gemini-3.1-flash-lite');
  if (!/^[\w.:-]{1,100}$/.test(model)) throw new HttpError(503, 'Invalid model configuration.');
  return { name, model };
}
export async function generate(
  { instruction, data, schema, timeout = 90000, maxTokens = 750 },
  env = process.env,
  transport = fetch,
) {
  const { name, model } = providerConfig(env);
  const format = z.toJSONSchema(schema);
  delete format.$schema;
  const message = JSON.stringify(data);
  if (message.length > 24000) throw new HttpError(422, 'Evidence exceeds the model context budget.');
  let url, body;
  const headers = { 'Content-Type': 'application/json' };
  if (name === 'ollama') {
    const base = new URL(env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434');
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) || base.protocol !== 'http:')
      throw new HttpError(503, 'Ollama requires a loopback address.');
    url = new URL('/api/chat', base);
    body = {
      model,
      stream: false,
      think: false,
      format,
      options: { temperature: 0, num_ctx: 8192, num_predict: maxTokens },
      messages: [
        { role: 'system', content: instruction },
        { role: 'user', content: message },
      ],
    };
  } else {
    if (!env.GEMINI_API_KEY) throw new HttpError(503, 'Gemini credentials are unavailable.');
    url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
    headers['x-goog-api-key'] = env.GEMINI_API_KEY;
    body = {
      systemInstruction: { parts: [{ text: instruction }] },
      contents: [{ role: 'user', parts: [{ text: message }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json',
        responseJsonSchema: format,
      },
    };
  }
  const started = Date.now();
  try {
    const response = await transport(url, {
      method: 'POST',
      redirect: 'error',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok)
      throw new HttpError(
        response.status === 429 ? 429 : 503,
        response.status === 429 ? 'AI provider quota exhausted.' : 'AI provider unavailable.',
      );
    const raw = await response.json();
    const output =
      name === 'ollama'
        ? raw.message?.content
        : raw.candidates?.[0]?.content?.parts
            ?.filter((p) => !p.thought)
            .map((p) => p.text)
            .join('');
    const value = schema.parse(JSON.parse(output));
    return {
      value,
      model,
      provider: name,
      latencyMs: Date.now() - started,
      tokens:
        name === 'ollama'
          ? (raw.prompt_eval_count || 0) + (raw.eval_count || 0)
          : (raw.usageMetadata?.totalTokenCount ?? null),
    };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (['TimeoutError', 'AbortError'].includes(error.name))
      throw new HttpError(504, 'AI request timed out.');
    if (error instanceof SyntaxError || error instanceof z.ZodError)
      throw new HttpError(502, 'AI response failed validation.');
    throw new HttpError(503, 'AI provider unavailable.');
  }
}
