import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const notices = readFileSync('dist/THIRD-PARTY.txt', 'utf8')
for (const pkg of ['yaml', 'react', 'react-dom', '@xyflow/react', 'dagre', 'zod']) {
  assert.ok(notices.includes(`\n${pkg}@`), pkg)
}
assert.doesNotMatch(
  readFileSync('dist/cairn.js', 'utf8'),
  /cairn-[a-z0-9]+\.web\.app|firestore.googleapis.com/,
)
