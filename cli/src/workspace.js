import { createHash, randomUUID } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
import { parseFlow } from '@cairntools/schema'

export function directory(parent, name) {
  const dir = join(parent, name)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  if (realpathSync(dir) !== dir) throw Error('Unsafe workspace directory')
  return dir
}
export function regular(path) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Unsafe workspace file')
  return Boolean(stat)
}
export function workspace(cwd) {
  const dir = directory(realpathSync(cwd), '.graphs')
  const state = directory(dir, '.local')
  const ignore = join(state, '.gitignore')
  if (!regular(ignore)) writeFileSync(ignore, '*\n', { flag: 'wx' })
  const file = (name) => {
    if (typeof name !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(name))
      throw Error('Invalid flow name')
    return join(dir, `${name}.yaml`)
  }
  function read(name) {
    const path = file(name)
    if (!regular(path)) return null
    const yaml = readFileSync(path, 'utf8')
    return { name, yaml, version: createHash('sha256').update(yaml).digest('hex') }
  }
  function transaction(fn) {
    const path = join(state, 'history.sqlite')
    for (const suffix of ['', '-journal', '-wal', '-shm']) regular(path + suffix)
    const db = new DatabaseSync(path)
    try {
      db.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE')
      const result = fn(db)
      db.exec('COMMIT')
      return result
    } finally {
      db.close()
    }
  }
  function save(name, yaml, version) {
    parseFlow(yaml)
    return transaction(() => {
      const path = file(name)
      if ((read(name)?.version ?? null) !== version)
        throw Error('Flow changed. Reload before saving.')
      const tmp = join(state, `${randomUUID()}.tmp`)
      try {
        writeFileSync(tmp, yaml, { flag: 'wx', mode: 0o600, flush: true })
        renameSync(tmp, path)
      } finally {
        rmSync(tmp, { force: true })
      }
      return read(name)
    })
  }
  return {
    dir,
    state,
    transaction,
    read,
    save,
    list: () =>
      readdirSync(dir)
        .filter((x) => /^[a-zA-Z0-9][\w-]{0,119}\.yaml$/.test(x))
        .map((x) => x.slice(0, -5)),
  }
}
