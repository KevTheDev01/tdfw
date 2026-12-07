import type { Snapshot } from '@app/shared'

export interface TornClient {
  fetchSnapshot(): Promise<Snapshot>
}
