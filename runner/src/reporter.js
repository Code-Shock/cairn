import { z } from 'zod'

/**
 * @typedef {Object} ReporterEvent
 * @property {string} kind
 * @property {object} payload
 * @property {string} timestamp  ISO-8601 UTC
 */

/**
 * @typedef {Object} Reporter
 * @property {(event: ReporterEvent) => Promise<void>} report
 */

const RunStartedSchema = z.object({
  runId: z.string().min(1),
  flowName: z.string().min(1),
  env: z.string().optional(),
})

const NodeEnteredSchema = z.object({
  nodeId: z.string().min(1),
})

const AssertResultSchema = z.object({
  nodeId: z.string().min(1),
  assert: z.record(z.unknown()),
  passed: z.boolean(),
  reason: z.string().optional(),
})

const TransitionFiredSchema = z.object({
  fromNodeId: z.string().min(1),
  toNodeId: z.string().min(1),
  on: z.string().min(1),
  guard: z.string().optional(),
})

const NodeCompletedSchema = z.object({
  nodeId: z.string().min(1),
  status: z.enum(['passed', 'failed', 'skipped']),
})

const RunCompletedSchema = z.object({
  runId: z.string().min(1),
  status: z.enum(['passed', 'failed']),
  durationMs: z.number().nonnegative().optional(),
})

const ScreenshotSchema = z.object({
  nodeId: z.string().min(1),
  url: z.string().min(1),
})

const LogSchema = z.object({
  level: z.enum(['debug', 'info', 'warn', 'error']),
  message: z.string().min(1),
  data: z.record(z.unknown()).optional(),
})

const ErrorPayloadSchema = z.object({
  message: z.string().min(1),
  stack: z.string().optional(),
  nodeId: z.string().optional(),
})

/**
 * Discriminated union of fully-typed reporter events. Each member pairs the
 * event `kind` with the payload shape derived from its Zod schema, so
 * consumers that switch on `kind` get the right payload type automatically.
 *
 * @typedef {(
 *   | { kind: 'runStarted', payload: import('zod').TypeOf<typeof RunStartedSchema> }
 *   | { kind: 'nodeEntered', payload: import('zod').TypeOf<typeof NodeEnteredSchema> }
 *   | { kind: 'assertResult', payload: import('zod').TypeOf<typeof AssertResultSchema> }
 *   | { kind: 'transitionFired', payload: import('zod').TypeOf<typeof TransitionFiredSchema> }
 *   | { kind: 'nodeCompleted', payload: import('zod').TypeOf<typeof NodeCompletedSchema> }
 *   | { kind: 'runCompleted', payload: import('zod').TypeOf<typeof RunCompletedSchema> }
 *   | { kind: 'screenshot', payload: import('zod').TypeOf<typeof ScreenshotSchema> }
 *   | { kind: 'log', payload: import('zod').TypeOf<typeof LogSchema> }
 *   | { kind: 'error', payload: import('zod').TypeOf<typeof ErrorPayloadSchema> }
 * )} ReporterEventTyped
 */

const PAYLOAD_SCHEMAS = {
  runStarted: RunStartedSchema,
  nodeEntered: NodeEnteredSchema,
  assertResult: AssertResultSchema,
  transitionFired: TransitionFiredSchema,
  nodeCompleted: NodeCompletedSchema,
  runCompleted: RunCompletedSchema,
  screenshot: ScreenshotSchema,
  log: LogSchema,
  error: ErrorPayloadSchema,
}

export const EVENT_KINDS = Object.keys(PAYLOAD_SCHEMAS)

/**
 * Build a typed reporter event with validation.
 *
 * @param {string} kind
 * @param {object} payload
 * @returns {ReporterEvent}
 * @throws when kind is unknown or payload fails validation
 */
export function createReporterEvent(kind, payload) {
  const schema = /** @type {Record<string, import('zod').ZodTypeAny>} */ (PAYLOAD_SCHEMAS)[kind]
  if (!schema) {
    throw new Error(`Unknown reporter event kind: ${kind}`)
  }
  const validated = schema.parse(payload)
  return {
    kind,
    payload: validated,
    timestamp: new Date().toISOString(),
  }
}

/**
 * Duck-type check for the Reporter interface.
 *
 * @param {unknown} maybeReporter
 * @returns {boolean}
 */
export function isReporter(maybeReporter) {
  return (
    typeof maybeReporter === 'object' &&
    maybeReporter !== null &&
    typeof (/** @type {{ report?: unknown }} */ (maybeReporter).report) === 'function'
  )
}
