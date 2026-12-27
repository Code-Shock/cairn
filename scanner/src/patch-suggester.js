// PatchSuggester — given a drift (from DriftDetector), produce a patch
// description AND apply it to YAML through the eemeli/yaml CST so user
// comments and key order survive the edit.
//
// V1 supports patches for the selector_renamed drift kind only. Other kinds
// surface to the user via the report; the user resolves them manually.

import { parseDocument } from 'yaml'

/** @typedef {import('./drift-detector.js').Drift} Drift */

/**
 * @typedef {Object} Patch
 * @property {string} kind
 * @property {string} flow
 * @property {string} [nodeId]
 * @property {unknown[]} targetPath
 * @property {string | undefined} oldValue
 * @property {string | undefined} newValue
 * @property {number} confidence
 */

/**
 * Build a patch object from a drift. Returns null for drift kinds we don't
 * auto-suggest patches for.
 *
 * @param {Drift & { assertIndex?: number }} drift
 * @returns {Patch | null}
 */
export function suggestPatch(drift) {
  if (drift.kind !== 'selector_renamed') return null
  // Find the matching assert by checking each assert's testId against the
  // drift's yamlAssert.testId. For V1, assert index is 0 unless overridden
  // by the assertIndex field in the drift; future drift records can carry
  // their assert index so we can patch the nth one in a list.
  const assertIndex = drift.assertIndex ?? 0
  return {
    kind: 'selector_renamed',
    flow: drift.flow,
    nodeId: drift.nodeId,
    targetPath: ['spec', 'nodes', drift.nodeId, 'asserts', assertIndex, 'testId'],
    oldValue: drift.yamlAssert?.testId,
    newValue: drift.codeElement?.testId,
    confidence: drift.confidence,
  }
}

/**
 * Apply a patch to a YAML string. Preserves comments and key order via the
 * eemeli/yaml CST. Throws if the path doesn't resolve or oldValue doesn't
 * match current state.
 *
 * @param {string} yamlString
 * @param {Patch} patch
 * @returns {string} patched YAML
 */
export function applyPatch(yamlString, patch) {
  const doc = parseDocument(yamlString, { strict: true, version: '1.2' })
  if (doc.errors.length > 0) {
    throw new Error(`cannot apply patch — YAML has parse errors: ${doc.errors[0].message}`)
  }
  if (!Array.isArray(patch.targetPath) || patch.targetPath.length === 0) {
    throw new Error('patch.targetPath must be a non-empty array')
  }

  // eemeli/yaml's Document.hasIn / getIn / setIn navigate the CST cleanly.
  if (!doc.hasIn(patch.targetPath)) {
    throw new Error(
      `patch targetPath does not resolve in YAML: ${JSON.stringify(patch.targetPath)}`,
    )
  }

  const current = doc.getIn(patch.targetPath)
  // current is a scalar — compare its .value or itself depending on whether
  // YAML returned a scalar node or a plain string.
  const currentValue =
    typeof current === 'object' && current !== null
      ? /** @type {{ value?: unknown }} */ (current).value
      : current
  if (currentValue !== patch.oldValue) {
    throw new Error(
      `patch oldValue mismatch at ${JSON.stringify(patch.targetPath)}: expected '${patch.oldValue}', got '${currentValue}'`,
    )
  }

  doc.setIn(patch.targetPath, patch.newValue)
  return doc.toString({ lineWidth: 0 })
}
