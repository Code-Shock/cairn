import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { providers } from './providers.js'
import { panel } from './run-panel.js'
import { workspace } from './workspace.js'

export async function dashboard(cwd) {
  const w = workspace(cwd)
  const jobs = panel(cwd, w)
  async function request(body) {
    const { action, name, yaml, version } = body
    if (action === 'providers') return providers(cwd).get()
    if (action === 'configure') return providers(cwd).set(body)
    if (action === 'list') return w.list()
    if (action === 'read') return w.read(name)
    if (action === 'save') return w.save(name, yaml, version)
    return jobs(body)
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
    )
    const fail = (code) => res.writeHead(code).end()
    if (
      req.headers.host !== new URL(url).host ||
      (req.headers.origin && req.headers.origin !== url)
    )
      return fail(403)
    try {
      if (req.method === 'GET') {
        if (req.url === '/') {
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          return res.end(
            '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Cairn · Local workspace</title><link rel="stylesheet" href="/dashboard.css"><main></main><script src="/dashboard.js"></script></html>',
          )
        }
        if (!['/dashboard.js', '/dashboard.css'].includes(req.url)) return fail(404)
        res.setHeader(
          'Content-Type',
          req.url.endsWith('.js') ? 'application/javascript' : 'text/css',
        )
        return res.end(readFileSync(new URL(`../dist${req.url}`, import.meta.url)))
      }
      if (
        req.url !== '/api' ||
        req.method !== 'POST' ||
        req.headers.origin !== url ||
        req.headers['content-type'] !== 'application/json'
      )
        return fail(403)
      let data = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        data += chunk
        if (data.length > 1000000) return fail(413)
      }
      const value = await request(JSON.parse(data))
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify(value))
    } catch {
      return fail(400)
    }
  })
  let url = ''
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = `http://127.0.0.1:${server.address().port}`
  return { server, url }
}
