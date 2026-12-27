import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validate } from '../src/commands/validate.js'

let tmp

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-cli-test-'))
  await mkdir(join(tmp, '.graphs'), { recursive: true })
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

const VALID_FLOW = `apiVersion: cairntools.com/v1alpha1
kind: Flow
metadata:
  name: login
spec:
  entry: landing
  envs:
    dev: { url: https://dev.example.com }
  nodes:
    landing:
      route: /
      asserts:
        - { role: heading, name: "Welcome" }
`

describe('cairn validate', () => {
  it('returns ok=true when all flows in .graphs/ are valid', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), VALID_FLOW)
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.checkedFiles).toContain('login.yaml')
  })

  it('returns ok=false with structured errors on invalid YAML', async () => {
    await writeFile(
      join(tmp, '.graphs', 'broken.yaml'),
      VALID_FLOW.replace('cairntools.com/v1alpha1', 'cairntools.com/bogus'),
    )
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    expect(result.errors[0].file).toBe('broken.yaml')
  })

  it('reports errors with file + path information', async () => {
    await writeFile(
      join(tmp, '.graphs', 'noRole.yaml'),
      VALID_FLOW.replace('- { role: heading, name: "Welcome" }', '- { name: "Welcome" }'),
    )
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(false)
    expect(result.errors[0].file).toBe('noRole.yaml')
    expect(result.errors[0].path).toBeDefined()
  })

  it('ignores .config.yaml during flow validation', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), VALID_FLOW)
    await writeFile(
      join(tmp, '.graphs', '.config.yaml'),
      'projectId: cairn_proj_x\nenvs:\n  dev: { url: https://dev.example.com }\n',
    )
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(true)
  })

  it('returns ok=true and zero files when .graphs/ has no flows', async () => {
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(true)
    expect(result.checkedFiles).toEqual([])
  })

  it('throws a clear error when .graphs/ is missing', async () => {
    await rm(join(tmp, '.graphs'), { recursive: true })
    await expect(validate({ cwd: tmp })).rejects.toThrow(/\.graphs/)
  })

  it('also validates .config.yaml against the config schema when present', async () => {
    await writeFile(
      join(tmp, '.graphs', '.config.yaml'),
      'projectId: invalid-format\nenvs:\n  dev: { url: https://dev.example.com }\n',
    )
    const result = await validate({ cwd: tmp })
    expect(result.ok).toBe(false)
    expect(result.errors[0].file).toBe('.config.yaml')
  })
})
