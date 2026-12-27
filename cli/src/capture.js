import { parseFlow } from '@cairntools/schema'
import { buildGraphExtractionMessages } from '../../voice-to-graph/src/graph-extraction-prompt.js'
import { providers, remote } from './providers.js'
import { workspace } from './workspace.js'

export function loopback(stage) {
  const speech = stage === 'speech'
  const port = Number(
    speech ? (process.env.CAIRN_SPEECH_PORT ?? 8080) : (process.env.CAIRN_MODEL_PORT ?? 11434),
  )
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid local port')
  return `http://127.0.0.1:${port}/v1/${speech ? 'audio/transcriptions' : 'chat/completions'}`
}
async function local(stage, body, { request, signal }) {
  const url = loopback(stage)
  const reply = await request(url, { signal, method: 'POST', redirect: 'error', ...body })
  if (!reply.ok) throw Error(`Check the local provider at ${url}`)
  return reply.json()
}
export async function capture({
  cwd,
  name,
  text,
  audio,
  filename = 'input.wav',
  force = false,
  request = fetch,
  env = process.env,
  allowRemote = false,
  signal = AbortSignal.timeout(300000),
}) {
  const w = workspace(cwd)
  const existing = w.read(name)
  if (existing && !force) throw Error('Flow exists. Use --force to replace it.')
  if (Boolean(audio) === Boolean(text)) throw Error('Choose one audio file or transcript')
  signal.throwIfAborted()
  const config = providers(cwd)
  const { speech, inference } = config.get()
  const sendAudio = audio && speech === 'assemblyai'
  const sendText = inference === 'openrouter'
  if ((sendAudio || sendText) && !allowRemote)
    throw Error('Review cairn providers and pass --allow-remote for the selected destinations')
  if (sendAudio && !env.ASSEMBLYAI_API_KEY) throw Error('Missing ASSEMBLYAI_API_KEY')
  if (sendText && !env.OPENROUTER_API_KEY) throw Error('Missing OPENROUTER_API_KEY')
  if (audio) config.log('transcription', speech)
  if (sendAudio)
    text = await remote(speech, audio, { request, signal, key: env.ASSEMBLYAI_API_KEY })
  else if (audio) {
    const body = new FormData()
    body.set('file', new Blob([audio]), filename)
    body.set('model', process.env.CAIRN_SPEECH_MODEL ?? 'whisper-1')
    text = (await local('speech', { body }, { request, signal })).text
  }
  if (typeof text !== 'string' || !text.trim()) throw Error('Empty transcript')
  signal.throwIfAborted()
  const messages = buildGraphExtractionMessages(text, name)
  messages[0].content = messages[0].content[0].text
  const model = process.env.CAIRN_MODEL ?? 'llama3.2'
  config.log('inference', inference)
  const reply = sendText
    ? await remote(inference, messages, {
        request,
        signal,
        key: env.OPENROUTER_API_KEY,
        model: env.CAIRN_ROUTER_MODEL ?? 'openai/gpt-4o-mini',
      })
    : await local(
        'inference',
        {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ model, messages, stream: false }),
        },
        { request, signal },
      )
  const content = reply?.choices?.[0]?.message?.content
  if (typeof content !== 'string') throw Error('Expected a YAML flow')
  const yaml = content
    .trim()
    .replace(/^```(?:ya?ml)?\s*/i, '')
    .replace(/```$/, '')
  try {
    if (parseFlow(yaml).metadata.name !== name) throw Error()
  } catch {
    throw Error('Invalid flow or mismatched name. No file changed.')
  }
  signal.throwIfAborted()
  return w.save(name, yaml, existing?.version ?? null)
}
