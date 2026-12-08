import {
  capWarning,
  hittable,
  hitsToBonus,
  leadPerHour,
  myWarHits,
  nextBonus,
  payout,
  payoutText,
  retalsFrom,
  sortTargets,
  targetAt,
  warEta,
  type RawAttack,
  type WarInfo,
  type WarTarget
} from '@app/shared'
import { describe, expect, it } from 'vitest'
import { WarEngine } from '../src/main/war/engine'
import { parseAttacks, parseChain, parseMembers, parseReport, parseWar } from '../src/main/war/torn'

const HOUR = 3_600_000
const NOW = Date.UTC(2026, 11, 8, 12, 0, 0)

function target(patch: Partial<WarTarget>): WarTarget {
  return { id: 1, name: 'A', level: 50, state: 'okay', description: 'Okay', until: null, lastAction: 'offline', ...patch }
}

function attack(patch: Partial<RawAttack>): RawAttack {
  return {
    code: 'c1',
    started: NOW / 1000 - 60,
    ended: NOW / 1000 - 30,
    attackerId: 700,
    attackerName: 'Enemy',
    attackerFactionId: 99,
    defenderId: 1,
    defenderFactionId: 50,
    result: 'Hospitalized',
    respect: 0,
    rankedWar: true,
    ...patch
  }
}

const WAR: WarInfo = {
  warId: 5,
  start: NOW - 2 * HOUR,
  end: null,
  target: 3000,
  us: { id: 50, name: 'TVG', score: 1200, chain: 40 },
  them: { id: 99, name: 'Them', score: 700, chain: 10 }
}

describe('war board', () => {
  it('puts hittable targets first and soonest out of hospital next', () => {
    const list = sortTargets(
      [
        target({ id: 1, state: 'hospital', until: NOW + 20 * 60_000 }),
        target({ id: 2, state: 'traveling', until: NOW + 5 * 60_000 }),
        target({ id: 3, state: 'okay', lastAction: 'online' }),
        target({ id: 4, state: 'okay', lastAction: 'offline', level: 80 }),
        target({ id: 5, state: 'hospital', until: NOW + 30_000 }),
        target({ id: 6, state: 'abroad' }),
        target({ id: 7, state: 'hospital', until: NOW + 5 * 60_000 })
      ],
      NOW
    )
    expect(list.map((item) => item.id)).toEqual([4, 3, 5, 7, 1, 6, 2])
  })

  it('knows who can be hit right now', () => {
    expect(hittable(target({ state: 'okay' }), NOW)).toBe(true)
    expect(hittable(target({ state: 'hospital', until: NOW - 1000 }), NOW)).toBe(true)
    expect(hittable(target({ state: 'hospital', until: NOW + 1000 }), NOW)).toBe(false)
    expect(hittable(target({ state: 'traveling' }), NOW)).toBe(false)
  })
})

describe('score and end time', () => {
  it('keeps the target for 24 hours, then drops 1% of the original each hour', () => {
    expect(targetAt(WAR, WAR.start + 23 * HOUR)).toBe(3000)
    expect(targetAt(WAR, WAR.start + 24 * HOUR)).toBe(2970)
    expect(targetAt(WAR, WAR.start + 34 * HOUR)).toBe(2670)
  })

  it('projects when the lead meets the shrinking target', () => {
    const still = warEta(WAR, NOW, 0)
    expect(still).toMatchObject({ currentTarget: 3000, lead: 500, leader: 'us' })
    expect(still.endsAt).toBe(WAR.start + 107 * HOUR)
    expect(warEta(WAR, NOW, 100).endsAt).toBe(WAR.start + 27 * HOUR)
    expect(warEta(WAR, NOW, 1000).endsAt).toBe(WAR.start + 5 * HOUR)
    expect(warEta({ ...WAR, us: { ...WAR.us, score: 4000 } }, NOW, 0).endsAt).toBe(NOW)
  })

  it('measures how fast the lead is growing', () => {
    expect(leadPerHour([])).toBe(0)
    expect(leadPerHour([{ at: NOW - HOUR, lead: 100 }, { at: NOW, lead: 250 }])).toBe(150)
  })
})

describe('chain guard', () => {
  it('finds the next bonus hit', () => {
    expect(nextBonus(0)).toBe(10)
    expect(nextBonus(49)).toBe(50)
    expect(hitsToBonus(99)).toBe(1)
    expect(hitsToBonus(100)).toBe(150)
    expect(nextBonus(100000)).toBeNull()
  })
})

describe('retaliation and limits', () => {
  it('finds enemy hits on me from the last five minutes', () => {
    const list = [
      attack({ code: 'fresh' }),
      attack({ code: 'old', ended: NOW / 1000 - 400 }),
      attack({ code: 'outsider', attackerFactionId: 12 }),
      attack({ code: 'stealth', attackerId: null, attackerName: null, attackerFactionId: null }),
      attack({ code: 'not-me', defenderId: 2 }),
      attack({ code: 'assist', result: 'Assist' }),
      attack({ code: 'failed', result: 'Lost' })
    ]
    expect(retalsFrom(list, 1, 99, NOW).map((item) => item.code)).toEqual(['fresh', 'failed'])
  })

  it('counts my successful war hits since the war started', () => {
    const list = [
      attack({ code: 'h1', attackerId: 1, defenderId: 701, defenderFactionId: 99, respect: 6.5 }),
      attack({ code: 'h2', attackerId: 1, defenderId: 702, defenderFactionId: 99, respect: 3.25 }),
      attack({ code: 'lost', attackerId: 1, defenderId: 703, defenderFactionId: 99, result: 'Lost', respect: 0 }),
      attack({ code: 'outside', attackerId: 1, defenderId: 704, defenderFactionId: 12, respect: 2 }),
      attack({ code: 'before', attackerId: 1, defenderId: 705, defenderFactionId: 99, respect: 5, ended: (WAR.start - 60_000) / 1000 })
    ]
    expect(myWarHits(list, 1, 99, WAR.start)).toEqual({ hits: 2, score: 9.75 })
  })

  it('warns near and at the limits', () => {
    const terms = { hitCap: 20, scoreCap: null, note: '' }
    expect(capWarning(null, 50, 50)).toBe('none')
    expect(capWarning(terms, 17, 0)).toBe('none')
    expect(capWarning(terms, 18, 0)).toBe('near')
    expect(capWarning(terms, 20, 0)).toBe('reached')
    expect(capWarning({ hitCap: null, scoreCap: 100, note: '' }, 1, 95)).toBe('near')
  })
})

describe('payout builder', () => {
  const members = [
    { id: 1, name: 'A', level: 50, attacks: 30, score: 300 },
    { id: 2, name: 'B', level: 50, attacks: 10, score: 100 },
    { id: 3, name: 'C', level: 50, attacks: 0, score: 0 }
  ]

  it('splits by score after the faction cut and never pays out more than the pot', () => {
    const rows = payout(members, { pot: 100_000_000, factionCutPercent: 10, method: 'score', minAttacks: 1 })
    expect(rows.map((row) => [row.id, row.share])).toEqual([
      [1, 67_500_000],
      [2, 22_500_000],
      [3, 0]
    ])
    expect(rows.reduce((sum, row) => sum + row.share, 0)).toBeLessThanOrEqual(90_000_000)
  })

  it('supports hits, equal shares and a minimum', () => {
    expect(payout(members, { pot: 1000, factionCutPercent: 0, method: 'equal', minAttacks: 1 }).map((row) => row.share)).toEqual([500, 500, 0])
    expect(payout(members, { pot: 1000, factionCutPercent: 0, method: 'attacks', minAttacks: 20 }).map((row) => row.share)).toEqual([1000, 0, 0])
    expect(payoutText(payout(members, { pot: 1000, factionCutPercent: 0, method: 'equal', minAttacks: 1 }), 'War')).toContain('A [1]: $500')
  })
})

describe('reading Torn war data', () => {
  it('reads the ranked war, the enemy members and the chain', () => {
    const war = parseWar(
      { wars: { ranked: { war_id: 5, start: 1796731200, end: 0, target: 3000, winner: null, factions: [{ id: 50, name: 'TVG', score: 10, chain: 3 }, { id: 99, name: 'Them', score: 5, chain: 1 }] } } },
      50
    )
    expect(war).toMatchObject({ warId: 5, target: 3000, end: null, us: { id: 50 }, them: { id: 99, name: 'Them' } })
    expect(parseWar({ wars: { ranked: null } }, 50)).toBeNull()
    const members = parseMembers({
      members: [
        { id: 7, name: 'X', level: 40, last_action: { status: 'Idle' }, status: { state: 'Hospital', description: 'In hospital for 3 mins', until: 1796731400 } },
        { id: 8, name: 'Y', level: 41, last_action: { status: 'Online' }, status: { state: 'Abroad', description: 'In Mexico', until: 0 } }
      ]
    })
    expect(members[0]).toMatchObject({ id: 7, state: 'hospital', until: 1796731400000, lastAction: 'idle' })
    expect(members[1]).toMatchObject({ state: 'abroad', until: null, lastAction: 'online', description: 'In Mexico' })
    expect(parseChain({ chain: { current: 49, timeout: 120 } }, NOW)).toEqual({ current: 49, timeoutAt: NOW + 120_000 })
    expect(() => parseMembers({ error: { code: 7, error: 'Incorrect ID-entity relation' } })).toThrow()
  })

  it('reads attacks, including stealthed ones, and the war report', () => {
    const attacks = parseAttacks({
      attacks: [
        { id: 1, code: 'abc', started: 1, ended: 2, attacker: { id: 700, name: 'E', faction: { id: 99 } }, defender: { id: 1, name: 'Me', faction: { id: 50 } }, result: 'Mugged', respect_gain: 0, is_ranked_war: true },
        { id: 2, code: 'def', started: 3, ended: 4, attacker: null, defender: { id: 1, name: 'Me', faction: null }, result: 'Hospitalized', respect_gain: 0 }
      ]
    })
    expect(attacks[0]).toMatchObject({ code: 'abc', attackerId: 700, attackerFactionId: 99, rankedWar: true })
    expect(attacks[1]).toMatchObject({ attackerId: null, defenderFactionId: null })
    const report = parseReport(
      {
        rankedwarreport: {
          id: 5,
          start: 1,
          end: 2,
          factions: [
            { id: 50, name: 'TVG', score: 3000, members: [{ id: 1, name: 'A', level: 50, attacks: 30, score: 300 }] },
            { id: 99, name: 'Them', score: 100, members: [] }
          ]
        }
      },
      50
    )
    expect(report?.members).toEqual([{ id: 1, name: 'A', level: 50, attacks: 30, score: 300 }])
  })
})

describe('war engine', () => {
  it('sends my retaliation chances and alerts the faction once, then bonus and limit warnings', async () => {
    let now = NOW
    const alerts: string[] = []
    const sent: string[] = []
    const api = {
      myFaction: async () => ({ factionId: 50, playerId: 1 }),
      war: async () => WAR,
      members: async () => [target({ id: 700 })],
      chain: async () => ({ current: 99, timeoutAt: now + 60_000 }),
      attacks: async () => [attack({ code: 'r1' }), attack({ code: 'h1', attackerId: 1, defenderId: 701, defenderFactionId: 99, respect: 4 })],
      lastWarId: async () => null,
      report: async () => null
    }
    const room = {
      open: async () => ({ token: 't', playerId: 1, name: 'Hexly', factionId: 50, factionName: 'TVG', leader: true }),
      state: async () => ({
        playerId: 1,
        factionId: 50,
        leader: true,
        factionPremium: true,
        factionPremiumUntil: null,
        claims: [],
        retals: sent.map((code) => ({ code, attackerId: 700, attackerName: 'Enemy', victimId: 2, victimName: 'Sharky', at: new Date(now).toISOString(), until: new Date(now + 200_000).toISOString() })),
        terms: { hitCap: 1, scoreCap: null, note: '' }
      }),
      claim: async () => ({}),
      release: async () => undefined,
      retals: async (_token: string, items: Array<{ code: string }>) => {
        sent.push(...items.map((item) => item.code))
        return { added: items.length }
      },
      terms: async () => ({})
    }
    const engine = new WarEngine({
      api: async () => api as never,
      key: async () => 'aaaaaaaaaaaaaaa1',
      room: room as never,
      joined: () => true,
      onState: () => undefined,
      onAlert: (alert) => alerts.push(alert.kind),
      now: () => now
    })
    engine.start()
    await new Promise((resolve) => setTimeout(resolve, 50))
    await (engine as unknown as { roomTick(): Promise<void> }).roomTick()
    await (engine as unknown as { tornTick(): Promise<void> }).tornTick()
    engine.stop()
    now += 1
    expect(sent).toEqual(['r1'])
    expect(alerts.filter((kind) => kind === 'war_retal')).toHaveLength(1)
    expect(alerts).toContain('war_bonus')
    expect(alerts).toContain('war_cap')
    expect(engine.current.status).toBe('war')
    expect(engine.current.myHits).toBe(1)
  })
})
