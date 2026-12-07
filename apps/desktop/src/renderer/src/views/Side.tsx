import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNotebook } from '../hooks'

type Tab = 'notes' | 'daily'

function Notes({ text }: { text: string }) {
  const [draft, setDraft] = useState(text)
  const mine = useRef(text)

  useEffect(() => {
    if (text !== mine.current) setDraft(text)
  }, [text])

  return (
    <textarea
      className="notes"
      aria-label="Notes"
      spellCheck
      value={draft}
      maxLength={20_000}
      placeholder="Prices, targets, faction plans. Saved as you type."
      onChange={(event) => {
        mine.current = event.target.value
        setDraft(event.target.value)
        void window.desktop.setNotes(event.target.value)
      }}
    />
  )
}

function Daily() {
  const notebook = useNotebook()
  const [text, setText] = useState('')
  if (!notebook) return null
  const done = new Set(notebook.dailyDone)

  function add(event: FormEvent): void {
    event.preventDefault()
    if (text.trim() === '') return
    void window.desktop.addDaily(text)
    setText('')
  }

  return (
    <div className="daily">
      <div className="daily-head">
        <span>
          {done.size} of {notebook.daily.length} done
        </span>
        <span className="faint">Resets 00:00 TCT</span>
      </div>
      <ul className="daily-list">
        {notebook.daily.map((item) => (
          <li key={item.id}>
            <label>
              <input type="checkbox" checked={done.has(item.id)} onChange={(event) => void window.desktop.toggleDaily(item.id, event.target.checked)} />
              <span className={done.has(item.id) ? 'faint struck' : ''}>{item.text}</span>
            </label>
            <button type="button" className="icon-text" aria-label={`Remove ${item.text}`} onClick={() => void window.desktop.removeDaily(item.id)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form className="daily-add" onSubmit={add}>
        <input value={text} maxLength={120} onChange={(event) => setText(event.target.value)} placeholder="Add a daily task" aria-label="Add a daily task" />
        <button type="submit">Add</button>
      </form>
    </div>
  )
}

export function SidePanel({ tab, onTab, onClose }: { tab: Tab; onTab: (tab: Tab) => void; onClose: () => void }) {
  const notebook = useNotebook()
  return (
    <aside className="side" aria-label="Notes and daily tasks">
      <div className="side-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'notes'} onClick={() => onTab('notes')}>
          Notes
        </button>
        <button type="button" role="tab" aria-selected={tab === 'daily'} onClick={() => onTab('daily')}>
          Daily
        </button>
        <span className="grow" />
        <button type="button" className="icon-text" onClick={onClose}>
          Close
        </button>
      </div>
      {tab === 'notes' ? notebook ? <Notes text={notebook.notes} /> : null : <Daily />}
    </aside>
  )
}

export type SideTab = Tab
