import { writeFileSync } from 'node:fs'
import open from 'open'
import { capture } from './capture.js'
import { reject } from './commands/reject.js'
import { dashboard } from './dashboard.js'
import { history } from './history.js'
import { providers } from './providers.js'
import { restore, snapshot } from './transfer.js'

/// <reference path="./types/prompts.d.ts" />

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import chalk from 'chalk'
import { Command } from 'commander'
import prompts from 'prompts'
import { accept } from './commands/accept.js'
import { compile } from './commands/compile.js'
import { diff } from './commands/diff.js'
import { edit } from './commands/edit.js'
import { init } from './commands/init.js'
import { run } from './commands/run.js'
import { scan } from './commands/scan.js'
import { validate } from './commands/validate.js'

// Read from the package manifest so `cairn --version` always matches what was
// published. The path is computed dynamically (not `new URL(...)`) so esbuild
// leaves it as a runtime read instead of trying to copy package.json as an
// asset; it resolves to cli/package.json both from src/ and from the bundled
// dist/ (package.json ships in the tarball).
const VERSION = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'),
).version

/**
 * @param {unknown} err
 * @returns {string}
 */
function errorMessage(err) {
  return err instanceof Error ? err.message : String(err)
}

/**
 * Build the Commander program. Exported so tests can introspect or invoke
 * commands without spawning a child process.
 */
export function buildProgram() {
  const program = new Command()
  program
    .name('cairn')
    .description('Cairn CLI — graph-driven testing for your app.')
    .version(VERSION)

  program
    .command('init')
    .description('Initialize Cairn in this repo (writes .graphs/.config.yaml).')
    .option('-p, --project-id <id>', 'cairn_proj_<id> from the dashboard')
    .option('-t, --team-id <id>', 'team_<id> from the dashboard')
    .option('-d, --dev-url <url>', 'dev environment URL')
    .option('--force', 'overwrite an existing .graphs/.config.yaml')
    .action(async (opts) => {
      const { projectId, devUrl, teamId } = { devUrl: 'http://localhost:3000', ...opts }
      const result = await init({
        cwd: process.cwd(),
        projectId,
        devUrl,
        teamId,
        force: opts.force,
      })
      console.log(chalk.green('✓ Initialized Cairn project'))
      console.log(`  Config:    ${result.configPath}`)
      if (result.projectId) console.log(`  Project:   ${result.projectId}`)
      if (result.teamId) console.log(`  Team:      ${result.teamId}`)
      console.log()
      console.log(chalk.dim('Next:'))
      console.log(chalk.dim('  cairn record <flow>     # voice walkthrough → YAML'))
      console.log(chalk.dim('  cairn validate          # schema-check all .graphs/*.yaml'))
    })

  program
    .command('validate')
    .description('Schema-check all .graphs/*.yaml.')
    .action(async () => {
      const result = await validate({ cwd: process.cwd() })
      if (result.ok) {
        console.log(chalk.green(`✓ ${result.checkedFiles.length} file(s) validated successfully`))
        return
      }
      console.error(chalk.red('✗ Validation failed:'))
      for (const e of result.errors) {
        const path = Array.isArray(e.path) && e.path.length > 0 ? e.path.join('.') : '(root)'
        console.error(chalk.red(`  ${e.file}  ${path}  ${e.message}`))
      }
      process.exitCode = 1
    })

  program
    .command('providers')
    .description(
      'Show or select local, assemblyai (audio) or openrouter (transcript) and review usage',
    )
    .option('--speech <provider>')
    .option('--inference <provider>')
    .action((opts) => {
      console.log(JSON.stringify(providers(process.cwd()).set(opts), null, 2))
    })
  program
    .command('record <flow>')
    .description('Import a recorded walkthrough or text using local providers')
    .option('--audio <file>', 'Recorded voice walkthrough')
    .option('--text <transcript>', 'Written walkthrough')
    .option(
      '--allow-remote',
      'Send audio to selected AssemblyAI or transcript to selected OpenRouter',
    )
    .option('--force', 'Replace an existing flow')
    .action(async (name, opts) => {
      const controller = new AbortController()
      const stop = () => controller.abort()
      process.once('SIGINT', stop)
      try {
        const audio = opts.audio ? readFileSync(opts.audio) : undefined
        await capture({
          allowRemote: opts.allowRemote,
          cwd: process.cwd(),
          name,
          audio,
          filename: opts.audio?.split('/').pop(),
          text: opts.text,
          force: opts.force,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(300000)]),
        })
        console.log(`Saved .graphs/${name}.yaml`)
      } finally {
        process.off('SIGINT', stop)
      }
    })
  program
    .command('history')
    .description('Print saved local run events as JSON')
    .action(() => {
      console.log(JSON.stringify(history(process.cwd())))
    })
  program
    .command('run <flow>')
    .description('Execute a flow.')
    .option('-e, --env <env>', 'environment name (matches flow.spec.envs)', 'dev')
    .option('-r, --reporter <kind>', 'console | json', 'console')
    .action(async (flowName, opts) => {
      const controller = new AbortController()
      const stop = () => controller.abort()
      process.once('SIGINT', stop)
      try {
        const result = await run({
          signal: controller.signal,
          cwd: process.cwd(),
          flowName,
          env: opts.env,
          reporter: opts.reporter,
        })
        if (opts.reporter === 'json') {
          process.exitCode = result.exitCode
          return
        }
        if (result.status === 'passed') {
          console.log()
          console.log(chalk.green(`✓ Run passed (runId: ${result.runId})`))
        } else {
          console.log()
          console.log(chalk.red(`✗ Run failed (runId: ${result.runId})`))
        }
        process.exitCode = result.exitCode
      } catch (err) {
        console.error(chalk.red(`✗ Run aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      } finally {
        process.off('SIGINT', stop)
      }
    })

  program
    .command('compile <flow>')
    .description('Emit framework test code from a flow YAML.')
    .option('-t, --target <framework>', 'playwright (V1); cypress/webdriverio V1.5+', 'playwright')
    .option('-o, --out-dir <dir>', 'output directory (default: tests/generated)')
    .option('-e, --env <env>', 'environment name (matches flow.spec.envs)', 'dev')
    .action(async (flowName, opts) => {
      try {
        const result = await compile({
          cwd: process.cwd(),
          flowName,
          target: opts.target,
          outDir: opts.outDir,
          env: opts.env,
        })
        console.log(chalk.green(`✓ Compiled ${flowName} → ${result.outputPath}`))
        console.log(chalk.dim('Commit the generated file; regenerate with the same command.'))
      } catch (err) {
        console.error(chalk.red(`✗ Compile aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      }
    })

  program
    .command('reject <flow>')
    .description('Discard suggested edits without modifying YAML')
    .action((flowName) => reject({ cwd: process.cwd(), flowName }))
  program
    .command('scan')
    .description('Detect drift between .graphs/*.yaml and your code.')
    .option('--json', 'Emit a CI drift report')
    .action(async (opts) => {
      try {
        const result = await scan({ cwd: process.cwd() })
        if (opts.json) {
          console.log(JSON.stringify(result))
          process.exitCode = result.ok ? 0 : 1
          return
        }
        if (result.ok) {
          console.log(
            chalk.green(`✓ No drift detected across ${result.checkedFlows.length} flow(s)`),
          )
          return
        }
        console.error(chalk.yellow(`⚠ Drift detected (${result.drifts.length} item(s))`))
        for (const [flowName, drifts] of Object.entries(result.byFlow)) {
          if (drifts.length === 0) continue
          console.error(chalk.bold(`\n  ${flowName}`))
          for (const d of drifts) {
            const conf = d.confidence !== undefined ? ` (conf=${d.confidence})` : ''
            console.error(`    [${d.kind}]${conf} ${d.nodeId ?? ''} ${d.message ?? ''}`)
          }
        }
        console.error()
        console.error(chalk.dim('Next:'))
        console.error(
          chalk.dim('  cairn accept <flow> --all-high     # apply high-confidence patches'),
        )
        process.exitCode = 1
      } catch (err) {
        console.error(chalk.red(`✗ Scan aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      }
    })

  program
    .command('accept <flow>')
    .description('Apply suggested drift patches from .graphs/.cache/suggestions/.')
    .option('--all-high', 'apply every patch with confidence ≥ 0.9')
    .option('--force', 'apply every patch regardless of confidence')
    .action(async (flowName, opts) => {
      try {
        /** @type {((patches: Array<{ kind?: string, confidence?: number, oldValue?: unknown, newValue?: unknown }>) => Promise<number[]>) | undefined} */
        let selectorFn
        if (!opts.allHigh && !opts.force) {
          selectorFn = async (patches) => {
            const response = await prompts({
              type: 'multiselect',
              name: 'idx',
              message: `Pick patches to apply for ${flowName}`,
              choices: patches.map((p, i) => ({
                title: `[${p.kind}] conf=${p.confidence} ${p.oldValue} → ${p.newValue}`,
                value: i,
              })),
              hint: 'space to select, enter to apply',
            })
            return response.idx ?? []
          }
        }
        const result = await accept({
          cwd: process.cwd(),
          flowName,
          allHigh: opts.allHigh,
          force: opts.force,
          selector: selectorFn,
        })
        console.log(
          chalk.green(`✓ Applied ${result.applied} patch(es)`) +
            (result.skipped > 0 ? chalk.dim(` (skipped ${result.skipped} low-confidence)`) : ''),
        )
      } catch (err) {
        console.error(chalk.red(`✗ Accept aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      }
    })

  program
    .command('edit <flow>')
    .description('Open the flow YAML in $EDITOR; auto-validates on exit.')
    .action(async (flowName) => {
      try {
        const result = await edit({ cwd: process.cwd(), flowName })
        if (result.validation.ok) {
          console.log(chalk.green('✓ Validation clean after edit'))
        } else {
          console.error(chalk.red('✗ Validation failed after edit:'))
          for (const e of result.validation.errors) {
            console.error(chalk.red(`  ${e.file}  ${e.message}`))
          }
          process.exitCode = 1
        }
      } catch (err) {
        console.error(chalk.red(`✗ Edit aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      }
    })

  program
    .command('diff <a> <b>')
    .description('Structural diff between two flow YAMLs (paths or git-ref:path).')
    .action(async (a, b) => {
      try {
        const result = await diff({ cwd: process.cwd(), a, b })
        if (!result.ok) {
          console.error(chalk.red('✗ Diff aborted (parse errors):'))
          for (const e of result.errors ?? []) {
            console.error(chalk.red(`  [${e.side}] ${e.message}`))
          }
          process.exitCode = 1
          return
        }
        if (result.changes.length === 0) {
          console.log(chalk.green('✓ No structural differences'))
          return
        }
        for (const c of result.changes) {
          const path = c.path.join('.')
          if (c.type === 'modified') {
            console.log(
              `${chalk.yellow('~')} ${path}: ${chalk.red(JSON.stringify(c.oldValue))} → ${chalk.green(JSON.stringify(c.newValue))}`,
            )
          } else if (c.type === 'added') {
            console.log(`${chalk.green('+')} ${path}: ${JSON.stringify(c.newValue)}`)
          } else if (c.type === 'removed') {
            console.log(`${chalk.red('-')} ${path}: ${JSON.stringify(c.oldValue)}`)
          }
        }
      } catch (err) {
        console.error(chalk.red(`✗ Diff aborted: ${errorMessage(err)}`))
        process.exitCode = 1
      }
    })

  program
    .command('dashboard')
    .description('Open a private local workspace')
    .option('--no-open', 'Only print URL')
    .action(async (opts) => {
      const { url } = await dashboard(process.cwd())
      console.log(url)
      if (opts.open) await open(url)
    })
  program
    .command('export <input> <output>')
    .description('Filter an authorized offline snapshot to one owner and project')
    .requiredOption('--owner <uid>')
    .requiredOption('--team <id>')
    .requiredOption('--project <id>')
    .action((input, output, { owner, team, project }) => {
      const data = snapshot(JSON.parse(readFileSync(input, 'utf8')), owner, team, project)
      writeFileSync(output, JSON.stringify(data), { flag: 'wx', mode: 0o600 })
    })
  program
    .command('restore <file>')
    .description('Restore a verified project export into the current workspace')
    .action((file) => {
      console.log(restore(process.cwd(), JSON.parse(readFileSync(file, 'utf8'))))
    })
  return program
}
