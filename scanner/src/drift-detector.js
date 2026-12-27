// DriftDetector — given a SourceMap (from AstWalker) and a list of parsed
// Flow graphs (from @cairntools/schema), emit a structured drift report.
//
// Four V1 check types (per PRD §"`cairn scan` checks"):
//   - drift              — code element renamed / moved / removed
//   - testability        — fingerprint chain can't match (folded into drift kinds)
//   - reachability       — flow graph has unreachable nodes from entry
//   - reference_integrity — subflow / fixture refs don't resolve
//
// Per-drift shape:
//   {
//     kind: 'selector_renamed' | 'element_removed' | 'route_changed' |
//           'reachability' | 'reference_integrity',
//     yamlAssert?, codeElement?,
//     yamlRoute?,
//     signalsMatched: string[],
//     confidence: number, severity: 'warn' | 'error',
//     flow: string, nodeId?: string,
//   }

import { scoreDrift } from './confidence-scorer.js'

/** @typedef {import('zod').TypeOf<typeof import('@cairntools/schema').FlowSchema>} Flow */
/** @typedef {import('zod').TypeOf<typeof import('@cairntools/schema').AssertSchema>} Assert */
/** @typedef {import('./ast-walker.js').Element} Element */
/** @typedef {import('./ast-walker.js').Route} Route */

/**
 * A single drift record. Fields beyond `kind`/`flow` vary by drift kind.
 * @typedef {Object} Drift
 * @property {string} kind
 * @property {string} flow
 * @property {string} [nodeId]
 * @property {Assert} [yamlAssert]
 * @property {Element} [codeElement]
 * @property {string} [yamlRoute]
 * @property {'warn' | 'error'} severity
 * @property {number} confidence
 * @property {string[]} signalsMatched
 * @property {string} [message]
 */

const STRONG_MATCH_SIGNALS = ['testId', 'role', 'accessibleName', 'visibleText', 'parentRegion']

/**
 * `parentRegion` is not part of the strict AssertSchema; it is tolerated here
 * as a forward-compat fingerprint signal that downstream tooling may attach.
 * @param {Assert & { parentRegion?: string }} yamlAssert
 * @param {Element} codeElement
 * @returns {string[]}
 */
function matchSignals(yamlAssert, codeElement) {
  const matched = []
  if (yamlAssert.testId && codeElement.testId === yamlAssert.testId) matched.push('testId')
  if (yamlAssert.role && codeElement.role === yamlAssert.role) matched.push('role')
  if (yamlAssert.name && codeElement.accessibleName === yamlAssert.name)
    matched.push('accessibleName')
  if (yamlAssert.text && codeElement.visibleText === yamlAssert.text) matched.push('visibleText')
  if (yamlAssert.parentRegion && codeElement.parentRegion === yamlAssert.parentRegion) {
    matched.push('parentRegion')
  }
  return matched
}

/**
 * Find the best code-side element matching a YAML assert.
 * @param {Assert} yamlAssert
 * @param {Element[]} codeElements
 * @returns {{ element: Element, signalsMatched: string[] } | null}
 */
function findBestCandidate(yamlAssert, codeElements) {
  let best = null
  let bestScore = 0
  for (const el of codeElements) {
    const matched = matchSignals(yamlAssert, el)
    if (matched.length === 0) continue
    const score = scoreDrift({ signalsMatched: matched })
    if (score > bestScore) {
      bestScore = score
      best = { element: el, signalsMatched: matched }
    }
  }
  return best
}

/**
 * @param {Flow} flow
 * @returns {string[]}
 */
function checkReachability(flow) {
  const nodes = flow.spec.nodes
  const entry = flow.spec.entry
  /** @type {Set<string>} */
  const visited = new Set()
  const queue = [entry]
  while (queue.length > 0) {
    const id = queue.shift()
    if (id === undefined || visited.has(id)) continue
    visited.add(id)
    const node = nodes[id]
    if (!node) continue
    for (const t of node.transitions ?? []) {
      if (!visited.has(t.to)) queue.push(t.to)
    }
  }
  const orphans = []
  for (const id of Object.keys(nodes)) {
    if (!visited.has(id)) orphans.push(id)
  }
  return orphans
}

/**
 * @param {Flow} flow
 * @returns {Drift[]}
 */
function checkReferenceIntegrity(flow) {
  /** @type {Drift[]} */
  const issues = []
  for (const [id, node] of Object.entries(flow.spec.nodes)) {
    if (node.subflow) {
      // V1: subflow library resolution is project-level — for now, just
      // record references so downstream can verify. Treat all as errors
      // until the registry is wired up; the CLI will fold this into a
      // friendlier message.
      issues.push({
        kind: 'reference_integrity',
        severity: 'error',
        nodeId: id,
        flow: flow.metadata.name,
        message: `node '${id}' references subflow '${node.subflow.name}' which is not yet resolvable (V1 limitation)`,
        confidence: 1.0,
        signalsMatched: [],
      })
    }
  }
  return issues
}

/**
 * @param {{ elements: Element[], routes: Route[] }} sourceMap
 * @param {Flow[]} flows  parsed Flow objects
 * @returns {{ drifts: Drift[], byFlow: Record<string, Drift[]> }}
 */
export function detectDrift(sourceMap, flows) {
  /** @type {Drift[]} */
  const allDrifts = []
  /** @type {Record<string, Drift[]>} */
  const byFlow = {}

  for (const flow of flows) {
    /** @type {Drift[]} */
    const flowDrifts = []
    const flowName = flow.metadata.name

    // 1. Route changed
    const declaredRoutes = new Set(sourceMap.routes.map((r) => r.path))
    for (const [nodeId, node] of Object.entries(flow.spec.nodes)) {
      if (!node.route) continue
      // Some routes might be sub-states of the same URL, so duplicate routes
      // across nodes are fine. We only care that at least one source-side
      // route declaration exists.
      if (!declaredRoutes.has(node.route) && sourceMap.routes.length > 0) {
        flowDrifts.push({
          kind: 'route_changed',
          flow: flowName,
          nodeId,
          yamlRoute: node.route,
          severity: 'warn',
          confidence: 0.7,
          signalsMatched: [],
        })
      }
    }

    // 2. Element drift per node
    for (const [nodeId, node] of Object.entries(flow.spec.nodes)) {
      for (const yamlAssert of node.asserts ?? []) {
        const candidate = findBestCandidate(yamlAssert, sourceMap.elements)
        if (!candidate) {
          flowDrifts.push({
            kind: 'element_removed',
            flow: flowName,
            nodeId,
            yamlAssert,
            severity: 'warn',
            confidence: 0,
            signalsMatched: [],
          })
          continue
        }
        // If the testId or selectorChain are present in YAML and they don't
        // match exactly, but other strong signals do, this is a rename.
        const hasTestIdDrift =
          yamlAssert.testId &&
          candidate.element.testId &&
          candidate.element.testId !== yamlAssert.testId &&
          candidate.signalsMatched.includes('role')
        if (hasTestIdDrift) {
          flowDrifts.push({
            kind: 'selector_renamed',
            flow: flowName,
            nodeId,
            yamlAssert,
            codeElement: candidate.element,
            signalsMatched: candidate.signalsMatched,
            confidence: scoreDrift({ signalsMatched: candidate.signalsMatched }),
            severity: 'warn',
          })
        }
        // (Other drift kinds — element_moved, text_drift — fold in later.)
      }
    }

    // 3. Reachability
    const orphans = checkReachability(flow)
    for (const id of orphans) {
      flowDrifts.push({
        kind: 'reachability',
        flow: flowName,
        nodeId: id,
        severity: 'warn',
        confidence: 1.0,
        signalsMatched: [],
        message: `node '${id}' is unreachable from entry '${flow.spec.entry}'`,
      })
    }

    // 4. Reference integrity
    flowDrifts.push(...checkReferenceIntegrity(flow))

    byFlow[flowName] = flowDrifts
    allDrifts.push(...flowDrifts)
  }

  return { drifts: allDrifts, byFlow }
}
