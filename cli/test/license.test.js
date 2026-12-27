import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
const read = (file) => readFileSync(file, 'utf8')
it('identifies the Cairn license, attribution and contribution channel', () => {
  const pkg = JSON.parse(read('package.json'))
  expect(pkg.name).toBe('@cairntools/cli')
  expect(pkg.license).toBe('Apache-2.0')
  expect(read('LICENSE')).toContain('END OF TERMS AND CONDITIONS')
  expect(read('NOTICE')).toContain('Code Shock')
  expect(read('CONTRIBUTING.md')).toContain('support@codeshock.dev')
  expect(pkg.homepage).toBe('https://codeshock.dev/research/cairn')
  expect(read('README.md')).not.toMatch(/cairn login|proprietary/i)
})
