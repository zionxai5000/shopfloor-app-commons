import { planFromModelJson } from './model.js';

const LEGACY_CONFIG_KEY = 'commons.llm.v1';
const BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_PROMPT_LENGTH = 2_000;

export function clearLlmConfig() {
  try {
    // Previous builds wrote credentials to sessionStorage. Remove them on upgrade.
    globalThis.sessionStorage?.removeItem(LEGACY_CONFIG_KEY);
  } catch {
    // Browser storage is optional.
  }
}

export function loadLlmConfig() {
  clearLlmConfig();
  return { baseUrl: BASE_URL, model: DEFAULT_MODEL, apiKey: '' };
}

function validatedEndpoint(baseUrl) {
  if (typeof baseUrl !== 'string' || ![BASE_URL, BASE_URL + '/'].includes(baseUrl.trim())) {
    throw new Error('Live suggestions require the approved demo endpoint, api.openai.com/v1.');
  }
  return BASE_URL + '/chat/completions';
}

async function boundedJson(response) {
  if (!response.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new Error('The response is not JSON.');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The response is empty.');
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('The model response exceeded the size limit.');
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(text + decoder.decode());
}

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, maxLength);
}

function validatedSuggestion(content, allowedIds) {
  if (typeof content !== 'string') throw new Error('Missing model content.');
  const json = JSON.parse(content);
  if (!json || !['station-gate', 'gemba', 'generic'].includes(json.runner)
      || !Array.isArray(json.blockIds) || json.blockIds.length < 3 || json.blockIds.length > 8
      || new Set(json.blockIds).size !== json.blockIds.length
      || !json.blockIds.every((id) => typeof id === 'string' && allowedIds.has(id))
      || !Array.isArray(json.reasons)) {
    throw new Error('Unexpected suggestion shape.');
  }
  return {
    appName: cleanText(json.appName, 80),
    runner: json.runner,
    blockIds: json.blockIds,
    reasons: json.reasons.slice(0, 8)
      .filter((row) => row && allowedIds.has(row.id))
      .map(({ id, why }) => ({ id, why: cleanText(why, 240) })),
  };
}

export async function pickBlocks(
  { baseUrl, model = DEFAULT_MODEL, apiKey, prompt, catalog, optIn, signal },
  { fetcher = globalThis.fetch, timeoutMs = 8_000 } = {},
) {
  if (optIn !== true) throw new Error('Enable Live AI before sending a synthetic prompt.');
  const endpoint = validatedEndpoint(baseUrl);
  if (typeof apiKey !== 'string' || !/^[\x21-\x7e]{1,512}$/.test(apiKey)) {
    throw new Error('Enter a valid API key for the live request.');
  }
  if (typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model)) {
    throw new Error('Enter a valid model ID.');
  }
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_LENGTH || prompt.includes(apiKey)) {
    throw new Error('Enter a synthetic prompt of up to 2,000 characters with no credentials.');
  }

  const approved = catalog.filter((block) => block.status === 'approved');
  const allowedIds = new Set(approved.map(({ id }) => id));
  const system = [
    'Suggest a composition using only the approved catalog IDs below.',
    'Reply with JSON only, with appName, runner, blockIds, and reasons (an array of {id, why}).',
    'Use runner station-gate, gemba, or generic. Pick 3 to 8 distinct IDs.',
    'Suggestions cannot authorize app use, promotion, a release, or a quality or safety override.',
    'Catalog:',
    ...approved.map(({ id, name, category }) => JSON.stringify({ id, name, category })),
  ].join('\n');

  const timeout = AbortSignal.timeout(timeoutMs);
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response;
  try {
    response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: prompt },
        ],
      }),
      signal: requestSignal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new Error(timeout.aborted ? 'The live model timed out.' : 'The live model could not be reached.');
  }
  if (!response.ok) throw new Error('The live model declined the request.');

  try {
    const data = await boundedJson(response);
    const suggestion = validatedSuggestion(data?.choices?.[0]?.message?.content, allowedIds);
    if (JSON.stringify(suggestion).includes(apiKey)) throw new Error('Unexpected credential in the suggestion.');
    const plan = planFromModelJson(suggestion, approved, prompt);
    if (plan.blockIds.length !== suggestion.blockIds.length || plan.runner !== suggestion.runner) {
      throw new Error('The suggestion does not match its runner.');
    }
    return plan;
  } catch {
    throw new Error(timeout.aborted ? 'The live model timed out.' : 'The live model returned an invalid suggestion.');
  }
}
