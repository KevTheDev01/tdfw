import {
  ALERT_IDS,
  ALERT_LABELS,
  ALERT_TARGETS,
  APP,
  APP_PAGES,
  CHAIN_POLL_SECONDS,
  FEED_CHECK_MINUTES,
  GAME_ACTIONS,
  POLL_SECONDS_OPTIONS,
  PREMIUM_WARN_DAYS,
  REMINDER_LIMITS,
  REMINDER_TARGETS,
  SOUNDS,
  TORN_PAGES,
  walletLimit,
  ZOOM_LEVELS,
  type ActivityEntry,
  type ActivityKind,
  type AlertId,
  type AlertSetting,
  type AppPage,
  type AppSettings,
  type Notebook,
  type TornStatus,
  type FeedResponse,
  type GameAction,
  type PollSeconds,
  type Reminder,
  type Snapshot,
  type Sound,
  type TornPage,
  type ToolsState,
  type InstalledScript,
  type HireState,
  type UpdateInfo,
  type WebState,
  type StockResponse,
  type ForumBoard,
  PRICE_WATCH_LIMIT,
  RESTOCK_WATCH_LIMIT,
  TEMPLATE_LIMIT,
  INSTALLED_LIMIT,
  WEB_ACTIONS,
  FORUM_BOARDS,
  COUNTRY_INFO,
  TICKETS,
  composeUrl,
  fillTemplate,
  webAddress,
  type WebAction,
  type Ticket,
  type CountryCode,
  type InGameWar,
  sellOptions,
  sortTargets,
  travelRows,
  warEta
} from '@app/shared'
import {
  app,
  BrowserWindow,
  clipboard,
  ipcMain,
  Menu,
  nativeImage,
  nativeTheme,
  Notification,
  safeStorage,
  screen,
  shell,
  Tray,
  type BrowserWindowConstructorOptions,
  type WebPreferences
} from 'electron'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import appIcon from '../../resources/icon.png?asset'
import trayIcon from '../../resources/tray.png?asset'
import { createAccountClient } from './account/client'
import { catchUp, evaluateAlerts } from './alerts/engine'
import { cleanFeed, pendingPosts } from './feed'
import { createBrowser } from './browser'
import { createGame, type Shortcut } from './game'
import { installable } from './scripts'
import { ToolsEngine, message as toolMessage } from './tools/engine'
import { cleanHireFilter, cleanTemplate, loadScripts, loadTools, retitleSite, saveScripts, saveTools, visitSite } from './tools/store'
import { ToolsTornApi } from './tools/torn'
import { createUpdater } from './update'
import { readJson, writeJson } from './store/file'
import { Poller } from './poller'
import { arm, cleanDraft, createReminder, dueReminders, markFired } from './reminders/schedule'
import { addActivity, loadActivity, markSeen, saveActivity } from './store/activity'
import { addDaily, forDay, loadNotebook, removeDaily, saveNotebook, toggleDaily } from './store/notebook'
import { loadReminders, saveReminders } from './store/reminders'
import { isTornApiKey, SecretStore } from './store/secrets'
import { cleanBookmarks, cleanGeneralPatch, loadSettings, saveSettings } from './store/settings'
import { dayKey } from './reminders/schedule'
import { deliveryPlan } from './time'
import { TornApiClient, TornApiError } from './torn/api'
import { MockTornClient } from './torn/mock'
import { cleanBounds, cleanLink } from './torn/urls'
import { WarEngine } from './war/engine'
import { createRoomClient } from './war/room'
import { WarTornApi } from './war/torn'

type Route = 'main' | 'tray' | 'sound'

interface Delivery {
  kind: ActivityKind
  title: string
  body: string
  sticky: boolean
  sound: Sound
  link: string | null
}

const TRAY_SIZE = { width: 320, height: 420 }
const REMINDER_CHECK_MS = 15_000
const PREMIUM_CHECK_MS = 6 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const SERVER_URL = import.meta.env.MAIN_VITE_SERVER_URL || 'https://tdfw-api.hexly.nexus'

app.setName(APP.name)

const startHidden = process.argv.includes('--hidden')

let settings: AppSettings
let reminders: Reminder[] = []
let activity: ActivityEntry[] = []
let feed: FeedResponse | null = null
let notebook: Notebook
let tornStatus: TornStatus = { state: 'off' }
let pendingTarget = false
let pendingPage: AppPage | null = null
let quitting = false
let tray: Tray | null = null
let onMainShown = (): void => undefined
const windows: Partial<Record<Route, BrowserWindow>> = {}

function background(): string {
  return nativeTheme.shouldUseDarkColors ? '#1a1a1a' : '#f0f0f0'
}

function titleBar(): { color: string; symbolColor: string; height: number } {
  return nativeTheme.shouldUseDarkColors
    ? { color: '#202020', symbolColor: '#ececec', height: 44 }
    : { color: '#f7f7f7', symbolColor: '#1b1b1b', height: 44 }
}

function createWindow(
  route: Route,
  options: BrowserWindowConstructorOptions,
  extra: WebPreferences = {}
): BrowserWindow {
  const win = new BrowserWindow({
    ...options,
    show: false,
    backgroundColor: background(),
    icon: appIcon,
    title: APP.name,
    webPreferences: {
      ...extra,
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (event, url) => {
    const current = win.webContents.getURL()
    const sameOrigin = current !== '' && new URL(url).origin === new URL(current).origin
    if (!sameOrigin) event.preventDefault()
  })
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(`${devUrl}#/${route}`)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash: `/${route}` })
  windows[route] = win
  win.on('closed', () => {
    delete windows[route]
  })
  return win
}

function showMain(): void {
  const existing = windows.main
  if (existing) {
    const wasHidden = !existing.isVisible()
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    if (wasHidden) onMainShown()
    return
  }
  const win = createWindow('main', {
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 560,
    titleBarStyle: 'hidden',
    titleBarOverlay: titleBar()
  })
  win.on('app-command', (_event, command) => {
    if (command === 'browser-backward') game.act('back')
    if (command === 'browser-forward') game.act('forward')
  })
  win.once('ready-to-show', () => {
    win.show()
    onMainShown()
  })
  win.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    win.hide()
  })
}

function openPage(page: AppPage): void {
  pendingPage = page
  showMain()
  windows.main?.webContents.send('page', page)
}

function toggleTrayWindow(): void {
  if (!tray) return
  const existing = windows.tray
  if (existing?.isVisible()) {
    existing.hide()
    return
  }
  const win =
    existing ??
    createWindow('tray', {
      ...TRAY_SIZE,
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false
    })
  if (!existing) win.on('blur', () => win.hide())
  const icon = tray.getBounds()
  const area = screen.getDisplayMatching(icon).workArea
  const wantedX = Math.round(icon.x + icon.width / 2 - TRAY_SIZE.width / 2)
  const x = Math.min(Math.max(wantedX, area.x + 8), area.x + area.width - TRAY_SIZE.width - 8)
  const below = icon.y < area.y + area.height / 2
  const y = below ? icon.y + icon.height + 8 : icon.y - TRAY_SIZE.height - 8
  win.setPosition(x, Math.min(Math.max(y, area.y + 8), area.y + area.height - TRAY_SIZE.height - 8))
  win.show()
  win.focus()
}

function broadcast(channel: string, value: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, value)
  }
}

function stepZoom(direction: 1 | -1): number | null {
  const current = game.state().zoom
  const levels = [...ZOOM_LEVELS]
  const next = direction > 0 ? levels.find((level) => level > current + 0.001) : [...levels].reverse().find((level) => level < current - 0.001)
  return next ?? current
}

let onZoom = (_zoom: number | null): void => undefined
let tools: ToolsState
let scripts: InstalledScript[] = []
let toolsTimer: ReturnType<typeof setTimeout> | null = null
let toolsPath = ''
let scriptsPath = ''

function setTools(patch: Partial<ToolsState>): ToolsState {
  tools = { ...tools, ...patch }
  broadcast('tools', tools)
  if (toolsTimer) clearTimeout(toolsTimer)
  toolsTimer = setTimeout(() => void saveTools(toolsPath, tools).catch((error) => console.error(error)), 400)
  return tools
}

async function setScripts(next: InstalledScript[]): Promise<InstalledScript[]> {
  scripts = next
  broadcast('scripts', scripts)
  await saveScripts(scriptsPath, scripts)
  return scripts
}

function openWeb(url: string): void {
  pendingPage = 'browser'
  showMain()
  windows.main?.webContents.send('page', 'browser')
  web.load(url)
}

const web = createBrowser({
  owner: () => windows.main,
  onState: (state: WebState) => windows.main?.webContents.send('web', state),
  onVisit: (url, title) => {
    setTools({ sites: visitSite(tools.sites, url, title, Date.now()), lastUrl: url })
  },
  onTitle: (url, title) => {
    setTools({ sites: retitleSite(tools.sites, url, title) })
  },
  onTorn: (url) => openLink(url)
})

const game = createGame({
  owner: () => windows.main,
  zoom: () => settings.zoom,
  onState: (state) => windows.main?.webContents.send('game', state),
  scripts: () => scripts,
  preload: join(__dirname, '../preload/game.js'),
  onExternal: (url) => openWeb(url),
  onShortcut: (shortcut: Shortcut) => {
    if (shortcut === 'zoom-in') return onZoom(stepZoom(1))
    if (shortcut === 'zoom-out') return onZoom(stepZoom(-1))
    if (shortcut === 'zoom-reset') return onZoom(null)
    windows.main?.webContents.focus()
    windows.main?.webContents.send('shortcut', shortcut)
  }
})

function openLink(link: string | null): void {
  showMain()
  if (!link) return
  pendingTarget = true
  windows.main?.webContents.send('navigate', link)
  game.load(link)
}

function openArgs(argv: string[]): void {
  const page = argv.find((arg) => arg.startsWith('--open='))?.slice('--open='.length)
  if (page && page in TORN_PAGES) openLink(TORN_PAGES[page as TornPage].url)
}

function pageLink(page: TornPage | null): string | null {
  return page ? TORN_PAGES[page].url : null
}

function applyLoginItem(on: boolean): void {
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: on, args: ['--hidden'] })
}

function cleanAlertPatch(patch: unknown): Partial<AlertSetting> {
  if (typeof patch !== 'object' || patch === null) return {}
  const raw = patch as Record<string, unknown>
  const clean: Partial<AlertSetting> = {}
  if (typeof raw.on === 'boolean') clean.on = raw.on
  if (typeof raw.sticky === 'boolean') clean.sticky = raw.sticky
  if (SOUNDS.includes(raw.sound as Sound)) clean.sound = raw.sound as Sound
  return clean
}

async function start(): Promise<void> {
  Menu.setApplicationMenu(null)
  app.setAppUserModelId(`app.${APP.id}.desktop`)
  const dataDir = app.getPath('userData')
  const settingsPath = join(dataDir, 'settings.json')
  const remindersPath = join(dataDir, 'reminders.json')
  const activityPath = join(dataDir, 'activity.json')
  const notebookPath = join(dataDir, 'notebook.json')
  settings = await loadSettings(settingsPath)
  reminders = await loadReminders(remindersPath)
  activity = await loadActivity(activityPath)
  notebook = await loadNotebook(notebookPath)
  toolsPath = join(dataDir, 'tools.json')
  scriptsPath = join(dataDir, 'scripts.json')
  const itemsPath = join(dataDir, 'items-cache.json')
  tools = await loadTools(toolsPath)
  scripts = await loadScripts(scriptsPath)
  applyLoginItem(settings.launchAtLogin)
  nativeTheme.themeSource = settings.theme

  const secrets = new SecretStore(join(dataDir, 'secrets.bin'), {
    available: () => safeStorage.isEncryptionAvailable(),
    encrypt: (text) => safeStorage.encryptString(text),
    decrypt: (data) => safeStorage.decryptString(data)
  })

  const account = createAccountClient({
    baseUrl: () => SERVER_URL,
    getToken: () => secrets.get('sessionToken'),
    setToken: (token) => secrets.set('sessionToken', token)
  })

  async function updateSettings(next: AppSettings): Promise<AppSettings> {
    settings = next
    broadcast('settings', settings)
    await saveSettings(settingsPath, settings)
    return settings
  }

  let notesTimer: ReturnType<typeof setTimeout> | null = null

  function setNotebook(next: Notebook, announce = true): Notebook {
    notebook = next
    if (announce) broadcast('notebook', notebook)
    if (notesTimer) clearTimeout(notesTimer)
    notesTimer = setTimeout(() => void saveNotebook(notebookPath, notebook).catch((error) => console.error(error)), 400)
    return notebook
  }

  function setTornStatus(next: TornStatus): void {
    tornStatus = next
    broadcast('torn', tornStatus)
  }

  onZoom = (zoom) => {
    void updateSettings({ ...settings, zoom }).then(() => game.refreshZoom())
  }

  function setActivity(next: ActivityEntry[]): ActivityEntry[] {
    if (next === activity) return activity
    activity = next
    broadcast('activity', activity)
    void saveActivity(activityPath, activity).catch((error) => console.error(error))
    return activity
  }

  async function setReminders(next: Reminder[]): Promise<Reminder[]> {
    reminders = next
    broadcast('reminders', reminders)
    await saveReminders(remindersPath, reminders)
    return reminders
  }

  function deliver(item: Delivery, force = false): void {
    const now = Date.now()
    const { log, quiet } = deliveryPlan(item.kind, force, settings.quiet, now)
    if (log) setActivity(
      addActivity(activity, {
        id: randomUUID(),
        kind: item.kind,
        title: item.title,
        body: item.body,
        at: now,
        link: item.link,
        seen: false,
        quiet
      })
    )
    if (quiet) return
    if (Notification.isSupported()) {
      const notification = new Notification({
        title: item.title,
        body: item.body,
        silent: true,
        timeoutType: item.sticky ? 'never' : 'default'
      })
      notification.on('click', () => openLink(item.link))
      notification.show()
    }
    const main = windows.main
    if (main && !main.isDestroyed() && !main.isFocused()) main.flashFrame(true)
    if (item.sound !== 'none') windows.sound?.webContents.send('sound', item.sound)
  }

  let pollMs = settings.pollSeconds * 1000

  function wantedPollMs(snapshot: Snapshot | null): number {
    const chaining = snapshot !== null && snapshot.chain.timeoutAt !== null && snapshot.chain.timeoutAt > snapshot.at
    const seconds = chaining ? Math.min(CHAIN_POLL_SECONDS, settings.pollSeconds) : settings.pollSeconds
    return seconds * 1000
  }

  const practice = process.env.TDFW_PRACTICE
  const profile = practice === 'newbie' ? 'newbie' : 'regular'
  const poller = new Poller(null, {
    intervalMs: pollMs,
    onSnapshot: (next, prev) => {
      broadcast('snapshot', next)
      const limits = {
        walletWarnAt: walletLimit(settings.walletWarnAt, next.level),
        chainWarnSeconds: settings.chainWarnSeconds
      }
      if (!prev) {
        const summary = catchUp(next, settings.alerts, limits)
        if (summary) deliver({ kind: 'catch_up', title: summary.title, body: summary.body, link: pageLink(summary.target), sticky: true, sound: 'chime' })
      }
      for (const alert of evaluateAlerts(prev, next, settings.alerts, limits)) {
        deliver({ kind: alert.id, title: alert.title, body: alert.body, sticky: alert.sticky, sound: alert.sound, link: pageLink(alert.target) })
      }
      if (!next.practice && tornStatus.state !== 'ok') setTornStatus({ state: 'ok', name: next.name, id: next.playerId ?? 0 })
      void toolsEngine.onSnapshot(next).catch(() => undefined)
      const wanted = wantedPollMs(next)
      if (wanted !== pollMs) {
        pollMs = wanted
        poller.setIntervalMs(pollMs)
      }
    },
    onError: (error) => {
      if (error instanceof TornApiError && error.keyGone) {
        poller.setClient(null)
        broadcast('snapshot', null)
        void secrets.set('apiKey', null).catch((problem) => console.error(problem))
        setTornStatus({ state: 'error', message: `Torn said: ${error.message}. The key was removed, so add a new one.`, keyRemoved: true })
        return
      }
      const message = error instanceof TornApiError ? `Torn said: ${error.message}` : 'Could not reach Torn. Trying again shortly.'
      setTornStatus({ state: 'error', message, keyRemoved: false })
    }
  })

  async function connect(): Promise<void> {
    if (practice) {
      poller.setClient(new MockTornClient({ scale: 20, profile }))
      setTornStatus({ state: 'practice' })
      poller.start()
      return
    }
    const key = await secrets.get('apiKey')
    poller.setClient(key ? new TornApiClient(key) : null)
    broadcast('snapshot', null)
    setTornStatus(key ? { state: 'checking' } : { state: 'off' })
    if (key) poller.start()
  }

  const war = new WarEngine({
    api: async () => {
      if (practice) return null
      const key = await secrets.get('apiKey')
      return key ? new WarTornApi(key) : null
    },
    key: () => secrets.get('apiKey'),
    room: createRoomClient(() => SERVER_URL),
    joined: () => settings.warJoined,
    onState: (state) => {
      broadcast('war', state)
    },
    onAlert: (alert) => {
      const setting = settings.alerts[alert.kind]
      if (!setting.on) return
      deliver({ kind: alert.kind, title: alert.title, body: alert.body, sticky: setting.sticky, sound: setting.sound, link: alert.link })
    }
  })

  const toolsApi = async (): Promise<ToolsTornApi | null> => {
    if (practice) return null
    const key = await secrets.get('apiKey')
    return key ? new ToolsTornApi(key) : null
  }

  const toolsEngine = new ToolsEngine({
    api: toolsApi,
    stocks: async () => (await account.call<StockResponse>('GET', '/travel/stocks')).data,
    state: () => tools,
    update: (patch) => void setTools(patch),
    loadItems: async () => {
      const raw = (await readJson(itemsPath)) as { at?: unknown; items?: unknown } | null
      return raw && typeof raw.at === 'number' && Array.isArray(raw.items) ? { at: raw.at, items: raw.items as never } : null
    },
    saveItems: (cache) => writeJson(itemsPath, cache),
    onAlert: (alert) => {
      const setting = settings.alerts[alert.kind]
      if (!setting.on) return
      deliver({ kind: alert.kind, title: alert.title, body: alert.body, sticky: setting.sticky, sound: setting.sound, link: alert.link })
    },
    onHire: (state: HireState) => broadcast('hire', state),
    onHireDone: (found) => deliver({ kind: 'tool', title: 'Employee search finished', body: found > 0 ? `Found ${found} player${found === 1 ? '' : 's'} who fit. Open Tools, Hire to see them.` : 'Nobody fitted this time. Try a wider range.', sticky: false, sound: 'chime', link: null }),
    playerId: () => poller.latest?.playerId ?? (tornStatus.state === 'ok' ? tornStatus.id : null)
  })

  async function guard<T>(work: () => Promise<T>): Promise<{ data: T | null; error: string | null }> {
    try {
      return { data: await work(), error: null }
    } catch (error) {
      return { data: null, error: error instanceof Error && !(error.name === 'TornApiError') && !('code' in error) ? error.message : toolMessage(error) }
    }
  }

  function cleanId(raw: unknown): number | null {
    return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw < 100_000_000 ? raw : null
  }

  const updater = createUpdater({
    current: app.getVersion(),
    packaged: app.isPackaged,
    onChange: (next: UpdateInfo | null) => broadcast('update', next),
    beforeInstall: () => {
      quitting = true
    }
  })

  function cleanTargetId(raw: unknown): number | null {
    return typeof raw === 'number' && Number.isInteger(raw) && raw > 0 && raw < 100_000_000 ? raw : null
  }

  function cleanCap(raw: unknown, max: number): number | null {
    return typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= max ? raw : null
  }

  function checkReminders(startup: boolean): void {
    const now = Date.now()
    const due = dueReminders(reminders, now, startup, poller.latest)
    if (due.length === 0) return
    for (const reminder of due) {
      deliver({
        kind: 'reminder',
        title: 'Reminder',
        body: reminder.text,
        sticky: true,
        sound: 'chime',
        link: reminder.link ?? pageLink(REMINDER_TARGETS[reminder.onlyIf])
      })
    }
    void setReminders(markFired(reminders, due, now)).catch((error) => console.error(error))
  }

  async function checkPremium(): Promise<void> {
    const status = await account.status()
    const until = status.me?.premiumUntil
    if (!until || status.me?.premiumLifetime || settings.premiumWarnedFor === until) return
    const left = new Date(until).getTime() - Date.now()
    if (left <= 0 || left > PREMIUM_WARN_DAYS * DAY_MS) return
    deliver({
      kind: 'premium',
      title: 'Premium ends soon',
      body: `Your premium runs out on ${new Date(until).toLocaleDateString()}. Send Xanax with your link code to keep it.`,
      sticky: true,
      sound: 'chime',
      link: null
    })
    await updateSettings({ ...settings, premiumWarnedFor: until })
  }

  async function checkFeed(): Promise<void> {
    const next = cleanFeed(await account.feed())
    if (!next) return
    feed = next
    if (settings.seenUpdateId === null) await updateSettings({ ...settings, seenUpdateId: next.update?.id ?? 0 })
    const post = pendingPosts(feed, settings).announcement
    broadcast('feed', pendingPosts(feed, settings))
    if (!post || post.id === settings.notifiedAnnouncementId) return
    await updateSettings({ ...settings, notifiedAnnouncementId: post.id })
    deliver({ kind: 'announcement', title: post.title, body: post.body.slice(0, 200), sticky: false, sound: 'chime', link: null })
  }

  ipcMain.handle('feed:get', () => pendingPosts(feed, settings))
  ipcMain.handle('feed:dismiss', async (_event, id: unknown, ok: unknown) => {
    const { announcement, update } = pendingPosts(feed, settings)
    if (announcement && announcement.id === id) {
      if (ok === true) void account.ok(announcement.id)
      await updateSettings({ ...settings, seenAnnouncementId: announcement.id })
    } else if (update && update.id === id) {
      await updateSettings({ ...settings, seenUpdateId: update.id })
    }
    broadcast('feed', pendingPosts(feed, settings))
  })
  ipcMain.handle('game:get', () => game.state())
  ipcMain.handle('game:bounds', (event, raw: unknown) => {
    if (event.sender === windows.main?.webContents) game.setBounds(cleanBounds(raw))
  })
  ipcMain.handle('game:act', (_event, action: unknown) => {
    if (GAME_ACTIONS.includes(action as GameAction)) game.act(action as GameAction)
  })
  ipcMain.handle('snapshot:get', () => poller.latest)
  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:setAlert', (_event, id: unknown, patch: unknown) => {
    if (!ALERT_IDS.includes(id as AlertId)) return settings
    const alertId = id as AlertId
    const alerts = { ...settings.alerts, [alertId]: { ...settings.alerts[alertId], ...cleanAlertPatch(patch) } }
    return updateSettings({ ...settings, alerts })
  })
  ipcMain.handle('settings:setPoll', (_event, seconds: unknown) => {
    if (!POLL_SECONDS_OPTIONS.includes(seconds as PollSeconds)) return settings
    settings = { ...settings, pollSeconds: seconds as PollSeconds }
    pollMs = wantedPollMs(poller.latest)
    poller.setIntervalMs(pollMs)
    return updateSettings(settings)
  })
  ipcMain.handle('settings:patch', async (_event, raw: unknown) => {
    const patch = cleanGeneralPatch(raw)
    if (patch.launchAtLogin !== undefined) applyLoginItem(patch.launchAtLogin)
    const next = await updateSettings({ ...settings, ...patch })
    if (patch.zoom !== undefined) game.refreshZoom()
    if (patch.theme !== undefined) nativeTheme.themeSource = patch.theme
    if (patch.inGame !== undefined) game.reload()
    return next
  })
  ipcMain.handle('settings:setAllAlerts', (_event, raw: unknown) => {
    const patch = cleanAlertPatch(raw)
    const alerts = { ...settings.alerts }
    for (const id of ALERT_IDS) alerts[id] = { ...alerts[id], ...patch }
    return updateSettings({ ...settings, alerts })
  })
  ipcMain.handle('bookmark:add', () => {
    const page = game.current()
    if (!page) return settings
    const title = page.title.replace(/\s*\|\s*TORN\s*$/i, '').trim() || 'Torn'
    const bookmarks = cleanBookmarks([...settings.bookmarks, { title, url: page.url }]) ?? settings.bookmarks
    return updateSettings({ ...settings, bookmarks })
  })
  ipcMain.handle('bookmark:menu', (event, index: unknown) => {
    const position = typeof index === 'number' ? index : -1
    const bookmark = settings.bookmarks[position]
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!bookmark || !win) return
    const move = (to: number): void => {
      const list = [...settings.bookmarks]
      const [item] = list.splice(position, 1)
      if (!item) return
      list.splice(Math.max(0, Math.min(list.length, to)), 0, item)
      void updateSettings({ ...settings, bookmarks: list })
    }
    Menu.buildFromTemplate([
      { label: 'Open', click: () => openLink(bookmark.url) },
      { label: 'Open in browser', click: () => void shell.openExternal(bookmark.url) },
      { type: 'separator' },
      { label: 'Move left', enabled: position > 0, click: () => move(position - 1) },
      { label: 'Move right', enabled: position < settings.bookmarks.length - 1, click: () => move(position + 1) },
      { type: 'separator' },
      { label: 'Remove', click: () => void updateSettings({ ...settings, bookmarks: settings.bookmarks.filter((_item, i) => i !== position) }) }
    ]).popup({ window: win })
  })
  ipcMain.handle('link:open', (_event, raw: unknown) => openLink(cleanLink(raw)))
  ipcMain.handle('link:current', () => game.current())
  ipcMain.handle('torn:status', () => tornStatus)
  ipcMain.handle('notebook:get', () => setNotebook(forDay(notebook, dayKey(Date.now(), 'tct'))))
  ipcMain.handle('notebook:notes', (_event, text: unknown) => {
    if (typeof text === 'string') setNotebook({ ...notebook, notes: text.slice(0, 20_000) }, false)
  })
  ipcMain.handle('notebook:toggle', (_event, id: unknown, done: unknown) => {
    if (typeof id === 'string' && typeof done === 'boolean') setNotebook(toggleDaily(notebook, id, done, dayKey(Date.now(), 'tct')))
  })
  ipcMain.handle('notebook:add', (_event, text: unknown) => {
    if (typeof text === 'string') setNotebook(addDaily(notebook, randomUUID(), text))
  })
  ipcMain.handle('notebook:remove', (_event, id: unknown) => {
    if (typeof id === 'string') setNotebook(removeDaily(notebook, id))
  })
  ipcMain.handle('alerts:test', (_event, id: unknown) => {
    if (!ALERT_IDS.includes(id as AlertId)) return
    const alertId = id as AlertId
    const setting = settings.alerts[alertId]
    deliver(
      {
        kind: 'test',
        title: ALERT_LABELS[alertId],
        body: 'This is a test. The real one looks and sounds like this.',
        sticky: setting.sticky,
        sound: setting.sound,
        link: pageLink(ALERT_TARGETS[alertId])
      },
      true
    )
  })
  ipcMain.handle('sound:play', (_event, sound: unknown) => {
    if (SOUNDS.includes(sound as Sound) && sound !== 'none') windows.sound?.webContents.send('sound', sound)
  })
  ipcMain.handle('activity:list', () => activity)
  ipcMain.handle('activity:seen', () => setActivity(markSeen(activity)))
  ipcMain.handle('activity:clear', () => setActivity([]))
  ipcMain.handle('navigate:take', () => {
    const target = pendingTarget
    pendingTarget = false
    return target
  })
  ipcMain.handle('page:take', () => {
    const page = pendingPage
    pendingPage = null
    return page
  })
  ipcMain.handle('page:open', (_event, page: unknown) => {
    if (APP_PAGES.includes(page as AppPage)) openPage(page as AppPage)
  })
  ipcMain.handle('navigate:go', (_event, target: unknown) => {
    if (typeof target === 'string' && target in TORN_PAGES) openLink(TORN_PAGES[target as TornPage].url)
  })
  ipcMain.handle('reminders:list', () => reminders)
  ipcMain.handle('reminders:add', async (_event, raw: unknown) => {
    const draft = cleanDraft(raw)
    if (!draft) return `Write what to remind you about, up to ${REMINDER_LIMITS.textLength} characters, and pick a time`
    if (reminders.length >= REMINDER_LIMITS.count) return `You can have up to ${REMINDER_LIMITS.count} reminders`
    await setReminders([...reminders, createReminder(draft, randomUUID(), Date.now())])
    return null
  })
  ipcMain.handle('reminders:toggle', (_event, id: unknown, on: unknown) => {
    if (typeof on !== 'boolean') return reminders
    const now = Date.now()
    return setReminders(
      reminders.map((reminder) => (reminder.id === id ? (on ? arm({ ...reminder, on }, now) : { ...reminder, on }) : reminder))
    )
  })
  ipcMain.handle('reminders:remove', (_event, id: unknown) =>
    setReminders(reminders.filter((reminder) => reminder.id !== id))
  )
  ipcMain.handle('window:open', (_event, name: unknown) => {
    if (name === 'settings') openPage('settings')
    else showMain()
  })
  ipcMain.handle('key:has', async () => (await secrets.get('apiKey')) !== null)
  ipcMain.handle('key:set', async (_event, key: unknown) => {
    if (typeof key !== 'string' || !isTornApiKey(key.trim())) return 'A Torn API key is 16 letters and numbers'
    try {
      await secrets.set('apiKey', key.trim())
      await connect()
      war.restart()
      toolsEngine.forget()
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not save the key'
    }
  })
  ipcMain.handle('key:clear', async () => {
    await secrets.set('apiKey', null)
    await connect()
    war.restart()
    toolsEngine.forget()
  })
  ipcMain.handle('account:status', () => account.status())
  ipcMain.handle('account:request', (_event, email: unknown) =>
    typeof email === 'string' ? account.requestCode(email) : 'That email address does not look right'
  )
  ipcMain.handle('account:verify', (_event, email: unknown, code: unknown) =>
    typeof email === 'string' && typeof code === 'string' ? account.verify(email, code) : 'That code is not right'
  )
  ipcMain.handle('account:signOut', () => account.signOut())
  ipcMain.handle('war:get', () => war.current)
  ipcMain.handle('war:join', async (_event, on: unknown) => {
    await updateSettings({ ...settings, warJoined: on === true })
    war.restart()
  })
  ipcMain.handle('war:claim', (_event, id: unknown) => {
    const targetId = cleanTargetId(id)
    return targetId ? war.claim(targetId) : 'That target is not valid.'
  })
  ipcMain.handle('war:release', (_event, id: unknown) => {
    const targetId = cleanTargetId(id)
    return targetId ? war.release(targetId) : 'That target is not valid.'
  })
  ipcMain.handle('war:terms', (_event, raw: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const note = typeof source.note === 'string' ? source.note.replace(/\s+/g, ' ').trim().slice(0, 300) : ''
    return war.setTerms({ hitCap: cleanCap(source.hitCap, 10_000), scoreCap: cleanCap(source.scoreCap, 10_000_000), note })
  })
  ipcMain.handle('war:report', () => war.report())

  ipcMain.handle('update:get', () => updater.current)
  ipcMain.handle('update:open', () => {
    if (updater.current) void shell.openExternal(updater.current.url)
  })
  ipcMain.handle('update:install', () => updater.install())
  ipcMain.handle('tools:get', () => tools)
  ipcMain.handle('items:list', () => guard(() => toolsEngine.itemList()))
  ipcMain.handle('items:quote', (_event, id: unknown) => {
    const itemId = cleanId(id)
    return itemId ? guard(() => toolsEngine.quote(itemId)) : { data: null, error: 'That item is not valid.' }
  })
  ipcMain.handle('items:owned', () => guard(async () => [...(await toolsEngine.owned())]))
  ipcMain.handle('watch:add', async (_event, raw: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const itemId = cleanId(source.itemId)
    const price = typeof source.price === 'number' && Number.isInteger(source.price) && source.price > 0 && source.price < 1e13 ? source.price : null
    if (!itemId || !price) return 'Pick an item and a price.'
    if (tools.watches.length >= PRICE_WATCH_LIMIT && !tools.watches.some((watch) => watch.itemId === itemId)) return `You can watch up to ${PRICE_WATCH_LIMIT} items. Remove one first.`
    const items = await toolsEngine.itemMap().catch(() => new Map())
    const name = items.get(itemId)?.name ?? (typeof source.name === 'string' ? source.name.slice(0, 80) : `Item ${itemId}`)
    const direction = source.direction === 'above' ? 'above' : 'below'
    setTools({ watches: [...tools.watches.filter((watch) => watch.itemId !== itemId), { itemId, name, price, direction, lastPrice: null, checkedAt: null, alertedAt: null }] })
    void toolsEngine.checkPrices().catch(() => undefined)
    return null
  })
  ipcMain.handle('watch:remove', (_event, id: unknown) => setTools({ watches: tools.watches.filter((watch) => watch.itemId !== id) }))
  ipcMain.handle('travel:stocks', (_event, force: unknown) => guard(() => toolsEngine.stocks(force === true)))
  ipcMain.handle('travel:capacity', () => guard(async () => {
    const capacity = await toolsEngine.capacity()
    setTools({ capacity })
    return capacity
  }))
  ipcMain.handle('travel:settings', (_event, raw: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const patch: Partial<ToolsState> = {}
    if (typeof source.ticket === 'string' && source.ticket in TICKETS) patch.ticket = source.ticket as Ticket
    if (typeof source.capacity === 'number' && Number.isInteger(source.capacity) && source.capacity >= 1 && source.capacity <= 1000) patch.capacity = source.capacity
    return setTools(patch)
  })
  ipcMain.handle('restock:toggle', (_event, raw: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const itemId = cleanId(source.itemId)
    if (!itemId || typeof source.country !== 'string' || !(source.country in COUNTRY_INFO)) return 'That item is not valid.'
    const country = source.country as CountryCode
    const exists = tools.restockWatches.some((watch) => watch.itemId === itemId && watch.country === country)
    if (exists) {
      setTools({ restockWatches: tools.restockWatches.filter((watch) => !(watch.itemId === itemId && watch.country === country)) })
      return null
    }
    if (tools.restockWatches.length >= RESTOCK_WATCH_LIMIT) return `You can watch up to ${RESTOCK_WATCH_LIMIT} restocks.`
    const name = typeof source.name === 'string' ? source.name.slice(0, 80) : `Item ${itemId}`
    setTools({ restockWatches: [...tools.restockWatches, { country, itemId, name, alertedFor: null }] })
    return null
  })
  ipcMain.handle('trips:clear', () => setTools({ trips: [] }))
  ipcMain.handle('template:save', (_event, raw: unknown) => {
    const template = cleanTemplate(raw)
    if (!template) return 'Give the template a name and a message.'
    const exists = tools.templates.some((item) => item.id === template.id)
    if (!exists && tools.templates.length >= TEMPLATE_LIMIT) return `You can keep up to ${TEMPLATE_LIMIT} templates.`
    setTools({ templates: exists ? tools.templates.map((item) => (item.id === template.id ? template : item)) : [...tools.templates, template] })
    return null
  })
  ipcMain.handle('template:remove', (_event, id: unknown) => setTools({ templates: tools.templates.filter((item) => item.id !== id) }))
  let mailPreset: { templateId: string | null; name: string | null; id: number | null } = { templateId: null, name: null, id: null }
  const quotes = new Map<number, { at: number; quote: Awaited<ReturnType<typeof toolsEngine.quote>> }>()

  function fromGame(event: Electron.IpcMainInvokeEvent): boolean {
    return game.isGame(event.sender)
  }

  function inGameWar(meId: number | null): InGameWar | null {
    const state = war.current
    if (!state.war) return null
    const now = Date.now()
    const claims = new Map(state.claims.map((claim) => [claim.targetId, claim]))
    const eta = warEta(state.war, now, state.leadPerHour)
    return {
      status: state.status,
      message: state.message,
      us: { name: state.war.us.name, score: state.war.us.score },
      them: { name: state.war.them.name, score: state.war.them.score },
      endsAt: eta.endsAt,
      targets: sortTargets(state.targets, now).map((target) => {
        const claim = claims.get(target.id)
        return { id: target.id, name: target.name, level: target.level, state: target.state, until: target.until, claimedBy: claim ? claim.byName : null, mine: claim !== undefined && claim.byId === meId }
      }),
      retals: state.retals.map((retal) => ({ attackerId: retal.attackerId, attackerName: retal.attackerName, victimName: retal.victimName, until: retal.until })),
      chain: state.chain
    }
  }

  ipcMain.handle('ingame:config', (event) => (fromGame(event) ? { on: settings.inGame } : { on: false }))
  ipcMain.handle('ingame:open', (event, page: unknown) => {
    if (!fromGame(event)) return
    const tabs: Record<string, AppPage> = { mail: 'tools', travel: 'tools', hire: 'tools', company: 'company', faction: 'faction', war: 'war' }
    const target = typeof page === 'string' ? tabs[page] : undefined
    if (!target) return
    if (target === 'tools') windows.main?.webContents.send('tools-tab', page)
    openPage(target)
  })
  ipcMain.handle('ingame:copy', (event, text: unknown) => {
    if (fromGame(event) && typeof text === 'string') clipboard.writeText(text.slice(0, 20_000))
  })
  ipcMain.handle('ingame:mail', (event, playerId: unknown) => {
    if (!fromGame(event)) return { templates: [], preset: mailPreset }
    const preset = mailPreset.id !== null && mailPreset.id === playerId ? mailPreset : { templateId: mailPreset.templateId, name: null, id: null }
    return { templates: tools.templates, preset }
  })
  ipcMain.handle('ingame:travel', async (event) => {
    if (!fromGame(event)) return { rows: [], capacity: 0, ticket: 'standard', error: null }
    try {
      const [stock, items] = await Promise.all([toolsEngine.stocks(), toolsEngine.itemMap()])
      const capacity = tools.capacity ?? 5
      const rows = travelRows(stock, items, capacity, tools.ticket, Date.now()).filter((row) => row.stockOnLanding > 0 && row.profitEach > 0).slice(0, 6)
      return { rows, capacity, ticket: tools.ticket, error: null }
    } catch (error) {
      return { rows: [], capacity: 0, ticket: tools.ticket, error: error instanceof Error ? error.message : 'Could not load travel stock.' }
    }
  })
  ipcMain.handle('ingame:item', async (event, id: unknown) => {
    const itemId = cleanId(id)
    if (!fromGame(event) || !itemId) return { item: null, lowest: null, options: [], watch: null, error: null }
    try {
      const item = (await toolsEngine.itemMap()).get(itemId) ?? null
      if (!item) return { item: null, lowest: null, options: [], watch: null, error: null }
      let cached = quotes.get(itemId)
      if (!cached || Date.now() - cached.at > 120_000) {
        cached = { at: Date.now(), quote: await toolsEngine.quote(itemId) }
        quotes.set(itemId, cached)
      }
      return { item, lowest: cached.quote.listings[0]?.price ?? null, options: sellOptions(item, cached.quote), watch: tools.watches.find((watch) => watch.itemId === itemId) ?? null, error: null }
    } catch (error) {
      return { item: null, lowest: null, options: [], watch: null, error: toolMessage(error) }
    }
  })
  ipcMain.handle('ingame:watch', async (event, id: unknown, price: unknown) => {
    const itemId = cleanId(id)
    if (!fromGame(event) || !itemId || typeof price !== 'number' || !Number.isInteger(price) || price <= 0 || price >= 1e13) return 'Enter a price.'
    if (tools.watches.length >= PRICE_WATCH_LIMIT && !tools.watches.some((watch) => watch.itemId === itemId)) return `You already watch ${PRICE_WATCH_LIMIT} items. Remove one in TDFW first.`
    const name = (await toolsEngine.itemMap().catch(() => new Map())).get(itemId)?.name ?? `Item ${itemId}`
    setTools({ watches: [...tools.watches.filter((watch) => watch.itemId !== itemId), { itemId, name, price, direction: 'below', lastPrice: null, checkedAt: null, alertedAt: null }] })
    return null
  })
  ipcMain.handle('ingame:company', async (event) => {
    if (!fromGame(event)) return { name: '', rating: 0, trend: 'unknown', advice: [], error: 'Not available.' }
    try {
      const report = await toolsEngine.companyReport(false)
      return { name: report.company.name, rating: report.company.rating, trend: report.outlook.trend, advice: report.advice.slice(0, 4), error: null }
    } catch (error) {
      return { name: '', rating: 0, trend: 'unknown', advice: [], error: error instanceof Error && !('code' in error) ? error.message : toolMessage(error) }
    }
  })
  ipcMain.handle('ingame:faction', async (event, attackOnly: unknown) => {
    if (!fromGame(event)) return { war: null, advice: [], error: null }
    const meId = poller.latest?.playerId ?? (tornStatus.state === 'ok' ? tornStatus.id : null)
    const warView = inGameWar(meId)
    if (warView || attackOnly === true) return { war: warView, advice: [], error: null }
    try {
      const report = await toolsEngine.factionReport(false)
      return { war: null, advice: report.advice.slice(0, 4), error: null }
    } catch (error) {
      return { war: null, advice: [], error: error instanceof Error && !('code' in error) ? error.message : toolMessage(error) }
    }
  })
  ipcMain.handle('ingame:claim', (event, id: unknown) => {
    const targetId = cleanId(id)
    return fromGame(event) && targetId ? war.claim(targetId) : null
  })
  ipcMain.handle('ingame:release', (event, id: unknown) => {
    const targetId = cleanId(id)
    return fromGame(event) && targetId ? war.release(targetId) : null
  })

  ipcMain.handle('mail:compose', (_event, raw: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const template = tools.templates.find((item) => item.id === source.templateId)
    const playerId = cleanId(source.playerId)
    const name = typeof source.name === 'string' ? source.name.replace(/[^\w -]/g, '').slice(0, 40) : ''
    if (!template || !playerId || !name) return 'Pick a template and a player.'
    clipboard.writeText(fillTemplate(template.body, { name, id: playerId }))
    mailPreset = { templateId: template.id, name, id: playerId }
    openLink(composeUrl(playerId))
    return null
  })
  ipcMain.handle('clipboard:write', (_event, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text.slice(0, 20_000))
  })
  ipcMain.handle('hire:get', () => toolsEngine.hireState)
  ipcMain.handle('hire:start', (_event, raw: unknown) => {
    const filter = cleanHireFilter(raw)
    setTools({ hireFilter: filter })
    void toolsEngine.startHire(filter)
  })
  ipcMain.handle('hire:stop', () => toolsEngine.stopHire())
  ipcMain.handle('company:load', (_event, force: unknown) => guard(() => toolsEngine.companyReport(force === true)))
  ipcMain.handle('faction:load', (_event, force: unknown) => guard(() => toolsEngine.factionReport(force === true)))
  ipcMain.handle('profile:open', (_event, id: unknown) => {
    const playerId = cleanId(id)
    if (playerId) openLink(`https://www.torn.com/profiles.php?XID=${playerId}`)
  })

  ipcMain.handle('forum:boards', () => account.call('GET', '/forum'))
  ipcMain.handle('forum:list', (_event, board: unknown, offset: unknown) => {
    if (!FORUM_BOARDS.includes(board as ForumBoard)) return { data: null, error: 'That board does not exist.' }
    const start = typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 ? offset : 0
    return account.call('GET', `/forum/${board as string}?offset=${start}`)
  })
  ipcMain.handle('forum:thread', (_event, id: unknown) => {
    const threadId = cleanId(id)
    return threadId ? account.call('GET', `/forum/thread/${threadId}`) : { data: null, error: 'That thread is gone.' }
  })
  ipcMain.handle('forum:post', (_event, board: unknown, title: unknown, body: unknown) => {
    if (!FORUM_BOARDS.includes(board as ForumBoard) || typeof title !== 'string' || typeof body !== 'string') return { data: null, error: 'Write a title and a message.' }
    return account.call('POST', `/forum/${board as string}`, { title: title.slice(0, 100), body: body.slice(0, 5000) }, true)
  })
  ipcMain.handle('forum:reply', (_event, id: unknown, body: unknown) => {
    const threadId = cleanId(id)
    if (!threadId || typeof body !== 'string') return { data: null, error: 'Write a reply first.' }
    return account.call('POST', `/forum/thread/${threadId}/reply`, { body: body.slice(0, 5000) }, true)
  })
  ipcMain.handle('account:torn', async () => {
    const key = await secrets.get('apiKey')
    if (!key) return { data: null, error: 'Add your Torn API key in Account first.' }
    return account.call('POST', '/me/torn', { key }, true)
  })
  ipcMain.handle('workshop:list', (_event, sort: unknown, query: unknown) => {
    const order = sort === 'new' ? 'new' : 'popular'
    const q = typeof query === 'string' ? query.slice(0, 60) : ''
    return account.call('GET', `/workshop?sort=${order}&q=${encodeURIComponent(q)}`)
  })
  ipcMain.handle('workshop:mine', () => account.call('GET', '/workshop/mine', undefined, true))
  ipcMain.handle('workshop:get', (_event, id: unknown) => {
    const scriptId = cleanId(id)
    return scriptId ? account.call('GET', `/workshop/${scriptId}`) : { data: null, error: 'That script is gone.' }
  })
  ipcMain.handle('workshop:submit', (_event, raw: unknown, id: unknown) => {
    const source = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {}
    const body = {
      name: typeof source.name === 'string' ? source.name.slice(0, 60) : '',
      description: typeof source.description === 'string' ? source.description.slice(0, 1000) : '',
      version: typeof source.version === 'string' ? source.version.slice(0, 20) : '',
      code: typeof source.code === 'string' ? source.code.slice(0, 200_000) : ''
    }
    const scriptId = cleanId(id)
    return scriptId ? account.call('PUT', `/workshop/${scriptId}`, body, true) : account.call('POST', '/workshop', body, true)
  })
  ipcMain.handle('scripts:list', () => scripts)
  ipcMain.handle('scripts:install', async (_event, id: unknown) => {
    const scriptId = cleanId(id)
    if (!scriptId) return 'That script is gone.'
    const { data, error } = await account.call<{ id: number; name: string; code: string }>('GET', `/workshop/${scriptId}`)
    if (!data) return error ?? 'That script is gone.'
    const key = `workshop-${scriptId}`
    const made = installable(data.code, { key, workshopId: scriptId, fallbackName: data.name, now: Date.now() })
    if (typeof made === 'string') return made
    const exists = scripts.some((script) => script.key === key)
    if (!exists && scripts.length >= INSTALLED_LIMIT) return `You can have up to ${INSTALLED_LIMIT} scripts.`
    await setScripts(exists ? scripts.map((script) => (script.key === key ? { ...made, on: script.on } : script)) : [...scripts, made])
    if (!exists) void account.call('POST', `/workshop/${scriptId}/install`)
    return null
  })
  ipcMain.handle('scripts:add', async (_event, code: unknown) => {
    if (typeof code !== 'string' || code.length > 400_000) return 'Paste the whole script.'
    if (scripts.length >= INSTALLED_LIMIT) return `You can have up to ${INSTALLED_LIMIT} scripts.`
    const made = installable(code, { key: `local-${randomUUID()}`, workshopId: null, fallbackName: 'My script', now: Date.now() })
    if (typeof made === 'string') return made
    await setScripts([...scripts, made])
    return null
  })
  ipcMain.handle('scripts:toggle', (_event, key: unknown, on: unknown) =>
    typeof on === 'boolean' ? setScripts(scripts.map((script) => (script.key === key ? { ...script, on } : script))) : scripts
  )
  ipcMain.handle('scripts:remove', (_event, key: unknown) => setScripts(scripts.filter((script) => script.key !== key)))

  ipcMain.handle('web:get', () => web.state())
  ipcMain.handle('web:bounds', (event, raw: unknown) => {
    if (event.sender === windows.main?.webContents) web.setBounds(cleanBounds(raw))
  })
  ipcMain.handle('web:go', (_event, input: unknown) => {
    const url = typeof input === 'string' ? webAddress(input.slice(0, 2000)) : null
    if (url) web.load(url)
  })
  ipcMain.handle('web:act', (_event, action: unknown) => {
    if (WEB_ACTIONS.includes(action as WebAction)) web.act(action as WebAction)
  })
  ipcMain.handle('web:resume', () => {
    if (!web.state().url && tools.lastUrl) web.load(tools.lastUrl)
  })
  ipcMain.handle('web:forget', (_event, url: unknown) => {
    if (typeof url === 'string') setTools({ sites: tools.sites.filter((site) => site.url !== url) })
    else setTools({ sites: [], lastUrl: null })
  })
  ipcMain.handle('web:clear', async () => {
    await web.clearData()
    setTools({ sites: [], lastUrl: null })
  })

  nativeTheme.on('updated', () => {
    const win = windows.main
    if (win && !win.isDestroyed()) {
      win.setTitleBarOverlay(titleBar())
      win.setBackgroundColor(background())
    }
  })

  tray = new Tray(nativeImage.createFromPath(trayIcon))
  tray.setToolTip(APP.name)
  tray.on('click', toggleTrayWindow)
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: `Open ${APP.name}`, click: showMain },
      { label: 'Settings', click: () => openPage('settings') },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true
          app.quit()
        }
      }
    ])
  )

  const sound = createWindow('sound', { width: 200, height: 120, skipTaskbar: true }, { autoplayPolicy: 'no-user-gesture-required' })
  let soundReady = false
  onMainShown = () => {
    if (soundReady) checkReminders(true)
  }
  sound.webContents.once('did-finish-load', () => {
    soundReady = true
    void connect().catch((error) => console.error(error))
    war.start()
    toolsEngine.start()
    checkReminders(windows.main?.isVisible() === true)
  })
  setInterval(() => checkReminders(false), REMINDER_CHECK_MS)
  setTimeout(() => void checkPremium().catch((error) => console.error(error)), 30_000)
  setInterval(() => void checkPremium().catch((error) => console.error(error)), PREMIUM_CHECK_MS)
  setTimeout(() => void checkFeed().catch((error) => console.error(error)), 5_000)
  setInterval(() => void checkFeed().catch((error) => console.error(error)), FEED_CHECK_MINUTES * 60_000)
  if (app.isPackaged) {
    setTimeout(() => void updater.check(), 30_000)
    setInterval(() => void updater.check(), 3 * 60 * 60 * 1000)
  }
  if (process.platform === 'win32') {
    const extra = app.isPackaged ? [] : [`"${app.getAppPath()}"`]
    app.setUserTasks(
      (['gym', 'crimes', 'items', 'travel', 'faction'] as const).map((page) => ({
        program: process.execPath,
        arguments: [...extra, `--open=${page}`].join(' '),
        title: TORN_PAGES[page].label,
        description: `Open ${TORN_PAGES[page].label} in ${APP.name}`,
        iconPath: process.execPath,
        iconIndex: 0
      }))
    )
  }
  if (!startHidden) showMain()
  openArgs(process.argv)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    showMain()
    openArgs(argv)
  })
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('window-all-closed', () => undefined)
  app.on('activate', showMain)
  void app.whenReady().then(start)
}
