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
  type TornPage
} from '@app/shared'
import {
  app,
  BrowserWindow,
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
import { createGame, type Shortcut } from './game'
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
const SERVER_URL = import.meta.env.MAIN_VITE_SERVER_URL ?? 'http://127.0.0.1:8787'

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

const game = createGame({
  owner: () => windows.main,
  zoom: () => settings.zoom,
  onState: (state) => windows.main?.webContents.send('game', state),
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
  applyLoginItem(settings.launchAtLogin)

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
      return null
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not save the key'
    }
  })
  ipcMain.handle('key:clear', async () => {
    await secrets.set('apiKey', null)
    await connect()
  })
  ipcMain.handle('account:status', () => account.status())
  ipcMain.handle('account:request', (_event, email: unknown) =>
    typeof email === 'string' ? account.requestCode(email) : 'That email address does not look right'
  )
  ipcMain.handle('account:verify', (_event, email: unknown, code: unknown) =>
    typeof email === 'string' && typeof code === 'string' ? account.verify(email, code) : 'That code is not right'
  )
  ipcMain.handle('account:signOut', () => account.signOut())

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
    checkReminders(windows.main?.isVisible() === true)
  })
  setInterval(() => checkReminders(false), REMINDER_CHECK_MS)
  setTimeout(() => void checkPremium().catch((error) => console.error(error)), 30_000)
  setInterval(() => void checkPremium().catch((error) => console.error(error)), PREMIUM_CHECK_MS)
  setTimeout(() => void checkFeed().catch((error) => console.error(error)), 5_000)
  setInterval(() => void checkFeed().catch((error) => console.error(error)), FEED_CHECK_MINUTES * 60_000)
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
