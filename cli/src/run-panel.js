import { applyPatch, scanRepo, suggestPatch } from '@cairntools/scanner'
import { parseFlow } from '@cairntools/schema'
import { run } from './commands/run.js'
import { history } from './history.js'
export function panel(cwd, w) {
  const running = new Map()
  const pending = new Map()
  return async ({ action, name }) => {
    if (action === 'history')
      return history(cwd).map((r) => ({
        ...r,
        events: r.events.map(
          ({ kind, timestamp, payload: { nodeId, reason, passed, status, durationMs } }) => ({
            kind,
            timestamp,
            nodeId,
            reason,
            passed,
            status,
            durationMs,
          }),
        ),
      }))
    const flow = w.read(name)
    if (!flow) throw Error('Unknown flow')
    if (action === 'run') {
      if (running.has(name)) throw Error('Already running')
      const controller = new AbortController()
      running.set(name, controller)
      try {
        return await run({
          cwd,
          flowName: name,
          env: 'dev',
          signal: controller.signal,
          writer: () => {},
        })
      } finally {
        running.delete(name)
      }
    }
    if (action === 'cancel') {
      running.get(name)?.abort()
      return true
    }
    if (action === 'scan') {
      const { drifts } = await scanRepo(cwd, [parseFlow(flow.yaml)])
      const patches = drifts.map(suggestPatch).filter(Boolean)
      pending.set(name, { patches, version: flow.version })
      return {
        ok: drifts.length === 0,
        changes: drifts.map(({ kind, nodeId }) => ({ kind, nodeId })),
        patches: patches.map(({ oldValue, newValue }) => ({ oldValue, newValue })),
      }
    }
    const decision = pending.get(name)
    if (!decision || decision.version !== flow.version) throw Error('Scan again')
    pending.delete(name)
    if (action === 'reject') return true
    if (action === 'accept')
      return w.save(name, decision.patches.reduce(applyPatch, flow.yaml), decision.version)
    throw Error('Unknown request')
  }
}
