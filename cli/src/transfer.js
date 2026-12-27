import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseFlow } from '@cairntools/schema'
import { z } from 'zod'
import { history, withHistory } from './history.js'
import { directory, regular, workspace } from './workspace.js'

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,119}$/)
const step = z.object({
  kind: id,
  timestamp: z.string().optional(),
  payload: z
    .object({
      nodeId: id.optional(),
      status: id.optional(),
      passed: z.boolean().optional(),
      durationMs: z.number().optional(),
      fromNodeId: id.optional(),
      toNodeId: id.optional(),
    })
    .default({}),
})
const projectSchema = z.object({
  id,
  flows: z.array(z.object({ name: id, yaml: z.string() })),
  runs: z.array(
    z.object({
      runId: id,
      flowName: id,
      env: id,
      startedAt: z.string(),
      status: z.enum(['passed', 'failed', 'cancelled', 'interrupted']),
      steps: z.array(step),
      artifacts: z.array(
        z.object({
          name: z.string().regex(/^[a-zA-Z0-9_-]+\.(png|webm|txt|json|wav)$/),
          base64: z.string().min(1),
        }),
      ),
    }),
  ),
})
function digest(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}
function unique(names) {
  if (new Set(names.map((name) => name.toLowerCase())).size !== names.length)
    throw Error('Duplicate name')
}
function check(data) {
  const project = projectSchema.parse(data)
  const names = project.flows.map((f) => f.name)
  unique(names)
  unique(project.runs.map((r) => r.runId))
  for (const flow of project.flows) {
    if (parseFlow(flow.yaml).metadata.name !== flow.name) throw Error('Flow name mismatch')
  }
  for (const run of project.runs) {
    if (!names.includes(run.flowName) || !Number.isFinite(Date.parse(run.startedAt)))
      throw Error('Missing flow or start time')
    unique(run.artifacts.map((a) => a.name))
    for (const a of run.artifacts)
      if (Buffer.from(a.base64, 'base64').toString('base64') !== a.base64)
        throw Error('Invalid artifact')
  }
  return project
}
export function snapshot(source, owner, teamId, projectId) {
  const teams = source.teams.filter((t) => t.id === id.parse(teamId))
  if (
    teams.length !== 1 ||
    !teams[0].members.some((m) => m.uid === id.parse(owner) && m.role === 'owner')
  )
    throw Error('Owner mismatch')
  const projects = teams[0].projects.filter((p) => p.id === projectId)
  if (projects.length !== 1) throw Error('Missing or ambiguous project')
  const project = check(projects[0])
  return { ...project, version: 1, checksum: digest(project) }
}
export function restore(cwd, data) {
  const project = check(data)
  if (data.version !== 1 || digest(project) !== data.checksum)
    throw Error('Incomplete or modified export')
  const w = workspace(cwd)
  const known = history(cwd)
  const missing = []
  const files = []
  for (const { name, yaml } of project.flows) {
    const previous = w.read(name)
    if (previous && previous.yaml !== yaml) throw Error(`Flow collision: ${name}`)
    if (!previous) missing.push({ name, yaml })
  }
  for (const r of project.runs) {
    const row = known.find((x) => x.id === r.runId)
    if (
      row &&
      (row.flow !== r.flowName ||
        row.status !== r.status ||
        row.env !== r.env ||
        row.started !== r.startedAt ||
        digest(row.events) !== digest(r.steps))
    )
      throw Error('History collision')
    for (const a of r.artifacts) {
      const file = join(directory(directory(w.state, 'artifacts'), r.runId), a.name)
      const bytes = Buffer.from(a.base64, 'base64')
      if (regular(file)) {
        if (!readFileSync(file).equals(bytes)) throw Error('Artifact collision')
      } else files.push({ file, bytes })
    }
  }
  for (const f of missing) w.save(f.name, f.yaml, null)
  for (const f of files) writeFileSync(f.file, f.bytes, { flag: 'wx', mode: 0o600 })
  withHistory(cwd, (db) => {
    const put = db.prepare('INSERT INTO runs VALUES(?,?,?,?,0,?,?)')
    for (const r of project.runs)
      if (!known.some((k) => k.id === r.runId))
        put.run(r.runId, r.flowName, r.env, r.startedAt, r.status, JSON.stringify(r.steps))
  })
  return {
    flows: project.flows.length,
    runs: project.runs.length,
    artifacts: project.runs.reduce((n, r) => n + r.artifacts.length, 0),
  }
}
