import { APP, isNewPlayer, type AppPage, type Snapshot, type TornStatus } from '@app/shared'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useActivity, useGame, useHasKey, useNow, useSettings, useSnapshot, useTct, useTornStatus } from '../hooks'
import { Bell, Building, Chat, Clock, Crosshair, Flag, Globe, Moon, Notepad, Person, Puzzle, Search, Sliders, Sun, Toolbox } from '../icons'
import { AccountPanel } from '../panels/Account'
import { ActivityPanel } from '../panels/Activity'
import { ApiKeyPanel } from '../panels/ApiKey'
import { RemindersPanel } from '../panels/Reminders'
import { StarterPanel } from '../panels/Starter'
import { BARS, Mark, timers } from '../parts'
import { Bookmarks, GameControls, GameView } from './Game'
import { Notice } from './Notice'
import { Palette, paletteItems } from './Palette'
import { Banners } from './Banners'
import { BrowserView } from './Browser'
import { CommunityView } from './Community'
import { CompanyView } from './Company'
import { FactionView } from './Faction'
import { ToolsView } from './Tools'
import { WorkshopView } from './Workshop'
import { SettingsView } from './Settings'
import { Setup } from './Setup'
import { WarView } from './War'
import { SidePanel, type SideTab } from './Side'

const RAIL: Array<{ page: AppPage; label: string; icon: ReactNode }> = [
  { page: 'torn', label: 'Torn', icon: <Mark size={22} /> },
  { page: 'browser', label: 'Browser', icon: <Globe /> },
  { page: 'tools', label: 'Tools', icon: <Toolbox /> },
  { page: 'war', label: 'War', icon: <Crosshair /> },
  { page: 'faction', label: 'Faction', icon: <Flag /> },
  { page: 'company', label: 'Company', icon: <Building /> },
  { page: 'community', label: 'Community', icon: <Chat /> },
  { page: 'workshop', label: 'Workshop', icon: <Puzzle /> },
  { page: 'alerts', label: 'Alerts', icon: <Bell /> },
  { page: 'reminders', label: 'Reminders', icon: <Clock /> }
]

const RAIL_BOTTOM: Array<{ page: AppPage; label: string; icon: ReactNode }> = [
  { page: 'account', label: 'Account', icon: <Person /> },
  { page: 'settings', label: 'Settings', icon: <Sliders /> }
]

export const TITLES: Record<AppPage, string> = {
  torn: 'Torn',
  browser: 'Browser',
  tools: 'Tools',
  war: 'War',
  faction: 'Faction',
  company: 'Company',
  community: 'Community',
  workshop: 'Workshop',
  alerts: 'Alerts',
  reminders: 'Reminders',
  account: 'Account',
  settings: 'Settings'
}

function connection(status: TornStatus): { text: string; bad: boolean } {
  if (status.state === 'ok') return { text: `${status.name} [${status.id}]`, bad: false }
  if (status.state === 'practice') return { text: 'Practice data', bad: false }
  if (status.state === 'checking') return { text: 'Connecting to Torn', bad: false }
  if (status.state === 'error') return { text: status.keyRemoved ? 'Key removed' : 'Torn not reachable', bad: true }
  return { text: 'Not connected', bad: true }
}

function StatusBar({ snapshot, chainWarnSeconds, onGo }: { snapshot: Snapshot | null; chainWarnSeconds: number; onGo: (page: AppPage) => void }) {
  const now = useNow()
  const tct = useTct()
  const game = useGame()
  const status = useTornStatus()
  const link = connection(status)
  return (
    <footer className="statusbar">
      {snapshot ? (
        <button type="button" className="status-stats" title="Open Alerts" onClick={() => onGo('alerts')}>
          {BARS.map(([name, label]) => {
            const bar = snapshot.bars[name]
            return (
              <span className="stat" key={name}>
                <span className="stat-text">
                  <span className="muted">{label}</span> {bar.current}/{bar.max}
                </span>
                <span className="stat-track">
                  <span className={`fill ${name}`} style={{ width: `${Math.min(100, Math.round((bar.current / bar.max) * 100))}%` }} />
                </span>
              </span>
            )
          })}
          {timers(snapshot, now, chainWarnSeconds).map((timer) => (
            <span className="timer" key={timer.label}>
              <span className="muted">{timer.label}</span>{' '}
              {timer.left ? <b className={timer.urgent ? 'bad' : ''}>{timer.left}</b> : <b className="ok">Ready</b>}
            </span>
          ))}
        </button>
      ) : (
        <button type="button" className="status-stats" onClick={() => onGo('account')}>
          <span className="muted">Add your Torn API key to see your bars and timers here.</span>
        </button>
      )}
      <span className="grow" />
      {Math.abs(game.zoom - 1) > 0.001 ? (
        <button
          type="button"
          className="status-item"
          title={game.autoZoom ? 'Zoomed to fit the window. Ctrl+0 resets, Ctrl+plus and minus change it.' : 'Your zoom. Click to fit the window again.'}
          onClick={() => void window.desktop.patchSettings({ zoom: null })}
        >
          {Math.round(game.zoom * 100)}%{game.autoZoom ? ' fit' : ''}
        </button>
      ) : null}
      <span className="status-item" title="Torn City Time">
        TCT {tct}
      </span>
      <button type="button" className={link.bad ? 'status-item bad' : 'status-item'} onClick={() => onGo('account')}>
        {link.text}
      </button>
    </footer>
  )
}

export function MainView() {
  const snapshot = useSnapshot()
  const settings = useSettings()
  const activity = useActivity()
  const [hasKey, refreshKey] = useHasKey()
  const [page, setPage] = useState<AppPage>('torn')
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [side, setSide] = useState<SideTab | null>(null)
  const [palette, setPalette] = useState(false)
  const [addingReminder, setAddingReminder] = useState(false)
  const [prefersDark, setPrefersDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const change = (): void => setPrefersDark(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  const [toolsTab, setToolsTab] = useState<'items' | 'travel' | 'hire' | 'mail' | undefined>(undefined)

  const unseen = activity.filter((entry) => !entry.seen)

  useEffect(() => {
    void window.desktop.takeTarget().then((target) => {
      if (target) setPage('torn')
    })
    void window.desktop.takePage().then((next) => {
      if (next) setPage(next)
    })
    const stops = [
      window.desktop.onNavigate(() => {
        setPage('torn')
        void window.desktop.takeTarget()
      }),
      window.desktop.onPage((next) => {
        setPage(next)
        void window.desktop.takePage()
      }),
      window.desktop.onToolsTab((tab) => {
        if (tab === 'items' || tab === 'travel' || tab === 'hire' || tab === 'mail') setToolsTab(tab)
      }),
      window.desktop.onShortcut((shortcut) => {
        if (shortcut === 'palette') setPalette(true)
        if (shortcut === 'notes') setSide((current) => (current ? null : 'notes'))
      })
    ]
    const keys = (event: KeyboardEvent): void => {
      const mod = event.ctrlKey || event.metaKey
      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette(true)
      }
      if (mod && event.shiftKey && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setSide((current) => (current ? null : 'notes'))
      }
    }
    window.addEventListener('keydown', keys)
    return () => {
      for (const stop of stops) stop()
      window.removeEventListener('keydown', keys)
    }
  }, [])

  useEffect(() => {
    if (page !== 'alerts' || unseen.length === 0) return
    setFresh((current) => new Set([...current, ...unseen.map((entry) => entry.id)]))
    void window.desktop.markActivitySeen()
  }, [page, unseen.length])

  useEffect(() => {
    if (settings?.onboarded) refreshKey()
  }, [settings?.onboarded])

  const items = useMemo(
    () =>
      paletteItems(settings?.bookmarks ?? [], setPage, [
        {
          key: 'x:reminder',
          label: 'New reminder',
          hint: 'Action',
          run: () => {
            setPage('reminders')
            setAddingReminder(true)
          }
        },
        { key: 'x:notes', label: 'Notes', hint: 'Action', run: () => setSide('notes') },
        { key: 'x:daily', label: 'Daily tasks', hint: 'Action', run: () => setSide('daily') },
        { key: 'x:bookmark', label: 'Bookmark this page', hint: 'Action', run: () => void window.desktop.addBookmark() }
      ]),
    [settings?.bookmarks]
  )

  if (!settings) return null
  const notice = settings.noticeSeen ? null : <Notice />
  if (!settings.onboarded) {
    return (
      <div className="shell">
        <header className="titlebar">
          <span className="app-brand">
            <Mark size={18} />
            {APP.name}
          </span>
        </header>
        <Setup settings={settings} />
        {notice}
      </div>
    )
  }

  const covered = notice !== null || palette
  const dark = settings.theme === 'dark' || (settings.theme === 'system' && prefersDark)
  const showStarter = snapshot !== null && isNewPlayer(snapshot) && !settings.starterDismissed

  return (
    <div className="shell">
      <header className="titlebar">
        <span className="app-brand">
          <Mark size={18} />
          {APP.name}
        </span>
        {page === 'torn' ? (
          <>
            <GameControls />
            {settings.showBookmarks ? <Bookmarks bookmarks={settings.bookmarks} /> : <span className="grow" />}
          </>
        ) : (
          <span className="title-page grow">{TITLES[page]}</span>
        )}
        <button type="button" className="search" title="Go to anything (Ctrl+K)" onClick={() => setPalette(true)}>
          <Search />
          <span>Go to</span>
          <kbd>Ctrl K</kbd>
        </button>
        <button
          type="button"
          className="icon-button"
          title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={() => void window.desktop.patchSettings({ theme: dark ? 'light' : 'dark' })}
        >
          {dark ? <Sun /> : <Moon />}
        </button>
        <button
          type="button"
          className={side ? 'icon-button on' : 'icon-button'}
          title="Notes and daily tasks (Ctrl+Shift+N)"
          aria-label="Notes and daily tasks"
          aria-pressed={side !== null}
          onClick={() => setSide((current) => (current ? null : 'notes'))}
        >
          <Notepad />
        </button>
      </header>
      <div className="body">
        <nav className="rail" aria-label="Sections">
          {[...RAIL, null, ...RAIL_BOTTOM].map((item) =>
            item === null ? (
              <span key="gap" className="rail-gap" />
            ) : (
              <button
                type="button"
                key={item.page}
                className="rail-item"
                title={item.label}
                aria-current={page === item.page ? 'page' : undefined}
                onClick={() => setPage(item.page)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.page === 'alerts' && unseen.length > 0 ? (
                  <span className="badge" aria-label={`${unseen.length} new`}>
                    {unseen.length > 99 ? '99+' : unseen.length}
                  </span>
                ) : null}
              </button>
            )
          )}
        </nav>
        <main className="content">
          <Banners />
          <GameView shown={page === 'torn'} covered={covered} />
          {page === 'browser' ? <BrowserView covered={covered} /> : null}
          {page === 'tools' ? (
            <div className="page">
              <div className="page-inner wide">
                <ToolsView key={toolsTab ?? 'items'} start={toolsTab} />
              </div>
            </div>
          ) : null}
          {page === 'faction' ? (
            <div className="page">
              <div className="page-inner wide">
                <FactionView
                  onLink={(url) => {
                    setPage('torn')
                    void window.desktop.openLink(url)
                  }}
                />
              </div>
            </div>
          ) : null}
          {page === 'company' ? (
            <div className="page">
              <div className="page-inner wide">
                <CompanyView
                  onHire={() => {
                    setToolsTab('hire')
                    setPage('tools')
                  }}
                />
              </div>
            </div>
          ) : null}
          {page === 'community' ? (
            <div className="page">
              <div className="page-inner">
                <CommunityView onAccount={() => setPage('account')} />
              </div>
            </div>
          ) : null}
          {page === 'workshop' ? (
            <div className="page">
              <div className="page-inner">
                <WorkshopView onAccount={() => setPage('account')} />
              </div>
            </div>
          ) : null}
          {page === 'war' ? (
            <div className="page">
              <div className="page-inner wide">
                <WarView
                  go={(url) => {
                    setPage('torn')
                    void window.desktop.openLink(url)
                  }}
                />
              </div>
            </div>
          ) : null}
          {page === 'alerts' ? (
            <div className="page">
              <div className="page-inner">
                {showStarter && snapshot ? <StarterPanel snapshot={snapshot} hasKey={hasKey === true} /> : null}
                <ActivityPanel activity={activity} fresh={fresh} />
              </div>
            </div>
          ) : null}
          {page === 'reminders' ? (
            <div className="page">
              <div className="page-inner">
                <RemindersPanel adding={addingReminder} onAdding={setAddingReminder} />
              </div>
            </div>
          ) : null}
          {page === 'account' ? (
            <div className="page">
              <div className="page-inner">
                <ApiKeyPanel saved={hasKey} refresh={refreshKey} />
                <AccountPanel />
                <p className="small faint">{APP.disclaimer}</p>
              </div>
            </div>
          ) : null}
          {page === 'settings' ? <SettingsView /> : null}
        </main>
        {side ? <SidePanel tab={side} onTab={setSide} onClose={() => setSide(null)} /> : null}
      </div>
      <StatusBar snapshot={snapshot} chainWarnSeconds={settings.chainWarnSeconds} onGo={setPage} />
      {palette ? <Palette items={items} onClose={() => setPalette(false)} /> : null}
      {notice}
    </div>
  )
}

