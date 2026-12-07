import {
  REMINDER_CLOCKS,
  REMINDER_CONDITIONS,
  REMINDER_HOURS,
  REMINDER_LIMITS,
  type Reminder,
  type ReminderClock,
  type ReminderCondition,
  type ReminderDraft,
  type ReminderHours,
  type ReminderWhen,
  type Snapshot
} from '@app/shared'
import { isRecord } from '../store/file'
import { cleanLink } from '../torn/urls'
import { parseTime } from '../time'

const HOUR_MS = 60 * 60 * 1000
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

function pad(value: number): string {
  return value.toString().padStart(2, '0')
}

export function dayKey(now: number, clock: ReminderClock): string {
  const date = new Date(now)
  if (clock === 'tct') return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function minutesIntoDay(now: number, clock: ReminderClock): number {
  const date = new Date(now)
  if (clock === 'tct') return date.getUTCHours() * 60 + date.getUTCMinutes()
  return date.getHours() * 60 + date.getMinutes()
}

function weekday(now: number, clock: ReminderClock): number {
  const date = new Date(now)
  return clock === 'tct' ? date.getUTCDay() : date.getDay()
}

function cleanDays(raw: unknown): number[] {
  if (!Array.isArray(raw)) return EVERY_DAY
  const days = EVERY_DAY.filter((day) => raw.includes(day))
  return days.length > 0 ? days : EVERY_DAY
}

function cleanWhen(raw: unknown): ReminderWhen | null {
  if (!isRecord(raw)) return null
  if (raw.kind === 'open') return { kind: 'open' }
  if (raw.kind === 'every') {
    return REMINDER_HOURS.includes(raw.hours as ReminderHours) ? { kind: 'every', hours: raw.hours as ReminderHours } : null
  }
  if (raw.kind !== 'daily') return null
  if (typeof raw.time !== 'string' || parseTime(raw.time) === null) return null
  if (!REMINDER_CLOCKS.includes(raw.clock as ReminderClock)) return null
  return { kind: 'daily', time: raw.time, clock: raw.clock as ReminderClock, days: cleanDays(raw.days) }
}

export function cleanDraft(raw: unknown): ReminderDraft | null {
  if (!isRecord(raw) || typeof raw.text !== 'string') return null
  const text = raw.text.replace(/\s+/g, ' ').trim()
  if (text.length === 0 || text.length > REMINDER_LIMITS.textLength) return null
  const when = cleanWhen(raw.when)
  if (!when) return null
  const known = typeof raw.onlyIf === 'string' && raw.onlyIf in REMINDER_CONDITIONS
  const onlyIf = known && when.kind !== 'open' ? (raw.onlyIf as ReminderCondition) : 'always'
  return { text, when, onlyIf, link: cleanLink(raw.link) }
}

export function cleanReminders(raw: unknown): Reminder[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const clean: Reminder[] = []
  for (const item of raw) {
    const draft = cleanDraft(item)
    if (!draft || !isRecord(item)) continue
    if (typeof item.id !== 'string' || item.id.length === 0 || item.id.length > 64 || seen.has(item.id)) continue
    seen.add(item.id)
    clean.push({
      ...draft,
      id: item.id,
      on: item.on !== false,
      lastFiredDay: typeof item.lastFiredDay === 'string' ? item.lastFiredDay : null,
      lastFiredAt: typeof item.lastFiredAt === 'number' ? item.lastFiredAt : null
    })
    if (clean.length === REMINDER_LIMITS.count) break
  }
  return clean
}

export function arm(reminder: Reminder, now: number): Reminder {
  if (reminder.when.kind === 'every') return { ...reminder, lastFiredDay: null, lastFiredAt: now }
  if (reminder.when.kind === 'open') return { ...reminder, lastFiredDay: null, lastFiredAt: null }
  const passed = minutesIntoDay(now, reminder.when.clock) >= (parseTime(reminder.when.time) ?? 0)
  return { ...reminder, lastFiredDay: passed ? dayKey(now, reminder.when.clock) : null, lastFiredAt: null }
}

export function createReminder(draft: ReminderDraft, id: string, now: number): Reminder {
  return arm({ ...draft, id, on: true, lastFiredDay: null, lastFiredAt: null }, now)
}

export function conditionMet(onlyIf: ReminderCondition, snapshot: Snapshot | null): boolean {
  if (onlyIf === 'always') return true
  if (!snapshot) return false
  if (onlyIf === 'energy_full') return snapshot.bars.energy.current >= snapshot.bars.energy.max
  if (onlyIf === 'nerve_full') return snapshot.bars.nerve.current >= snapshot.bars.nerve.max
  if (onlyIf === 'drug_ready') return snapshot.cooldowns.drug === null || snapshot.cooldowns.drug <= snapshot.at
  return snapshot.status.state !== 'traveling' && snapshot.status.state !== 'abroad'
}

export function isDue(reminder: Reminder, now: number, startup: boolean, snapshot: Snapshot | null): boolean {
  if (!reminder.on) return false
  const when = reminder.when
  if (when.kind === 'open') return startup
  if (!conditionMet(reminder.onlyIf, snapshot)) return false
  if (when.kind === 'every') return reminder.lastFiredAt === null || now - reminder.lastFiredAt >= when.hours * HOUR_MS
  const at = parseTime(when.time)
  if (at === null || !when.days.includes(weekday(now, when.clock))) return false
  if (reminder.lastFiredDay === dayKey(now, when.clock)) return false
  return minutesIntoDay(now, when.clock) >= at
}

export function dueReminders(
  reminders: Reminder[],
  now: number,
  startup: boolean,
  snapshot: Snapshot | null = null
): Reminder[] {
  return reminders.filter((reminder) => isDue(reminder, now, startup, snapshot))
}

export function markFired(reminders: Reminder[], due: Reminder[], now: number): Reminder[] {
  const fired = new Set(due.map((reminder) => reminder.id))
  return reminders.map((reminder) => {
    if (!fired.has(reminder.id)) return reminder
    if (reminder.when.kind === 'daily') return { ...reminder, lastFiredDay: dayKey(now, reminder.when.clock) }
    if (reminder.when.kind === 'every') return { ...reminder, lastFiredAt: now }
    return reminder
  })
}
