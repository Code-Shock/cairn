// Forward-compat extension seam: AI-agent assisted selector recovery.
// Invoked by FingerprintLocator when the multi-signal fingerprint match
// returns no confident hit. V1 ships zero implementations; configuring a
// known provider throws ExtensionNotImplementedError so the user knows
// they're depending on a V1.5+ feature. Unknown provider names parse
// cleanly in schema (forward compat) but raise a generic error at runtime.
//
// Day-one rule #6: if a future implementation needs an LLM call, it must
// route through the @cairntools/voice-to-graph `complete()` adapter — no
// direct OpenAI / Anthropic SDK use in this module or its providers.

/**
 * @typedef {Object} SelectorRecoveryProvider
 * @property {(ctx: { document: Document, fingerprint: object, candidates?: Element[] }) => Promise<{ element: Element, confidence: number, matched: object } | null>} recover
 */

export class ExtensionNotImplementedError extends Error {
  /**
   * @param {string} seam
   * @param {string} provider
   */
  constructor(seam, provider) {
    super(
      `${seam} configured with provider '${provider}' — implementation lands V1.5. Disable in .graphs/.config.yaml or remove the configuration.`,
    )
    this.name = 'ExtensionNotImplementedError'
    this.seam = seam
    this.provider = provider
  }
}

export class UnknownExtensionProviderError extends Error {
  /**
   * @param {string} seam
   * @param {string} provider
   */
  constructor(seam, provider) {
    super(
      `${seam} configured with unknown provider '${provider}'. Known providers: stagehand, browser-use, claude-screen-capture, computer-use. Edit .graphs/.config.yaml to fix.`,
    )
    this.name = 'UnknownExtensionProviderError'
    this.seam = seam
    this.provider = provider
  }
}

const KNOWN_PROVIDERS = new Set([
  'stagehand',
  'browser-use',
  'claude-screen-capture',
  'computer-use',
])

/**
 * Resolve a provider from `.graphs/.config.yaml` extensions.selectorRecovery.
 * Returns null when not configured; throws when configured.
 *
 * @param {{ provider?: string } | undefined} config  config.extensions.selectorRecovery
 * @returns {SelectorRecoveryProvider | null}
 */
export function resolveSelectorRecoveryProvider(config) {
  if (!config || !config.provider || config.provider === 'none') return null
  if (KNOWN_PROVIDERS.has(config.provider)) {
    throw new ExtensionNotImplementedError('selectorRecovery', config.provider)
  }
  throw new UnknownExtensionProviderError('selectorRecovery', config.provider)
}

export { KNOWN_PROVIDERS as KNOWN_SELECTOR_RECOVERY_PROVIDERS }
