// Per-task LLM model config. Day-one rule #9 in CLAUDE.md: A/B testing = flip a value.
// Every LLM call site in the system chooses a `task` key here; defaults below
// flow into OpenRouter's `model` + `models[]` fallback pair.

export const MODELS = {
  graphExtraction: {
    primary: 'anthropic/claude-sonnet-4.5',
    fallback: 'openai/gpt-4o',
  },
  driftSummary: {
    primary: 'anthropic/claude-haiku-4.5',
    fallback: 'openai/gpt-4o-mini',
  },
  nlSearch: {
    primary: 'openai/gpt-4o-mini',
    fallback: 'anthropic/claude-haiku-4.5',
  },
  fingerprintVision: {
    primary: 'openai/gpt-4o',
    fallback: 'anthropic/claude-opus-4',
  },
}

// Stamped onto every response so audit records can show which prompt produced
// which output. Bump on any material change to the system prompt for that task.
export const PROMPT_VERSIONS = {
  graphExtraction: '1.0.0',
  driftSummary: '1.0.0',
  nlSearch: '1.0.0',
  fingerprintVision: '1.0.0',
}

/**
 * @param {unknown} task
 * @returns {task is keyof typeof MODELS}
 */
export function isValidTask(task) {
  return typeof task === 'string' && Object.hasOwn(MODELS, task)
}
