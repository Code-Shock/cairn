import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseYamlRaw } from '@cairntools/schema'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { init } from '../src/commands/init.js'

let tmp

beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'cairn-init-test-'))
})

afterEach(async () => {
  await rm(tmp, { recursive: true, force: true })
})

describe('cairn init', () => {
  it('creates .graphs/.config.yaml with a placeholder projectId and dev env URL', async () => {
    const result = await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
    })

    expect(result.ok).toBe(true)
    const path = join(tmp, '.graphs', '.config.yaml')
    await stat(path) // throws if missing
    const yaml = await readFile(path, 'utf-8')
    const parsed = parseYamlRaw(yaml)
    expect(parsed.projectId).toBe('cairn_proj_test')
    expect(parsed.envs.dev.url).toBe('https://dev.example.com')
  })

  it('creates the .graphs/ directory if missing', async () => {
    await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
    })
    const s = await stat(join(tmp, '.graphs'))
    expect(s.isDirectory()).toBe(true)
  })

  it('writes the file atomically (no .tmp leftovers)', async () => {
    await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
    })
    const entries = await (await import('node:fs/promises')).readdir(join(tmp, '.graphs'))
    expect(entries.every((e) => !e.endsWith('.tmp'))).toBe(true)
  })

  it('refuses to overwrite an existing .config.yaml without --force', async () => {
    await mkdir(join(tmp, '.graphs'), { recursive: true })
    await writeFile(join(tmp, '.graphs', '.config.yaml'), 'projectId: cairn_proj_existing\n')
    await expect(
      init({
        cwd: tmp,
        devUrl: 'https://dev.example.com',
        projectId: 'cairn_proj_new',
      }),
    ).rejects.toThrow(/already exists/)
  })

  it('overwrites .config.yaml when force=true', async () => {
    await mkdir(join(tmp, '.graphs'), { recursive: true })
    await writeFile(join(tmp, '.graphs', '.config.yaml'), 'projectId: cairn_proj_existing\n')
    const result = await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_new',
      force: true,
    })
    expect(result.ok).toBe(true)
    const yaml = await readFile(join(tmp, '.graphs', '.config.yaml'), 'utf-8')
    expect(yaml).toContain('cairn_proj_new')
  })

  it('rejects an invalid projectId format', async () => {
    await expect(
      init({ cwd: tmp, devUrl: 'https://dev.example.com', projectId: 'not-prefixed' }),
    ).rejects.toThrow(/projectId/)
  })

  it('rejects an invalid dev URL', async () => {
    await expect(
      init({ cwd: tmp, devUrl: 'not-a-url', projectId: 'cairn_proj_test' }),
    ).rejects.toThrow()
  })

  it('the generated config validates against ConfigSchema', async () => {
    const { ConfigSchema } = await import('@cairntools/schema')
    await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
    })
    const yaml = await readFile(join(tmp, '.graphs', '.config.yaml'), 'utf-8')
    const parsed = parseYamlRaw(yaml)
    expect(() => ConfigSchema.parse(parsed)).not.toThrow()
  })

  it('persists teamId when provided so cairn record can read it back', async () => {
    await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
      teamId: 'team_acme_lxhqra',
    })
    const yaml = await readFile(join(tmp, '.graphs', '.config.yaml'), 'utf-8')
    const parsed = parseYamlRaw(yaml)
    expect(parsed.teamId).toBe('team_acme_lxhqra')
  })

  it('rejects an invalid teamId format', async () => {
    await expect(
      init({
        cwd: tmp,
        devUrl: 'https://dev.example.com',
        projectId: 'cairn_proj_test',
        teamId: 'not a team id',
      }),
    ).rejects.toThrow(/teamId/)
  })

  it('omits teamId from the written file when not provided (forward-compat)', async () => {
    await init({
      cwd: tmp,
      devUrl: 'https://dev.example.com',
      projectId: 'cairn_proj_test',
    })
    const yaml = await readFile(join(tmp, '.graphs', '.config.yaml'), 'utf-8')
    expect(yaml).not.toMatch(/^teamId:/m)
  })
})
