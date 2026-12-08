import type { AccountStatus, MeResponse, VerifyResponse } from '@app/shared'

export interface AccountDeps {
  baseUrl: () => string
  getToken: () => Promise<string | null>
  setToken: (token: string | null) => Promise<void>
  fetch?: typeof fetch
}

const MESSAGES: Record<string, string> = {
  invalid: 'That code is not right',
  expired: 'That code has expired, ask for a new one',
  locked: 'Too many wrong tries, ask for a new code',
  invalid_email: 'That email address does not look right',
  mail_failed: 'The email could not be sent right now. Try again in a minute.',
  not_signed_in: 'Sign in to your TDFW account in Account first.',
  name_required: 'Pick a forum name first.',
  name_invalid: 'Names are 3 to 20 letters, numbers, dashes or underscores.',
  name_reserved: 'That name is reserved. Pick another.',
  name_taken: 'Someone already has that name.',
  staff_only: 'Only the developer can post there.',
  thread_locked: 'That thread is locked.',
  bad_key: 'Torn did not accept your API key. Check it in Account.',
  torn_unavailable: 'Torn did not answer. Try again in a minute.',
  linked_elsewhere: 'That Torn account is already linked to another TDFW account.',
  too_many_posts: 'Slow down a bit. Try again in a few minutes.',
  empty_post: 'Write something first.',
  needs_torn_match: 'The script needs a ==UserScript== header with an @match or @include for torn.com.',
  too_many_pending: 'You already have 5 scripts waiting for review.',
  no_thread: 'That thread is gone.',
  no_script: 'That script is gone.'
}

async function errorMessage(response: Response): Promise<string> {
  if (response.status === 429) return 'Too many tries, wait a minute'
  try {
    const body = (await response.json()) as { error?: string }
    if (body.error && MESSAGES[body.error]) return MESSAGES[body.error] as string
  } catch {
    return `The server answered ${response.status}`
  }
  return `The server answered ${response.status}`
}

export function createAccountClient(deps: AccountDeps) {
  const call = deps.fetch ?? fetch

  async function post(path: string, body: unknown, token?: string): Promise<Response> {
    return call(`${deps.baseUrl()}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000)
    })
  }

  return {
    async requestCode(email: string): Promise<string | null> {
      try {
        const response = await post('/auth/request', { email })
        return response.ok ? null : await errorMessage(response)
      } catch {
        return 'Could not reach the server'
      }
    },

    async verify(email: string, code: string): Promise<string | null> {
      let token: string
      try {
        const response = await post('/auth/verify', { email, code })
        if (!response.ok) return await errorMessage(response)
        token = ((await response.json()) as VerifyResponse).token
      } catch {
        return 'Could not reach the server'
      }
      try {
        await deps.setToken(token)
        return null
      } catch (error) {
        return error instanceof Error ? error.message : 'Could not save your sign-in'
      }
    },

    async status(): Promise<AccountStatus> {
      const token = await deps.getToken()
      if (!token) return { signedIn: false, me: null, error: null }
      try {
        const response = await call(`${deps.baseUrl()}/me`, {
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(10_000)
        })
        if (response.status === 401) {
          await deps.setToken(null)
          return { signedIn: false, me: null, error: null }
        }
        if (!response.ok) return { signedIn: true, me: null, error: await errorMessage(response) }
        return { signedIn: true, me: (await response.json()) as MeResponse, error: null }
      } catch {
        return { signedIn: true, me: null, error: 'Could not reach the server' }
      }
    },

    async feed(): Promise<unknown> {
      try {
        const response = await call(`${deps.baseUrl()}/feed`, { signal: AbortSignal.timeout(10_000) })
        return response.ok ? await response.json() : null
      } catch {
        return null
      }
    },

    async ok(postId: number): Promise<void> {
      try {
        await post(`/posts/${postId}/ok`, {})
      } catch {
        return
      }
    },

    async call<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown, signed = false): Promise<{ data: T | null; error: string | null }> {
      const token = signed ? await deps.getToken() : null
      if (signed && !token) return { data: null, error: MESSAGES.not_signed_in as string }
      try {
        const response = await call(`${deps.baseUrl()}${path}`, {
          method,
          headers: {
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
            ...(token ? { authorization: `Bearer ${token}` } : {})
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(15_000)
        })
        if (response.status === 401 && signed) await deps.setToken(null)
        if (!response.ok) return { data: null, error: await errorMessage(response) }
        if (response.status === 204) return { data: null, error: null }
        return { data: (await response.json()) as T, error: null }
      } catch {
        return { data: null, error: 'Could not reach the TDFW server' }
      }
    },

    async signOut(): Promise<void> {
      const token = await deps.getToken()
      await deps.setToken(null)
      if (!token) return
      try {
        await post('/auth/logout', {}, token)
      } catch {
        return
      }
    }
  }
}

export type AccountClient = ReturnType<typeof createAccountClient>
