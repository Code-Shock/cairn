// Minimal ambient declaration for the `prompts` package, which ships no
// types. Pulled into the program via a triple-slash reference in index.js.
// Only the surface the CLI uses is modeled here.
declare module 'prompts' {
  interface PromptChoice {
    title: string
    value: unknown
    description?: string
    disabled?: boolean
  }

  interface PromptObject {
    type: string | null
    name: string
    message?: string
    initial?: unknown
    choices?: PromptChoice[]
    // biome-ignore lint/suspicious/noExplicitAny: prompt values are dynamic and untyped in the external `prompts` package
    validate?: (value: any) => boolean | string | Promise<boolean | string>
    hint?: string
    [key: string]: unknown
  }

  // biome-ignore lint/suspicious/noExplicitAny: answer values are dynamic and untyped in the external `prompts` package
  function prompts(questions: PromptObject | PromptObject[]): Promise<Record<string, any>>

  export = prompts
}
