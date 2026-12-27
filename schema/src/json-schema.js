import { zodToJsonSchema } from 'zod-to-json-schema'
import { ConfigSchema } from './config.js'
import { FlowSchema } from './flow.js'

/**
 * Generate the JSON Schema for a Cairn Flow (.graphs/<flow>.yaml).
 * Published for VS Code autocomplete and downstream IDE plugins.
 *
 * @returns {object} JSON Schema (draft 2019-09)
 */
export function flowJsonSchema() {
  return zodToJsonSchema(FlowSchema, {
    name: 'Flow',
    $refStrategy: 'none',
    target: 'jsonSchema2019-09',
  })
}

/**
 * Generate the JSON Schema for the project-level config (.graphs/.config.yaml).
 *
 * @returns {object}
 */
export function configJsonSchema() {
  return zodToJsonSchema(ConfigSchema, {
    name: 'Config',
    $refStrategy: 'none',
    target: 'jsonSchema2019-09',
  })
}
