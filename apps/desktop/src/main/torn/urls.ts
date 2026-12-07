import type { GameBounds } from '@app/shared'

export function isTornUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
  return url.hostname === 'torn.com' || url.hostname.endsWith('.torn.com')
}

export function cleanLink(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length <= 500 && isTornUrl(raw) ? raw : null
}

export function isWebUrl(raw: string): boolean {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

export function cleanBounds(raw: unknown): GameBounds | null {
  if (typeof raw !== 'object' || raw === null) return null
  const box = raw as Record<string, unknown>
  const values = [box.x, box.y, box.width, box.height]
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100_000)) return null
  const [x, y, width, height] = (values as number[]).map(Math.round) as [number, number, number, number]
  return width > 0 && height > 0 ? { x, y, width, height } : null
}
