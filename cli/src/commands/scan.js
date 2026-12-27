import { mkdir, readFile, readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { scanRepo, suggestPatch } from '@cairntools/scanner'
import { FlowSchema, parseFlow, writeAtomic } from '@cairntools/schema'

/** @typedef {import('zod').TypeOf<typeof FlowSchema>} Flow */

/**
 * @typedef {object} Drift
 * @property {string} kind
 * @property {number} [confidence]
 * @property {string} [nodeId]
 * @property {string} [message]
 */

/**
 * Scan the repo against all flows in .graphs/. Writes patch suggestions for
 * auto-suggestable drifts (selector_renamed) to .graphs/.cache/suggestions/.
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @returns {Promise<{ ok: boolean, drifts: Drift[], byFlow: Record<string, Drift[]>, checkedFlows: string[] }>}
 */
export async function scan({ cwd }) {
  const graphsDir = join(cwd, '.graphs')
  try {
    await stat(graphsDir)
  } catch {
    throw new Error(`.graphs/ directory not found at ${graphsDir}. Run \`cairn init\` first.`)
  }

  const entries = await readdir(graphsDir)
  /** @type {Flow[]} */
  const flows = []
  const checkedFlows = []
  for (const entry of entries) {
    if (!entry.endsWith('.yaml')) continue
    if (entry.startsWith('.')) continue // .config.yaml is not a flow
    const yaml = await readFile(join(graphsDir, entry), 'utf-8')
    const flow = /** @type {Flow} */ (parseFlow(yaml))
    flows.push(flow)
    checkedFlows.push(entry)
  }

  const report = await scanRepo(cwd, flows)

  // Write patch suggestions per flow.
  const suggestionsDir = join(graphsDir, '.cache', 'suggestions')
  // Always wipe the suggestions cache first so stale patches don't linger.
  await rm(suggestionsDir, { recursive: true, force: true })
  await mkdir(suggestionsDir, { recursive: true })

  for (const flow of flows) {
    const flowDrifts = report.byFlow[flow.metadata.name] ?? []
    const patches = flowDrifts.map(suggestPatch).filter(Boolean)
    if (patches.length === 0) continue
    const patchFile = join(suggestionsDir, `${flow.metadata.name}.patch.json`)
    await writeAtomic(
      patchFile,
      `${JSON.stringify({ flow: flow.metadata.name, patches }, null, 2)}\n`,
    )
  }

  return {
    ok: report.drifts.length === 0,
    drifts: report.drifts,
    byFlow: report.byFlow,
    checkedFlows,
  }
}
