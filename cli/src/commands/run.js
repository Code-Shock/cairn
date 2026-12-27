import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ConsoleReporter, FlowExecutor, JsonReporter, PlaywrightDriver } from '@cairntools/runner'
import { FlowSchema, parseFlow } from '@cairntools/schema'
import { begin } from '../history.js'
import { workspace } from '../workspace.js'

/** @typedef {import('zod').TypeOf<typeof FlowSchema>} Flow */

/**
 * Execute a flow via @cairntools/runner.
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {string} opts.flowName
 * @param {string} opts.env
 * @param {'console'|'json'} [opts.reporter='console']
 * @param {(line: string) => void} [opts.writer]         Injected writer for testability
 * @param {() => import('@cairntools/runner').PlaywrightDriver} [opts.driverFactory]  Returns a BrowserDriver instance
 * @returns {Promise<{ status: string, exitCode: number, runId: string }>}
 */
export async function run({
  cwd,
  flowName,
  env,
  reporter: reporterKind = 'console',
  writer,
  driverFactory,
  signal,
  onProgress,
}) {
  workspace(cwd).read(flowName)
  const yamlPath = join(cwd, '.graphs', `${flowName}.yaml`)
  try {
    await stat(yamlPath)
  } catch {
    throw new Error(
      `Flow file ${flowName}.yaml not found at ${yamlPath}. Run \`cairn record ${flowName}\` or hand-author the YAML first.`,
    )
  }

  const yaml = await readFile(yamlPath, 'utf-8')
  // parseFlow throws with structured errors if invalid; that's the right CLI behavior.
  const flow = /** @type {Flow} */ (parseFlow(yaml))

  if (!flow.spec.envs[env]) {
    throw new Error(
      `env '${env}' not declared in ${flowName}.yaml. Available: ${Object.keys(flow.spec.envs).join(', ')}`,
    )
  }

  const target = createReporter(reporterKind, writer)
  const driver = (driverFactory ?? defaultDriverFactory)()
  const runId = `run_${randomUUID().slice(0, 8)}`

  const update = begin(cwd, runId, flowName, env)
  const cancel = () => void driver.close().catch(() => {})
  signal?.addEventListener('abort', cancel, { once: true })
  const reporter = {
    async report(event) {
      update('running', event)
      await target.report(event)
      onProgress?.(event)
      signal?.throwIfAborted()
    },
  }
  // ConsoleReporter/JsonReporter satisfy the runtime Reporter contract; runner's
  // Reporter typedef is wider (ReporterEvent) than the reporters' typed events,
  // so bridge the cross-package variance at this boundary.
  const executor = new FlowExecutor({
    driver: /** @type {import('../../../runner/src/browser-driver.js').BrowserDriver} */ (
      /** @type {unknown} */ (driver)
    ),
    reporter: /** @type {import('../../../runner/src/reporter.js').Reporter} */ (
      /** @type {unknown} */ (reporter)
    ),
  })
  let status = 'failed'
  try {
    signal?.throwIfAborted()
    status = (await executor.execute(flow, { env, runId })).status
  } catch (error) {
    if (!signal?.aborted) throw error
    status = 'cancelled'
  } finally {
    signal?.removeEventListener('abort', cancel)
    update(status)
  }
  return { runId, status, exitCode: status === 'passed' ? 0 : 1 }
}

/**
 * @param {'console' | 'json'} kind
 * @param {((line: string) => void) | undefined} writer
 */
function createReporter(kind, writer) {
  if (kind === 'json') return new JsonReporter(writer ? { writer } : undefined)
  return new ConsoleReporter(writer ? { writer } : undefined)
}

function defaultDriverFactory() {
  return new PlaywrightDriver({ headless: true })
}
