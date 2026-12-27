import { setTimeout as delay } from 'node:timers/promises'
import { workspace } from './workspace.js'
export function providers(cwd) {
  const w = workspace(cwd)
  function db(fn) {
    return w.transaction((conn) => {
      conn.exec(
        'CREATE TABLE IF NOT EXISTS providers(id INTEGER PRIMARY KEY, speech TEXT, inference TEXT); CREATE TABLE IF NOT EXISTS usage(stage TEXT, provider TEXT, started TEXT)',
      )
      return fn(conn)
    })
  }
  function get() {
    return db((conn) => ({
      ...(conn.prepare('SELECT speech,inference FROM providers WHERE id=1').get() ?? {
        speech: 'local',
        inference: 'local',
      }),
      usage: conn.prepare('SELECT * FROM usage ORDER BY rowid DESC LIMIT 100').all(),
    }))
  }
  function set({ speech, inference }) {
    const current = get()
    speech ??= current.speech
    inference ??= current.inference
    if (!['local', 'assemblyai'].includes(speech) || !['local', 'openrouter'].includes(inference))
      throw Error('Unknown provider')
    db((conn) =>
      conn.prepare('INSERT OR REPLACE INTO providers VALUES(1,?,?)').run(speech, inference),
    )
    return get()
  }
  function log(stage, provider) {
    db((conn) =>
      conn
        .prepare('INSERT INTO usage VALUES(?,?,?)')
        .run(stage, provider, new Date().toISOString()),
    )
  }
  return { get, set, log }
}
export async function remote(provider, input, { signal, request, key, model }) {
  const speech = provider === 'assemblyai'
  const headers = { authorization: speech ? key : `Bearer ${key}` }
  const base = speech ? 'https://api.assemblyai.com/v2' : 'https://openrouter.ai/api/v1'
  async function send(path, body) {
    const response = await request(base + path, {
      signal,
      redirect: 'error',
      method: body ? 'POST' : 'GET',
      headers: {
        ...headers,
        'content-type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json',
      },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    })
    if (!response.ok) throw Error()
    return response.json()
  }
  try {
    if (!speech)
      return await send('/chat/completions', {
        model,
        messages: input,
        provider: { allow_fallbacks: false },
      })
    const upload = await send('/upload', input)
    let job = await send('/transcript', {
      audio_url: upload.upload_url,
      speech_models: ['universal-2'],
    })
    while (['queued', 'processing'].includes(job.status)) {
      await delay(1200, null, { signal })
      job = await send(`/transcript/${encodeURIComponent(job.id)}`)
    }
    if (job.status !== 'completed') throw Error()
    return job.text
  } catch {
    signal.throwIfAborted()
    throw Error(speech ? 'AssemblyAI request failed' : 'OpenRouter request failed')
  }
}
