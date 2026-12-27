// FlowExecutor: orchestrates a single run through a Flow graph.
//
// Inputs:
//   - flow:     parsed Flow object (must validate against @cairntools/schema)
//   - driver:   BrowserDriver (real or fake)
//   - reporter: Reporter (single report(event) method)
//
// Runtime opts:
//   - env:    env name (must exist in flow.spec.envs)
//   - runId:  string used by reporters and the worker for live updates
//   - path:   optional guard label — when present, the executor picks the
//             transition matching this guard at each branching node. When
//             absent, it picks transitions[0] greedily (V1 single-path mode).
//
// V1 semantics:
//   - Guards are named labels, not evaluated predicates. Selection is
//     deterministic — either by `path` or first-transition-wins.
//   - The executor stops on the first assert miss or driver error.
//   - Probabilistic asserts (schema valid V1) report passed=true with a
//     `warning` reason — full evaluation is V1.5 work.

import { createReporterEvent } from './reporter.js'

/** @typedef {import('zod').TypeOf<typeof import('@cairntools/schema').FlowSchema>} Flow */
/** @typedef {import('./browser-driver.js').BrowserDriver} BrowserDriver */
/** @typedef {import('./reporter.js').Reporter} Reporter */

const MAX_HOPS_HARD_LIMIT = 100 // guards against accidentally infinite cycles

export class FlowExecutor {
  /**
   * @param {object} opts
   * @param {BrowserDriver} opts.driver    BrowserDriver
   * @param {Reporter} opts.reporter  Reporter
   */
  constructor({ driver, reporter }) {
    if (!driver) throw new Error('FlowExecutor requires a driver')
    if (!reporter) throw new Error('FlowExecutor requires a reporter')
    this.driver = driver
    this.reporter = reporter
  }

  /**
   * @param {Flow} flow
   * @param {object} opts
   * @param {string} opts.env
   * @param {string} opts.runId
   * @param {string} [opts.path]   Guard label to follow when branching
   * @returns {Promise<{ status: 'passed' | 'failed', visitedNodes: string[] }>}
   */
  async execute(flow, opts) {
    const { env, runId, path } = opts
    const envConfig = flow.spec.envs[env]
    if (!envConfig) {
      throw new Error(`env '${env}' not declared in flow.spec.envs`)
    }
    const baseUrl = envConfig.url
    const visited = []
    const startedAt = Date.now()

    await this.reporter.report(
      createReporterEvent('runStarted', {
        runId,
        flowName: flow.metadata.name,
        env,
      }),
    )

    let currentNodeId = flow.spec.entry
    /** @type {'passed' | 'failed'} */
    let status = 'passed'

    try {
      for (let hop = 0; hop < MAX_HOPS_HARD_LIMIT; hop++) {
        const node = flow.spec.nodes[currentNodeId]
        if (!node) {
          throw new Error(`Unknown node id '${currentNodeId}'`)
        }
        visited.push(currentNodeId)
        await this.driver.goto(joinUrl(baseUrl, node.route))
        await this.reporter.report(createReporterEvent('nodeEntered', { nodeId: currentNodeId }))

        // Run asserts; stop on first failure.
        const asserts = node.asserts ?? []
        let nodeStatus = 'passed'
        for (const a of asserts) {
          const found = await this.driver.find(a)
          const passed = found != null
          await this.reporter.report(
            createReporterEvent('assertResult', {
              nodeId: currentNodeId,
              assert: a,
              passed,
              reason: passed ? undefined : 'fingerprint did not match any element',
            }),
          )
          if (!passed) {
            nodeStatus = 'failed'
            status = 'failed'
            break
          }
        }

        await this.reporter.report(
          createReporterEvent('nodeCompleted', { nodeId: currentNodeId, status: nodeStatus }),
        )

        if (nodeStatus === 'failed') break

        // Pick next transition.
        const transitions = node.transitions ?? []
        if (transitions.length === 0) break // terminal node — we're done

        let next = null
        if (path) {
          next = transitions.find((t) => t.guard === path) ?? transitions[0]
        } else {
          next = transitions[0]
        }

        await this.reporter.report(
          createReporterEvent('transitionFired', {
            fromNodeId: currentNodeId,
            toNodeId: next.to,
            on: next.on,
            guard: next.guard,
          }),
        )

        // Drive the transition. For V1, action = the transition.on string;
        // the driver maps it to a Playwright action via convention.
        await this.driver.act(null, { kind: next.on, target: currentNodeId })

        currentNodeId = next.to
      }
    } catch (err) {
      status = 'failed'
      await this.reporter.report(
        createReporterEvent('error', {
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
          nodeId: currentNodeId,
        }),
      )
    } finally {
      try {
        await this.driver.close()
      } catch {
        // ignore — primary status already captured
      }
    }

    const durationMs = Date.now() - startedAt
    await this.reporter.report(createReporterEvent('runCompleted', { runId, status, durationMs }))
    return { status, visitedNodes: visited }
  }
}

/**
 * @param {string} base
 * @param {string} path
 * @returns {string}
 */
function joinUrl(base, path) {
  const b = base.replace(/\/+$/, '')
  const p = path.startsWith('/') ? path : `/${path}`
  return `${b}${p}`
}
