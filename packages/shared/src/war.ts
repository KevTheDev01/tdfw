export type WarTargetState = 'okay' | 'hospital' | 'traveling' | 'abroad' | 'jail' | 'federal' | 'fallen' | 'other'
export type LastAction = 'online' | 'idle' | 'offline'

export interface WarTarget {
  id: number
  name: string
  level: number
  state: WarTargetState
  description: string
  until: number | null
  lastAction: LastAction
}

export interface WarSide {
  id: number
  name: string
  score: number
  chain: number
}

export interface WarInfo {
  warId: number
  start: number
  end: number | null
  target: number
  us: WarSide
  them: WarSide
}

export interface WarChainView {
  current: number
  timeoutAt: number | null
  nextBonus: number | null
}

export interface WarClaimView {
  targetId: number
  byId: number
  byName: string
  expiresAt: number
}

export interface WarRetalView {
  code: string
  attackerId: number
  attackerName: string
  victimId: number
  victimName: string
  until: number
}

export interface WarTermsView {
  hitCap: number | null
  scoreCap: number | null
  note: string
}

export interface WarRoom {
  joined: boolean
  connected: boolean
  playerId: number | null
  leader: boolean
  factionPremium: boolean
  factionPremiumUntil: string | null
  error: string | null
}

export type WarStatus = 'nokey' | 'loading' | 'nofaction' | 'nowar' | 'war' | 'error'

export interface WarState {
  status: WarStatus
  message: string | null
  factionId: number | null
  war: WarInfo | null
  targets: WarTarget[]
  chain: WarChainView | null
  room: WarRoom
  claims: WarClaimView[]
  retals: WarRetalView[]
  terms: WarTermsView | null
  myHits: number
  myScore: number
  leadPerHour: number
  updatedAt: number
}

export interface WarReportMember {
  id: number
  name: string
  level: number
  attacks: number
  score: number
}

export interface WarReport {
  warId: number
  start: number
  end: number | null
  us: { id: number; name: string; score: number }
  them: { id: number; name: string; score: number }
  members: WarReportMember[]
}

export interface WarEta {
  currentTarget: number
  lead: number
  leader: 'us' | 'them' | 'tie'
  endsAt: number | null
}

export interface RawAttack {
  code: string
  started: number
  ended: number
  attackerId: number | null
  attackerName: string | null
  attackerFactionId: number | null
  defenderId: number
  defenderFactionId: number | null
  result: string
  respect: number
  rankedWar: boolean
}

export type PayoutMethod = 'attacks' | 'score' | 'equal'

export interface PayoutOptions {
  pot: number
  factionCutPercent: number
  method: PayoutMethod
  minAttacks: number
}

export interface PayoutRow {
  id: number
  name: string
  attacks: number
  score: number
  share: number
}

export const CHAIN_BONUSES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000] as const
export const RETAL_MS = 5 * 60 * 1000
export const HOUR_MS = 60 * 60 * 1000
export const WAR_DECAY_AFTER_HOURS = 24
export const WAR_MAX_HOURS = 123
export const ABROAD_MULTIPLIER = 1.25
export const RETAL_MULTIPLIER = 1.5
export const FACTION_CODE_PREFIX = 'FW-'

const LOST_RESULTS = new Set(['lost', 'stalemate', 'timeout', 'escape', 'interrupted', 'assist'])

export function attackUrl(id: number): string {
  return `https://www.torn.com/loader.php?sid=attack&user2ID=${id}`
}

export function profileUrl(id: number): string {
  return `https://www.torn.com/profiles.php?XID=${id}`
}

export function nextBonus(current: number): number | null {
  for (const bonus of CHAIN_BONUSES) if (bonus > current) return bonus
  return null
}

export function hitsToBonus(current: number): number | null {
  const bonus = nextBonus(current)
  return bonus === null ? null : bonus - current
}

function rank(target: WarTarget, now: number): number {
  switch (target.state) {
    case 'okay':
      return target.lastAction === 'online' ? 1 : 0
    case 'hospital':
      return target.until !== null && target.until - now <= 60_000 ? 2 : 3
    case 'abroad':
      return 4
    case 'traveling':
      return 5
    case 'jail':
      return 6
    case 'federal':
      return 8
    case 'fallen':
      return 9
    default:
      return 7
  }
}

export function sortTargets(targets: WarTarget[], now: number): WarTarget[] {
  return [...targets].sort((a, b) => {
    const byRank = rank(a, now) - rank(b, now)
    if (byRank !== 0) return byRank
    if (a.state === 'hospital' || a.state === 'jail' || a.state === 'traveling') return (a.until ?? Infinity) - (b.until ?? Infinity)
    return b.level - a.level
  })
}

export function hittable(target: WarTarget, now: number): boolean {
  if (target.state === 'okay') return true
  return target.state === 'hospital' && target.until !== null && target.until <= now
}

export function targetAt(war: Pick<WarInfo, 'start' | 'target'>, at: number): number {
  const hours = Math.floor((at - war.start) / HOUR_MS)
  if (hours < WAR_DECAY_AFTER_HOURS) return war.target
  const left = 1 - (hours - WAR_DECAY_AFTER_HOURS + 1) * 0.01
  return Math.max(0, Math.round(war.target * left))
}

export function warEta(war: WarInfo, now: number, leadPerHour: number): WarEta {
  const diff = war.us.score - war.them.score
  const lead = Math.abs(diff)
  const leader = diff > 0 ? 'us' : diff < 0 ? 'them' : 'tie'
  const currentTarget = targetAt(war, now)
  if (war.end !== null && war.end <= now) return { currentTarget, lead, leader, endsAt: war.end }
  if (lead >= currentTarget && leader !== 'tie') return { currentTarget, lead, leader, endsAt: now }
  const growth = Math.max(0, leadPerHour)
  const limit = war.start + WAR_MAX_HOURS * HOUR_MS
  const firstStep = Math.max(now, war.start)
  for (let at = Math.ceil((firstStep - war.start) / HOUR_MS) * HOUR_MS + war.start; at <= limit; at += HOUR_MS) {
    const projected = lead + (growth * (at - now)) / HOUR_MS
    if (projected >= targetAt(war, at)) return { currentTarget, lead, leader, endsAt: at }
  }
  return { currentTarget, lead, leader, endsAt: null }
}

export function leadPerHour(samples: Array<{ at: number; lead: number }>): number {
  if (samples.length < 2) return 0
  const first = samples[0] as { at: number; lead: number }
  const last = samples[samples.length - 1] as { at: number; lead: number }
  const hours = (last.at - first.at) / HOUR_MS
  if (hours <= 0) return 0
  return (last.lead - first.lead) / hours
}

export function retalsFrom(attacks: RawAttack[], myId: number, enemyFactionId: number, now: number): RawAttack[] {
  return attacks.filter(
    (attack) =>
      attack.defenderId === myId &&
      attack.attackerId !== null &&
      attack.attackerFactionId === enemyFactionId &&
      attack.result.toLowerCase() !== 'assist' &&
      attack.ended * 1000 > now - RETAL_MS
  )
}

export function myWarHits(attacks: RawAttack[], myId: number, enemyFactionId: number, warStart: number): { hits: number; score: number } {
  let hits = 0
  let score = 0
  for (const attack of attacks) {
    if (attack.attackerId !== myId || attack.ended * 1000 < warStart) continue
    if (attack.defenderFactionId !== enemyFactionId) continue
    if (LOST_RESULTS.has(attack.result.toLowerCase()) || attack.respect <= 0) continue
    hits += 1
    score += attack.respect
  }
  return { hits, score: Math.round(score * 100) / 100 }
}

export function capWarning(terms: WarTermsView | null, hits: number, score: number): 'none' | 'near' | 'reached' {
  if (!terms) return 'none'
  const hitState = terms.hitCap === null ? 'none' : hits >= terms.hitCap ? 'reached' : hits >= terms.hitCap - 2 ? 'near' : 'none'
  const scoreState =
    terms.scoreCap === null ? 'none' : score >= terms.scoreCap ? 'reached' : score >= terms.scoreCap * 0.9 ? 'near' : 'none'
  if (hitState === 'reached' || scoreState === 'reached') return 'reached'
  if (hitState === 'near' || scoreState === 'near') return 'near'
  return 'none'
}

export function payout(members: WarReportMember[], options: PayoutOptions): PayoutRow[] {
  const pot = Math.max(0, Math.floor(options.pot))
  const cut = Math.min(100, Math.max(0, options.factionCutPercent))
  const share = Math.floor((pot * (100 - cut)) / 100)
  const eligible = members.filter((member) => member.attacks >= Math.max(0, options.minAttacks) && member.attacks > 0)
  const weight = (member: WarReportMember): number =>
    options.method === 'attacks' ? member.attacks : options.method === 'score' ? Math.max(0, member.score) : 1
  const total = eligible.reduce((sum, member) => sum + weight(member), 0)
  const rows = members.map((member) => {
    const counts = eligible.includes(member) && total > 0
    return {
      id: member.id,
      name: member.name,
      attacks: member.attacks,
      score: member.score,
      share: counts ? Math.floor((share * weight(member)) / total) : 0
    }
  })
  return rows.sort((a, b) => b.share - a.share || b.score - a.score)
}

export function payoutText(rows: PayoutRow[], title: string): string {
  const lines = rows.filter((row) => row.share > 0).map((row) => `${row.name} [${row.id}]: $${row.share.toLocaleString('en-GB')} (${row.attacks} hits, ${row.score.toFixed(2)} score)`)
  return [title, ...lines].join('\n')
}
