import { newerVersion, releaseNotes, type UpdateInfo } from '@app/shared'

export const RELEASES_URL = 'https://api.github.com/repos/KevTheDev01/tdfw/releases/latest'

export async function latestRelease(current: string, call: typeof fetch = fetch): Promise<UpdateInfo | null> {
  const response = await call(RELEASES_URL, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'TDFW update check' },
    signal: AbortSignal.timeout(15_000)
  })
  if (!response.ok) return null
  const body = (await response.json()) as { tag_name?: unknown; body?: unknown; html_url?: unknown; draft?: unknown; prerelease?: unknown }
  if (typeof body.tag_name !== 'string' || body.draft === true || body.prerelease === true) return null
  if (!newerVersion(body.tag_name, current)) return null
  const url = typeof body.html_url === 'string' && body.html_url.startsWith('https://github.com/') ? body.html_url : 'https://github.com/KevTheDev01/tdfw/releases/latest'
  return { version: body.tag_name.replace(/^v/i, ''), notes: releaseNotes(typeof body.body === 'string' ? body.body : ''), url }
}
