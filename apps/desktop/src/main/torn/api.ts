import type { Bar, PlayerState, Snapshot } from '@app/shared'
import type { TornClient } from './client'

export const SELECTIONS = 'profile,bars,cooldowns,travel,money,education'
export const KEY_GONE_CODES = [2, 10, 13, 18]

const STATES: Record<string, PlayerState> = {
  okay: 'okay',
  hospital: 'hospital',
  jail: 'jail',
  federal: 'jail',
  traveling: 'traveling',
  abroad: 'abroad'
}

export class TornApiError extends Error {
  constructor(
    readonly code: number,
    message: string
  ) {
    super(message)
  }

  get keyGone(): boolean {
    return KEY_GONE_CODES.includes(this.code)
  }
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function number(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function after(seconds: unknown, now: number): number | null {
  const left = number(seconds)
  return left > 0 ? now + left * 1000 : null
}

function bar(raw: unknown, now: number): Bar {
  const source = record(raw)
  const max = Math.max(1, number(source.maximum, 1))
  const current = number(source.current)
  return { current, max, fullAt: current >= max ? null : after(source.fulltime, now) }
}

export function toSnapshot(raw: unknown, now: number): Snapshot {
  const data = record(raw)
  const error = record(data.error)
  if (data.error !== undefined) throw new TornApiError(number(error.code, 0), String(error.error ?? 'Torn returned an error'))
  const status = record(data.status)
  const travel = record(data.travel)
  const cooldowns = record(data.cooldowns)
  const chain = record(data.chain)
  const job = record(data.job)
  const faction = record(data.faction)
  const bank = record(data.city_bank)
  const landsAt = number(travel.time_left) > 0 ? number(travel.timestamp) * 1000 || after(travel.time_left, now) : null
  const state = STATES[String(status.state ?? '').toLowerCase()] ?? 'okay'
  return {
    at: now,
    playerId: number(data.player_id) || undefined,
    name: typeof data.name === 'string' ? data.name : 'You',
    level: number(data.level, 1),
    ageDays: number(data.age),
    hasJob: number(job.company_id) > 0 || (typeof job.job === 'string' && job.job !== '' && job.job !== 'None'),
    inFaction: number(faction.faction_id) > 0,
    bars: {
      energy: bar(data.energy, now),
      nerve: bar(data.nerve, now),
      happy: bar(data.happy, now),
      life: bar(data.life, now)
    },
    cooldowns: {
      drug: after(cooldowns.drug, now),
      booster: after(cooldowns.booster, now),
      medical: after(cooldowns.medical, now)
    },
    travel: {
      destination: landsAt && typeof travel.destination === 'string' ? travel.destination : null,
      landsAt
    },
    status: { state, until: number(status.until) > 0 ? number(status.until) * 1000 : null },
    chain: { current: number(chain.current), timeoutAt: number(chain.current) > 0 ? after(chain.timeout, now) : null },
    organisedCrimeReadyAt: null,
    educationEndsAt: after(data.education_timeleft, now),
    bankInvestmentEndsAt: number(bank.amount) > 0 ? after(bank.time_left, now) : null,
    walletCash: number(data.money_onhand)
  }
}

export class TornApiClient implements TornClient {
  constructor(
    private readonly key: string,
    private readonly call: typeof fetch = fetch,
    private readonly now: () => number = Date.now
  ) {}

  async fetchSnapshot(): Promise<Snapshot> {
    const url = `https://api.torn.com/user/?selections=${SELECTIONS}&key=${encodeURIComponent(this.key)}&comment=TDFW`
    const response = await this.call(url, { signal: AbortSignal.timeout(15_000) })
    if (!response.ok) throw new TornApiError(0, `Torn answered ${response.status}`)
    return toSnapshot(await response.json(), this.now())
  }
}
