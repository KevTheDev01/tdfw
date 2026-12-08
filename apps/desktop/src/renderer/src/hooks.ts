import type { ActivityEntry, AppSettings, FeedResponse, GameState, HireState, InstalledScript, Notebook, Reminder, Snapshot, ToolsState, TornStatus, UpdateInfo, WarState, WebState } from '@app/shared'
import { useEffect, useState } from 'react'

function useLive<T>(initial: T, get: () => Promise<T | null>, on: (listener: (value: T) => void) => () => void, allowNull = false): T {
  const [value, setValue] = useState<T>(initial)
  useEffect(() => {
    let live = true
    void get().then((loaded) => {
      if (live && (allowNull || loaded !== null)) setValue(loaded as T)
    })
    const stop = on(setValue)
    return () => {
      live = false
      stop()
    }
  }, [])
  return value
}

export function useSnapshot(): Snapshot | null {
  return useLive<Snapshot | null>(null, window.desktop.getSnapshot, window.desktop.onSnapshot, true)
}

export function useSettings(): AppSettings | null {
  return useLive<AppSettings | null>(null, window.desktop.getSettings, window.desktop.onSettings)
}

export function useReminders(): Reminder[] {
  return useLive<Reminder[]>([], window.desktop.getReminders, window.desktop.onReminders)
}

export function useActivity(): ActivityEntry[] {
  return useLive<ActivityEntry[]>([], window.desktop.getActivity, window.desktop.onActivity)
}

export function useFeed(): FeedResponse {
  return useLive<FeedResponse>({ announcement: null, update: null }, window.desktop.getFeed, window.desktop.onFeed)
}

export function useGame(): GameState {
  return useLive<GameState>(
    { url: null, loading: false, canGoBack: false, canGoForward: false, zoom: 1, autoZoom: true },
    window.desktop.getGame,
    window.desktop.onGame
  )
}

export function useTornStatus(): TornStatus {
  return useLive<TornStatus>({ state: 'off' }, window.desktop.getTornStatus, window.desktop.onTornStatus)
}

export function useNotebook(): Notebook | null {
  return useLive<Notebook | null>(null, window.desktop.getNotebook, window.desktop.onNotebook)
}

export function useTct(): string {
  const now = useNow()
  const date = new Date(now)
  const pad = (value: number): string => value.toString().padStart(2, '0')
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
}

export function useHasKey(): [boolean | null, () => void] {
  const [saved, setSaved] = useState<boolean | null>(null)
  const refresh = (): void => {
    void window.desktop.hasApiKey().then(setSaved)
  }
  useEffect(refresh, [])
  return [saved, refresh]
}

export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function timeLeft(until: number | null, now: number): string | null {
  if (until === null) return null
  const total = Math.max(0, Math.round((until - now) / 1000))
  if (total === 0) return null
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const pad = (value: number): string => value.toString().padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
}

export function timeAgo(at: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - at) / 60_000))
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

export function useWar(): WarState | null {
  return useLive<WarState | null>(null, () => window.desktop.getWar(), (listener) => window.desktop.onWar(listener))
}

export function useTools(): ToolsState | null {
  return useLive<ToolsState | null>(null, () => window.desktop.getTools(), (listener) => window.desktop.onTools(listener))
}

export function useUpdate(): UpdateInfo | null {
  return useLive<UpdateInfo | null>(null, () => window.desktop.getUpdate(), (listener) => window.desktop.onUpdate(listener), true)
}

export function useHire(): HireState {
  return useLive<HireState>(
    { running: false, progress: 0, phase: '', checked: 0, found: [], error: null, finishedAt: null },
    () => window.desktop.getHire(),
    (listener) => window.desktop.onHire(listener)
  )
}

export function useScripts(): InstalledScript[] {
  return useLive<InstalledScript[]>([], () => window.desktop.getScripts(), (listener) => window.desktop.onScripts(listener))
}

export function useWeb(): WebState {
  return useLive<WebState>(
    { url: null, title: '', loading: false, canGoBack: false, canGoForward: false },
    () => window.desktop.getWeb(),
    (listener) => window.desktop.onWeb(listener)
  )
}

export function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-GB')}`
}
