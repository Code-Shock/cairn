import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { history } from '../src/history.js'
import { restore, snapshot } from '../src/transfer.js'
import { workspace } from '../src/workspace.js'
it('filters private snapshots, restores once, and refuses conflicting or incomplete data', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'restore-'))
  const yaml = readFileSync('../schema/fixtures/flows/branching.yaml', 'utf8')
  const flowName = 'signup_with_errors'
  const run = {
    runId: 'r1',
    flowName,
    env: 'dev',
    startedAt: '2026-05-01',
    status: 'passed',
    steps: [{ kind: 'nodeEntered', payload: { nodeId: 'form', token: 'private' } }],
    artifacts: [{ name: 'log.txt', base64: 'dGVzdA==' }],
  }
  const input = {
    teams: [
      {
        id: 't',
        members: [{ uid: 'u', role: 'owner' }],
        projects: [{ id: 'p', flows: [{ name: flowName, yaml }], runs: [run], secrets: 'private' }],
      },
      { id: 'x', members: [], projects: [{ id: 'p', flows: ['private'] }] },
    ],
  }
  expect(() => snapshot(input, 'u', 'x', 'p')).toThrow()
  const data = snapshot(input, 'u', 't', 'p')
  expect(JSON.stringify(data)).not.toContain('private')
  restore(cwd, data)
  restore(cwd, data)
  expect(history(cwd)).toHaveLength(1)
  expect(history(cwd)[0].events[0].payload.nodeId).toBe('form')
  expect(workspace(cwd).read(flowName).yaml).toBe(yaml)
  expect(readFileSync(join(workspace(cwd).state, 'artifacts/r1/log.txt'), 'utf8')).toBe('test')
  expect(() => restore(cwd, { ...data, flows: [] })).toThrow()
  data.flows[0].yaml += '\n'
  expect(() => restore(cwd, data)).toThrow()
})
