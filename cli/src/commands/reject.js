import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { regular, workspace } from '../workspace.js'
export async function reject({ cwd, flowName }) {
  const w = workspace(cwd)
  if (!w.read(flowName)) throw Error('Unknown flow')
  const path = join(w.dir, '.cache', 'suggestions', `${flowName}.patch.json`)
  if (!regular(path)) throw Error('No pending changes')
  await rm(path)
}
