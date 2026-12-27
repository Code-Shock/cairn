import { z } from 'zod'

// Canonical project id grammar. The dashboard's createProject emits ids of
// shape `cairn_proj_<slug>_<base36-ts>` (slug is lowercase letters, digits,
// dashes; ts is base36 lowercase). This regex also accepts the legacy
// `cairn_proj_<alnum>` shape used in fixtures and pre-dashboard configs.
// Suffix is bounded to keep ids from drifting unbounded.
export const PROJECT_ID_PATTERN = /^cairn_proj_[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/

const DriftPolicy = z.enum(['warn', 'block_on_high', 'block_any'])

/** @type {[string, ...string[]]} */
const HOOK_VOCABULARY = [
  'clear_cookies',
  'clear_local_storage',
  'logout',
  'seed_user',
  'reset_db_via_endpoint',
]

const ExtensionSlotSchema = z
  .object({
    provider: z.string().min(1),
    model: z.string().optional(),
  })
  .passthrough() // Forward-compat: allow unknown provider-specific opts

export const ConfigSchema = z
  .object({
    projectId: z
      .string()
      .regex(PROJECT_ID_PATTERN, {
        message: 'projectId must match pattern cairn_proj_<id>',
      })
      .optional(),
    // Optional in schema (so existing files without teamId still parse), but
    // `cairn record` and other team-scoped commands enforce its presence at
    // runtime. Pattern matches the dashboard's `team_<slug>_<base36>` shape.
    teamId: z
      .string()
      .regex(/^team_[a-z0-9_-]+$/, {
        message: 'teamId must match pattern team_<id>',
      })
      .optional(),
    envs: z.record(
      z
        .object({
          url: z.string().url(),
        })
        .strict(),
    ),
    ci: z
      .object({
        driftPolicy: DriftPolicy.default('warn'),
      })
      .strict()
      .optional(),
    hooks: z
      .object({
        pre: z.array(z.enum(HOOK_VOCABULARY)).optional(),
        post: z.array(z.enum(HOOK_VOCABULARY)).optional(),
      })
      .strict()
      .optional(),
    extensions: z
      .object({
        selectorRecovery: ExtensionSlotSchema.optional(),
        voiceCapture: ExtensionSlotSchema.optional(),
        sourceLessScan: ExtensionSlotSchema.optional(),
      })
      .strict()
      .optional(),
    secrets: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).optional(),
    fixtures: z.record(z.string()).optional(),
  })
  .strict()
