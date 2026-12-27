import { readFile, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { applyPatch } from '@cairntools/scanner'
import { writeAtomic } from '@cairntools/schema'

const HIGH_CONFIDENCE_THRESHOLD = 0.9
const LOW_CONFIDENCE_THRESHOLD = 0.6

/** @typedef {import('../../../scanner/src/patch-suggester.js').Patch} Patch */

/**
 * Apply selected suggested patches for `flowName` to .graphs/<flow>.yaml.
 *
 * Modes:
 *   allHigh=true  → apply every patch with confidence ≥ 0.9
 *   force=true    → apply every patch regardless of confidence
 *   selector(...) → callback returning indices of patches to apply
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {string} opts.flowName
 * @param {boolean} [opts.allHigh]
 * @param {boolean} [opts.force]
 * @param {(patches: Patch[]) => Promise<number[]>} [opts.selector]
 * @returns {Promise<{ applied: number, skipped: number }>}
 */
export async function accept({ cwd, flowName, allHigh, force, selector }) {
  const patchPath = join(cwd, '.graphs', '.cache', 'suggestions', `${flowName}.patch.json`)
  try {
    await stat(patchPath)
  } catch {
    throw new Error(`no suggestions for ${flowName}. Run \`cairn scan\` first.`)
  }

  const yamlPath = join(cwd, '.graphs', `${flowName}.yaml`)
  let yaml = await readFile(yamlPath, 'utf-8')
  const file = JSON.parse(await readFile(patchPath, 'utf-8'))
  /** @type {Patch[]} */
  const patches = file.patches ?? []

  let indicesToApply
  if (force) {
    indicesToApply = patches.map((_, i) => i)
  } else if (allHigh) {
    indicesToApply = patches
      .map((p, i) => (p.confidence >= HIGH_CONFIDENCE_THRESHOLD ? i : -1))
      .filter((i) => i >= 0)
  } else if (selector) {
    indicesToApply = await selector(patches)
  } else {
    throw new Error(
      'accept requires --all-high, --force, or an interactive selector. Re-run with one of those.',
    )
  }

  let applied = 0
  let skipped = 0
  for (const idx of indicesToApply) {
    const patch = patches[idx]
    if (!force && patch.confidence < LOW_CONFIDENCE_THRESHOLD) {
      skipped++
      continue
    }
    yaml = applyPatch(yaml, patch)
    applied++
  }

  if (applied > 0) {
    await writeAtomic(yamlPath, yaml)
    // Remove the patch file — it's consumed.
    await rm(patchPath, { force: true })
  }
  return { applied, skipped }
}
