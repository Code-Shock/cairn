import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { init } from '../src/commands/init.js'
import { validate } from '../src/commands/validate.js'
it('initializes locally without team or project identifiers', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'local-'))
  const { configPath } = await init({ cwd, devUrl: 'http://localhost:3000' })
  expect(readFileSync(configPath, 'utf8')).not.toMatch(/projectId:|teamId:/)
  expect((await validate({ cwd })).ok).toBe(true)
})
import { workspace } from '../src/workspace.js'
it('rejects stale writes, preserves valid YAML and isolates workspaces', () => {
  const root = () => mkdtempSync(join(tmpdir(), 'cairn-'))
  const a = root()
  const b = root()
  const yaml = readFileSync('../schema/fixtures/flows/branching.yaml', 'utf8')
  const w = workspace(a)
  const flow = w.save('sample', yaml, null)
  expect(workspace(b).list()).toEqual([])
  workspace(a).save('sample', `${yaml}\n`, flow.version)
  expect(() => w.save('sample', yaml, flow.version)).toThrow(/changed/)
  expect(() => w.save('../escape', yaml, null)).toThrow()
  expect(() => w.save('sample', 'bad', w.read('sample').version)).toThrow()
  expect(w.read('sample').yaml).toBe(`${yaml}\n`)
})
