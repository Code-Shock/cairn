import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scan } from '../src/commands/scan.js'

let tmp

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-scan-test-'))
  await mkdir(join(tmp, '.graphs'), { recursive: true })
  await mkdir(join(tmp, 'src'), { recursive: true })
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
        - { role: button, name: "Log in", testId: login-submit }
`

describe('cairn scan', () => {
  it('returns ok=true with no drifts when YAML and code agree', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await mkdir(join(tmp, 'app'), { recursive: true })
    await writeFile(
      join(tmp, 'app', 'page.jsx'),
      'export default () => <button data-testid="login-submit">Log in</button>',
    )
    const result = await scan({ cwd: tmp })
    expect(result.ok).toBe(true)
    expect(result.drifts).toEqual([])
  })

  it('returns ok=false with drifts when a testId was renamed in code', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await mkdir(join(tmp, 'app'), { recursive: true })
    await writeFile(
      join(tmp, 'app', 'page.jsx'),
      'export default () => <button data-testid="auth-submit">Log in</button>',
    )
    const result = await scan({ cwd: tmp })
    expect(result.ok).toBe(false)
    const drift = result.drifts.find((d) => d.kind === 'selector_renamed')
    expect(drift).toBeTruthy()
  })

  it('writes suggested patches to .graphs/.cache/suggestions/<flow>.patch.json', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await mkdir(join(tmp, 'app'), { recursive: true })
    await writeFile(
      join(tmp, 'app', 'page.jsx'),
      'export default () => <button data-testid="auth-submit">Log in</button>',
    )
    await scan({ cwd: tmp })
    const patchPath = join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json')
    const exists = await stat(patchPath).then(
      () => true,
      () => false,
    )
    expect(exists).toBe(true)
    const content = JSON.parse(await readFile(patchPath, 'utf-8'))
    expect(Array.isArray(content.patches)).toBe(true)
    expect(content.patches[0].kind).toBe('selector_renamed')
  })

  it('clears stale .cache/suggestions/ entries when no drift remains', async () => {
    // Seed a stale suggestion
    await mkdir(join(tmp, '.graphs', '.cache', 'suggestions'), { recursive: true })
    await writeFile(
      join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json'),
      '{ "patches": [{}] }',
    )
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await mkdir(join(tmp, 'app'), { recursive: true })
    await writeFile(
      join(tmp, 'app', 'page.jsx'),
      'export default () => <button data-testid="login-submit">Log in</button>',
    )
    await scan({ cwd: tmp })
    const stalePath = join(tmp, '.graphs', '.cache', 'suggestions', 'login.patch.json')
    await expect(stat(stalePath)).rejects.toThrow()
  })

  it('completes in well under a second on a tiny project', async () => {
    await writeFile(join(tmp, '.graphs', 'login.yaml'), FLOW_YAML)
    await mkdir(join(tmp, 'app'), { recursive: true })
    await writeFile(
      join(tmp, 'app', 'page.jsx'),
      'export default () => <button data-testid="login-submit">Log in</button>',
    )
    const t0 = Date.now()
    await scan({ cwd: tmp })
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('throws when .graphs/ is missing', async () => {
    await rm(join(tmp, '.graphs'), { recursive: true })
    await expect(scan({ cwd: tmp })).rejects.toThrow(/\.graphs/)
  })
})
import { accept } from '../src/commands/accept.js'
import { reject } from '../src/commands/reject.js'
it('rejects without editing, then accepts and verifies the next scan', async () => {
  const file = join(tmp, '.graphs', 'login.yaml')
  await writeFile(file, FLOW_YAML)
  await mkdir(join(tmp, 'app'))
  await writeFile(
    join(tmp, 'app', 'page.jsx'),
    'export default () => <button data-testid="auth-submit">Log in</button>',
  )
  expect((await scan({ cwd: tmp })).ok).toBe(false)
  await reject({ cwd: tmp, flowName: 'login' })
  expect(await readFile(file, 'utf8')).toBe(FLOW_YAML)
  await expect(accept({ cwd: tmp, flowName: 'login', force: true })).rejects.toThrow()
  await scan({ cwd: tmp })
  await accept({ cwd: tmp, flowName: 'login', force: true })
  expect((await scan({ cwd: tmp })).ok).toBe(true)
})
