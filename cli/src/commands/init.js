import { mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { ConfigSchema, writeAtomic } from '@cairntools/schema'

/** @typedef {import('zod').input<typeof ConfigSchema>} ConfigInput */

/**
 * Initialize a Cairn project in `cwd`.
 *
 * @param {object} opts
 * @param {string} opts.cwd          repo root
 * @param {string} [opts.projectId]    cairn_proj_<id> — produced server-side; this slice accepts it from caller
 * @param {string} opts.devUrl       dev environment URL
 * @param {string} [opts.teamId]     team_<id> — produced by the dashboard's createTeam; required for `cairn record` to work
 * @param {boolean} [opts.force]     overwrite an existing .graphs/.config.yaml
 * @returns {Promise<{ ok: true, configPath: string, projectId: string | undefined, teamId: string | null }>}
 */
export async function init({ cwd, projectId, devUrl, teamId, force = false }) {
  /** @type {ConfigInput} */
  const config = {
    projectId,
    envs: {
      dev: { url: devUrl },
    },
  }
  if (teamId !== undefined) config.teamId = teamId
  // Validate before writing — surface bad input as a clear error.
  ConfigSchema.parse(config)

  const graphsDir = join(cwd, '.graphs')
  await mkdir(graphsDir, { recursive: true })

  const configPath = join(graphsDir, '.config.yaml')
  if (!force) {
    try {
      await stat(configPath)
      throw new Error(
        `${configPath} already exists. Re-run with --force to overwrite, or edit it by hand.`,
      )
    } catch (err) {
      if (/** @type {NodeJS.ErrnoException} */ (err).code !== 'ENOENT') throw err
    }
  }

  const yaml = serializeConfig(config)
  await writeAtomic(configPath, yaml)
  return { ok: true, configPath, projectId, teamId: config.teamId ?? null }
}

/**
 * @param {ConfigInput} config
 * @returns {string}
 */
function serializeConfig(config) {
  // Hand-rolled emission so .config.yaml comes out with helpful comments
  // and predictable shape. Re-parsed and validated by callers via the
  // ConfigSchema, so format here is purely cosmetic.
  const teamLine = config.teamId ? `teamId: ${config.teamId}\n` : ''
  return `# Cairn project config. Commit this file alongside .graphs/*.yaml.
# See https://codeshock.dev/research/cairn/docs/schema-reference for field reference.
${config.projectId ? `projectId: ${config.projectId}\n` : ''}${teamLine}envs:
  dev: { url: ${JSON.stringify(config.envs.dev.url)} }
  # Add staging / prod URLs as your envs come online:
  # staging: { url: https://staging.example.com }
  # prod:    { url: https://example.com }

# Drift policy for CI (warn | block_on_high | block_any). Default: warn.
ci:
  driftPolicy: warn

# AI-agent extension seams (declared; zero implementations V1).
# extensions:
#   selectorRecovery: { provider: none }
#   voiceCapture:     { provider: none }
#   sourceLessScan:   { provider: none }

# Secret names referenced by your flows. Values live in Cairn Secret Manager
# (Team Settings → Secrets). Never commit secret values to this file.
secrets: []

# Fixture file references for input data.
# fixtures:
#   users: .graphs/fixtures/users.yaml
`
}
