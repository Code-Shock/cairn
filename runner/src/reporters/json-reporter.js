// NDJSON output for `cairn run --reporter=json`. One JSON object per line;
// any embedded newlines in payload data are JSON-escaped by JSON.stringify.

/**
 * @param {string} line
 */
function defaultWriter(line) {
  process.stdout.write(`${line}\n`)
}

export class JsonReporter {
  constructor({ writer = defaultWriter } = {}) {
    this.writer = writer
  }

  /**
   * @param {import('../reporter.js').ReporterEvent} event
   */
  async report(event) {
    this.writer(JSON.stringify(event))
  }
}
