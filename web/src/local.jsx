import { Background, Controls, ReactFlow } from '@xyflow/react'
import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import { layoutFlow } from './lib/flow-layout.js'
import { parseFlowYaml } from './lib/flow-parse.js'
import './local.css'

export async function api(action, data = {}) {
  const response = await fetch('/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...data, action }),
  })
  if (!response.ok)
    throw Error(
      'Cannot complete that request. Check the flow and reload if another editor saved changes.',
    )
  return response.json()
}
function Graph({ yaml }) {
  try {
    const { nodes, edges } = parseFlowYaml(yaml)
    const graph = layoutFlow(nodes, edges)
    return (
      <ReactFlow
        fitView
        nodesDraggable={false}
        nodes={graph.nodes.map((n) => ({
          ...n,
          type: 'default',
          data: { label: `${n.data.isEntry ? '● ' : ''}${n.id} · ${n.data.route ?? ''}` },
        }))}
        edges={edges.map((e) => ({
          ...e,
          animated: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        }))}
      >
        <Background />
        <Controls />
      </ReactFlow>
    )
  } catch {
    return <p>Finish editing the YAML to preview the graph.</p>
  }
}
const empty = { name: '', yaml: '', version: null }
function Desk() {
  const [names, setNames] = useState([])
  const [flow, setFlow] = useState(empty)
  const [message, setMessage] = useState('')
  async function refresh(name) {
    try {
      const list = await api('list')
      setNames(list)
      const selected = name ?? list[0]
      setFlow(selected ? ((await api('read', { name: selected })) ?? empty) : empty)
      setMessage('')
    } catch (e) {
      setMessage(e.message)
    }
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: initial disk load only, preserve unsaved edits
  useEffect(() => {
    refresh()
  }, [])
  async function save() {
    try {
      const saved = await api('save', flow)
      setFlow(saved)
      setNames(await api('list'))
      setMessage('Saved locally.')
    } catch (e) {
      setMessage(e.message)
    }
  }
  return (
    <>
      <header>
        Cairn <small>Local workspace</small>
      </header>
      <h1>Flow editor</h1>
      <section>
        <select
          aria-label="Flow"
          value={flow.version ? flow.name : ''}
          onChange={(e) => refresh(e.target.value)}
        >
          <option value="">New flow</option>
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button type="button" onClick={() => refresh(flow.name || undefined)}>
          Reload from disk
        </button>
      </section>
      <div className="panes">
        <div>
          <input
            aria-label="Flow name"
            placeholder="Flow name"
            disabled={!!flow.version}
            value={flow.name}
            onChange={(e) => setFlow({ ...flow, name: e.target.value })}
          />
          <textarea
            aria-label="Flow YAML"
            spellCheck={false}
            value={flow.yaml}
            placeholder="Paste a flow in YAML"
            onChange={(e) => setFlow({ ...flow, yaml: e.target.value })}
          />
          <button type="button" onClick={save}>
            Save flow
          </button>{' '}
          <output>{message}</output>
        </div>
        <div className="graph">
          <Graph yaml={flow.yaml} />
        </div>
      </div>
      {flow.version && <Runs key={flow.name} name={flow.name} refresh={refresh} />}
      <Providers />
    </>
  )
}
createRoot(document.querySelector('main')).render(<Desk />)
function Runs({ name, refresh }) {
  const [runs, setRuns] = useState([])
  const [report, setReport] = useState(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    const update = () =>
      api('history')
        .then(setRuns)
        .catch(() => setMessage('Cannot load history'))
    update()
    const timer = setInterval(update, 1200)
    return () => clearInterval(timer)
  }, [])
  async function act(action) {
    setMessage(action === 'run' ? 'Running saved flow…' : '')
    try {
      const result = await api(action, { name })
      if (action === 'scan') setReport(result)
      if (action === 'accept') {
        setReport(null)
        await refresh(name)
      }
      if (action === 'reject') setReport(null)
      if (action === 'run') setMessage(result.status)
      setRuns(await api('history'))
    } catch (e) {
      setMessage(e.message)
    }
  }
  return (
    <section>
      <h2>Verify saved flow</h2>
      <button type="button" onClick={() => act('run')}>
        Run in dev
      </button>
      <button type="button" onClick={() => act('cancel')}>
        Cancel run
      </button>
      <button type="button" onClick={() => act('scan')}>
        Scan for drift
      </button>
      <output>{message}</output>
      {report && (
        <div>
          <h3>{report.ok ? 'No drift detected' : 'Drift detected'}</h3>
          {report.changes.map((c) => (
            <p key={JSON.stringify(c)}>
              {c.nodeId} · {c.kind}
            </p>
          ))}
          {report.patches.map((p) => (
            <pre key={JSON.stringify(p)}>
              {p.oldValue} → {p.newValue}
            </pre>
          ))}
          {!!report.patches.length && (
            <>
              <button type="button" onClick={() => act('accept')}>
                Accept listed changes
              </button>
              <button type="button" onClick={() => act('reject')}>
                Reject changes
              </button>
            </>
          )}
        </div>
      )}
      <h2>Run history</h2>
      {runs
        .filter((r) => r.flow === name)
        .map((r) => (
          <details key={r.id}>
            <summary>
              {r.started} · {r.status}
            </summary>
            <ol>
              {r.events.map((e) => (
                <li key={JSON.stringify(e)}>
                  {e.nodeId} {e.kind} {e.status} {e.reason}
                </li>
              ))}
            </ol>
            <a
              download={`${r.id}.json`}
              href={`data:application/json,${encodeURIComponent(JSON.stringify(r))}`}
            >
              Download run report
            </a>
          </details>
        ))}
    </section>
  )
}
function Providers() {
  const [config, set] = useState(null)
  const [error, fail] = useState('')
  useEffect(() => {
    api('providers')
      .then(set)
      .catch((e) => fail(e.message))
  }, [])
  async function change(data) {
    try {
      set(await api('configure', data))
      fail('')
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <details>
      <summary>AI providers and local usage</summary>
      <p>
        Remote recording requires --allow-remote each time. Set keys in your terminal. Never paste
        them into YAML.
      </p>
      {config && (
        <>
          <label>
            Audio{' '}
            <select value={config.speech} onChange={(e) => change({ speech: e.target.value })}>
              <option value="local">Local speech</option>
              <option value="assemblyai">AssemblyAI · ASSEMBLYAI_API_KEY</option>
            </select>
          </label>
          <label>
            {' '}
            Transcript{' '}
            <select
              value={config.inference}
              onChange={(e) => change({ inference: e.target.value })}
            >
              <option value="local">Local chat</option>
              <option value="openrouter">OpenRouter · OPENROUTER_API_KEY</option>
            </select>
          </label>
          <p>Last 100 stage attempts</p>
          <button type="button" onClick={() => change({})}>
            Refresh usage
          </button>
          <ol>
            {config.usage.map((r) => (
              <li key={JSON.stringify(r)}>
                {r.started} · {r.stage} · {r.provider}
              </li>
            ))}
          </ol>
        </>
      )}
      <output>{error}</output>
    </details>
  )
}
