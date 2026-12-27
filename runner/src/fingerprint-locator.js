// Multi-signal fingerprint locator. Given a DOM and a fingerprint object,
// find the strongest-matching element. Survives selector renames so long as
// at least one stable signal still matches.
//
// Confidence weights (clamped to 1.0):
//   testId          → 0.60   (strongest — explicit dev contract)
//   role            → 0.30
//   accessibleName  → 0.50   (most user-meaningful)
//   text            → 0.20
//   selectorChain   → 0.15   (any hit in chain)
// Bonus:
//   parentRegion match → +0.05
//
// Heuristics:
//   - testId mismatch disqualifies (wrong element).
//   - role mismatch disqualifies UNLESS testId is provided (testId pins the
//     element irrespective of role).
//
// Returned shape: { element, confidence, matched: { ...which signals hit } }

/**
 * Multi-signal fingerprint used to locate an element. Every signal is
 * optional; the locator scores whichever ones are present.
 *
 * @typedef {Object} Fingerprint
 * @property {string} [testId]
 * @property {string} [role]
 * @property {string} [name]
 * @property {string} [text]
 * @property {string[]} [selectorChain]
 * @property {string} [parentRegion]
 */

/** @type {Record<string, string>} */
const IMPLICIT_ROLES = {
  BUTTON: 'button',
  A: 'link',
  INPUT: 'textbox', // refined below by type=
  TEXTAREA: 'textbox',
  H1: 'heading',
  H2: 'heading',
  H3: 'heading',
  H4: 'heading',
  H5: 'heading',
  H6: 'heading',
  HEADER: 'banner',
  FOOTER: 'contentinfo',
  MAIN: 'main',
  NAV: 'navigation',
  ASIDE: 'complementary',
  ARTICLE: 'article',
  SECTION: 'region',
  UL: 'list',
  OL: 'list',
  LI: 'listitem',
  TABLE: 'table',
  IMG: 'img',
  FORM: 'form',
  P: 'paragraph',
  SPAN: 'generic',
  DIV: 'generic',
}

/**
 * @param {Element} el
 * @returns {string | null}
 */
function effectiveRole(el) {
  const explicit = el.getAttribute('role')
  if (explicit) return explicit
  if (el.tagName === 'INPUT') {
    const type = el.getAttribute('type')
    if (type === 'checkbox' || type === 'radio') return type
    if (type === 'search') return 'searchbox'
    if (type === 'submit' || type === 'button' || type === 'reset') return 'button'
    return 'textbox'
  }
  return IMPLICIT_ROLES[el.tagName] ?? null
}

/**
 * @param {Element} el
 * @returns {string | null}
 */
function accessibleName(el) {
  const aria = el.getAttribute('aria-label')
  if (aria) return aria.trim()
  const labelledBy = el.getAttribute('aria-labelledby')
  if (labelledBy) {
    const ref = el.ownerDocument.getElementById(labelledBy)
    if (ref) return (ref.textContent ?? '').trim()
  }
  if (
    el.tagName === 'BUTTON' ||
    el.tagName === 'A' ||
    el.tagName === 'H1' ||
    el.tagName === 'H2' ||
    el.tagName === 'H3' ||
    el.tagName === 'H4' ||
    el.tagName === 'H5' ||
    el.tagName === 'H6'
  ) {
    return (el.textContent ?? '').trim()
  }
  return null
}

/**
 * @param {Element} el
 * @param {string} region
 * @returns {boolean}
 */
function isInRegion(el, region) {
  // Walk up the DOM looking for an ancestor whose tag or role matches the region.
  let cur = el.parentElement
  while (cur) {
    if (cur.tagName?.toLowerCase() === region) return true
    if (cur.getAttribute('role') === region) return true
    cur = cur.parentElement
  }
  return false
}

/**
 * @param {Element} el
 * @param {Fingerprint} fp
 * @returns {{ element: Element, confidence: number, matched: Record<string, unknown> } | null}
 */
function scoreAgainstFingerprint(el, fp) {
  /** @type {Record<string, unknown>} */
  const matched = {}
  let score = 0

  if (fp.testId !== undefined) {
    if (el.getAttribute('data-testid') === fp.testId) {
      score += 0.6
      matched.testId = true
    } else {
      return null // a wrong testId match disqualifies
    }
  }

  const role = effectiveRole(el)
  if (fp.role !== undefined) {
    if (role === fp.role) {
      score += 0.3
      matched.role = true
    } else if (!fp.testId) {
      // If no testId disambiguates, a mismatched role is a disqualifier.
      return null
    }
  }

  if (fp.name !== undefined) {
    const name = accessibleName(el)
    if (name && name === fp.name) {
      score += 0.5
      matched.accessibleName = true
    }
  }

  if (fp.text !== undefined) {
    const text = (el.textContent ?? '').trim()
    if (text === fp.text || text.includes(fp.text)) {
      score += 0.2
      matched.text = true
    }
  }

  if (Array.isArray(fp.selectorChain) && fp.selectorChain.length > 0) {
    for (const sel of fp.selectorChain) {
      try {
        const candidates = el.ownerDocument.querySelectorAll(sel)
        for (const c of candidates) {
          if (c === el) {
            score += 0.15
            matched.selectorChain = sel
            break
          }
        }
      } catch {
        // invalid selector — skip
      }
      if (matched.selectorChain) break
    }
  }

  if (fp.parentRegion && isInRegion(el, fp.parentRegion)) {
    score += 0.05
    matched.parentRegion = true
  }

  if (score <= 0) return null
  const confidence = Math.min(1, Math.round(score * 100) / 100)
  return { element: el, confidence, matched }
}

// A confident match is one whose total score reaches this threshold. Below
// this we treat the multi-signal locator as having failed and delegate to
// the selectorRecovery extension if configured.
const CONFIDENT_MATCH_THRESHOLD = 0.45

/**
 * @param {Document} document
 * @param {Fingerprint} fingerprint
 * @param {object} [opts]
 * @param {import('./extensions/selector-recovery.js').SelectorRecoveryProvider} [opts.selectorRecovery]
 *        When provided AND the multi-signal locator returns no confident
 *        hit, recovery.recover() is awaited and its result returned. The
 *        extension is opt-in via .graphs/.config.yaml; resolution from
 *        config lives in extensions/selector-recovery.js.
 * @returns {Promise<{ element: Element, confidence: number, matched: object } | null>}
 */
export async function locate(document, fingerprint, opts = {}) {
  /** @type {Document | Element} */
  let scope = document
  if (fingerprint.parentRegion) {
    const regionEl =
      document.querySelector(fingerprint.parentRegion) ||
      document.querySelector(`[role=${fingerprint.parentRegion}]`)
    if (regionEl) scope = regionEl
  }

  // Walk all candidate elements; score each; return the best.
  const candidates = scope.querySelectorAll('*')
  let best = null
  for (const el of candidates) {
    const scored = scoreAgainstFingerprint(el, fingerprint)
    if (scored && (!best || scored.confidence > best.confidence)) {
      best = scored
    }
  }

  if (best && best.confidence >= CONFIDENT_MATCH_THRESHOLD) return best

  // No confident match — delegate to the selectorRecovery extension if
  // wired. V1 ships zero implementations; configuring a provider throws
  // an explicit error (see extensions/selector-recovery.js).
  if (opts.selectorRecovery && typeof opts.selectorRecovery.recover === 'function') {
    return await opts.selectorRecovery.recover({
      document,
      fingerprint,
      candidates: Array.from(candidates),
    })
  }

  return best
}

export { CONFIDENT_MATCH_THRESHOLD }
