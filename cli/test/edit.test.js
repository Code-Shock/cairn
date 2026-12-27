import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { edit } from '../src/commands/edit.js'

const VALID_YAML = `apiVersion: cairntools.com/v1alpha1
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
        - { role: heading, name: "Hi" }
`

let tmp

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-edit-test-'))
  await mkdir(join(tmp, '.graphs'), { recursive: true })
  await writeFile(join(tmp, '.graphs', 'login.yaml'), VALID_YAML)
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('cairn edit', () => {
  it('invokes the editor with the resolved YAML path', async () => {
    let invokedWith = null
    const spawnEditor = async ({ command, args }) => {
      invokedWith = { command, args }
      return { exitCode: 0 }
    }
    await edit({ cwd: tmp, flowName: 'login', spawnEditor })
    expect(invokedWith.args[0]).toMatch(/login\.yaml$/)
  })

  it('uses $EDITOR env var when set', async () => {
    let cmd = null
    const spawnEditor = async ({ command }) => {
      cmd = command
      return { exitCode: 0 }
    }
    await edit({
      cwd: tmp,
      flowName: 'login',
      spawnEditor,
      env: { EDITOR: 'my-special-editor' },
    })
    expect(cmd).toBe('my-special-editor')
  })

  it('falls back to a platform default when $EDITOR is unset', async () => {
    let cmd = null
    const spawnEditor = async ({ command }) => {
      cmd = command
      return { exitCode: 0 }
    }
    await edit({ cwd: tmp, flowName: 'login', spawnEditor, env: {} })
    // platform default — either vim, vi, or notepad
    expect(['vim', 'vi', 'notepad', 'nano']).toContain(cmd)
  })

  it('auto-runs validate after editor exits and reports success', async () => {
    const spawnEditor = async () => ({ exitCode: 0 })
    const result = await edit({ cwd: tmp, flowName: 'login', spawnEditor })
    expect(result.editorExitCode).toBe(0)
    expect(result.validation.ok).toBe(true)
  })

  it('auto-runs validate after editor exits and reports failure', async () => {
    const spawnEditor = async () => {
      // Simulate the user editing the file to break it
      await writeFile(
        join(tmp, '.graphs', 'login.yaml'),
        VALID_YAML.replace('cairntools.com/v1alpha1', 'cairntools.com/bogus'),
      )
      return { exitCode: 0 }
    }
    const result = await edit({ cwd: tmp, flowName: 'login', spawnEditor })
    expect(result.validation.ok).toBe(false)
  })

  it('throws if the flow file does not exist', async () => {
    await expect(
      edit({ cwd: tmp, flowName: 'nope', spawnEditor: async () => ({ exitCode: 0 }) }),
    ).rejects.toThrow(/nope\.yaml/)
  })

  it('returns the editor exit code when the editor exited non-zero', async () => {
    const spawnEditor = async () => ({ exitCode: 130 })
    const result = await edit({
      cwd: tmp,
      flowName: 'login',
      spawnEditor,
    })
    expect(result.editorExitCode).toBe(130)
  })
})
