// Pretty terminal output for `cairn run --reporter=console`.

/**
 * @param {string} line
 */
function defaultWriter(line) {
  process.stdout.write(`${line}\n`)
}

/** @type {Record<string, string>} */
const STATUS_GLYPH = {
  passed: '✓',
  failed: '✗',
  skipped: '·',
}

/**
 * @param {import('../reporter.js').ReporterEventTyped} event
 * @returns {string}
 */
function formatLine(event) {
  const { kind, payload } = event
  switch (kind) {
    case 'runStarted':
      return `▶ Run started: ${payload.flowName} (runId=${payload.runId}${
        payload.env ? `, env=${payload.env}` : ''
      })`
    case 'nodeEntered':
      return `  → ${payload.nodeId}`
    case 'assertResult': {
      const tag = payload.passed ? 'PASS' : 'FAIL'
      const detail = JSON.stringify(payload.assert)
      const reason = payload.passed ? '' : ` — ${payload.reason ?? 'no detail'}`
      return `    [${tag}] ${detail}${reason}`
    }
    case 'transitionFired':
      return `    ${payload.fromNodeId} → ${payload.toNodeId} on ${payload.on}${
        payload.guard ? ` [guard=${payload.guard}]` : ''
      }`
    case 'nodeCompleted':
      return `  ${STATUS_GLYPH[payload.status] ?? '?'} ${payload.nodeId} (${payload.status})`
    case 'runCompleted':
      return `✓ Run ${payload.status}: ${payload.runId}${
        payload.durationMs !== undefined ? ` (${payload.durationMs}ms)` : ''
      }`
    case 'screenshot':
      return `    📸 ${payload.nodeId}: ${payload.url}`
    case 'log':
      return `    [${payload.level.toUpperCase()}] ${payload.message}`
    case 'error':
      return `✗ Error${payload.nodeId ? ` at ${payload.nodeId}` : ''}: ${payload.message}`
    default:
      return `[?] ${JSON.stringify(event)}`
  }
}

export class ConsoleReporter {
  constructor({ writer = defaultWriter } = {}) {
    this.writer = writer
  }

  /**
   * @param {import('../reporter.js').ReporterEventTyped} event
   */
  async report(event) {
    this.writer(formatLine(event))
  }
}
