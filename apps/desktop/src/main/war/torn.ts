import type { LastAction, RawAttack, WarInfo, WarReport, WarTarget, WarTargetState } from '@app/shared'
import { TornApiError } from '../torn/api'

const STATES: Record<string, WarTargetState> = {
  okay: 'okay',
  hospital: 'hospital',
  traveling: 'traveling',
  travelling: 'traveling',
  abroad: 'abroad',
  jail: 'jail',
  federal: 'federal',
  fallen: 'fallen'
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function list(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (typeof value === 'object' && value !== null) return Object.values(value)
  return []
}

function num(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return fallback
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function checkError(body: unknown): Record<string, unknown> {
  const data = record(body)
  if (data.error !== undefined) {
    const error = record(data.error)
    throw new TornApiError(num(error.code), text(error.error, 'Torn returned an error'))
  }
  return data
}

export function parseMyFaction(body: unknown): { factionId: number; playerId: number } {
  const data = checkError(body)
  const profile = record(data.profile)
  const faction = record(data.faction ?? profile.faction)
  return {
    factionId: num(faction.faction_id ?? faction.id),
    playerId: num(data.player_id ?? profile.id)
  }
}

export function parseWar(body: unknown, myFactionId: number): WarInfo | null {
  const data = checkError(body)
  const wars = record(data.wars)
  const ranked = wars.ranked ?? data.ranked
  if (!ranked || typeof ranked !== 'object') return null
  const raw = record(ranked)
  const factions = list(raw.factions).map((item) => {
    const faction = record(item)
    return { id: num(faction.id), name: text(faction.name, 'Faction'), score: num(faction.score), chain: num(faction.chain) }
  })
  const us = factions.find((faction) => faction.id === myFactionId)
  const them = factions.find((faction) => faction.id !== myFactionId)
  if (!us || !them) return null
  const start = num(raw.start) * 1000
  const end = num(raw.end) > 0 ? num(raw.end) * 1000 : null
  return { warId: num(raw.war_id ?? raw.id), start, end, target: num(raw.target), us, them }
}

export function parseMembers(body: unknown): WarTarget[] {
  const data = checkError(body)
  return list(data.members)
    .map((item) => {
      const member = record(item)
      const status = record(member.status)
      const last = record(member.last_action)
      const lastStatus = text(last.status).toLowerCase()
      const lastAction: LastAction = lastStatus === 'online' ? 'online' : lastStatus === 'idle' ? 'idle' : 'offline'
      const until = num(status.until)
      return {
        id: num(member.id ?? member.player_id),
        name: text(member.name, 'Unknown'),
        level: num(member.level, 1),
        state: STATES[text(status.state).toLowerCase()] ?? 'other',
        description: text(status.description),
        until: until > 0 ? until * 1000 : null,
        lastAction
      }
    })
    .filter((target) => target.id > 0)
}

export function parseChain(body: unknown, now: number): { current: number; timeoutAt: number | null } {
  const data = checkError(body)
  const chain = record(data.chain)
  const current = num(chain.current)
  const timeout = num(chain.timeout)
  return { current, timeoutAt: current > 0 && timeout > 0 ? now + timeout * 1000 : null }
}

export function parseAttacks(body: unknown): RawAttack[] {
  const data = checkError(body)
  return list(data.attacks)
    .map((item) => {
      const attack = record(item)
      const attacker = attack.attacker === null ? null : record(attack.attacker)
      const defender = record(attack.defender)
      const attackerFaction = attacker ? record(attacker.faction) : {}
      const defenderFaction = record(defender.faction)
      return {
        code: text(attack.code, String(num(attack.id))),
        started: num(attack.started),
        ended: num(attack.ended ?? attack.started),
        attackerId: attacker ? num(attacker.id) || null : null,
        attackerName: attacker ? text(attacker.name) || null : null,
        attackerFactionId: attacker ? num(attackerFaction.id) || null : null,
        defenderId: num(defender.id),
        defenderFactionId: num(defenderFaction.id) || null,
        result: text(attack.result),
        respect: num(attack.respect_gain),
        rankedWar: attack.is_ranked_war === true
      }
    })
    .filter((attack) => attack.code !== '' && attack.defenderId > 0)
}

export function parseLastWarId(body: unknown): number | null {
  const data = checkError(body)
  const wars = list(data.rankedwars)
    .map((item) => record(item))
    .filter((war) => num(war.id) > 0)
    .sort((a, b) => num(b.start) - num(a.start))
  const latest = wars[0]
  return latest ? num(latest.id) : null
}

export function parseReport(body: unknown, myFactionId: number): WarReport | null {
  const data = checkError(body)
  const report = record(data.rankedwarreport)
  const factions = list(report.factions).map((item) => record(item))
  const us = factions.find((faction) => num(faction.id) === myFactionId)
  const them = factions.find((faction) => num(faction.id) !== myFactionId)
  if (!us || !them) return null
  return {
    warId: num(report.id),
    start: num(report.start) * 1000,
    end: num(report.end) > 0 ? num(report.end) * 1000 : null,
    us: { id: num(us.id), name: text(us.name), score: num(us.score) },
    them: { id: num(them.id), name: text(them.name), score: num(them.score) },
    members: list(us.members)
      .map((item) => {
        const member = record(item)
        return { id: num(member.id), name: text(member.name), level: num(member.level, 1), attacks: num(member.attacks), score: num(member.score) }
      })
      .filter((member) => member.id > 0)
  }
}

export class WarTornApi {
  constructor(
    private readonly key: string,
    private readonly call: typeof fetch = fetch
  ) {}

  async get(path: string, params: Record<string, string> = {}): Promise<unknown> {
    const url = new URL(`https://api.torn.com/${path}`)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
    url.searchParams.set('key', this.key)
    url.searchParams.set('comment', 'TDFW')
    const response = await this.call(url, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new TornApiError(0, `Torn answered ${response.status}`)
    return response.json()
  }

  async myFaction(): Promise<{ factionId: number; playerId: number }> {
    return parseMyFaction(await this.get('user/', { selections: 'profile' }))
  }

  async war(myFactionId: number): Promise<WarInfo | null> {
    return parseWar(await this.get('v2/faction/wars'), myFactionId)
  }

  async members(factionId: number): Promise<WarTarget[]> {
    return parseMembers(await this.get(`v2/faction/${factionId}/members`, { striptags: 'true' }))
  }

  async chain(now: number): Promise<{ current: number; timeoutAt: number | null }> {
    return parseChain(await this.get('v2/faction/chain'), now)
  }

  async attacks(from: number): Promise<RawAttack[]> {
    return parseAttacks(await this.get('v2/user/attacks', { limit: '100', from: String(Math.floor(from / 1000)), sort: 'DESC' }))
  }

  async lastWarId(): Promise<number | null> {
    return parseLastWarId(await this.get('v2/faction/rankedwars', { limit: '5', sort: 'DESC' }))
  }

  async report(warId: number, myFactionId: number): Promise<WarReport | null> {
    return parseReport(await this.get(`v2/faction/${warId}/rankedwarreport`), myFactionId)
  }
}
