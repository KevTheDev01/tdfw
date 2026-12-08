import { newerVersion, releaseNotes, type UpdateInfo } from '@app/shared'
import { autoUpdater } from 'electron-updater'

export const RELEASES_URL = 'https://api.github.com/repos/KevTheDev01/tdfw/releases/latest'
const FALLBACK_URL = 'https://github.com/KevTheDev01/tdfw/releases/latest'

export type ReleaseInfo = Pick<UpdateInfo, 'version' | 'notes' | 'url'>

export async function latestRelease(current: string, call: typeof fetch = fetch): Promise<ReleaseInfo | null> {
  const response = await call(RELEASES_URL, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'TDFW update check' },
    signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) return null
  const body = (await response.json()) as { tag_name?: unknown; body?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown }
  if (typeof body.tag_name !== 'string' || body.draft === true || body.prerelease === true) return null
  if (!newerVersion(body.tag_name, current)) return null
  const url = typeof body.html_url === 'string' && body.html_url.startsWith('https://github.com/') ? body.html_url : FALLBACK_URL
  return { version: body.tag_name.replace(/^v/i, ''), notes: releaseNotes(typeof body.body === 'string' ? body.body : ''), url }
}

export interface UpdaterOptions {
  current: string
  packaged: boolean
  onChange: (update: UpdateInfo | null) => void
  beforeInstall: () => void
}

export function createUpdater(options: UpdaterOptions) {
  let state: UpdateInfo | null = null

  const set = (patch: Partial<UpdateInfo>): void => {
    if (!state) return
    state = { ...state, ...patch }
    options.onChange(state)
  }

  if (options.packaged) {
    autoUpdater.autoDownload = false
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.allowPrerelease = false
    autoUpdater.logger = null
    autoUpdater.on('download-progress', (progress) => set({ stage: 'downloading', percent: Math.round(progress.percent) }))
    autoUpdater.on('update-downloaded', () => set({ stage: 'ready', percent: 100, error: null }))
    autoUpdater.on('error', (error) => {
      if (state?.stage === 'downloading') set({ stage: 'failed', error: error instanceof Error ? error.message.split('\n')[0]?.slice(0, 200) ?? 'Download failed' : 'Download failed' })
    })
  }

  return {
    get current(): UpdateInfo | null {
      return state
    },
    async check(): Promise<void> {
      if (state && (state.stage === 'downloading' || state.stage === 'ready')) return
      const found = await latestRelease(options.current).catch(() => null)
      if (!found) return
      if (state?.version === found.version) return
      state = { ...found, stage: options.packaged ? 'available' : 'manual', percent: 0, error: null }
      options.onChange(state)
    },
    async install(): Promise<void> {
      if (!state || !options.packaged || state.stage === 'manual') return
      if (state.stage === 'ready') {
        options.beforeInstall()
        autoUpdater.quitAndInstall(true, true)
        return
      }
      if (state.stage === 'downloading') return
      set({ stage: 'downloading', percent: 0, error: null })
      try {
        const result = await autoUpdater.checkForUpdates()
        if (!result?.updateInfo || !newerVersion(result.updateInfo.version, options.current)) throw new Error('The update is not ready on GitHub yet. Try again in a few minutes.')
        await autoUpdater.downloadUpdate()
      } catch (error) {
        set({ stage: 'failed', error: error instanceof Error ? error.message.split('\n')[0]?.slice(0, 200) ?? 'Download failed' : 'Download failed' })
      }
    }
  }
}
