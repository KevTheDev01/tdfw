import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { timeAgo, useNow, useTools, useWeb } from '../hooks'
import { Back, External, Forward, Home, Reload } from '../icons'

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function WebSlot({ visible }: { visible: boolean }) {
  const slot = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = slot.current
    if (!element || !visible) {
      void window.desktop.setWebBounds(null)
      return
    }
    const send = (): void => {
      const box = element.getBoundingClientRect()
      void window.desktop.setWebBounds({ x: box.left, y: box.top, width: box.width, height: box.height })
    }
    send()
    const observer = new ResizeObserver(send)
    observer.observe(element)
    window.addEventListener('resize', send)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', send)
      void window.desktop.setWebBounds(null)
    }
  }, [visible])
  return <div ref={slot} className="game-slot" hidden={!visible} />
}

export function BrowserView({ covered }: { covered: boolean }) {
  const web = useWeb()
  const tools = useTools()
  const now = useNow()
  const [home, setHome] = useState(true)
  const [address, setAddress] = useState('')
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    void window.desktop.webResume()
  }, [])

  useEffect(() => {
    if (web.url) setHome(false)
  }, [web.url])

  useEffect(() => {
    if (!editing) setAddress(web.url ?? '')
  }, [web.url, editing])

  function go(input: string): void {
    if (!input.trim()) return
    setHome(false)
    setEditing(false)
    void window.desktop.webGo(input)
  }

  function submit(event: FormEvent): void {
    event.preventDefault()
    go(address)
  }

  const sites = tools?.sites ?? []
  const showHome = home || !web.url

  return (
    <div className="browser">
      <form className="browser-bar" onSubmit={submit}>
        <button type="button" className="icon-button" title="Back" aria-label="Back" disabled={showHome || !web.canGoBack} onClick={() => void window.desktop.webAction('back')}>
          <Back />
        </button>
        <button type="button" className="icon-button" title="Forward" aria-label="Forward" disabled={showHome || !web.canGoForward} onClick={() => void window.desktop.webAction('forward')}>
          <Forward />
        </button>
        <button
          type="button"
          className={web.loading && !showHome ? 'icon-button spinning' : 'icon-button'}
          title="Reload"
          aria-label="Reload"
          disabled={showHome}
          onClick={() => void window.desktop.webAction('reload')}
        >
          <Reload />
        </button>
        <button type="button" className={showHome ? 'icon-button on' : 'icon-button'} title="Your sites" aria-label="Your sites" onClick={() => setHome(web.url ? !showHome : true)}>
          <Home />
        </button>
        <input
          className="address"
          value={address}
          onFocus={(event) => {
            setEditing(true)
            event.currentTarget.select()
          }}
          onBlur={() => setEditing(false)}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="Search Google or type a web address"
          aria-label="Address"
          spellCheck={false}
        />
        <button type="button" className="icon-button" title="Open in your normal browser" aria-label="Open in your normal browser" disabled={showHome || !web.url} onClick={() => void window.desktop.webAction('external')}>
          <External />
        </button>
      </form>
      {showHome ? (
        <div className="page">
          <div className="page-inner">
            <section className="browser-home">
              <h1>Browse without leaving TDFW</h1>
              <p className="muted">Search or type an address above. Sites you visit are kept here, so they are one click away next time. Torn links open in the Torn tab.</p>
              {web.url ? (
                <button type="button" className="primary" onClick={() => setHome(false)}>
                  Back to {host(web.url)}
                </button>
              ) : null}
            </section>
            {sites.length > 0 ? (
              <section>
                <div className="line spread">
                  <h2>Your sites</h2>
                  <button type="button" className="quiet" onClick={() => void window.desktop.webForget(null)}>
                    Clear list
                  </button>
                </div>
                <ul className="site-grid">
                  {sites.map((site) => (
                    <li key={site.url}>
                      <button type="button" className="site" onClick={() => go(site.url)} title={site.url}>
                        <span className="site-letter" aria-hidden="true">
                          {host(site.url).charAt(0).toUpperCase()}
                        </span>
                        <span className="grow">
                          <b className="clip block">{site.title || host(site.url)}</b>
                          <span className="small faint clip block">
                            {host(site.url)}, {timeAgo(site.lastAt, now).toLowerCase()}
                          </span>
                        </span>
                      </button>
                      <button type="button" className="site-x" title="Forget this site" aria-label={`Forget ${site.title}`} onClick={() => void window.desktop.webForget(site.url)}>
                        x
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="small faint">
                  Sign-ins here are kept separate from Torn.{' '}
                  <button type="button" className="link" onClick={() => void window.desktop.webClear()}>
                    Sign out of every site and clear browsing data
                  </button>
                </p>
              </section>
            ) : null}
          </div>
        </div>
      ) : null}
      <WebSlot visible={!showHome && !covered} />
    </div>
  )
}
