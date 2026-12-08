import {
  ALERT_IDS,
  BOOKMARK_LIMIT,
  CHAIN_WARN_SECONDS,
  DEFAULT_BOOKMARKS,
  DEFAULT_ALERT_SETTINGS,
  POLL_SECONDS_OPTIONS,
  SOUNDS,
  WALLET_WARN,
  ZOOM_LEVELS,
  type Bookmark,
  type AlertSetting,
  type AlertSettings,
  type AppSettings,
  type ChainWarnSeconds,
  type GeneralPatch,
  type PollSeconds,
  type QuietHours,
  type Sound,
  THEMES,
  type Theme
} from '@app/shared'
import { parseTime } from '../time'
import { cleanLink } from '../torn/urls'
import { isRecord, readJson, writeJson } from './file'

function mergeAlert(raw: unknown, fallback: AlertSetting): AlertSetting {
  if (!isRecord(raw)) return { ...fallback }
  const sound = SOUNDS.includes(raw.sound as Sound) ? (raw.sound as Sound) : fallback.sound
  return {
    on: typeof raw.on === 'boolean' ? raw.on : fallback.on,
    sticky: typeof raw.sticky === 'boolean' ? raw.sticky : fallback.sticky,
    sound
  }
}

export function mergeSettings(raw: unknown): AppSettings {
  const source = isRecord(raw) ? raw : {}
  const rawAlerts = isRecord(source.alerts) ? source.alerts : {}
  const alerts = {} as AlertSettings
  for (const id of ALERT_IDS) {
    alerts[id] = mergeAlert(rawAlerts[id], DEFAULT_ALERT_SETTINGS[id])
  }
  const pollSeconds = POLL_SECONDS_OPTIONS.includes(source.pollSeconds as PollSeconds)
    ? (source.pollSeconds as PollSeconds)
    : 30
  return {
    alerts,
    pollSeconds,
    walletWarnAt: cleanWalletWarnAt(source.walletWarnAt),
    chainWarnSeconds: cleanChainWarn(source.chainWarnSeconds) ?? 90,
    quiet: cleanQuiet(source.quiet) ?? { on: false, from: '23:00', to: '07:00' },
    launchAtLogin: source.launchAtLogin === true,
    noticeSeen: source.noticeSeen === true,
    onboarded: source.onboarded === true,
    starterDismissed: source.starterDismissed === true,
    premiumWarnedFor: typeof source.premiumWarnedFor === 'string' ? source.premiumWarnedFor : null,
    seenAnnouncementId: cleanPostId(source.seenAnnouncementId),
    seenUpdateId: cleanPostId(source.seenUpdateId),
    notifiedAnnouncementId: cleanPostId(source.notifiedAnnouncementId),
    bookmarks: cleanBookmarks(source.bookmarks) ?? DEFAULT_BOOKMARKS.map((bookmark) => ({ ...bookmark })),
    showBookmarks: source.showBookmarks !== false,
    zoom: cleanZoom(source.zoom),
    warJoined: source.warJoined === true,
    theme: THEMES.includes(source.theme as Theme) ? (source.theme as Theme) : 'system',
    inGame: source.inGame !== false
  }
}

export function cleanBookmarks(raw: unknown): Bookmark[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<string>()
  const clean: Bookmark[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.title !== 'string') continue
    const url = cleanLink(item.url)
    const title = item.title.replace(/\s+/g, ' ').trim().slice(0, 40)
    if (!url || title === '' || seen.has(url)) continue
    seen.add(url)
    clean.push({ title, url })
    if (clean.length === BOOKMARK_LIMIT) break
  }
  return clean
}

function cleanZoom(value: unknown): number | null {
  return ZOOM_LEVELS.includes(value as (typeof ZOOM_LEVELS)[number]) ? (value as number) : null
}

function cleanPostId(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

function cleanChainWarn(value: unknown): ChainWarnSeconds | null {
  return CHAIN_WARN_SECONDS.includes(value as ChainWarnSeconds) ? (value as ChainWarnSeconds) : null
}

function cleanQuiet(value: unknown): QuietHours | null {
  if (!isRecord(value) || typeof value.on !== 'boolean') return null
  if (typeof value.from !== 'string' || typeof value.to !== 'string') return null
  if (parseTime(value.from) === null || parseTime(value.to) === null) return null
  return { on: value.on, from: value.from, to: value.to }
}

export function cleanGeneralPatch(raw: unknown): GeneralPatch {
  if (!isRecord(raw)) return {}
  const patch: GeneralPatch = {}
  if (raw.walletWarnAt === null) patch.walletWarnAt = null
  const wallet = cleanWalletWarnAt(raw.walletWarnAt)
  if (wallet !== null) patch.walletWarnAt = wallet
  const chain = cleanChainWarn(raw.chainWarnSeconds)
  if (chain !== null) patch.chainWarnSeconds = chain
  const quiet = cleanQuiet(raw.quiet)
  if (quiet !== null) patch.quiet = quiet
  if (typeof raw.launchAtLogin === 'boolean') patch.launchAtLogin = raw.launchAtLogin
  if (typeof raw.onboarded === 'boolean') patch.onboarded = raw.onboarded
  if (raw.noticeSeen === true) patch.noticeSeen = true
  if (typeof raw.starterDismissed === 'boolean') patch.starterDismissed = raw.starterDismissed
  const bookmarks = cleanBookmarks(raw.bookmarks)
  if (bookmarks) patch.bookmarks = bookmarks
  if (typeof raw.showBookmarks === 'boolean') patch.showBookmarks = raw.showBookmarks
  if (raw.zoom === null || cleanZoom(raw.zoom) !== null) patch.zoom = cleanZoom(raw.zoom)
  if (THEMES.includes(raw.theme as Theme)) patch.theme = raw.theme as Theme
  if (typeof raw.inGame === 'boolean') patch.inGame = raw.inGame
  return patch
}

export function cleanWalletWarnAt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const whole = Math.round(value)
  return whole >= WALLET_WARN.min && whole <= WALLET_WARN.max ? whole : null
}

export async function loadSettings(path: string): Promise<AppSettings> {
  return mergeSettings(await readJson(path))
}

export async function saveSettings(path: string, settings: AppSettings): Promise<void> {
  await writeJson(path, settings)
}
