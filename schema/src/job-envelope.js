// Job envelope — the shared shape every BullMQ job carries. CLI builds
// envelopes, Functions validate + enqueue them, the worker dequeues +
// dispatches by type. Idempotency keys are content-hash per type so
// duplicate enqueues from network retries dedupe naturally.

import { z } from 'zod'
import { PROJECT_ID_PATTERN } from './config.js'

/** @type {[string, ...string[]]} */
const JOB_TYPES = ['voice-to-graph', 'run-test', 'scan-app']

const VoiceToGraphPayloadSchema = z.object({
  audioFileUrl: z.string().min(1),
  screenCaptureFileUrl: z.string().min(1).optional(),
  targetRepoId: z.string().min(1).optional(),
  flowName: z.string().min(1),
  projectId: z.string().regex(PROJECT_ID_PATTERN),
})

const RunTestPayloadSchema = z.object({
  flowYaml: z.string().min(1),
  flowName: z.string().min(1),
  envName: z.string().min(1),
  projectId: z.string().regex(PROJECT_ID_PATTERN),
  runId: z.string().min(1).optional(),
})

const ScanAppPayloadSchema = z.object({
  repoUrl: z.string().url(),
  branch: z.string().min(1),
  commitSha: z.string().min(1).optional(),
  graphsPath: z.string().min(1).default('.graphs/'),
  projectId: z.string().regex(PROJECT_ID_PATTERN),
  runtime: z.boolean().default(false),
  envName: z.string().min(1).optional(),
})

/**
 * Per-type payload shape. Each type has its own schema; the envelope picks
 * the right one based on `type`.
 */
export const JobPayloadSchemas = {
  'voice-to-graph': VoiceToGraphPayloadSchema,
  'run-test': RunTestPayloadSchema,
  'scan-app': ScanAppPayloadSchema,
}

/**
 * The job envelope every BullMQ job carries. Worker validates this shape on
 * dequeue; Function validates on enqueue. Day-one cleanliness rule #1.
 */
export const JobEnvelopeSchema = z
  .object({
    type: z.enum(JOB_TYPES),
    payload: z.record(z.unknown()),
    traceId: z.string().min(1),
    graphVersion: z.string().min(1).optional(),
    env: z.string().min(1).optional(),
    idempotencyKey: z.string().min(1),
    teamId: z.string().min(1),
    userId: z.string().min(1),
  })
  .strict()
  .refine(
    (env) => {
      // env.type is validated against JOB_TYPES by the enum above, so it is a
      // valid key of JobPayloadSchemas.
      const schema = JobPayloadSchemas[/** @type {keyof typeof JobPayloadSchemas} */ (env.type)]
      if (!schema) return false
      return schema.safeParse(env.payload).success
    },
    {
      message: 'payload shape must match the schema for the given type',
      path: ['payload'],
    },
  )

export { JOB_TYPES }
