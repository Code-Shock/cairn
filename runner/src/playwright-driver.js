// PlaywrightDriver — V1 BrowserDriver implementation against the local
// Playwright API. Thin adapter; substantive logic lives in FlowExecutor and
// FingerprintLocator. Unit-tested via FakeDriver; this class is exercised by
// the worker integration tests (issue #14) and the smoke run.

import { chromium } from 'playwright'

const SELECTOR_TIMEOUT_DEFAULT_MS = 10_000

export class PlaywrightDriver {
  /**
   * @param {object} [opts]
   * @param {boolean} [opts.headless=true]
   * @param {number}  [opts.timeoutMs=10000]
   * @param {string}  [opts.userAgent]
   */
  constructor({ headless = true, timeoutMs = SELECTOR_TIMEOUT_DEFAULT_MS, userAgent } = {}) {
    this.headless = headless
    this.timeoutMs = timeoutMs
    this.userAgent = userAgent
    /** @type {import('playwright').Browser | null} */
    this.browser = null
    /** @type {import('playwright').BrowserContext | null} */
    this.context = null
    /** @type {import('playwright').Page | null} */
    this.page = null
  }

  async #ensurePage() {
    if (!this.browser) {
      this.browser = await chromium.launch({ headless: this.headless })
    }
    if (!this.context) {
      this.context = await this.browser.newContext({
        ...(this.userAgent ? { userAgent: this.userAgent } : {}),
      })
    }
    if (!this.page) {
      this.page = await this.context.newPage()
      this.page.setDefaultTimeout(this.timeoutMs)
    }
    return this.page
  }

  /**
   * @param {string} url
   */
  async goto(url) {
    const page = await this.#ensurePage()
    await page.goto(url, { waitUntil: 'domcontentloaded' })
  }

  /**
   * @param {import('./fingerprint-locator.js').Fingerprint} fingerprint
   * @returns {Promise<import('playwright').Locator | null>}
   */
  async find(fingerprint) {
    const page = await this.#ensurePage()
    // Try testId first if provided (strongest signal).
    if (fingerprint.testId) {
      const loc = page.getByTestId(fingerprint.testId)
      if ((await loc.count()) > 0) return loc.first()
    }
    // Then role + name.
    if (fingerprint.role) {
      /** @type {{ name?: string }} */
      const opts = {}
      if (fingerprint.name) opts.name = fingerprint.name
      // Playwright's getByRole role param is a narrow AriaRole union; our
      // fingerprint carries a plain string from the schema boundary.
      const loc = page.getByRole(/** @type {any} */ (fingerprint.role), opts)
      if ((await loc.count()) > 0) return loc.first()
    }
    // Then text.
    if (fingerprint.text) {
      const loc = page.getByText(fingerprint.text, { exact: false })
      if ((await loc.count()) > 0) return loc.first()
    }
    // Then selectorChain — first hit wins.
    if (Array.isArray(fingerprint.selectorChain)) {
      for (const sel of fingerprint.selectorChain) {
        const loc = page.locator(sel)
        if ((await loc.count()) > 0) return loc.first()
      }
    }
    return null
  }

  /**
   * @param {import('playwright').Locator | null} _element
   * @param {{ kind: string, value?: string, target?: string }} action
   */
  async act(_element, action) {
    const page = await this.#ensurePage()
    switch (action.kind) {
      case 'click':
      case 'click_login':
      case 'submit':
      case 'navigate':
        // V1: action.kind from the transition.on field. Worker hosts the
        // mapping from arbitrary on-strings to concrete browser actions.
        // For now, click_login / click / submit all map to clicking the
        // last-focused interactive element identified by previous find().
        if (_element && typeof _element.click === 'function') {
          await _element.click()
        }
        break
      case 'type':
        if (_element && typeof _element.fill === 'function') {
          await _element.fill(action.value ?? '')
        }
        break
      case 'wait_for':
        if (action.value) await page.waitForSelector(action.value)
        break
      default:
        // Unknown action kinds are no-ops for V1; the worker will refine the
        // action vocabulary as flows demand it.
        break
    }
  }

  /**
   * @param {import('playwright').Locator | null} element
   * @param {{ visible?: boolean }} criterion
   * @returns {Promise<{ passed: boolean, reason?: string }>}
   */
  async assert(element, criterion) {
    if (!element) return { passed: false, reason: 'no element to assert against' }
    if (criterion.visible !== false) {
      const visible = await element.isVisible().catch(() => false)
      return { passed: !!visible, reason: visible ? undefined : 'element not visible' }
    }
    return { passed: true }
  }

  /**
   * @param {string} [_nodeId]
   */
  async screenshot(_nodeId) {
    const page = await this.#ensurePage()
    const buf = await page.screenshot({ type: 'png' })
    return `data:image/png;base64,${buf.toString('base64')}`
  }

  async close() {
    if (this.page) await this.page.close().catch(() => {})
    if (this.context) await this.context.close().catch(() => {})
    if (this.browser) await this.browser.close().catch(() => {})
    this.page = null
    this.context = null
    this.browser = null
  }
}
