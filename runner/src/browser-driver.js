// BrowserDriver — the V1 interface between FlowExecutor and the actual browser.
// Lives behind day-one rule "BrowserDriver interface from day one even with
// only the local Playwright driver." (CLAUDE.md)
//
// V1 ships PlaywrightDriver only; V1.5+ adds BrowserbaseDriver,
// BrowserStackDriver, SauceDriver behind the same contract.
//
// This file is JSDoc-only — there is nothing to instantiate from a base class
// in plain JS. Implementations duck-type the interface below.

/**
 * @typedef {Object} BrowserDriver
 * @property {(url: string) => Promise<void>} goto
 *   Navigate to the absolute URL.
 *
 * @property {(fingerprint: object) => Promise<object | null>} find
 *   Locate an element matching the multi-signal fingerprint. Returns an
 *   opaque element handle (driver-specific) or null when no confident match.
 *
 * @property {(element: object | null, action: object) => Promise<void>} act
 *   Perform an action against an element. Action shape:
 *     { kind: 'click' | 'type' | 'submit' | 'navigate' | 'wait_for' | 'select' | 'hover',
 *       value?: string, target?: string }
 *
 * @property {(element: object | null, criterion: object) => Promise<{ passed: boolean, reason?: string }>} assert
 *   Run a single assertion against an element.
 *
 * @property {(nodeId?: string) => Promise<string>} screenshot
 *   Capture a screenshot; returns a URL or data URI.
 *
 * @property {() => Promise<void>} close
 *   Release browser resources.
 */

export const BROWSER_DRIVER_INTERFACE = Object.freeze([
  'goto',
  'find',
  'act',
  'assert',
  'screenshot',
  'close',
])

/**
 * Duck-type check used by FlowExecutor at boundary validation time.
 *
 * @param {unknown} candidate
 * @returns {boolean}
 */
export function isBrowserDriver(candidate) {
  if (!candidate || typeof candidate !== 'object') return false
  const obj = /** @type {Record<string, unknown>} */ (candidate)
  return BROWSER_DRIVER_INTERFACE.every((method) => typeof obj[method] === 'function')
}
