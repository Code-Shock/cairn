// Bundle the CLI into a single self-contained file for publishing.
//
// Path B (see #70): the four workspace packages (@cairntools/schema, runner,
// scanner, transformer-playwright) are private + unpublished, so they're
// INLINED into dist/cairn.js. Everything that ships its own npm identity and
// is heavy, native, or CJS-quirky stays EXTERNAL and is declared as a runtime
// dependency in package.json — npm installs those normally.
//
// External set = the six the issue lists (bullmq, chalk, commander, prompts,
// ioredis, open) PLUS:
//   - playwright       (runner imports `chromium`; ships browser binaries —
//                       cannot be inlined)
//   - @babel/parser,
//     @babel/traverse  (scanner's AST deps — CommonJS with default-interop
//                       quirks; safer external than inlined)
//   - fast-glob        (scanner; heavy, no benefit to inlining)
// The schema closure (zod, yaml, zod-to-json-schema) IS inlined — small, pure,
// and exercised by the publish smoke test (#71) so interop breakage is caught.

import { rmSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const cliDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const external = [
  'bullmq',
  'ioredis',
  'chalk',
  'commander',
  'prompts',
  'open',
  'playwright',
  '@babel/parser',
  '@babel/traverse',
  'fast-glob',
]

rmSync(resolve(cliDir, 'dist'), { recursive: true, force: true })

const cli = await build({
  metafile: true,
  absWorkingDir: cliDir,
  entryPoints: ['bin/cairn.js'],
  outfile: 'dist/cairn.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  external,
  // Inlined CJS deps (e.g. `yaml`'s dist) do dynamic `require('process')`,
  // which esbuild's ESM shim rejects ("Dynamic require ... is not supported").
  // Define a real `require` via createRequire so esbuild's __require uses it.
  // (esbuild keeps the entry's `#!/usr/bin/env node` shebang above this banner.)
  banner: {
    js: "import { createRequire as __cairnCreateRequire } from 'node:module';\nconst require = __cairnCreateRequire(import.meta.url);",
  },
  logLevel: 'info',
})

console.log('✓ cli bundle written to dist/cairn.js')

const dashboard = await build({
  metafile: true,
  absWorkingDir: cliDir,
  entryPoints: ['../web/src/local.jsx'],
  outfile: 'dist/dashboard.js',
  platform: 'browser',
  bundle: true,
  minify: true,
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
})

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
const notices = new Map()
for (const result of [cli, dashboard]) {
  for (const input of Object.keys(result.metafile.inputs)) {
    if (!input.includes('node_modules/')) continue
    let dir = dirname(resolve(cliDir, input))
    while (true) {
      const pkg = resolve(dir, 'package.json')
      if (existsSync(pkg)) {
        const { name, version, license } = JSON.parse(readFileSync(pkg, 'utf8'))
        if (name && version) {
          const key = `${name}@${version}`
          if (!notices.has(key)) {
            const files = readdirSync(dir)
              .filter((f) => /^(license|licence|notice|copying)(\.|$)/i.test(f))
              .sort()
            if (!files.some((f) => /^licen|copying/i.test(f)))
              throw Error(`Review missing license: ${key}`)
            notices.set(
              key,
              [license, ...files.map((f) => readFileSync(resolve(dir, f), 'utf8'))].join('\n'),
            )
          }
          break
        }
      }
      if (dirname(dir) === dir) throw Error('Unidentified dependency')
      dir = dirname(dir)
    }
  }
}
writeFileSync(
  resolve(cliDir, 'dist/THIRD-PARTY.txt'),
  [...notices.keys()]
    .sort()
    .map((k) => `\n${k}\n${notices.get(k)}\n`)
    .join(''),
)
