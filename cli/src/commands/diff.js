import { spawnSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { parseYamlRaw } from '@cairntools/schema'

/**
 * @typedef {object} Change
 * @property {'added' | 'removed' | 'modified'} type
 * @property {Array<string | number>} path
 * @property {unknown} [oldValue]
 * @property {unknown} [newValue]
 */

/**
 * @typedef {object} DiffError
 * @property {string} side
 * @property {string} message
 */

/**
 * Compute a structural diff between two parsed-YAML values. Key reordering
 * within objects produces no change (objects are compared by key, not
 * serialized text).
 *
 * @param {string} yamlA
 * @param {string} yamlB
 * @returns {{ ok: boolean, changes: Change[], errors?: DiffError[] }}
 */
export function diffYamlStrings(yamlA, yamlB) {
  let parsedA
  let parsedB
  try {
    parsedA = parseYamlRaw(yamlA)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, changes: [], errors: [{ side: 'a', message }] }
  }
  try {
    parsedB = parseYamlRaw(yamlB)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, changes: [], errors: [{ side: 'b', message }] }
  }
  /** @type {Change[]} */
  const changes = []
  walk(parsedA, parsedB, [], changes)
  return { ok: true, changes }
}

/**
 * @param {unknown} v
 * @returns {v is Record<string, unknown>}
 */
function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

/**
 * @param {unknown} a
 * @param {unknown} b
 * @param {Array<string | number>} path
 * @param {Change[]} changes
 */
function walk(a, b, path, changes) {
  if (a === b) return
  // Object compare
  if (isPlainObject(a) && isPlainObject(b)) {
    const allKeys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of allKeys) {
      const aHas = k in a
      const bHas = k in b
      if (!aHas && bHas) {
        changes.push({ type: 'added', path: [...path, k], newValue: b[k] })
      } else if (aHas && !bHas) {
        changes.push({ type: 'removed', path: [...path, k], oldValue: a[k] })
      } else {
        walk(a[k], b[k], [...path, k], changes)
      }
    }
    return
  }
  // Array compare (positional V1 — index-based)
  if (Array.isArray(a) && Array.isArray(b)) {
    const len = Math.max(a.length, b.length)
    for (let i = 0; i < len; i++) {
      const aHas = i < a.length
      const bHas = i < b.length
      if (!aHas) changes.push({ type: 'added', path: [...path, i], newValue: b[i] })
      else if (!bHas) changes.push({ type: 'removed', path: [...path, i], oldValue: a[i] })
      else walk(a[i], b[i], [...path, i], changes)
    }
    return
  }
  // Primitive compare
  if (a !== b) {
    changes.push({ type: 'modified', path, oldValue: a, newValue: b })
  }
}

/**
 * Diff two YAMLs by path or git-ref:path.
 *
 * Supported forms for `a` and `b`:
 *   - relative path     (resolved from cwd)
 *   - absolute path
 *   - git-ref:path      e.g. "HEAD~1:.graphs/login.yaml"
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {string} opts.a
 * @param {string} opts.b
 * @returns {Promise<{ ok: boolean, changes: Change[], errors?: DiffError[] }>}
 */
export async function diff({ cwd, a, b }) {
  const yamlA = await loadSide(cwd, a)
  const yamlB = await loadSide(cwd, b)
  return diffYamlStrings(yamlA, yamlB)
}

/**
 * @param {string} cwd
 * @param {string} ref
 * @returns {Promise<string>}
 */
async function loadSide(cwd, ref) {
  // git-ref:path detection — colon present and not a Windows-drive letter.
  if (ref.includes(':') && !/^[A-Za-z]:/.test(ref)) {
    const result = spawnSync('git', ['show', ref], { cwd, encoding: 'utf-8' })
    if (result.status !== 0) {
      throw new Error(`git show ${ref} failed: ${result.stderr?.trim() ?? 'unknown error'}`)
    }
    return result.stdout
  }
  const path = isAbsolute(ref) ? ref : join(cwd, ref)
  try {
    await stat(path)
  } catch {
    throw new Error(`file not found: ${ref}`)
  }
  return readFile(path, 'utf-8')
}
