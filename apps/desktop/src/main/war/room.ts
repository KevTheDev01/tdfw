export interface RoomSession {
  token: string
  playerId: number
  name: string
  factionId: number
  factionName: string
  leader: boolean
}

export interface RoomState {
  playerId: number
  factionId: number
  leader: boolean
  factionPremiumUntil: string | null
  factionPremium: boolean
  claims: Array<{ targetId: number; byId: number; byName: string; expiresAt: string }>
  retals: Array<{ code: string; attackerId: number; attackerName: string; victimId: number; victimName: string; at: string; until: string }>
  terms: { hitCap: number | null; scoreCap: number | null; note: string } | null
}

export class RoomError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: unknown = null
  ) {
    super(code)
  }
}

const MESSAGES: Record<string, string> = {
  bad_key: 'Torn did not accept your API key.',
  no_faction: 'You need to be in a faction to join a War Room.',
  torn_unavailable: 'Torn could not be reached. Try again in a minute.',
  war_session: 'Your War Room session ran out. Joining again.',
  not_leader: 'Only your leader or co-leader can change this.',
  faction_premium: 'This needs faction premium.',
  claimed: 'Someone else has already claimed that target.',
  offline: 'Could not reach the TDFW server.'
}

export function roomMessage(error: unknown): string {
  if (error instanceof RoomError) return MESSAGES[error.code] ?? 'Something went wrong with the War Room.'
  return MESSAGES.offline as string
}

export function createRoomClient(baseUrl: () => string, call: typeof fetch = fetch) {
  async function request<T>(method: string, path: string, token: string | null, body?: unknown): Promise<T> {
    let response: Response
    try {
      response = await call(`${baseUrl()}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(token ? { authorization: `Bearer ${token}` } : {})
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(10_000)
      })
    } catch {
      throw new RoomError(0, 'offline')
    }
    if (response.status === 204) return undefined as T
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (!response.ok) throw new RoomError(response.status, typeof data.error === 'string' ? data.error : 'unknown', data)
    return data as T
  }

  return {
    open: (key: string) => request<RoomSession>('POST', '/war/session', null, { key }),
    state: (token: string) => request<RoomState>('GET', '/war/state', token),
    claim: (token: string, targetId: number) => request<unknown>('POST', '/war/claims', token, { targetId }),
    release: (token: string, targetId: number) => request<void>('DELETE', `/war/claims/${targetId}`, token),
    retals: (token: string, attacks: Array<{ code: string; attackerId: number; attackerName: string; at: number }>) =>
      request<{ added: number }>('POST', '/war/retals', token, { attacks }),
    terms: (token: string, terms: { hitCap: number | null; scoreCap: number | null; note: string }) =>
      request<unknown>('PUT', '/war/terms', token, terms)
  }
}

export type RoomClient = ReturnType<typeof createRoomClient>
