// ConfidenceScorer — pure function. Given a drift's matched-signals list,
// return a confidence score 0.0–1.0 representing how sure we are that the
// YAML-side assert and the code-side element refer to the same logical thing.
//
// High confidence (≥0.9) → auto-suggest patch (one-click apply).
// Medium (0.6–0.9)       → flag for review.
// Low (<0.6)             → flag for investigation; never auto-suggest.
//
// Signal weights (clamped to 1.0):
//   testId          → 0.95   (essentially a guaranteed identity match)
//   role            → 0.30
//   accessibleName  → 0.50
//   visibleText     → 0.30
//   selectorChain   → 0.20
//   parentRegion    → 0.15   (bonus signal — adds confidence on top of others)
//
// Unknown signal names are treated as no-ops (forward compat for future
// signal types like parentRoute, ariaDescribedBy, etc.).

/** @type {Record<string, number>} */
const WEIGHTS = {
  testId: 0.95,
  role: 0.3,
  accessibleName: 0.5,
  visibleText: 0.3,
  selectorChain: 0.2,
  parentRegion: 0.15,
}

/**
 * @param {object} drift
 * @param {string[]} drift.signalsMatched
 * @returns {number} 0.0–1.0, rounded to 2 decimals
 */
export function scoreDrift({ signalsMatched }) {
  let score = 0
  for (const signal of signalsMatched ?? []) {
    score += WEIGHTS[signal] ?? 0
  }
  const clamped = Math.min(1, score)
  return Math.round(clamped * 100) / 100
}
