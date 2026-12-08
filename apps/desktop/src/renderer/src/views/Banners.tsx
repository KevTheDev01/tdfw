import { APP } from '@app/shared'
import { useState } from 'react'
import { useFeed, useUpdate } from '../hooks'

export function Banners() {
  const update = useUpdate()
  const feed = useFeed()
  const [hidden, setHidden] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const post = feed.announcement ?? feed.update
  const lines = post
    ? post.body
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
    : []
  const dismiss = (ok: boolean): void => {
    if (post) void window.desktop.dismissPost(post.id, ok)
  }

  return (
    <>
      {update && (hidden !== update.version || update.stage === 'ready') ? (
        <section className="banner update" aria-live="polite">
          <div className="banner-head">
            <b className="grow">There's a new version of {APP.name}! Please update.</b>
            <span className="small">Version {update.version}</span>
            {update.stage === 'available' ? (
              <button type="button" className="primary" onClick={() => void window.desktop.installUpdate()}>
                Update now
              </button>
            ) : null}
            {update.stage === 'downloading' ? (
              <span className="update-progress" aria-label={`Downloading, ${update.percent}%`}>
                <span style={{ width: `${update.percent}%` }} />
              </span>
            ) : null}
            {update.stage === 'ready' ? (
              <button type="button" className="primary" onClick={() => void window.desktop.installUpdate()}>
                Restart to update
              </button>
            ) : null}
            {update.stage === 'manual' || update.stage === 'failed' ? (
              <button type="button" className="primary" onClick={() => void window.desktop.openUpdate()}>
                Download
              </button>
            ) : null}
            {update.notes.length > 0 ? (
              <button type="button" className="chip" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
                {open ? 'Hide update log' : 'Update log'}
              </button>
            ) : null}
            <button type="button" className="chip" onClick={() => setHidden(update.version)}>
              Later
            </button>
          </div>
          {update.stage === 'failed' && update.error ? <p className="small">The update could not download ({update.error}). Download it from GitHub instead.</p> : null}
          {update.stage === 'ready' ? <p className="small">Downloaded. TDFW closes, installs the update and opens again by itself, keeping your settings.</p> : null}
          {open ? (
            <ul className="banner-log">
              {update.notes.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {post ? (
        <section className={`banner ${post.kind}`}>
          <div className="banner-head">
            <b className="grow">{post.kind === 'update' ? `Update log: ${post.title}` : post.title}</b>
            {post.kind === 'announcement' ? (
              <button type="button" className="primary" onClick={() => dismiss(true)}>
                OK
              </button>
            ) : null}
            <button type="button" className="chip" onClick={() => dismiss(false)}>
              Close
            </button>
          </div>
          {post.kind === 'update' ? (
            <ul className="banner-log">
              {lines.map((line, index) => (
                <li key={index}>{line.replace(/^[-*]\s*/, '')}</li>
              ))}
            </ul>
          ) : (
            <div className="banner-log">
              {lines.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          )}
          <p className="small faint">From the developer of {APP.name}, not from Torn.</p>
        </section>
      ) : null}
    </>
  )
}
