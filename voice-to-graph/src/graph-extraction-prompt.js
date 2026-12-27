// Build the chat messages for the graph-extraction LLM call. The system
// prompt is the cacheable prefix (long: schema + few-shot examples); the
// user message is the transcript. Anthropic prompt caching keeps the
// system prompt warm across recordings.
//
// Prompt version is bumped on any material change here so audit metadata
// can show which prompt produced which output.

import { cacheableSystem } from './llm.js'

export const GRAPH_EXTRACTION_PROMPT_VERSION = '1.0.0'

const SYSTEM_PROMPT_TEXT = `You convert a transcribed voice walkthrough into a Cairn Flow YAML.

# Output format

Return only a single fenced YAML code block. The block must parse as YAML 1.2 strict and validate against the Cairn Flow schema below. Do not include any prose outside the code block.

# Cairn Flow schema (Zod source of truth, summarized)

\`\`\`
apiVersion: cairntools.com/v1alpha1   # constant
kind: Flow                              # constant
metadata:
  name: <string>                        # required; matches the flow file name
spec:
  entry: <nodeId>                       # required; node where the flow starts
  envs:
    <envName>:                          # at least "dev"
      url: <https URL>
  nodes:
    <nodeId>:                           # an object per screen the user perceives
      route: <path>                     # e.g. "/", "/login"
      asserts:                          # what the user must see for the node to count
        - role: <ARIA role>             # e.g. heading, button, link, textbox
          text: <visible text>          # the literal label the user described
          # OR
          testId: <data-testid>
      inputs:                           # for nodes with form fields
        - field: <name>
          fixture: <fixture key>        # use "testUser.email" / "testUser.password" by default
      transitions:                      # outbound user actions to other nodes
        - on: <verb>                    # what the user did (e.g. clickSignIn, submit)
          to: <nodeId>
\`\`\`

# Few-shot example — login flow

Transcript: "On the sign-in screen, I type my email into the email field, type my password, click the Sign in button, and I see the Welcome back heading on the dashboard."

Output:
\`\`\`yaml
apiVersion: cairntools.com/v1alpha1
kind: Flow
metadata:
  name: login
spec:
  entry: signin
  envs:
    dev:
      url: https://example.com
  nodes:
    signin:
      route: /signin
      asserts:
        - role: heading
          text: Sign in
      inputs:
        - field: email
          fixture: testUser.email
        - field: password
          fixture: testUser.password
      transitions:
        - on: submit
          to: dashboard
    dashboard:
      route: /dashboard
      asserts:
        - role: heading
          text: Welcome back
\`\`\`

# Rules

1. Nodes are screens (or states of a screen). Each node has a route and at least one assert.
2. Edges are user actions: clicks, submits, navigations. Use the verb the user said.
3. Asserts describe what the user must see, not what the system does. Prefer role + text from the literal words in the transcript.
4. If a form is described, every field gets an entry under \`inputs:\` referencing a fixture key.
5. The entry node is the first screen the user described.
6. Do not invent transitions, asserts, or routes the user didn't mention. If the transcript is sparse, emit a sparse graph.
7. Default \`envs.dev.url\` to \`https://example.com\` when the transcript doesn't specify one.`

/**
 * Build the chat messages for the graph-extraction call.
 *
 * @param {string} transcript      Raw transcript text
 * @param {string} [flowName]      Optional override for metadata.name
 * @returns {import('./llm.js').Message[]}
 */
export function buildGraphExtractionMessages(transcript, flowName) {
  const userPrefix = flowName ? `Flow name: ${flowName}\n\nTranscript:\n` : 'Transcript:\n'
  return [
    cacheableSystem(SYSTEM_PROMPT_TEXT),
    {
      role: 'user',
      content: `${userPrefix}${transcript ?? ''}`,
    },
  ]
}

/**
 * Build a retry message tail: the previous assistant turn + a user follow-up
 * explaining the validation error. The pipeline appends this to the original
 * messages array on its second attempt.
 *
 * @param {string} previousOutput
 * @param {string} validationError
 * @returns {import('./llm.js').Message[]}
 */
export function buildRetryMessages(previousOutput, validationError) {
  return [
    { role: 'assistant', content: previousOutput },
    {
      role: 'user',
      content: `That output failed schema validation:\n\n${validationError}\n\nReturn only valid Cairn Flow YAML inside a single fenced \`\`\`yaml block, fixing the listed issues. Do not include any prose outside the block.`,
    },
  ]
}
