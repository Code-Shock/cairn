import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { diff, diffYamlStrings } from '../src/commands/diff.js'

const FLOW_A = `apiVersion: cairntools.com/v1alpha1
kind: Flow
metadata: { name: login }
spec:
  entry: landing
  envs:
    dev: { url: https://dev.example.com }
  nodes:
    landing:
      route: /
      asserts:
        - { role: button, name: "Log in", testId: login-submit }
    dashboard:
      route: /dashboard
`

describe('diffYamlStrings', () => {
  it('returns empty changes when YAMLs are structurally identical', () => {
    const result = diffYamlStrings(FLOW_A, FLOW_A)
    expect(result.changes).toEqual([])
    expect(result.ok).toBe(true)
  })

  it('detects a renamed testId as a modified field', () => {
    const b = FLOW_A.replace('login-submit', 'auth-submit')
    const result = diffYamlStrings(FLOW_A, b)
    expect(result.ok).toBe(true)
    const change = result.changes.find(
      (c) => c.path.join('.') === 'spec.nodes.landing.asserts.0.testId',
    )
    expect(change).toBeTruthy()
    expect(change.type).toBe('modified')
    expect(change.oldValue).toBe('login-submit')
    expect(change.newValue).toBe('auth-submit')
  })

  it('detects an added node', () => {
    const b = `${FLOW_A}    settings:\n      route: /settings\n`
    const result = diffYamlStrings(FLOW_A, b)
    const added = result.changes.find((c) => c.path.includes('settings'))
    expect(added).toBeTruthy()
    expect(added.type).toBe('added')
  })

  it('detects a removed node', () => {
    const b = FLOW_A.replace(/\s+dashboard:\s+route: \/dashboard\n/, '\n')
    const result = diffYamlStrings(FLOW_A, b)
    const removed = result.changes.find((c) => c.path.includes('dashboard'))
    expect(removed).toBeTruthy()
    expect(removed.type).toBe('removed')
  })

  it('reports invalid YAML on either side', () => {
    const result = diffYamlStrings(FLOW_A, '@@@ not yaml @@@')
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('treats key reordering as no change (structural diff)', () => {
    const reordered = `kind: Flow
apiVersion: cairntools.com/v1alpha1
metadata: { name: login }
spec:
  entry: landing
  envs:
    dev: { url: https://dev.example.com }
  nodes:
    landing:
      route: /
      asserts:
        - { name: "Log in", role: button, testId: login-submit }
    dashboard:
      route: /dashboard
`
    const result = diffYamlStrings(FLOW_A, reordered)
    expect(result.changes).toEqual([])
  })
})

describe('cairn diff (file paths)', () => {
  let tmp
  beforeEach(async () => {
    tmp = await mkdtemp(join(tmpdir(), 'cairn-diff-test-'))
    await mkdir(join(tmp, '.graphs'), { recursive: true })
  })
  afterEach(async () => {
    await rm(tmp, { recursive: true, force: true })
  })

  it('diffs two YAML files by path', async () => {
    await writeFile(join(tmp, 'a.yaml'), FLOW_A)
    await writeFile(join(tmp, 'b.yaml'), FLOW_A.replace('login-submit', 'auth-submit'))
    const result = await diff({ cwd: tmp, a: 'a.yaml', b: 'b.yaml' })
    expect(result.ok).toBe(true)
    expect(result.changes.length).toBeGreaterThan(0)
  })

  it('throws when one of the files is missing', async () => {
    await writeFile(join(tmp, 'a.yaml'), FLOW_A)
    await expect(diff({ cwd: tmp, a: 'a.yaml', b: 'does-not-exist.yaml' })).rejects.toThrow(
      /does-not-exist/,
    )
  })
})
