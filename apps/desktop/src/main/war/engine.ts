import {
  attackUrl,
  capWarning,
  hitsToBonus,
  leadPerHour,
  myWarHits,
  nextBonus,
  retalsFrom,
  sortTargets,
  warEta,
  type RawAttack,
  type WarEta,
  type WarReport,
  type WarState,
  type WarTermsView
} from '@app/shared'
import { TornApiError } from '../torn/api'
import { roomMessage, RoomError, type RoomClient } from './room'
import type { WarTornApi } from './torn'

export type WarAlertKind = 'war_retal' | 'war_bonus' | 'war_cap'

export interface WarAlert {
  kind: WarAlertKind
  title: string
  body: string
  link: string | null
}

export interface WarEngineOptions {
  api: () => Promise<WarTornApi | null>
  key: () => Promise<string | null>
  room: RoomClient
  joined: () => boolean
  onState: (state: WarState) => void
  onAlert: (alert: WarAlert) => void
  now?: () => number
}

const TORN_TICK_MS = 15_000
const ROOM_FAST_MS = 4_000
const ROOM_SLOW_MS = 60_000
const IDLE_WAR_CHECK_MS = 5 * 60_000
const ACTIVE_WAR_CHECK_MS = 30_000
const ATTACKS_EVERY_MS = 20_000
const FACTION_RECHECK_MS = 30 * 60_000
const SAMPLE_WINDOW_MS = 2 * 60 * 60_000

export function emptyWarState(): WarState {
  return {
    status: 'loading',
    message: null,
    factionId: null,
    war: null,
    targets: [],
    chain: null,
    room: { joined: false, connected: false, playerId: null, leader: false, factionPremium: false, factionPremiumUntil: null, error: null },
    claims: [],
    retals: [],
    terms: null,
    myHits: 0,
    myScore: 0,
    leadPerHour: 0,
    updatedAt: 0
  }
}

export class WarEngine {
  private state: WarState = emptyWarState()
  private tornTimer: ReturnType<typeof setTimeout> | null = null
  private roomTimer: ReturnType<typeof setTimeout> | null = null
  private running = false
  private token: string | null = null
  private playerId: number | null = null
  private factionCheckedAt = 0
  private warCheckedAt = 0
  private attacksAt = 0
  private samples: Array<{ at: number; lead: number }> = []
  private sentRetals = new Set<string>()
  private alertedRetals = new Set<string>()
  private bonusAlertedFor = new Set<string>()
  private capAlerted = new Map<number, string>()
  private readonly now: () => number

  constructor(private readonly options: WarEngineOptions) {
    this.now = options.now ?? Date.now
  }

  get current(): WarState {
    return this.state
  }

  eta(): WarEta | null {
    return this.state.war ? warEta(this.state.war, this.now(), leadPerHour(this.samples)) : null
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.state = { ...emptyWarState(), room: { ...emptyWarState().room, joined: this.options.joined() } }
    void this.tornTick()
    void this.roomTick()
  }

  stop(): void {
    this.running = false
    if (this.tornTimer) clearTimeout(this.tornTimer)
    if (this.roomTimer) clearTimeout(this.roomTimer)
    this.tornTimer = null
    this.roomTimer = null
  }

  restart(): void {
    this.stop()
    this.token = null
    this.playerId = null
    this.factionCheckedAt = 0
    this.warCheckedAt = 0
    this.attacksAt = 0
    this.samples = []
    this.start()
  }

  private set(patch: Partial<WarState>): void {
    this.state = { ...this.state, ...patch, updatedAt: this.now() }
    this.options.onState(this.state)
  }

  private setRoom(patch: Partial<WarState['room']>): void {
    this.set({ room: { ...this.state.room, ...patch } })
  }

  private scheduleTorn(ms: number): void {
    if (!this.running) return
    if (this.tornTimer) clearTimeout(this.tornTimer)
    this.tornTimer = setTimeout(() => void this.tornTick(), ms)
  }

  private scheduleRoom(ms: number): void {
    if (!this.running) return
    if (this.roomTimer) clearTimeout(this.roomTimer)
    this.roomTimer = setTimeout(() => void this.roomTick(), ms)
  }

  private warLive(): boolean {
    const war = this.state.war
    if (!war) return false
    const now = this.now()
    return war.end === null || war.end > now
  }

  private async tornTick(): Promise<void> {
    if (!this.running) return
    const api = await this.options.api()
    if (!api) {
      this.set({ ...emptyWarState(), status: 'nokey', room: { ...this.state.room } })
      this.scheduleTorn(TORN_TICK_MS * 4)
      return
    }
    const now = this.now()
    try {
      if (this.state.factionId === null || now - this.factionCheckedAt > FACTION_RECHECK_MS) {
        const me = await api.myFaction()
        this.factionCheckedAt = now
        this.playerId = me.playerId
        this.set({ factionId: me.factionId })
      }
      const factionId = this.state.factionId ?? 0
      if (factionId <= 0) {
        this.set({ status: 'nofaction', message: null, war: null, targets: [], chain: null })
        this.scheduleTorn(FACTION_RECHECK_MS)
        return
      }
      const warEvery = this.warLive() ? ACTIVE_WAR_CHECK_MS : IDLE_WAR_CHECK_MS
      if (now - this.warCheckedAt >= warEvery) {
        const war = await api.war(factionId)
        this.warCheckedAt = now
        if (war && (!this.state.war || this.state.war.warId !== war.warId)) {
          this.samples = []
          this.bonusAlertedFor.clear()
        }
        if (war) {
          this.samples = [...this.samples, { at: now, lead: war.us.score - war.them.score }].filter((sample) => now - sample.at <= SAMPLE_WINDOW_MS)
        }
        this.set({ war, leadPerHour: leadPerHour(this.samples) })
      }
      const war = this.state.war
      if (!war || (war.end !== null && war.end <= now)) {
        this.set({ status: 'nowar', message: null, targets: [], chain: null })
        this.scheduleTorn(TORN_TICK_MS * 2)
        return
      }
      const [targets, chain] = await Promise.all([api.members(war.them.id), api.chain(now)])
      this.set({
        status: 'war',
        message: null,
        targets: sortTargets(targets, now),
        chain: { ...chain, nextBonus: nextBonus(chain.current) }
      })
      this.checkBonus(war.warId, war.start, chain.current, now)
      if (now - this.attacksAt >= ATTACKS_EVERY_MS) {
        this.attacksAt = now
        const attacks = await api.attacks(Math.max(war.start, now - 6 * 60 * 60_000))
        await this.useAttacks(attacks, war.them.id, war.start, war.warId, now)
      }
    } catch (error) {
      const message =
        error instanceof TornApiError ? `Torn said: ${error.message}` : 'Could not reach Torn. Trying again shortly.'
      this.set({ status: this.state.war ? this.state.status : 'error', message })
    }
    this.scheduleTorn(TORN_TICK_MS)
  }

  private checkBonus(warId: number, warStart: number, current: number, now: number): void {
    if (now < warStart) return
    const left = hitsToBonus(current)
    const bonus = nextBonus(current)
    if (left !== 1 || bonus === null) return
    const id = `${warId}:${bonus}`
    if (this.bonusAlertedFor.has(id)) return
    this.bonusAlertedFor.add(id)
    this.options.onAlert({
      kind: 'war_bonus',
      title: `Next hit is chain bonus ${bonus}`,
      body: 'Make it a war target, or the bonus is wasted on an outside hit.',
      link: null
    })
  }

  private async useAttacks(attacks: RawAttack[], enemyId: number, warStart: number, warId: number, now: number): Promise<void> {
    const me = this.playerId
    if (me === null) return
    const mine = myWarHits(attacks, me, enemyId, warStart)
    this.set({ myHits: mine.hits, myScore: mine.score })
    this.checkCap(warId, this.state.terms, mine.hits, mine.score)
    const fresh = retalsFrom(attacks, me, enemyId, now).filter((attack) => !this.sentRetals.has(attack.code))
    if (fresh.length === 0 || !this.token) return
    try {
      await this.options.room.retals(
        this.token,
        fresh.map((attack) => ({
          code: attack.code.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || `a${attack.ended}`,
          attackerId: attack.attackerId as number,
          attackerName: (attack.attackerName ?? 'Unknown').slice(0, 40),
          at: attack.ended * 1000
        }))
      )
      for (const attack of fresh) this.sentRetals.add(attack.code)
      void this.roomTick()
    } catch (error) {
      if (error instanceof RoomError && error.status === 401) this.token = null
    }
  }

  private checkCap(warId: number, terms: WarTermsView | null, hits: number, score: number): void {
    const level = capWarning(terms, hits, score)
    if (level === 'none' || this.capAlerted.get(warId) === level) return
    this.capAlerted.set(warId, level)
    const limits = [terms?.hitCap ? `${terms.hitCap} hits` : null, terms?.scoreCap ? `${terms.scoreCap} score` : null].filter(Boolean).join(' and ')
    this.options.onAlert({
      kind: 'war_cap',
      title: level === 'reached' ? 'War limit reached' : 'Close to your war limit',
      body: `You have ${hits} war hits and ${score} score. Your leader set a limit of ${limits}.`,
      link: null
    })
  }

  private async ensureToken(): Promise<string | null> {
    if (this.token) return this.token
    const key = await this.options.key()
    if (!key) return null
    const session = await this.options.room.open(key)
    this.token = session.token
    this.playerId = session.playerId
    this.setRoom({ connected: true, playerId: session.playerId, leader: session.leader, error: null })
    return this.token
  }

  private async roomTick(): Promise<void> {
    if (!this.running) return
    const joined = this.options.joined()
    if (!joined) {
      this.token = null
      this.setRoom({ joined: false, connected: false, error: null })
      this.set({ claims: [], retals: [], terms: null })
      this.scheduleRoom(ROOM_SLOW_MS)
      return
    }
    try {
      const token = await this.ensureToken()
      if (!token) {
        this.setRoom({ joined: true, connected: false, error: 'Add your API key first.' })
        this.scheduleRoom(ROOM_SLOW_MS)
        return
      }
      const room = await this.options.room.state(token)
      const now = this.now()
      const retals = room.retals.map((item) => ({
        code: item.code,
        attackerId: item.attackerId,
        attackerName: item.attackerName,
        victimId: item.victimId,
        victimName: item.victimName,
        until: new Date(item.until).getTime()
      }))
      this.set({
        room: {
          joined: true,
          connected: true,
          playerId: room.playerId,
          leader: room.leader,
          factionPremium: room.factionPremium,
          factionPremiumUntil: room.factionPremiumUntil,
          error: null
        },
        claims: room.claims.map((claim) => ({ ...claim, expiresAt: new Date(claim.expiresAt).getTime() })),
        retals,
        terms: room.terms
      })
      if (this.warLive()) {
        for (const retal of retals) {
          if (this.alertedRetals.has(retal.code) || retal.until <= now) continue
          this.alertedRetals.add(retal.code)
          const left = Math.max(0, Math.round((retal.until - now) / 1000))
          const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
          const who = retal.victimId === room.playerId ? 'you' : retal.victimName
          this.options.onAlert({
            kind: 'war_retal',
            title: `Retal on ${retal.attackerName}`,
            body: `They hit ${who}. Hospitalise them for 1.5x, ${clock} left.`,
            link: attackUrl(retal.attackerId)
          })
        }
        if (this.alertedRetals.size > 2000) this.alertedRetals = new Set([...this.alertedRetals].slice(-500))
      }
    } catch (error) {
      if (error instanceof RoomError && error.status === 401) this.token = null
      this.setRoom({ joined: true, connected: false, error: roomMessage(error) })
    }
    this.scheduleRoom(this.warLive() ? ROOM_FAST_MS : ROOM_SLOW_MS)
  }

  async claim(targetId: number): Promise<string | null> {
    try {
      const token = await this.ensureToken()
      if (!token) return 'Join the War Room first.'
      await this.options.room.claim(token, targetId)
      await this.roomTick()
      return null
    } catch (error) {
      if (error instanceof RoomError && error.code === 'claimed') {
        const claim = (error.detail as { claim?: { byName?: string } } | null)?.claim
        await this.roomTick()
        return claim?.byName ? `${claim.byName} already claimed this target.` : roomMessage(error)
      }
      if (error instanceof RoomError && error.status === 401) this.token = null
      return roomMessage(error)
    }
  }

  async release(targetId: number): Promise<string | null> {
    try {
      const token = await this.ensureToken()
      if (!token) return 'Join the War Room first.'
      await this.options.room.release(token, targetId)
      await this.roomTick()
      return null
    } catch (error) {
      return roomMessage(error)
    }
  }

  async setTerms(terms: WarTermsView): Promise<string | null> {
    try {
      const token = await this.ensureToken()
      if (!token) return 'Join the War Room first.'
      await this.options.room.terms(token, terms)
      await this.roomTick()
      return null
    } catch (error) {
      return roomMessage(error)
    }
  }

  async report(): Promise<{ report: WarReport | null; error: string | null }> {
    const api = await this.options.api()
    if (!api) return { report: null, error: 'Add your API key first.' }
    const factionId = this.state.factionId
    if (!factionId) return { report: null, error: 'You need to be in a faction.' }
    try {
      const warId = this.state.war?.end && this.state.war.end <= this.now() ? this.state.war.warId : await api.lastWarId()
      if (!warId) return { report: null, error: 'Your faction has no finished ranked war yet.' }
      const report = await api.report(warId, factionId)
      return report ? { report, error: null } : { report: null, error: 'Torn has no report for that war yet. Reports appear once a war ends.' }
    } catch (error) {
      return { report: null, error: error instanceof TornApiError ? `Torn said: ${error.message}` : 'Could not reach Torn.' }
    }
  }
}
