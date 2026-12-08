import { autoZoom, TORN_PAGES, type GameAction, type GameBounds, type GameState, type InstalledScript } from '@app/shared'
import { session, shell, WebContentsView, type BrowserWindow } from 'electron'
import { scriptsFor, wrapScript } from './scripts'
import { isTornUrl, isWebUrl } from './torn/urls'

const PARTITION = 'persist:torn'
const EVENTS = ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page'] as const

export type Shortcut = 'palette' | 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'notes'

export interface GameOptions {
  owner: () => BrowserWindow | undefined
  zoom: () => number | null
  onState: (state: GameState) => void
  onShortcut: (shortcut: Shortcut) => void
  onExternal?: (url: string) => void
  scripts?: () => InstalledScript[]
  preload?: string
}

export function shortcutFor(input: { key: string; control: boolean; meta: boolean; alt: boolean; shift: boolean }): Shortcut | GameAction | null {
  const mod = input.control || input.meta
  const key = input.key.toLowerCase()
  if (input.alt && key === 'arrowleft') return 'back'
  if (input.alt && key === 'arrowright') return 'forward'
  if (key === 'f5' || (mod && key === 'r')) return 'reload'
  if (mod && key === 'k') return 'palette'
  if (mod && input.shift && key === 'n') return 'notes'
  if (mod && (key === '=' || key === '+')) return 'zoom-in'
  if (mod && key === '-') return 'zoom-out'
  if (mod && key === '0') return 'zoom-reset'
  return null
}

export function createGame(options: GameOptions) {
  let view: WebContentsView | null = null
  let attachedTo: BrowserWindow | null = null
  let bounds: GameBounds | null = null

  function external(url: string): void {
    if (options.onExternal) options.onExternal(url)
    else void shell.openExternal(url)
  }

  function zoomFactor(): number {
    return options.zoom() ?? (bounds ? autoZoom(bounds.width) : 1)
  }

  function state(): GameState {
    if (!view) return { url: null, loading: false, canGoBack: false, canGoForward: false, zoom: zoomFactor(), autoZoom: options.zoom() === null }
    const contents = view.webContents
    return {
      url: contents.getURL() || null,
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      zoom: zoomFactor(),
      autoZoom: options.zoom() === null
    }
  }

  function report(): void {
    options.onState(state())
  }

  function act(action: GameAction): void {
    if (action === 'home') return load(TORN_PAGES.home.url)
    if (!view) return
    const contents = view.webContents
    if (action === 'back' && contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack()
    if (action === 'forward' && contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward()
    if (action === 'reload') contents.reload()
    if (action === 'browser' && isTornUrl(contents.getURL())) void shell.openExternal(contents.getURL())
  }

  function create(): WebContentsView {
    const torn = session.fromPartition(PARTITION)
    torn.setPermissionRequestHandler((_contents, permission, allow) => allow(permission === 'clipboard-sanitized-write'))
    torn.setPermissionCheckHandler((_contents, permission) => permission === 'clipboard-sanitized-write')
    torn.on('will-download', (event) => event.preventDefault())
    const created = new WebContentsView({
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, ...(options.preload ? { preload: options.preload } : {}) }
    })
    created.setBackgroundColor('#191919')
    const contents = created.webContents
    contents.setWindowOpenHandler(({ url }) => {
      if (isTornUrl(url)) void contents.loadURL(url)
      else if (isWebUrl(url)) external(url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event) => {
      if (isTornUrl(event.url)) return
      event.preventDefault()
      if (isWebUrl(event.url)) external(event.url)
    })
    contents.on('will-redirect', (event) => {
      if (event.isMainFrame && !isTornUrl(event.url)) event.preventDefault()
    })
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return
      const found = shortcutFor(input)
      if (!found) return
      event.preventDefault()
      if (found === 'back' || found === 'forward' || found === 'reload') act(found)
      else options.onShortcut(found as Shortcut)
    })
    const run = (phase: 'ready' | 'idle'): void => {
      const url = contents.getURL()
      if (!isTornUrl(url)) return
      for (const script of scriptsFor(options.scripts?.() ?? [], url, phase)) void contents.executeJavaScript(wrapScript(script)).catch(() => undefined)
    }
    contents.on('dom-ready', () => run('ready'))
    contents.on('did-finish-load', () => {
      contents.setZoomFactor(zoomFactor())
      run('idle')
    })
    for (const name of EVENTS) contents.on(name as 'did-stop-loading', report)
    return created
  }

  function place(): void {
    const win = options.owner()
    if (!view || !win || win.isDestroyed()) return
    if (attachedTo !== win) {
      win.contentView.addChildView(view)
      attachedTo = win
    }
    view.setVisible(bounds !== null)
    if (bounds) view.setBounds(bounds)
    if (Math.abs(view.webContents.getZoomFactor() - zoomFactor()) > 0.001) {
      view.webContents.setZoomFactor(zoomFactor())
      report()
    }
  }

  function load(url: string): void {
    if (!isTornUrl(url)) return
    view ??= create()
    void view.webContents.loadURL(url).catch(() => undefined)
    place()
  }

  return {
    state,
    act,
    load,
    current(): { url: string; title: string } | null {
      if (!view) return null
      const url = view.webContents.getURL()
      return isTornUrl(url) ? { url, title: view.webContents.getTitle() } : null
    },
    setBounds(next: GameBounds | null): void {
      bounds = next
      if (next && !view) load(TORN_PAGES.home.url)
      else place()
    },
    refreshZoom(): void {
      place()
      report()
    },
    focus(): void {
      view?.webContents.focus()
    },
    isGame(contents: Electron.WebContents): boolean {
      return view !== null && contents === view.webContents
    },
    send(channel: string, value: unknown): void {
      if (view && !view.webContents.isDestroyed()) view.webContents.send(channel, value)
    },
    reload(): void {
      view?.webContents.reload()
    }
  }
}
