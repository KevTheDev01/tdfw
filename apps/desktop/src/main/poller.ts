import type { Snapshot } from '@app/shared'
import type { TornClient } from './torn/client'

export interface PollerOptions {
  intervalMs: number
  onSnapshot: (next: Snapshot, prev: Snapshot | null) => void
  onError?: (error: unknown) => void
}

export class Poller {
  private timer: ReturnType<typeof setInterval> | null = null
  private busy = false
  private last: Snapshot | null = null
  private intervalMs: number

  constructor(
    private client: TornClient | null,
    private readonly options: PollerOptions
  ) {
    this.intervalMs = options.intervalMs
  }

  setClient(client: TornClient | null): void {
    this.stop()
    this.client = client
    this.last = null
  }

  get latest(): Snapshot | null {
    return this.last
  }

  async pollNow(): Promise<void> {
    const client = this.client
    if (this.busy || !client) return
    this.busy = true
    try {
      const next = await client.fetchSnapshot()
      if (client !== this.client) return
      const prev = this.last
      this.last = next
      this.options.onSnapshot(next, prev)
    } catch (error) {
      this.options.onError?.(error)
    } finally {
      this.busy = false
    }
  }

  start(): void {
    this.stop()
    void this.pollNow()
    this.timer = setInterval(() => void this.pollNow(), this.intervalMs)
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  setIntervalMs(intervalMs: number): void {
    this.intervalMs = intervalMs
    if (this.timer) this.start()
  }
}
