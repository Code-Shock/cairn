// transformer-playwright — pure function that emits committable Playwright
// spec code from a parsed Flow.
//
// V1 emission strategy:
//   - One test() per distinct path through the flow (path = sequence of
//     transitions identified by their guard label, or a single un-guarded
//     path if no guards exist on the entry node).
//   - page.goto() at each node using env URL + route.
//   - getByRole / getByTestId / getByText for asserts.
//   - process.env.<NAME> for secret references, with fail-fast guards.
//   - Fixtures are not yet emitted (V1.5).

import { AssertSchema, FlowSchema } from '@cairntools/schema'

/** @typedef {import('zod').TypeOf<typeof FlowSchema>} Flow */
/** @typedef {import('zod').TypeOf<typeof AssertSchema>} Assert */

const DEFAULT_ENV = 'dev'

/** @param {string} sourceYamlPath @param {string} flowName */
function header(sourceYamlPath, flowName) {
  return [
    `// Generated from ${sourceYamlPath} — do not edit by hand.`,
    `// Regenerate with: cairn compile ${flowName} --target=playwright`,
  ].join('\n')
}

/** @param {Flow} flow */
function pathsThroughFlow(flow) {
  // Walk the graph from `entry`. If any node has multiple transitions with
  // distinct guard labels, emit one path per guard (single-path-per-guard
  // V1 strategy). For unguarded flows, single linear path.
  const entryNode = flow.spec.nodes[flow.spec.entry]
  const guards = new Set((entryNode.transitions ?? []).map((t) => t.guard).filter(Boolean))
  if (guards.size === 0) {
    return [{ name: flow.metadata.name, guard: null, path: walkLinear(flow, null) }]
  }
  return [...guards].map((g) => ({
    name: `${flow.metadata.name} with ${g}`,
    guard: g,
    path: walkLinear(flow, g),
  }))
}

/** @param {Flow} flow @param {string | null | undefined} guard */
function walkLinear(flow, guard) {
  // Walk the graph picking transition[0] (or the guard-matching one if guard
  // provided). Same logic as runner's FlowExecutor V1.
  const visited = []
  let current = flow.spec.entry
  let safety = 0
  while (current && safety++ < 50) {
    visited.push(current)
    const node = flow.spec.nodes[current]
    const transitions = node?.transitions ?? []
    if (transitions.length === 0) break
    const next = guard
      ? (transitions.find((t) => t.guard === guard) ?? transitions[0])
      : transitions[0]
    current = next.to
  }
  return visited
}

/** @param {string} s */
function nameLiteral(s) {
  return JSON.stringify(s).slice(1, -1)
}

/** @param {Assert} assert @param {string} [indent] */
function emitAssert(assert, indent = '    ') {
  const lines = []
  if (assert.testId) {
    lines.push(
      `${indent}await expect(page.getByTestId(${JSON.stringify(assert.testId)})).toBeVisible()`,
    )
    return lines.join('\n')
  }
  if (assert.role && assert.name) {
    lines.push(
      `${indent}await expect(page.getByRole(${JSON.stringify(
        assert.role,
      )}, { name: ${JSON.stringify(assert.name)} })).toBeVisible()`,
    )
    return lines.join('\n')
  }
  if (assert.role) {
    lines.push(
      `${indent}await expect(page.getByRole(${JSON.stringify(assert.role)}).first()).toBeVisible()`,
    )
    return lines.join('\n')
  }
  if (assert.text) {
    lines.push(
      `${indent}await expect(page.getByText(${JSON.stringify(assert.text)})).toBeVisible()`,
    )
    return lines.join('\n')
  }
  if (assert.selector) {
    lines.push(
      `${indent}await expect(page.locator(${JSON.stringify(assert.selector)})).toBeVisible()`,
    )
    return lines.join('\n')
  }
  return `${indent}// (skipped assert — no resolvable signal)`
}

/** @param {Record<string, unknown>} inputs @param {string} [indent] */
function emitInputs(inputs, indent = '    ') {
  const lines = []
  for (const [name, value] of Object.entries(inputs ?? {})) {
    if (value && typeof value === 'object' && 'secret' in value) {
      // Secrets land via process.env.NAME with a fail-fast guard.
      // We push the guard once at the top of the test (collected separately).
      const ref = `process.env.${value.secret}`
      lines.push(
        `${indent}// Fill input '${name}' from secret ${value.secret}`,
        `${indent}// (the input element selection is delegated to whatever runner mapping you wire)`,
        `${indent}// e.g. await page.getByLabel(${JSON.stringify(name)}).fill(${ref})`,
      )
    } else if (value && typeof value === 'object' && 'fixture' in value) {
      lines.push(
        `${indent}// Fill input '${name}' from fixture ${value.fixture} (V1.5: fixture resolution)`,
      )
    } else {
      lines.push(`${indent}// Fill input '${name}' = ${JSON.stringify(value)}`)
    }
  }
  return lines.join('\n')
}

/** @param {Flow} flow */
function gatherSecretNames(flow) {
  const secrets = new Set()
  for (const node of Object.values(flow.spec.nodes)) {
    for (const v of Object.values(node.inputs ?? {})) {
      if (v && typeof v === 'object' && 'secret' in v) secrets.add(v.secret)
    }
  }
  return [...secrets]
}

/** @param {string[]} secrets @param {string} [indent] */
function emitSecretGuards(secrets, indent = '  ') {
  if (secrets.length === 0) return ''
  return secrets
    .map((s) => `${indent}if (!process.env.${s}) throw new Error('${s} not set in environment')`)
    .join('\n')
}

/** @param {Flow} flow @param {string[]} path @param {string} baseUrl */
function emitTestBody(flow, path, baseUrl) {
  const lines = []
  for (const nodeId of path) {
    const node = flow.spec.nodes[nodeId]
    const url =
      baseUrl.replace(/\/+$/, '') + (node.route.startsWith('/') ? node.route : `/${node.route}`)
    lines.push(`    // node: ${nodeId}`)
    lines.push(`    await page.goto(${JSON.stringify(url)})`)
    if (node.inputs) {
      lines.push(emitInputs(node.inputs))
    }
    for (const a of node.asserts ?? []) {
      lines.push(emitAssert(a))
    }
  }
  return lines.join('\n')
}

/**
 * @param {object} flow
 * @param {object} opts
 * @param {string} opts.sourceYamlPath  e.g. ".graphs/login.yaml"
 * @param {string} [opts.env='dev']
 * @returns {string} Playwright spec source
 */
export function transform(flow, opts) {
  const validated = FlowSchema.parse(flow)
  const env = opts.env ?? DEFAULT_ENV
  const baseUrl = validated.spec.envs[env]?.url
  if (!baseUrl) {
    throw new Error(`env '${env}' not declared in flow.spec.envs`)
  }

  const secrets = gatherSecretNames(validated)
  const paths = pathsThroughFlow(validated)

  const body = paths
    .map(({ name, path }) => {
      return `test(${JSON.stringify(nameLiteral(name))}, async ({ page }) => {
${emitTestBody(validated, path, baseUrl)}
})`
    })
    .join('\n\n')

  return `${header(opts.sourceYamlPath, validated.metadata.name)}

import { test, expect } from '@playwright/test'

test.describe(${JSON.stringify(nameLiteral(validated.metadata.name))}, () => {
${emitSecretGuards(secrets, '  ')}

  ${body
    .split('\n')
    .map((l) => (l ? `  ${l}` : l))
    .join('\n')
    .trim()}
})
`
}
