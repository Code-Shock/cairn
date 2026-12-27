// The single LLM adapter. CLAUDE.md day-one rule #6: every model call in the
// system flows through complete(). No feature module talks to OpenAI / Anthropic
// / OpenRouter SDKs directly.
//
// Wraps OpenRouter's OpenAI-compatible /chat/completions endpoint. We use fetch
// rather than the OpenAI SDK so we can:
//   - pass OpenRouter's `models: [...]` native fallback extension cleanly
//   - swap the Authorization header per-call for BYOK without rebuilding a client
//   - leave `cache_control` markers on message content blocks intact for
//     Anthropic prompt caching (≈90% cost reduction on the cacheable prefix)

import { MODELS, PROMPT_VERSIONS, isValidTask } from './llm-config.js'

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'
const DEFAULT_HEADERS = {
  'HTTP-Referer': 'https://cairntools.com',
  'X-Title': 'Cairn',
}

/**
 * @typedef {object} Message
 * @property {'system' | 'user' | 'assistant' | 'tool'} role
 * @property {string | Array<ContentBlock>} content
 *
 * @typedef {object} ContentBlock
 * @property {'text' | 'image_url'} type
 * @property {string} [text]
 * @property {object} [image_url]
 * @property {{type: 'ephemeral'}} [cache_control]  Anthropic prompt-cache marker
 *
 * @typedef {object} CompleteOpts
 * @property {string} [apiKey]         BYOK: caller-provided OpenRouter key
 * @property {string} [model]          Override primary model for this call
 * @property {string[]} [models]       Override the full fallback chain
 * @property {string} [promptVersion]  Override the recorded prompt version
 * @property {number} [temperature]
 * @property {number} [maxTokens]
 * @property {object} [responseFormat] e.g. { type: 'json_object' }
 * @property {AbortSignal} [signal]
 * @property {(url: string, init: RequestInit) => Promise<Response>} [fetchImpl]
 *
 * @typedef {object} CompleteResult
 * @property {string} content
 * @property {string} model           Actual model that produced the response
 * @property {boolean} byok           True iff caller supplied an apiKey
 * @property {string} task            Task key passed in
 * @property {string} promptVersion
 * @property {object} [usage]         Provider-reported token usage
 * @property {object} raw             Untouched provider response (for debugging)
 */

/**
 * Run a chat completion through OpenRouter.
 *
 * @param {string} task                  Key into MODELS (e.g. 'graphExtraction')
 * @param {Message[]} messages
 * @param {CompleteOpts} [opts]
 * @returns {Promise<CompleteResult>}
 */
export async function complete(task, messages, opts = {}) {
  if (!isValidTask(task)) {
    throw new Error(`complete: unknown task "${task}"`)
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('complete: messages must be a non-empty array')
  }

  const byok = typeof opts.apiKey === 'string' && opts.apiKey.length > 0
  const apiKey = byok ? opts.apiKey : process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new Error(
      'complete: no API key. Set OPENROUTER_API_KEY in env or pass opts.apiKey for BYOK.',
    )
  }

  const config = MODELS[task]
  const model = opts.model ?? config.primary
  const models = opts.models ?? [model, config.fallback]
  const promptVersion = opts.promptVersion ?? PROMPT_VERSIONS[task]

  /** @type {{ model: string, models: string[], messages: Message[], temperature?: number, max_tokens?: number, response_format?: object }} */
  const body = {
    model,
    models,
    messages,
  }
  if (opts.temperature !== undefined) body.temperature = opts.temperature
  if (opts.maxTokens !== undefined) body.max_tokens = opts.maxTokens
  if (opts.responseFormat !== undefined) body.response_format = opts.responseFormat

  const fetchImpl = opts.fetchImpl ?? globalThis.fetch
  const res = await fetchImpl(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      ...DEFAULT_HEADERS,
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: opts.signal,
  })

  if (!res.ok) {
    const text = await safeText(res)
    throw new LlmError(`OpenRouter ${res.status}: ${text.slice(0, 500)}`, res.status, text)
  }

  const json = await res.json()
  const content = json?.choices?.[0]?.message?.content ?? ''
  const actualModel = typeof json?.model === 'string' ? json.model : model

  return {
    content,
    model: actualModel,
    byok,
    task,
    promptVersion,
    usage: json?.usage,
    raw: json,
  }
}

/**
 * Mark the last content block of a system message as cacheable. OpenRouter
 * forwards `cache_control: { type: 'ephemeral' }` to Anthropic for prompt
 * caching. Use this on long system prompts (YAML schema, instructions) that
 * are constant across many calls.
 *
 * @param {string} text
 * @returns {Message}
 */
export function cacheableSystem(text) {
  return {
    role: 'system',
    content: [
      {
        type: 'text',
        text,
        cache_control: { type: 'ephemeral' },
      },
    ],
  }
}

export class LlmError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   * @param {string} body
   */
  constructor(message, status, body) {
    super(message)
    this.name = 'LlmError'
    this.status = status
    this.body = body
  }
}

/**
 * @param {Response} res
 * @returns {Promise<string>}
 */
async function safeText(res) {
  try {
    return await res.text()
  } catch {
    return ''
  }
}
