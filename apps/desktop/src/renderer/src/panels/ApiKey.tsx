import { APP } from '@app/shared'
import { useState, type FormEvent } from 'react'
import { useTornStatus } from '../hooks'
import { KEY_PAGE, KEY_READS, KeyTerms } from '../parts'

export function TornStatusLine() {
  const status = useTornStatus()
  if (status.state === 'ok') return <p className="ok">Connected to Torn as {status.name} [{status.id}]</p>
  if (status.state === 'checking') return <p className="muted">Checking your key with Torn</p>
  if (status.state === 'practice') return <p className="muted">Showing practice data, not your real account.</p>
  if (status.state === 'error') return <p className="bad">{status.message}</p>
  return null
}

export function ApiKeyPanel({ saved, refresh }: { saved: boolean | null; refresh: () => void }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.setApiKey(key)
    setError(problem)
    if (!problem) {
      setKey('')
      refresh()
    }
  }

  async function remove(): Promise<void> {
    await window.desktop.clearApiKey()
    refresh()
  }

  return (
    <section className="panel">
      <h2>Torn API key</h2>
      <p className="muted">
        A 16 character code from Torn that lets {APP.name} read your stats. It is not your password. {KEY_READS}
      </p>
      <KeyTerms />
      {saved ? (
        <div className="line">
          <span className="grow">
            <TornStatusLine />
          </span>
          <button type="button" onClick={() => void remove()}>
            Remove key
          </button>
        </div>
      ) : (
        <form className="line" onSubmit={(event) => void save(event)}>
          <label className="grow">
            <span className="label">API key</span>
            <input value={key} onChange={(event) => setKey(event.target.value)} placeholder="16 characters" />
          </label>
          <button type="submit" className="primary">
            Save key
          </button>
        </form>
      )}
      <p>
        <button type="button" className="chip" onClick={() => void window.desktop.openLink(KEY_PAGE)}>
          Create a key in the Torn tab
        </button>
      </p>
      {error ? <p className="bad">{error}</p> : null}
      {saved ? null : <TornStatusLine />}
    </section>
  )
}
