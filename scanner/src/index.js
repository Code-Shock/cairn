// @cairntools/scanner — AST-first drift detection for React + Next.js V1.
// Four V1 check types: drift (renamed/removed/route), testability (folded),
// reachability, reference_integrity.

export { extractElementsFromSource, walkRepo } from './ast-walker.js'
export { detectDrift } from './drift-detector.js'
export { scoreDrift } from './confidence-scorer.js'
export { suggestPatch, applyPatch } from './patch-suggester.js'
export {
  resolveSourceLessScanProvider,
  ExtensionNotImplementedError,
} from './extensions/source-less.js'

/**
 * High-level entry point: walk a repo, diff against the given parsed flows,
 * and return a structured DriftReport. Used by both the CLI (`cairn scan`)
 * and the worker's `scan-app` handler.
 *
 * @param {string} repoPath
 * @param {import('./drift-detector.js').Flow[]} flows
 * @returns {Promise<{ drifts: import('./drift-detector.js').Drift[], byFlow: Record<string, import('./drift-detector.js').Drift[]>, sourceMap: { elements: import('./ast-walker.js').Element[], routes: import('./ast-walker.js').Route[] } }>}
 */
export async function scanRepo(repoPath, flows) {
  const { walkRepo } = await import('./ast-walker.js')
  const { detectDrift } = await import('./drift-detector.js')
  const sourceMap = await walkRepo(repoPath)
  const report = detectDrift(sourceMap, flows)
  return { ...report, sourceMap }
}
