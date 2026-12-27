// Forward-compat extension seam (CLAUDE.md day-one rule #13).
// The schema validates `extensions.sourceLessScan` in .graphs/.config.yaml;
// at runtime any configured provider raises ExtensionNotImplementedError
// because V1 ships zero implementations. Real providers (Computer Use,
// browser AI agents) plug in V1.5+ behind this interface without schema
// or scanner changes.

/** @typedef {import('zod').TypeOf<typeof import('@cairntools/schema').FlowSchema>} Flow */
/** @typedef {import('../ast-walker.js').Element} Element */
/** @typedef {import('../ast-walker.js').Route} Route */

/**
 * @typedef {Object} SourceLessScanProvider
 * @property {(ctx: { envUrl: string, flows: Flow[] }) => Promise<{ elements: Element[], routes: Route[] }>} scan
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
 * Resolve a provider from `.graphs/.config.yaml` extensions.sourceLessScan.
 * Returns null when not configured; throws when configured. Known providers
 * raise ExtensionNotImplementedError; unknown names raise a generic
 * UnknownExtensionProviderError so the user knows it's a config typo, not a
 * future-feature gate.
 *
 * @param {{ provider?: string } | undefined} config  config.extensions.sourceLessScan
 * @returns {SourceLessScanProvider | null}
 */
export function resolveSourceLessScanProvider(config) {
  if (!config || !config.provider || config.provider === 'none') return null
  if (KNOWN_PROVIDERS.has(config.provider)) {
    throw new ExtensionNotImplementedError('sourceLessScan', config.provider)
  }
  throw new UnknownExtensionProviderError('sourceLessScan', config.provider)
}

export { KNOWN_PROVIDERS as KNOWN_SOURCE_LESS_SCAN_PROVIDERS }
