import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { compile } from '../src/commands/compile.js'

let tmp

const FLOW_YAML = `apiVersion: cairntools.com/v1alpha1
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
        - { role: link, name: "Login" }
      transitions:
        - on: click_login
          to: dashboard
    dashboard:
      route: /dashboard
      asserts:
        - { role: heading, name: "Welcome" }
`

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-compile-test-'))
  await mkdir(join(tmp, '.graphs'), { recursive: true })
  await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('cairn compile', () => {
  it('writes a Playwright spec file under tests/generated/ by default', async () => {
    const result = await compile({ cwd: tmp, flowName: 'login', target: 'playwright' })
    const outPath = join(tmp, 'tests', 'generated', 'login.spec.js')
    await stat(outPath)
    const content = await readFile(outPath, 'utf-8')
    expect(content).toContain('@playwright/test')
    expect(content).toContain('Generated from .graphs/login.yaml')
    expect(result.outputPath.endsWith('login.spec.js')).toBe(true)
  })

  it('writes to --out-dir when provided', async () => {
    await compile({ cwd: tmp, flowName: 'login', target: 'playwright', outDir: 'my-tests' })
    const outPath = join(tmp, 'my-tests', 'login.spec.js')
    await stat(outPath)
  })

  it('refuses unsupported targets V1', async () => {
    await expect(compile({ cwd: tmp, flowName: 'login', target: 'cypress' })).rejects.toThrow(
      /cypress.*V1\.5|not supported/i,
    )
  })

  it('throws clearly when the flow YAML is missing', async () => {
    await expect(compile({ cwd: tmp, flowName: 'missing', target: 'playwright' })).rejects.toThrow(
      /missing\.yaml/,
    )
  })

  it('throws when the YAML fails schema validation', async () => {
    await writeFile(
      join(tmp, '.graphs', 'broken.yaml'),
      FLOW_YAML.replace('cairntools.com/v1alpha1', 'cairntools.com/bogus'),
    )
    await expect(compile({ cwd: tmp, flowName: 'broken', target: 'playwright' })).rejects.toThrow()
  })

  it('atomically overwrites an existing generated file', async () => {
    const outPath = join(tmp, 'tests', 'generated', 'login.spec.js')
    await mkdir(join(tmp, 'tests', 'generated'), { recursive: true })
    await writeFile(outPath, '// stale content')
    await compile({ cwd: tmp, flowName: 'login', target: 'playwright' })
    const content = await readFile(outPath, 'utf-8')
    expect(content).not.toContain('// stale content')
    expect(content).toContain('@playwright/test')
  })
})
