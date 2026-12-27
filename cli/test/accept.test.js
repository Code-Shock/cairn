import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { accept } from '../src/commands/accept.js'

let tmp

const FLOW_YAML = `# Login flow
apiVersion: cairntools.com/v1alpha1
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
        - { role: button, name: "Log in", testId: login-submit }
`

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-accept-test-'))
  await mkdir(join(tmp, '.graphs', '.cache', 'suggestions'), { recursive: true })
  await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
  // Seed a suggestion patch
  const patch = {
    flow: 'login',
    patches: [
      {
        kind: 'selector_renamed',
        flow: 'login',
        nodeId: 'landing',
        targetPath: ['spec', 'nodes', 'landing', 'asserts', 0, 'testId'],
        oldValue: 'login-submit',
        newValue: 'auth-submit',
        confidence: 0.95,
      },
    ],
  }
  await writeFile(
    join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json'),
    JSON.stringify(patch, null, 2),
  )
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('cairn accept', () => {
  it('applies a high-confidence patch with --all-high', async () => {
    const result = await accept({ cwd: tmp, flowName: 'login', allHigh: true })
    expect(result.applied).toBe(1)
    const yaml = await readFile(join(tmp, '.graphs', 'login.yaml'), 'utf-8')
    expect(yaml).toContain('auth-submit')
    expect(yaml).not.toContain('login-submit')
    // Comments preserved
    expect(yaml).toContain('# Login flow')
  })

  it('skips medium-confidence patches under --all-high', async () => {
    // Overwrite patch with a 0.7 confidence
    const patch = {
      flow: 'login',
      patches: [
        {
          kind: 'selector_renamed',
          flow: 'login',
          nodeId: 'landing',
          targetPath: ['spec', 'nodes', 'landing', 'asserts', 0, 'testId'],
          oldValue: 'login-submit',
          newValue: 'auth-submit',
          confidence: 0.7,
        },
      ],
    }
    await writeFile(
      join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json'),
      JSON.stringify(patch, null, 2),
    )
    const result = await accept({ cwd: tmp, flowName: 'login', allHigh: true })
    expect(result.applied).toBe(0)
    const yaml = await readFile(join(tmp, '.graphs', 'login.yaml'), 'utf-8')
    expect(yaml).toContain('login-submit')
  })

  it('applies any confidence with --force', async () => {
    const patch = {
      flow: 'login',
      patches: [
        {
          kind: 'selector_renamed',
          flow: 'login',
          nodeId: 'landing',
          targetPath: ['spec', 'nodes', 'landing', 'asserts', 0, 'testId'],
          oldValue: 'login-submit',
          newValue: 'auth-submit',
          confidence: 0.3,
        },
      ],
    }
    await writeFile(
      join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json'),
      JSON.stringify(patch, null, 2),
    )
    const result = await accept({ cwd: tmp, flowName: 'login', force: true })
    expect(result.applied).toBe(1)
  })

  it('uses the injected selector function for interactive mode', async () => {
    // Default mode (no --all-high, no --force) goes through the selector.
    const result = await accept({
      cwd: tmp,
      flowName: 'login',
      selector: async (_patches) => [0], // accept the first
    })
    expect(result.applied).toBe(1)
  })

  it('removes the patch file after successful apply', async () => {
    await accept({ cwd: tmp, flowName: 'login', allHigh: true })
    const patchPath = join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json')
    await expect(stat(patchPath)).rejects.toThrow()
  })

  it('refuses to apply a patch whose oldValue no longer matches the YAML', async () => {
    // Mutate YAML so the oldValue is gone
    await writeFile(
      join(tmp, '.graphs', 'login.yaml'),
      FLOW_YAML.replace('login-submit', 'something-else'),
    )
    await expect(accept({ cwd: tmp, flowName: 'login', allHigh: true })).rejects.toThrow(/mismatch/)
  })

  it('throws clearly when the suggestion file is missing', async () => {
    await rm(join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json'))
    await expect(accept({ cwd: tmp, flowName: 'login', allHigh: true })).rejects.toThrow(
      /no suggestions/i,
    )
  })
})
