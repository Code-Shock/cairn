import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { capture } from '../src/capture.js'
import { workspace } from '../src/workspace.js'
it('handles provisioned speech and model interfaces locally and preserves edits on errors', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'capture-'))
  const yaml = readFileSync('../schema/fixtures/flows/branching.yaml', 'utf8')
  const calls = []
  const request = async (url, opts) => {
    calls.push(new URL(url).hostname)
    expect(opts.redirect).toBe('error')
    return Response.json(
      calls.length === 1 ? { text: 'Log in' } : { choices: [{ message: { content: yaml } }] },
    )
  }
  const opts = { cwd, name: 'signup_with_errors', request }
  await capture({ ...opts, audio: Buffer.from('sample') })
  expect(calls).toEqual(['127.0.0.1', '127.0.0.1'])
  const flow = workspace(cwd).read(opts.name)
  await expect(
    capture({
      ...opts,
      force: true,
      text: 'test',
      request: async () => Response.json({ choices: [{ message: { content: 'bad' } }] }),
    }),
  ).rejects.toThrow()
  await expect(
    capture({ ...opts, force: true, text: 'test', signal: AbortSignal.abort() }),
  ).rejects.toThrow()
  expect(workspace(cwd).read(opts.name)).toEqual(flow)
})
import { providers } from '../src/providers.js'
it('sends only opted-in stages to their selected providers and keeps keys out of state', async () => {
  const cwd = mkdtempSync(join(tmpdir(), 'provider-'))
  const cfg = providers(cwd)
  cfg.set({ speech: 'assemblyai', inference: 'local' })
  const calls = []
  const yaml = readFileSync('../schema/fixtures/flows/branching.yaml', 'utf8')
  const request = async (url, options) => {
    calls.push([url, options.headers?.authorization])
    if (url.endsWith('/upload')) return Response.json({ upload_url: 'https://cdn.example/sample' })
    if (url.endsWith('/transcript'))
      return Response.json({ id: '123', status: 'completed', text: 'hello' })
    return Response.json({ choices: [{ message: { content: yaml } }] })
  }
  const base = {
    cwd,
    request,
    name: 'signup_with_errors',
    audio: Buffer.from('example'),
    env: { ASSEMBLYAI_API_KEY: 'dummy-1' },
  }
  await expect(capture(base)).rejects.toThrow(/allow-remote/)
  await expect(capture({ ...base, allowRemote: true, env: {} })).rejects.toThrow(
    /ASSEMBLYAI_API_KEY/,
  )
  expect(calls).toHaveLength(0)
  await capture({ ...base, allowRemote: true })
  expect(calls[0][1]).toBe('dummy-1')
  expect(calls[2][1]).toBeUndefined()
  cfg.set({ speech: 'local', inference: 'openrouter' })
  await capture({
    ...base,
    force: true,
    audio: null,
    text: 'hello',
    allowRemote: true,
    env: { OPENROUTER_API_KEY: 'dummy-2' },
  })
  expect(calls[3][1]).toBe('Bearer dummy-2')
  expect(JSON.stringify(cfg.get())).not.toContain('dummy-')
  expect(cfg.get().usage).toHaveLength(3)
  await expect(
    capture({
      ...base,
      force: true,
      audio: null,
      text: 'hello',
      allowRemote: true,
      env: { OPENROUTER_API_KEY: 'dummy-2' },
      request: async () => {
        throw Error('dummy-2')
      },
    }),
  ).rejects.toThrow(/OpenRouter request failed/)
})
