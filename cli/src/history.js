import { workspace } from './workspace.js'

export function withHistory(cwd, fn) {
  return workspace(cwd).transaction((db) => {
    db.exec(
      'CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, flow TEXT, env TEXT, started TEXT, pid INTEGER, status TEXT, events TEXT)',
    )
    for (const { pid } of db
      .prepare("SELECT DISTINCT pid FROM runs WHERE status='running'")
      .all()) {
      try {
        process.kill(pid, 0)
      } catch (e) {
        if (e.code === 'ESRCH')
          db.prepare("UPDATE runs SET status='interrupted' WHERE pid=? AND status='running'").run(
            pid,
          )
      }
    }
    return fn(db)
  })
}
export function history(cwd) {
  return withHistory(cwd, (db) =>
    db
      .prepare('SELECT id,flow,env,started,status,events FROM runs ORDER BY rowid DESC')
      .all()
      .map((row) => ({ ...row, events: JSON.parse(row.events) })),
  )
}
export function begin(cwd, id, flow, env) {
  withHistory(cwd, (db) => {
    if (
      db.prepare("SELECT id FROM runs WHERE flow=? AND env=? AND status='running'").get(flow, env)
    )
      throw Error('Flow already running')
    db.prepare("INSERT INTO runs VALUES(?,?,?,?,?,'running','[]')").run(
      id,
      flow,
      env,
      new Date().toISOString(),
      process.pid,
    )
  })
  const events = []
  return (status, event) => {
    if (event) events.push(event)
    withHistory(cwd, (db) =>
      db
        .prepare('UPDATE runs SET status=?,events=? WHERE id=?')
        .run(status, JSON.stringify(events), id),
    )
  }
}
