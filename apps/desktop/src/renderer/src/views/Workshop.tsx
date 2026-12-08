import { scriptMeta, type OwnScript, type WorkshopScript } from '@app/shared'
import { useEffect, useState, type FormEvent } from 'react'
import { timeAgo, useNow, useScripts } from '../hooks'
import { NameGate, useAccount } from './Community'

type Tab = 'browse' | 'installed' | 'upload'

function Warning() {
  return (
    <p className="warn-box small">
      Scripts run inside your Torn page and can do anything you can do there. Every Workshop script is read and approved by the developer before it
      is listed, but only install what you trust, and never one that asks for your password or API key. Scripts must follow Torn's scripting rules.
    </p>
  )
}

function Browse() {
  const now = useNow()
  const installed = useScripts()
  const [sort, setSort] = useState<'popular' | 'new'>('popular')
  const [query, setQuery] = useState('')
  const [scripts, setScripts] = useState<WorkshopScript[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [code, setCode] = useState<{ id: number; code: string } | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [installError, setInstallError] = useState<string | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => {
      void window.desktop.workshopList(sort, query).then((result) => {
        setScripts(result.data?.scripts ?? null)
        setError(result.error)
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [sort, query])

  async function view(id: number): Promise<void> {
    if (code?.id === id) return setCode(null)
    const result = await window.desktop.workshopGet(id)
    if (result.data) setCode({ id, code: result.data.code })
    setInstallError(result.error)
  }

  async function install(id: number): Promise<void> {
    setBusy(id)
    setInstallError(await window.desktop.installScript(id))
    setBusy(null)
  }

  return (
    <section className="tool-card">
      <div className="line">
        <label className="grow">
          <span className="label">Search scripts</span>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Chain, travel, bazaar" />
        </label>
        <div className="seg">
          <button type="button" aria-pressed={sort === 'popular'} onClick={() => setSort('popular')}>
            Popular
          </button>
          <button type="button" aria-pressed={sort === 'new'} onClick={() => setSort('new')}>
            New
          </button>
        </div>
      </div>
      <Warning />
      {error ? <p className="bad">{error}</p> : null}
      {installError ? <p className="bad small">{installError}</p> : null}
      {scripts && scripts.length === 0 ? <p className="small faint">No scripts yet. Be the first to upload one.</p> : null}
      <ul className="scripts">
        {(scripts ?? []).map((script) => {
          const mine = installed.find((item) => item.workshopId === script.id)
          const outdated = mine && mine.version !== script.version
          return (
            <li key={script.id}>
              <div className="line spread">
                <div className="grow">
                  <b>{script.name}</b> <span className="small faint">{script.version ? `v${script.version}` : ''}</span>
                  <span className="small muted block">
                    By {script.author}, {script.installs.toLocaleString('en-GB')} install{script.installs === 1 ? '' : 's'}, updated {timeAgo(new Date(script.updatedAt).getTime(), now).toLowerCase()}
                  </span>
                </div>
                <button type="button" className="chip" onClick={() => void view(script.id)}>
                  {code?.id === script.id ? 'Hide code' : 'Read the code'}
                </button>
                <button type="button" className={mine && !outdated ? 'chip on' : 'primary'} disabled={busy === script.id || (mine !== undefined && !outdated)} onClick={() => void install(script.id)}>
                  {mine ? (outdated ? 'Update' : 'Installed') : 'Install'}
                </button>
              </div>
              <p className="small">{script.description}</p>
              {code?.id === script.id ? <pre className="code-view">{code.code}</pre> : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function Installed() {
  const installed = useScripts()
  const [paste, setPaste] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  async function add(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.addScript(paste)
    setError(problem)
    if (!problem) {
      setPaste('')
      setAdding(false)
    }
  }

  return (
    <section className="tool-card">
      <div className="line spread">
        <h2>Your scripts</h2>
        <button type="button" className="chip" onClick={() => setAdding((value) => !value)}>
          {adding ? 'Cancel' : 'Add your own'}
        </button>
      </div>
      <p className="small faint">Turned on scripts run on matching Torn pages in the Torn tab. Changes apply when the page reloads (F5).</p>
      {adding ? (
        <form className="template-form" onSubmit={(event) => void add(event)}>
          <Warning />
          <label>
            <span className="label">Paste a userscript, header and all</span>
            <textarea className="mono" rows={10} value={paste} onChange={(event) => setPaste(event.target.value)} spellCheck={false} />
          </label>
          <div className="line end">
            <button type="submit" className="primary" disabled={!paste.trim()}>
              Add script
            </button>
          </div>
          {error ? <p className="bad small">{error}</p> : null}
        </form>
      ) : null}
      {installed.length === 0 ? (
        <p className="small faint">No scripts yet. Browse the Workshop or add your own.</p>
      ) : (
        <ul className="list">
          {installed.map((script) => (
            <li key={script.key}>
              <input type="checkbox" checked={script.on} aria-label={`Run ${script.name}`} onChange={(event) => void window.desktop.toggleScript(script.key, event.target.checked)} />
              <div className="grow">
                <b>{script.name}</b> <span className="small faint">{script.version ? `v${script.version}` : ''}</span>
                <div className="small muted clip">{script.workshopId ? 'From the Workshop' : 'Added by you'}, runs on {script.matches.join(', ')}</div>
              </div>
              <button type="button" className="chip" onClick={() => void window.desktop.removeScript(script.key)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Upload({ onAccount }: { onAccount: () => void }) {
  const now = useNow()
  const [status, refresh] = useAccount()
  const [mine, setMine] = useState<OwnScript[]>([])
  const [editing, setEditing] = useState<number | null>(null)
  const [form, setForm] = useState({ name: '', description: '', version: '1.0', code: '' })
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const ready = status?.signedIn === true && Boolean(status.me?.displayName)

  const load = (): void => {
    if (ready) void window.desktop.workshopMine().then((result) => setMine(result.data?.scripts ?? []))
  }
  useEffect(load, [ready])

  function readCode(code: string): void {
    const meta = scriptMeta(code)
    setForm((current) => ({ ...current, code, name: current.name || meta.name || '', version: meta.version ?? current.version }))
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    const result = await window.desktop.workshopSubmit(form, editing)
    setError(result.error)
    if (result.data) {
      setDone(`${form.name} is waiting for review. You will see it here when it is approved or if it needs changes.`)
      setForm({ name: '', description: '', version: '1.0', code: '' })
      setEditing(null)
      load()
    }
  }

  return (
    <>
      <section className="tool-card">
        <h2>{editing ? 'Upload a new version' : 'Upload a script'}</h2>
        <p className="small muted">
          Share a userscript you wrote. The developer reads every script before it goes live. Scripts that automate actions, read pages you are not
          looking at, or send data anywhere undisclosed get turned down, because they break Torn's rules.
        </p>
        <NameGate status={status} refresh={refresh} onAccount={onAccount} action="upload scripts" />
        {ready ? (
          <form className="template-form" onSubmit={(event) => void submit(event)}>
            <label>
              <span className="label">Script, with its ==UserScript== header and an @match for torn.com</span>
              <textarea className="mono" rows={12} value={form.code} onChange={(event) => readCode(event.target.value)} spellCheck={false} />
            </label>
            <div className="line">
              <label className="grow">
                <span className="label">Name</span>
                <input value={form.name} maxLength={60} onChange={(event) => setForm({ ...form, name: event.target.value })} />
              </label>
              <label>
                <span className="label">Version</span>
                <input className="qty" value={form.version} maxLength={20} onChange={(event) => setForm({ ...form, version: event.target.value })} />
              </label>
            </div>
            <label>
              <span className="label">What it does, in plain words</span>
              <textarea rows={4} maxLength={1000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
            </label>
            <div className="line end">
              {editing ? (
                <button type="button" onClick={() => setEditing(null)}>
                  Cancel
                </button>
              ) : null}
              <button type="submit" className="primary" disabled={form.name.trim().length < 3 || form.description.trim().length < 10 || form.code.trim().length < 20}>
                Send for review
              </button>
            </div>
            {error ? <p className="bad small">{error}</p> : null}
            {done ? <p className="small">{done}</p> : null}
          </form>
        ) : null}
      </section>
      {mine.length > 0 ? (
        <section className="tool-card">
          <h2>Your uploads</h2>
          <ul className="list">
            {mine.map((script) => (
              <li key={script.id}>
                <div className="grow">
                  <b>{script.name}</b>
                  <div className="small muted">
                    {script.removed
                      ? 'Taken down'
                      : script.pendingVersion
                        ? `Version ${script.pendingVersion} is waiting for review`
                        : script.listed
                          ? `Live, version ${script.version ?? ''}, ${script.installs} installs`
                          : 'Not live'}
                    {script.reviewNote ? `. Turned down: ${script.reviewNote}` : ''}
                  </div>
                  <div className="small faint">Updated {timeAgo(new Date(script.updatedAt).getTime(), now).toLowerCase()}</div>
                </div>
                {!script.removed ? (
                  <button
                    type="button"
                    className="chip"
                    onClick={() => {
                      setEditing(script.id)
                      setForm({ name: script.name, description: script.description, version: script.pendingVersion ?? script.version ?? '1.0', code: '' })
                    }}
                  >
                    New version
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

export function WorkshopView({ onAccount }: { onAccount: () => void }) {
  const [tab, setTab] = useState<Tab>('browse')
  return (
    <>
      <nav className="tabs" aria-label="Workshop">
        {(
          [
            ['browse', 'Browse'],
            ['installed', 'Installed'],
            ['upload', 'Upload']
          ] as Array<[Tab, string]>
        ).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'browse' ? <Browse /> : null}
      {tab === 'installed' ? <Installed /> : null}
      {tab === 'upload' ? <Upload onAccount={onAccount} /> : null}
    </>
  )
}
