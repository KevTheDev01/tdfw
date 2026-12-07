import { DEFAULT_ALERT_SETTINGS, isNewPlayer, walletLimit, type AlertSettings, type Snapshot } from '@app/shared'
import { describe, expect, it } from 'vitest'
import { catchUp, evaluateAlerts } from '../src/main/alerts/engine'
import { Poller } from '../src/main/poller'
import { MockTornClient } from '../src/main/torn/mock'

const T0 = 1_800_000_000_000
const WARN_AT = 10_000_000
const LIMITS = { walletWarnAt: WARN_AT, chainWarnSeconds: 60 }

function snap(at: number, change: (s: Snapshot) => void = () => undefined): Snapshot {
  const base: Snapshot = {
    at,
    name: 'hexly',
    level: 47,
    ageDays: 812,
    hasJob: true,
    inFaction: true,
    bars: {
      energy: { current: 100, max: 150, fullAt: at + 60_000 },
      nerve: { current: 30, max: 60, fullAt: at + 60_000 },
      happy: { current: 4000, max: 5025, fullAt: at + 60_000 },
      life: { current: 7250, max: 7250, fullAt: null }
    },
    cooldowns: { drug: null, booster: null, medical: null },
    travel: { destination: null, landsAt: null },
    status: { state: 'okay', until: null },
    chain: { current: 0, timeoutAt: null },
    organisedCrimeReadyAt: null,
    educationEndsAt: null,
    bankInvestmentEndsAt: null,
    walletCash: 0
  }
  change(base)
  return base
}

function ids(prev: Snapshot | null, next: Snapshot, settings: AlertSettings = allOn()): string[] {
  return evaluateAlerts(prev, next, settings, LIMITS).map((alert) => alert.id)
}

function allOn(): AlertSettings {
  const settings = structuredClone(DEFAULT_ALERT_SETTINGS)
  for (const key of Object.keys(settings) as Array<keyof AlertSettings>) settings[key].on = true
  return settings
}

describe('alert engine', () => {
  it('stays quiet on the first snapshot', () => {
    const full = snap(T0, (s) => {
      s.bars.energy = { current: 150, max: 150, fullAt: null }
    })
    expect(ids(null, full)).toEqual([])
  })

  it('fires once when a bar fills', () => {
    const before = snap(T0)
    const after = snap(T0 + 30_000, (s) => {
      s.bars.energy = { current: 150, max: 150, fullAt: null }
    })
    expect(ids(before, after)).toEqual(['energy_full'])
    expect(ids(after, snap(T0 + 60_000, (s) => (s.bars.energy = after.bars.energy)))).toEqual([])
  })

  it('respects alerts that are switched off', () => {
    const before = snap(T0)
    const after = snap(T0 + 30_000, (s) => {
      s.bars.happy = { current: 5025, max: 5025, fullAt: null }
    })
    expect(ids(before, after, DEFAULT_ALERT_SETTINGS)).toEqual([])
    expect(ids(before, after)).toEqual(['happy_full'])
  })

  it('announces landing with the destination', () => {
    const before = snap(T0, (s) => {
      s.travel = { destination: 'Mexico', landsAt: T0 + 10_000 }
      s.status = { state: 'traveling', until: T0 + 10_000 }
    })
    const after = snap(T0 + 30_000, (s) => {
      s.status = { state: 'abroad', until: null }
    })
    const alerts = evaluateAlerts(before, after, allOn(), LIMITS)
    expect(alerts.map((a) => a.id)).toEqual(['landed'])
    expect(alerts[0]?.body).toBe('Arrived in Mexico')
    expect(alerts[0]?.sticky).toBe(true)
    expect(alerts[0]?.target).toBe('home')
  })

  it('announces cooldowns ending', () => {
    const before = snap(T0, (s) => {
      s.cooldowns = { drug: T0 + 5_000, booster: T0 + 900_000, medical: T0 + 5_000 }
    })
    const after = snap(T0 + 30_000, (s) => {
      s.cooldowns = { drug: null, booster: T0 + 900_000, medical: T0 + 5_000 }
    })
    expect(ids(before, after)).toEqual(['drug_cooldown_over', 'medical_cooldown_over'])
  })

  it('announces leaving hospital', () => {
    const before = snap(T0, (s) => {
      s.status = { state: 'hospital', until: T0 + 5_000 }
    })
    expect(ids(before, snap(T0 + 30_000))).toEqual(['out_of_hospital_or_jail'])
  })

  it('warns once when the chain has under a minute left', () => {
    const timeoutAt = T0 + 120_000
    const far = snap(T0, (s) => {
      s.chain = { current: 142, timeoutAt }
    })
    const near = snap(T0 + 70_000, (s) => {
      s.chain = { current: 142, timeoutAt }
    })
    const nearer = snap(T0 + 100_000, (s) => {
      s.chain = { current: 142, timeoutAt }
    })
    expect(ids(far, near)).toEqual(['chain_dropping'])
    expect(ids(near, nearer)).toEqual([])
  })

  it('warns earlier when the chain warning is set longer', () => {
    const timeoutAt = T0 + 300_000
    const far = snap(T0, (s) => {
      s.chain = { current: 142, timeoutAt }
    })
    const near = snap(T0 + 185_000, (s) => {
      s.chain = { current: 142, timeoutAt }
    })
    expect(evaluateAlerts(far, near, allOn(), LIMITS)).toHaveLength(0)
    const early = evaluateAlerts(far, near, allOn(), { ...LIMITS, chainWarnSeconds: 120 })
    expect(early.map((a) => a.id)).toEqual(['chain_dropping'])
    expect(early[0]?.body).toBe('142 hits, 115 seconds left')
  })

  it('ignores tiny chains', () => {
    const timeoutAt = T0 + 120_000
    const far = snap(T0, (s) => {
      s.chain = { current: 3, timeoutAt }
    })
    const near = snap(T0 + 70_000, (s) => {
      s.chain = { current: 3, timeoutAt }
    })
    expect(ids(far, near)).toEqual([])
  })
})

describe('money alerts', () => {
  it('warns once when cash on hand crosses the limit', () => {
    const poor = snap(T0, (s) => {
      s.walletCash = 2_000_000
    })
    const rich = snap(T0 + 30_000, (s) => {
      s.walletCash = 14_500_000
    })
    const alerts = evaluateAlerts(poor, rich, allOn(), LIMITS)
    expect(alerts.map((a) => a.id)).toEqual(['wallet_exposed'])
    expect(alerts[0]?.body).toContain('$14,500,000')
    expect(ids(rich, snap(T0 + 60_000, (s) => (s.walletCash = 15_000_000)))).toEqual([])
    expect(ids(poor, snap(T0 + 30_000, (s) => (s.walletCash = 9_999_999)))).toEqual([])
  })

  it('announces a finished bank investment', () => {
    const before = snap(T0, (s) => {
      s.bankInvestmentEndsAt = T0 + 5_000
    })
    expect(ids(before, snap(T0 + 30_000))).toEqual(['bank_investment_finished'])
  })
})

describe('catching up', () => {
  it('sums up what is already waiting when the app opens', () => {
    const waiting = snap(T0, (s) => {
      s.bars.energy = { current: 150, max: 150, fullAt: null }
      s.bars.nerve = { current: 60, max: 60, fullAt: null }
      s.walletCash = 14_500_000
    })
    expect(catchUp(waiting, allOn(), LIMITS)).toEqual({
      title: 'Since you were last here',
      body: 'Energy is full. Nerve is full. $14,500,000 on hand.',
      target: 'gym'
    })
  })

  it('leaves out alerts that are switched off and stays quiet when nothing is waiting', () => {
    const waiting = snap(T0, (s) => {
      s.bars.happy = { current: 5025, max: 5025, fullAt: null }
    })
    expect(catchUp(waiting, DEFAULT_ALERT_SETTINGS, LIMITS)).toBeNull()
    expect(catchUp(snap(T0), allOn(), LIMITS)).toBeNull()
  })
})

describe('practice data', () => {
  it('fills energy and lands over time', async () => {
    let now = T0
    const client = new MockTornClient({ start: T0, scale: 1, now: () => now })
    const first = await client.fetchSnapshot()
    expect(first.bars.energy.current).toBe(135)
    expect(first.status.state).toBe('traveling')
    now = T0 + 31 * 60_000
    const later = await client.fetchSnapshot()
    expect(later.bars.energy).toEqual({ current: 150, max: 150, fullAt: null })
    expect(later.travel.landsAt).toBeNull()
    expect(ids(first, later).sort()).toEqual(['drug_cooldown_over', 'energy_full', 'landed', 'wallet_exposed'])
  })
})

describe('new player practice data', () => {
  it('looks like a new account', async () => {
    const client = new MockTornClient({ start: T0, now: () => T0, profile: 'newbie' })
    const first = await client.fetchSnapshot()
    expect(isNewPlayer(first)).toBe(true)
    expect(first.hasJob).toBe(false)
    expect(isNewPlayer(await new MockTornClient({ start: T0, now: () => T0 }).fetchSnapshot())).toBe(false)
    expect(isNewPlayer({ level: 3, ageDays: 400 })).toBe(false)
  })

  it('scales the cash warning with level', () => {
    expect(walletLimit(null, 3)).toBe(250_000)
    expect(walletLimit(null, 47)).toBe(5_000_000)
    expect(walletLimit(null, 100)).toBe(100_000_000)
    expect(walletLimit(750_000, 100)).toBe(750_000)
  })
})

describe('poller', () => {
  it('passes the previous snapshot along and survives errors', async () => {
    let now = T0
    let fail = false
    const real = new MockTornClient({ start: T0, now: () => now })
    const seen: Array<[number, number | null]> = []
    const errors: unknown[] = []
    const poller = new Poller(
      { fetchSnapshot: () => (fail ? Promise.reject(new Error('down')) : real.fetchSnapshot()) },
      { intervalMs: 1000, onSnapshot: (next, prev) => seen.push([next.at, prev?.at ?? null]), onError: (e) => errors.push(e) }
    )
    await poller.pollNow()
    fail = true
    await poller.pollNow()
    fail = false
    now = T0 + 1000
    await poller.pollNow()
    expect(seen).toEqual([
      [T0, null],
      [T0 + 1000, T0]
    ])
    expect(errors).toHaveLength(1)
    expect(poller.latest?.at).toBe(T0 + 1000)
  })
})
