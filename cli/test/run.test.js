import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/commands/run.js'

let tmp

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-run-test-'))
  await mkdir(join(tmp, '.graphs'), { recursive: true })
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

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
        - { role: heading, name: "Welcome" }
`

// Fake driver factory injected for tests so the CLI does not spin up
// Playwright.
function makeFakeDriverFactory({ findResult = 'match' } = {}) {
  return () => ({
    calls: [],
    async goto(url) {
      this.calls.push({ kind: 'goto', url })
    },
    async find(fp) {
      this.calls.push({ kind: 'find', fp })
      if (findResult === 'miss') return null
      if (fp.testId === 'missing') return null
      return { _fake: true }
    },
    async act() {},
    async assert() {
      return { passed: true }
    },
    async screenshot() {
      return 'data:image/png;base64,X'
    },
    async close() {},
  })
}

describe('cairn run', () => {
  it('passes when all asserts find their elements', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    const lines = []
    const result = await run({
      cwd: tmp,
      flowName: 'login',
      env: 'dev',
      reporter: 'console',
      writer: (l) => lines.push(l),
      driverFactory: makeFakeDriverFactory(),
    })
    expect(result.status).toBe('passed')
    expect(result.exitCode).toBe(0)
    expect(lines.join('\n')).toContain('login')
    expect(lines.join('\n')).toContain('PASS')
  })

  it('fails (exit code 1) when an assert misses', async () => {
    await writeFile(
      join(tmp, '.graphs', 'login.yaml'),
      FLOW_YAML.replace('{ role: heading, name: "Welcome" }', '{ role: heading, testId: missing }'),
    )
    const result = await run({
      cwd: tmp,
      flowName: 'login',
      env: 'dev',
      reporter: 'console',
      writer: () => {},
      driverFactory: makeFakeDriverFactory(),
    })
    expect(result.status).toBe('failed')
    expect(result.exitCode).toBe(1)
  })

  it('emits NDJSON when reporter=json', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    const lines = []
    await run({
      cwd: tmp,
      flowName: 'login',
      env: 'dev',
      reporter: 'json',
      writer: (l) => lines.push(l),
      driverFactory: makeFakeDriverFactory(),
    })
    for (const l of lines) {
      expect(() => JSON.parse(l)).not.toThrow()
    }
    expect(lines.length).toBeGreaterThan(0)
  })

  it('throws when the flow YAML is missing', async () => {
    await expect(
      run({
        cwd: tmp,
        flowName: 'missing',
        env: 'dev',
        reporter: 'console',
        writer: () => {},
        driverFactory: makeFakeDriverFactory(),
      }),
    ).rejects.toThrow(/missing\.yaml/)
  })

  it('throws when the YAML fails schema validation', async () => {
    await writeFile(
      join(tmp, '.graphs', 'broken.yaml'),
      FLOW_YAML.replace('cairntools.com/v1alpha1', 'cairntools.com/bogus'),
    )
    await expect(
      run({
        cwd: tmp,
        flowName: 'broken',
        env: 'dev',
        reporter: 'console',
        writer: () => {},
        driverFactory: makeFakeDriverFactory(),
      }),
    ).rejects.toThrow()
  })

  it('throws when env is not declared in the flow', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await expect(
      run({
        cwd: tmp,
        flowName: 'login',
        env: 'staging',
        reporter: 'console',
        writer: () => {},
        driverFactory: makeFakeDriverFactory(),
      }),
    ).rejects.toThrow(/env/)
  })
})
import { history } from '../src/history.js'
it('records progress, cancellation and a retry without duplicate executions', async () => {
  await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
  const controller = new AbortController()
  const opts = {
    cwd: tmp,
    flowName: 'login',
    env: 'dev',
    driverFactory: makeFakeDriverFactory(),
    writer: () => {},
  }
  const first = run({ ...opts, signal: controller.signal, onProgress: () => controller.abort() })
  expect((await first).status).toBe('cancelled')
  expect((await run(opts)).status).toBe('passed')
  const rows = history(tmp)
  expect(rows.map((r) => r.status)).toEqual(['passed', 'cancelled'])
  expect(rows[0].events.some((e) => e.kind === 'nodeEntered')).toBe(true)
})
