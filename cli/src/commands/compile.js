import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseFlow, writeAtomic } from '@cairntools/schema'
import { transform as transformPlaywright } from '@cairntools/transformer-playwright'

const SUPPORTED_TARGETS_V1 = new Set(['playwright'])
const DEFAULT_OUT_DIR = join('tests', 'generated')

/**
 * Emit framework test code from a flow YAML.
 *
 * @param {object} opts
 * @param {string} opts.cwd
 * @param {string} opts.flowName
 * @param {string} opts.target           'playwright' V1; cypress/webdriverio land V1.5
 * @param {string} [opts.outDir]         relative to cwd
 * @param {string} [opts.env='dev']
 * @returns {Promise<{ outputPath: string, target: string }>}
 */
export async function compile({ cwd, flowName, target, outDir, env }) {
  if (!SUPPORTED_TARGETS_V1.has(target)) {
    throw new Error(
      `target '${target}' is not supported V1 — Playwright only. Cypress / WebdriverIO ship V1.5; Maestro / Detox ship V2.`,
    )
  }
  const yamlPath = join(cwd, '.graphs', `${flowName}.yaml`)
  try {
    await stat(yamlPath)
  } catch {
    throw new Error(`Flow file ${flowName}.yaml not found at ${yamlPath}.`)
  }
  const yaml = await readFile(yamlPath, 'utf-8')
  const flow = parseFlow(yaml)
  const source = transformPlaywright(flow, {
    sourceYamlPath: `.graphs/${flowName}.yaml`,
    env: env ?? 'dev',
  })
  const outputPath = join(cwd, outDir ?? DEFAULT_OUT_DIR, `${flowName}.spec.js`)
  await writeAtomic(outputPath, source)
  return { outputPath, target }
}
