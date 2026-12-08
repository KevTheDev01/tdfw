import type { GameBounds, WebAction, WebState } from '@app/shared'
import { session, shell, WebContentsView, type BrowserWindow } from 'electron'
import { isTornUrl, isWebUrl } from './torn/urls'

const PARTITION = 'persist:web'
const ALLOWED_PERMISSIONS = ['clipboard-sanitized-write', 'fullscreen']

export interface BrowserOptions {
  owner: () => BrowserWindow | undefined
  onState: (state: WebState) => void
  onVisit: (url: string, title: string) => void
  onTitle: (url: string, title: string) => void
  onTorn: (url: string) => void
}

export function createBrowser(options: BrowserOptions) {
  let view: WebContentsView | null = null
  let attachedTo: BrowserWindow | null = null
  let bounds: GameBounds | null = null

  function state(): WebState {
    if (!view) return { url: null, title: '', loading: false, canGoBack: false, canGoForward: false }
    const contents = view.webContents
    return {
      url: contents.getURL() || null,
      title: contents.getTitle(),
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward()
    }
  }

  const report = (): void => options.onState(state())

  function create(): WebContentsView {
    const web = session.fromPartition(PARTITION)
    web.setPermissionRequestHandler((_contents, permission, allow) => allow(ALLOWED_PERMISSIONS.includes(permission)))
    web.setPermissionCheckHandler((_contents, permission) => ALLOWED_PERMISSIONS.includes(permission))
    const created = new WebContentsView({ webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false } })
    created.setBackgroundColor('#ffffff')
    const contents = created.webContents
    contents.setWindowOpenHandler(({ url }) => {
      if (isTornUrl(url)) options.onTorn(url)
      else if (isWebUrl(url)) void contents.loadURL(url)
      return { action: 'deny' }
    })
    contents.on('will-navigate', (event) => {
      if (isTornUrl(event.url)) {
        event.preventDefault()
        options.onTorn(event.url)
        return
      }
      if (!isWebUrl(event.url)) {
        event.preventDefault()
        if (/^mailto:/i.test(event.url)) void shell.openExternal(event.url)
      }
    })
    contents.on('did-navigate', (_event, url) => {
      if (isWebUrl(url)) options.onVisit(url, contents.getTitle())
      report()
    })
    contents.on('page-title-updated', (_event, title) => {
      options.onTitle(contents.getURL(), title)
      report()
    })
    for (const name of ['did-start-loading', 'did-stop-loading', 'did-navigate-in-page'] as const) contents.on(name as 'did-stop-loading', report)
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
  }

  return {
    state,
    load(url: string): void {
      if (isTornUrl(url)) {
        options.onTorn(url)
        return
      }
      if (!isWebUrl(url)) return
      view ??= create()
      void view.webContents.loadURL(url).catch(() => undefined)
      place()
      report()
    },
    act(action: WebAction): void {
      if (!view) return
      const contents = view.webContents
      if (action === 'back' && contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack()
      if (action === 'forward' && contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward()
      if (action === 'reload') contents.reload()
      if (action === 'stop') contents.stop()
      if (action === 'external' && isWebUrl(contents.getURL())) void shell.openExternal(contents.getURL())
    },
    setBounds(next: GameBounds | null): void {
      bounds = next
      place()
    },
    async clearData(): Promise<void> {
      await session.fromPartition(PARTITION).clearStorageData()
      await session.fromPartition(PARTITION).clearCache()
    }
  }
}
