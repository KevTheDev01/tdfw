import type { ActivityKind, QuietHours } from '@app/shared'

export function parseTime(time: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

export function isQuiet(quiet: QuietHours, now: number): boolean {
  if (!quiet.on) return false
  const from = parseTime(quiet.from)
  const to = parseTime(quiet.to)
  if (from === null || to === null || from === to) return false
  const date = new Date(now)
  const minutes = date.getHours() * 60 + date.getMinutes()
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to
}

export function deliveryPlan(kind: ActivityKind, force: boolean, quiet: QuietHours, now: number): { log: boolean; quiet: boolean } {
  return { log: kind !== 'test', quiet: !force && isQuiet(quiet, now) }
}
