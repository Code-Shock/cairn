import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { platform } from 'node:os'
import { join } from 'node:path'
import { validate } from './validate.js'

/**
 * @param {NodeJS.ProcessEnv} env
 * @returns {string}
 */
function defaultEditor(env) {
  if (env.EDITOR) return env.EDITOR
  if (env.VISUAL) return env.VISUAL
  if (platform() === 'win32') return 'notepad'
  return 'vim'
}

/**
 * @param {{ command: string, args: string[], cwd: string }} opts
 * @returns {Promise<{ exitCode: number }>}
 */
async function defaultSpawnEditor({ command, args, cwd }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', (code) => resolve({ exitCode: code ?? 0 }))
  })
}

/**
 * Open the flow YAML in $EDITOR, then auto-validate.
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {string} opts.flowName
 * @param {NodeJS.ProcessEnv} [opts.env=process.env]   exposed so tests can stub EDITOR
 * @param {function} [opts.spawnEditor]     injected for testability
 * @returns {Promise<{ editorExitCode: number, validation: Awaited<ReturnType<typeof validate>> }>}
 */
export async function edit({ cwd, flowName, env = process.env, spawnEditor = defaultSpawnEditor }) {
  const yamlPath = join(cwd, '.graphs', `${flowName}.yaml`)
  try {
    await stat(yamlPath)
  } catch {
    throw new Error(`Flow file ${flowName}.yaml not found at ${yamlPath}.`)
  }
  const command = defaultEditor(env)
  const { exitCode } = await spawnEditor({ command, args: [yamlPath], cwd })
  const validation = await validate({ cwd })
  return { editorExitCode: exitCode, validation }
}
