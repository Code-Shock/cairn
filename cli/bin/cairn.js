#!/usr/bin/env node
import { buildProgram } from '../src/index.js'

const program = buildProgram()
program.parseAsync(process.argv).catch((err) => {
  console.error(`[31m✗ ${err.message}[0m`)
  if (process.env.CAIRN_DEBUG === '1' && err.stack) {
    console.error(err.stack)
  }
  process.exit(1)
})
