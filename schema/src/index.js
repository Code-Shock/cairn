// @cairntools/schema — Zod source of truth + JSON Schema export.
// Every other Cairn package consumes the contract defined here.

export {
  parseFlow,
  serializeFlow,
  parseFlowDoc,
  serializeFlowDoc,
  validateFlow,
  parseYamlRaw,
  stringifyYamlRaw,
  Document,
} from './parse.js'

export { FlowSchema, AssertSchema, HOOK_VOCABULARY } from './flow.js'
export { ConfigSchema, PROJECT_ID_PATTERN } from './config.js'
export { flowJsonSchema, configJsonSchema } from './json-schema.js'
export { writeAtomic } from './atomic-write.js'
export {
  JOB_TYPES,
  JobEnvelopeSchema,
  JobPayloadSchemas,
} from './job-envelope.js'
