import { mkdtempSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { dashboard } from '../src/dashboard.js'
import { workspace } from '../src/workspace.js'
it('serves only same-origin workspace edits and detects disk changes', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'desk-'))
  const { url, server } = await dashboard(cwd)
  try {
    const post = (body, origin = url) =>
      fetch(`${url}/api`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    expect((await post({ action: 'list' }, 'https://example.com')).status).toBe(403)
    const yaml = readFileSync('../schema/fixtures/flows/branching.yaml', 'utf8')
    const w = workspace(cwd)
    symlinkSync(join(cwd, 'secret'), join(w.dir, 'alias.yaml'))
    for (const name of ['alias', '../secret'])
      expect((await post({ action: 'read', name })).ok).toBe(false)
    const saved = await (await post({ action: 'save', name: 'test', yaml, version: null })).json()
    expect(w.read('test')).toEqual(saved)
    w.save('test', `${yaml}\n`, saved.version)
    expect((await (await post({ action: 'read', name: 'test' })).json()).yaml).toBe(`${yaml}\n`)
  } finally {
    server.close()
  }
})
import { mkdirSync, writeFileSync } from 'node:fs'
it('scans, rejects and fixes a renamed selector from the dashboard', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'desk-'))
  const { url, server } = await dashboard(cwd)
  const post = async (action) =>
    (
      await fetch(`${url}/api`, {
        method: 'POST',
        headers: { origin: url, 'content-type': 'application/json' },
        body: JSON.stringify({ action, name: 'home' }),
      })
    ).json()
  try {
    const w = workspace(cwd)
    w.save(
      'home',
      `apiVersion: cairntools.com/v1alpha1
kind: Flow
metadata: {name: home}
spec:
  entry: landing
  envs: {dev: {url: http://localhost:3000}}
  nodes:
    landing:
      route: /
      asserts: [{role: button, name: "Log in", testId: login-submit}]
`,
      null,
    )
    mkdirSync(join(cwd, 'app'))
    writeFileSync(
      join(cwd, 'app', 'page.jsx'),
      'export default () => <button data-testid="auth-submit">Log in</button>',
    )
    expect((await post('scan')).ok).toBe(false)
    await post('reject')
    expect(w.read('home').yaml).toContain('login-submit')
    await post('scan')
    await post('accept')
    expect((await post('scan')).ok).toBe(true)
    expect(w.read('home').yaml).toContain('auth-submit')
  } finally {
    server.close()
  }
})
