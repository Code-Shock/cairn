import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ConfigSchema, parseYamlRaw, validateFlow } from '@cairntools/schema'

/**
 * @typedef {object} ValidationError
 * @property {string} message
 * @property {Array<string | number>} [path]
 * @property {string} [code]
 * @property {string} [file]
 */

/**
 * Schema-check all .graphs/*.yaml plus .graphs/.config.yaml.
 *
 * @param {object} opts
 * @param {string} opts.cwd  working directory containing .graphs/
 * @returns {Promise<{ ok: boolean, errors: ValidationError[], checkedFiles: string[] }>}
 */
export async function validate({ cwd }) {
  const graphsDir = join(cwd, '.graphs')
  try {
    await stat(graphsDir)
  } catch {
    throw new Error(`.graphs/ directory not found at ${graphsDir}. Run \`cairn init\` first.`)
  }

  const entries = await readdir(graphsDir)
  const errors = []
  const checkedFiles = []

  for (const entry of entries) {
    if (!entry.endsWith('.yaml')) continue
    const path = join(graphsDir, entry)
    const content = await readFile(path, 'utf-8')

    if (entry === '.config.yaml') {
      const configResult = validateConfig(content)
      if (!configResult.ok) {
        errors.push(...configResult.errors.map((e) => ({ file: entry, ...e })))
      }
      checkedFiles.push(entry)
      continue
    }

    const result = validateFlow(content)
    if (!result.ok) {
      errors.push(...result.errors.map((e) => ({ file: entry, ...e })))
    }
    checkedFiles.push(entry)
  }

  return { ok: errors.length === 0, errors, checkedFiles }
}

/**
 * @param {string} yamlString
 * @returns {{ ok: true, config: unknown } | { ok: false, errors: ValidationError[] }}
 */
function validateConfig(yamlString) {
  let raw
  try {
    raw = parseYamlRaw(yamlString)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, errors: [{ message, path: [] }] }
  }
  const parsed = ConfigSchema.safeParse(raw)
  if (parsed.success) return { ok: true, config: parsed.data }
  return {
    ok: false,
    errors: parsed.error.issues.map((issue) => ({
      message: issue.message,
      path: issue.path,
      code: issue.code,
    })),
  }
}
