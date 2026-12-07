import type { ActivityEntry, Reminder, ReminderCondition, ReminderDraft, Snapshot } from '@app/shared'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  arm,
  cleanDraft,
  cleanReminders,
  conditionMet,
  createReminder,
  dayKey,
  dueReminders,
  markFired
} from '../src/main/reminders/schedule'
import { addActivity, cleanActivity, markSeen } from '../src/main/store/activity'
import { loadReminders, saveReminders } from '../src/main/store/reminders'
import { isQuiet, parseTime, deliveryPlan } from '../src/main/time'
import { MockTornClient } from '../src/main/torn/mock'

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
const utc = (hour: number, minute: number, day = 6): number => Date.UTC(2026, 11, day, hour, minute)
const local = (hour: number, minute: number, day = 6): number => new Date(2026, 11, day, hour, minute).getTime()

function daily(time: string, clock: 'local' | 'tct', now: number, extra: Partial<ReminderDraft> = {}, days = ALL_DAYS): Reminder {
  return createReminder({ text: 'Train at the gym', when: { kind: 'daily', time, clock, days }, onlyIf: 'always', link: null, ...extra }, 'a', now)
}

async function player(change: (s: Snapshot) => void = () => undefined): Promise<Snapshot> {
  const snapshot = await new MockTornClient({ start: 0, now: () => 0 }).fetchSnapshot()
  change(snapshot)
  return snapshot
}

describe('reminder input', () => {
  it('reads times', () => {
    expect(parseTime('18:05')).toBe(18 * 60 + 5)
    expect(parseTime('00:00')).toBe(0)
    expect(parseTime('24:00')).toBeNull()
    expect(parseTime('7:30')).toBeNull()
  })

  it('tidies good drafts and rejects bad ones', () => {
    expect(cleanDraft({ text: '  Train   at the gym ', when: { kind: 'open' }, onlyIf: 'energy_full', link: null })).toEqual({
      text: 'Train at the gym',
      when: { kind: 'open' },
      onlyIf: 'always',
      link: null
    })
    expect(cleanDraft({ text: 'Gym', when: { kind: 'daily', time: '18:00', clock: 'tct', extra: 1 } })).toEqual({
      text: 'Gym',
      when: { kind: 'daily', time: '18:00', clock: 'tct', days: ALL_DAYS },
      onlyIf: 'always',
      link: null
    })
    expect(cleanDraft({ text: 'Gym', when: { kind: 'daily', time: '18:00', clock: 'local', days: [5, 1, 1, 9] }, onlyIf: 'energy_full', link: null })).toEqual({
      text: 'Gym',
      when: { kind: 'daily', time: '18:00', clock: 'local', days: [1, 5] },
      onlyIf: 'energy_full',
      link: null
    })
    expect(cleanDraft({ text: 'Xanax', when: { kind: 'every', hours: 8 }, onlyIf: 'drug_ready', link: 'https://www.torn.com/item.php' })).toEqual({
      text: 'Xanax',
      when: { kind: 'every', hours: 8 },
      onlyIf: 'drug_ready',
      link: 'https://www.torn.com/item.php'
    })
    expect(cleanDraft({ text: 'Gym', when: { kind: 'open' }, link: 'https://evil.example/torn.com' })?.link).toBeNull()
    expect(cleanDraft({ text: 'Gym', when: { kind: 'every', hours: 5 } })).toBeNull()
    expect(cleanDraft({ text: '   ', when: { kind: 'open' } })).toBeNull()
    expect(cleanDraft({ text: 'x'.repeat(121), when: { kind: 'open' } })).toBeNull()
    expect(cleanDraft({ text: 'Gym', when: { kind: 'daily', time: '25:00', clock: 'local' } })).toBeNull()
    expect(cleanDraft({ text: 'Gym', when: { kind: 'daily', time: '18:00', clock: 'mars' } })).toBeNull()
    expect(cleanDraft({ text: 'Gym', when: { kind: 'weekly' } })).toBeNull()
    expect(cleanDraft('Gym')).toBeNull()
  })

  it('reads reminders saved by the first version and drops junk', () => {
    const old = { id: 'a', text: 'Gym', when: { kind: 'daily', time: '18:00', clock: 'tct' }, on: false, lastFiredDay: '2026-12-05' }
    expect(cleanReminders([old, { ...old }, { id: 'b', text: '', when: { kind: 'open' } }, 7, null])).toEqual([
      { ...old, when: { ...old.when, days: ALL_DAYS }, onlyIf: 'always', link: null, lastFiredAt: null }
    ])
    expect(cleanReminders({ nope: true })).toEqual([])
    expect(cleanReminders(Array.from({ length: 50 }, (_, index) => ({ ...old, id: `r${index}` })))).toHaveLength(30)
  })
})

describe('reminder timing', () => {
  it('fires on-open reminders only at startup', () => {
    const reminder = createReminder({ text: 'Vault cash', when: { kind: 'open' }, onlyIf: 'always', link: null }, 'a', utc(9, 0))
    expect(dueReminders([reminder], utc(9, 0), true)).toHaveLength(1)
    expect(dueReminders([reminder], utc(9, 1), false)).toHaveLength(0)
    expect(markFired([reminder], [reminder], utc(9, 0))).toEqual([reminder])
  })

  it('fires a daily reminder once when its time arrives', () => {
    let list = [daily('18:00', 'tct', utc(9, 0))]
    expect(dueReminders(list, utc(17, 59), false)).toHaveLength(0)
    const due = dueReminders(list, utc(18, 0), false)
    expect(due).toHaveLength(1)
    list = markFired(list, due, utc(18, 0))
    expect(dueReminders(list, utc(18, 1), false)).toHaveLength(0)
    expect(dueReminders(list, utc(17, 59, 7), false)).toHaveLength(0)
    expect(dueReminders(list, utc(18, 0, 7), false)).toHaveLength(1)
  })

  it('does not fire straight away when the time has already passed today', () => {
    const late = daily('18:00', 'tct', utc(19, 0))
    expect(late.lastFiredDay).toBe('2026-12-06')
    expect(dueReminders([late], utc(19, 1), false)).toHaveLength(0)
    expect(dueReminders([late], utc(18, 0, 7), false)).toHaveLength(1)
  })

  it('catches up at startup when the app was closed at the set time', () => {
    const first = daily('18:00', 'tct', utc(9, 0, 5))
    const list = markFired([first], [first], utc(18, 0, 5))
    expect(dueReminders(list, utc(21, 30, 6), true)).toHaveLength(1)
  })

  it('only fires on the chosen days', () => {
    const weekdays = daily('18:00', 'tct', utc(9, 0), {}, [1, 2, 3, 4, 5])
    expect(new Date(utc(18, 0)).getUTCDay()).toBe(0)
    expect(dueReminders([weekdays], utc(18, 0), false)).toHaveLength(0)
    expect(dueReminders([weekdays], utc(18, 0, 7), false)).toHaveLength(1)
  })

  it('waits for its condition, then fires once', async () => {
    const empty = await player((s) => {
      s.bars.energy = { current: 20, max: 150, fullAt: 1 }
    })
    const full = await player((s) => {
      s.bars.energy = { current: 150, max: 150, fullAt: null }
    })
    let list = [daily('18:00', 'tct', utc(9, 0), { onlyIf: 'energy_full' })]
    expect(dueReminders(list, utc(18, 0), false, null)).toHaveLength(0)
    expect(dueReminders(list, utc(18, 0), false, empty)).toHaveLength(0)
    const due = dueReminders(list, utc(19, 40), false, full)
    expect(due).toHaveLength(1)
    list = markFired(list, due, utc(19, 40))
    expect(dueReminders(list, utc(19, 41), false, full)).toHaveLength(0)
  })

  it('knows each condition', async () => {
    const check = async (onlyIf: ReminderCondition, change: (s: Snapshot) => void): Promise<boolean> =>
      conditionMet(onlyIf, await player(change))
    expect(await check('nerve_full', (s) => (s.bars.nerve = { current: 60, max: 60, fullAt: null }))).toBe(true)
    expect(await check('nerve_full', () => undefined)).toBe(false)
    expect(await check('drug_ready', (s) => (s.cooldowns.drug = null))).toBe(true)
    expect(await check('drug_ready', (s) => (s.cooldowns.drug = 60_000))).toBe(false)
    expect(await check('in_torn', (s) => (s.status = { state: 'okay', until: null }))).toBe(true)
    expect(await check('in_torn', (s) => (s.status = { state: 'traveling', until: 5 }))).toBe(false)
    expect(conditionMet('always', null)).toBe(true)
  })

  it('repeats every few hours', () => {
    let list = [createReminder({ text: 'Check the market', when: { kind: 'every', hours: 2 }, onlyIf: 'always', link: null }, 'a', utc(9, 0))]
    expect(dueReminders(list, utc(10, 59), false)).toHaveLength(0)
    const due = dueReminders(list, utc(11, 0), false)
    expect(due).toHaveLength(1)
    list = markFired(list, due, utc(11, 0))
    expect(dueReminders(list, utc(12, 59), false)).toHaveLength(0)
    expect(dueReminders(list, utc(13, 0), false)).toHaveLength(1)
  })

  it('keeps local time and Torn time apart', () => {
    const mine = daily('18:00', 'local', local(9, 0))
    expect(dueReminders([mine], local(17, 59), false)).toHaveLength(0)
    expect(dueReminders([mine], local(18, 0), false)).toHaveLength(1)
    expect(dayKey(utc(23, 30), 'tct')).toBe('2026-12-06')
    expect(dayKey(utc(0, 5, 7), 'tct')).toBe('2026-12-07')
  })

  it('stays quiet while switched off and re-arms when switched back on', () => {
    const off = { ...daily('18:00', 'tct', utc(9, 0)), on: false }
    expect(dueReminders([off], utc(18, 30), true)).toHaveLength(0)
    const back = arm({ ...off, on: true }, utc(18, 30))
    expect(dueReminders([back], utc(18, 31), false)).toHaveLength(0)
    expect(dueReminders([back], utc(18, 0, 7), false)).toHaveLength(1)
  })
})

describe('quiet hours', () => {
  it('covers a span that crosses midnight', () => {
    const quiet = { on: true, from: '23:00', to: '07:00' }
    expect(isQuiet(quiet, local(23, 0))).toBe(true)
    expect(isQuiet(quiet, local(3, 15))).toBe(true)
    expect(isQuiet(quiet, local(7, 0))).toBe(false)
    expect(isQuiet(quiet, local(12, 0))).toBe(false)
  })

  it('covers a daytime span and can be off', () => {
    expect(isQuiet({ on: true, from: '09:00', to: '17:00' }, local(12, 0))).toBe(true)
    expect(isQuiet({ on: true, from: '09:00', to: '17:00' }, local(18, 0))).toBe(false)
    expect(isQuiet({ on: false, from: '09:00', to: '17:00' }, local(12, 0))).toBe(false)
    expect(isQuiet({ on: true, from: '09:00', to: '09:00' }, local(9, 0))).toBe(false)
  })
})

describe('delivery', () => {
  const night = { on: true, from: '00:00', to: '23:59' }
  const at = new Date(2026, 11, 6, 3, 0).getTime()

  it('still logs an alert in quiet hours, and lets a test through without logging it', () => {
    expect(deliveryPlan('energy_full', false, night, at)).toEqual({ log: true, quiet: true })
    expect(deliveryPlan('test', true, night, at)).toEqual({ log: false, quiet: false })
    expect(deliveryPlan('reminder', false, { ...night, on: false }, at)).toEqual({ log: true, quiet: false })
  })
})

describe('recent alerts', () => {
  const entry = (id: string): ActivityEntry => ({
    id,
    kind: 'energy_full',
    title: 'Energy is full',
    body: '150/150',
    at: 1,
    link: 'https://www.torn.com/gym.php',
    seen: false,
    quiet: false
  })

  it('keeps the newest fifty', () => {
    let list = Array.from({ length: 50 }, (_, index) => entry(`e${index}`))
    list = addActivity(list, entry('new'))
    expect(list).toHaveLength(50)
    expect(list[0]?.id).toBe('new')
    expect(list.some((item) => item.id === 'e49')).toBe(false)
  })

  it('marks everything seen and cleans a saved file', () => {
    expect(markSeen([entry('a')])[0]?.seen).toBe(true)
    const seen = markSeen([entry('a')])
    expect(markSeen(seen)).toBe(seen)
    expect(cleanActivity([entry('a'), { id: 'b' }, 'junk', { ...entry('c'), link: 'https://evil.example/' }])).toEqual([entry('a'), { ...entry('c'), link: null }])
    const { link: _link, ...old } = entry('d')
    expect(cleanActivity([{ ...old, target: 'gym' }])).toEqual([entry('d')])
    expect(cleanActivity(null)).toEqual([])
  })
})

describe('reminder file', () => {
  it('round-trips and survives a missing file', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'reminders-')), 'deep', 'reminders.json')
    expect(await loadReminders(path)).toEqual([])
    const list = [
      daily('07:30', 'local', local(6, 0), { onlyIf: 'energy_full' }, [1, 3, 5]),
      createReminder({ text: 'Stocks', when: { kind: 'open' }, onlyIf: 'always', link: null }, 'b', 0),
      createReminder({ text: 'Market', when: { kind: 'every', hours: 4 }, onlyIf: 'in_torn', link: null }, 'c', 5)
    ]
    await saveReminders(path, list)
    expect(await loadReminders(path)).toEqual(list)
  })
})
