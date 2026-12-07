import type { Bar, Snapshot } from '@app/shared'
import type { TornClient } from './client'

export type MockProfile = 'regular' | 'newbie'

export interface MockOptions {
  start: number
  scale: number
  now: () => number
  profile: MockProfile
}

const MINUTE = 60
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export class MockTornClient implements TornClient {
  private readonly start: number
  private readonly scale: number
  private readonly now: () => number
  private readonly profile: MockProfile

  constructor(options: Partial<MockOptions> = {}) {
    this.now = options.now ?? Date.now
    this.start = options.start ?? this.now()
    this.scale = options.scale ?? 1
    this.profile = options.profile ?? 'regular'
  }

  private real(simSeconds: number): number {
    return this.start + (simSeconds * 1000) / this.scale
  }

  private bar(startValue: number, max: number, step: number, everySeconds: number, sim: number): Bar {
    const current = Math.min(max, startValue + Math.floor(sim / everySeconds) * step)
    if (current >= max) return { current: max, max, fullAt: null }
    const ticksLeft = Math.ceil((max - startValue) / step)
    return { current, max, fullAt: this.real(ticksLeft * everySeconds) }
  }

  private ending(simSeconds: number, sim: number): number | null {
    return sim < simSeconds ? this.real(simSeconds) : null
  }

  private newbie(at: number, sim: number): Snapshot {
    return {
      at,
      practice: true,
      name: 'hexly',
      level: 3,
      ageDays: 4,
      hasJob: false,
      inFaction: false,
      bars: {
        energy: this.bar(85, 100, 5, 15 * MINUTE, sim),
        nerve: this.bar(9, 15, 1, 5 * MINUTE, sim),
        happy: { current: 250, max: 250, fullAt: null },
        life: { current: 150, max: 150, fullAt: null }
      },
      cooldowns: { drug: null, booster: null, medical: null },
      travel: { destination: null, landsAt: null },
      status: { state: 'okay', until: null },
      chain: { current: 0, timeoutAt: null },
      organisedCrimeReadyAt: null,
      educationEndsAt: null,
      bankInvestmentEndsAt: null,
      walletCash: sim < 8 * MINUTE ? 180_000 : 420_000
    }
  }

  async fetchSnapshot(): Promise<Snapshot> {
    const at = this.now()
    const sim = ((at - this.start) / 1000) * this.scale
    if (this.profile === 'newbie') return this.newbie(at, sim)
    const landing = 12 * MINUTE
    const flying = sim < landing
    const chainTimeout = 5 * MINUTE
    return {
      at,
      practice: true,
      name: 'hexly',
      level: 47,
      ageDays: 812,
      hasJob: true,
      inFaction: true,
      bars: {
        energy: this.bar(135, 150, 5, 10 * MINUTE, sim),
        nerve: this.bar(42, 60, 1, 5 * MINUTE, sim),
        happy: this.bar(4525, 5025, 5, 15 * MINUTE, sim),
        life: { current: 7250, max: 7250, fullAt: null }
      },
      cooldowns: {
        drug: this.ending(20 * MINUTE, sim),
        booster: this.ending(2 * HOUR + 14 * MINUTE, sim),
        medical: null
      },
      travel: {
        destination: flying ? 'Mexico' : null,
        landsAt: flying ? this.real(landing) : null
      },
      status: {
        state: flying ? 'traveling' : 'abroad',
        until: flying ? this.real(landing) : null
      },
      chain: {
        current: sim < chainTimeout ? 142 : 0,
        timeoutAt: this.ending(chainTimeout, sim)
      },
      organisedCrimeReadyAt: this.ending(6 * HOUR, sim),
      educationEndsAt: this.ending(3 * DAY, sim),
      bankInvestmentEndsAt: this.ending(40 * MINUTE, sim),
      walletCash: sim < 8 * MINUTE ? 2_150_000 : 14_500_000
    }
  }
}
