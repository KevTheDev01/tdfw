import { DEFAULT_ALERT_SETTINGS, SOUND_GROUPS, SOUND_LABELS, SOUNDS } from '@app/shared'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createAccountClient } from '../src/main/account/client'
import { cleanFeed, pendingPosts } from '../src/main/feed'
import { cleanBounds, isTornUrl, isWebUrl } from '../src/main/torn/urls'
import { isTornApiKey, SecretStore, type Cipher } from '../src/main/store/secrets'
import {
  cleanGeneralPatch,
  loadSettings,
  mergeSettings,
  saveSettings
} from '../src/main/store/settings'

const cipher: Cipher = {
  available: () => true,
  encrypt: (text) => Buffer.from(text, 'utf8').reverse(),
  decrypt: (data) => Buffer.from(data).reverse().toString('utf8')
}

describe('settings', () => {
  it('falls back to defaults for junk', () => {
    const merged = mergeSettings({ alerts: { energy_full: { on: 'yes', sound: 'kazoo' } }, pollSeconds: 5 })
    expect(merged.alerts).toEqual(DEFAULT_ALERT_SETTINGS)
    expect(merged.pollSeconds).toBe(30)
    expect(merged.walletWarnAt).toBeNull()
    expect(merged.chainWarnSeconds).toBe(90)
    expect(merged.quiet).toEqual({ on: false, from: '23:00', to: '07:00' })
    expect(merged.launchAtLogin).toBe(false)
    expect(merged.onboarded).toBe(false)
    expect(merged.noticeSeen).toBe(false)
  })

  it('keeps valid choices', () => {
    const merged = mergeSettings({
      alerts: { happy_full: { on: true, sticky: true, sound: 'alarm' } },
      pollSeconds: 120,
      walletWarnAt: 2_500_000
    })
    expect(merged.walletWarnAt).toBe(2_500_000)
    expect(merged.alerts.happy_full).toEqual({ on: true, sticky: true, sound: 'alarm' })
    expect(merged.pollSeconds).toBe(120)
  })

  it('only accepts sensible general settings', () => {
    expect(
      cleanGeneralPatch({
        walletWarnAt: 750_000,
        chainWarnSeconds: 120,
        quiet: { on: true, from: '22:30', to: '06:00' },
        launchAtLogin: true,
        onboarded: true,
        serverUrl: 'https://evil.example',
        alerts: {}
      })
    ).toEqual({
      walletWarnAt: 750_000,
      chainWarnSeconds: 120,
      quiet: { on: true, from: '22:30', to: '06:00' },
      launchAtLogin: true,
      onboarded: true
    })
    expect(cleanGeneralPatch({ walletWarnAt: null })).toEqual({ walletWarnAt: null })
    expect(cleanGeneralPatch({ noticeSeen: true })).toEqual({ noticeSeen: true })
    expect(cleanGeneralPatch({ noticeSeen: false })).toEqual({})
    expect(cleanGeneralPatch({ walletWarnAt: 5, chainWarnSeconds: 7, quiet: { on: true, from: '25:00', to: '06:00' } })).toEqual({})
    expect(cleanGeneralPatch('nope')).toEqual({})
  })

  it('keeps the newest value when two saves overlap', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'app-race-')), 'settings.json')
    const first = mergeSettings({ pollSeconds: 60 })
    const second = mergeSettings({ pollSeconds: 120 })
    await Promise.all([saveSettings(path, first), saveSettings(path, second)])
    expect((await loadSettings(path)).pollSeconds).toBe(120)
  })

  it('round-trips through a file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'settings-'))
    const path = join(dir, 'nested', 'settings.json')
    const settings = mergeSettings({ pollSeconds: 60 })
    await saveSettings(path, settings)
    expect(await loadSettings(path)).toEqual(settings)
    expect(await loadSettings(join(dir, 'missing.json'))).toEqual(mergeSettings(null))
  })
})

describe('sounds', () => {
  it('has a file, a label and a group for every sound', () => {
    const grouped = SOUND_GROUPS.flatMap((group) => group.sounds)
    for (const sound of SOUNDS) {
      expect(SOUND_LABELS[sound]).toBeTruthy()
      if (sound === 'none') continue
      expect(existsSync(join(__dirname, '../src/renderer/src/assets', `${sound}.ogg`)), sound).toBe(true)
      expect(grouped.filter((item) => item === sound), sound).toHaveLength(1)
    }
    expect(grouped).toHaveLength(SOUNDS.length - 1)
  })

  it('keeps the three standard sounds as the defaults', () => {
    const used = new Set(Object.values(DEFAULT_ALERT_SETTINGS).map((setting) => setting.sound))
    expect([...used].sort()).toEqual(['alarm', 'bell', 'chime', 'none'])
  })
})

describe('secrets', () => {
  it('checks the shape of an API key', () => {
    expect(isTornApiKey('abcDEF1234567890')).toBe(true)
    expect(isTornApiKey('short')).toBe(false)
    expect(isTornApiKey('abcDEF123456789!')).toBe(false)
  })

  it('stores secrets encrypted and removes them', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'secrets-')), 'secrets.bin')
    const store = new SecretStore(path, cipher)
    expect(await store.get('apiKey')).toBeNull()
    await store.set('apiKey', 'abcDEF1234567890')
    await store.set('sessionToken', 'token-1')
    expect(await store.get('apiKey')).toBe('abcDEF1234567890')
    expect((await readFile(path)).toString('utf8')).not.toContain('abcDEF1234567890')
    await store.set('apiKey', null)
    expect(await store.get('apiKey')).toBeNull()
    expect(await store.get('sessionToken')).toBe('token-1')
  })

  it('keeps both secrets when they are saved at the same time', async () => {
    const store = new SecretStore(join(await mkdtemp(join(tmpdir(), 'app-secrets-')), 'secrets.bin'), cipher)
    await Promise.all([store.set('apiKey', 'abcDEF1234567890'), store.set('sessionToken', 'session-1')])
    expect(await store.get('apiKey')).toBe('abcDEF1234567890')
    expect(await store.get('sessionToken')).toBe('session-1')
  })

  it('refuses to store anything without encryption', async () => {
    const path = join(await mkdtemp(join(tmpdir(), 'secrets-')), 'secrets.bin')
    const store = new SecretStore(path, { ...cipher, available: () => false })
    await expect(store.set('apiKey', 'abcDEF1234567890')).rejects.toThrow()
    await expect(readFile(path)).rejects.toThrow()
  })
})

describe('game window', () => {
  it('only treats real torn.com pages as Torn', () => {
    for (const url of ['https://www.torn.com/gym.php', 'https://torn.com/', 'https://wiki.torn.com/wiki/API']) {
      expect(isTornUrl(url)).toBe(true)
    }
    for (const url of [
      'http://www.torn.com/gym.php',
      'https://torn.com.evil.example/',
      'https://eviltorn.com/',
      'https://www.torn.com@evil.example/',
      'https://www.torn.com:8443/',
      'javascript:alert(1)',
      'file:///C:/Windows/win.ini',
      'nope'
    ]) {
      expect(isTornUrl(url)).toBe(false)
    }
  })

  it('only hands web links to the browser', () => {
    expect(isWebUrl('https://example.com/')).toBe(true)
    expect(isWebUrl('file:///C:/Windows/win.ini')).toBe(false)
    expect(isWebUrl('ms-settings:privacy')).toBe(false)
  })

  it('checks where the page asks the game to be drawn', () => {
    expect(cleanBounds({ x: 0.4, y: 88.6, width: 1280, height: 660.2 })).toEqual({ x: 0, y: 89, width: 1280, height: 660 })
    expect(cleanBounds({ x: 0, y: 0, width: 0, height: 600 })).toBeNull()
    expect(cleanBounds({ x: -5, y: 0, width: 10, height: 10 })).toBeNull()
    expect(cleanBounds({ x: 0, y: 0, width: Infinity, height: 10 })).toBeNull()
    expect(cleanBounds('nope')).toBeNull()
  })
})

describe('announcements and update logs', () => {
  const announcement = { id: 7, kind: 'announcement', title: 'Maintenance', body: 'Back at 9pm', at: '2026-12-06T12:00:00.000Z' }
  const update = { id: 5, kind: 'update', title: 'Version 0.2.0', body: 'Faster alerts', at: '2026-12-01T12:00:00.000Z' }

  it('only trusts posts of the right shape', () => {
    expect(cleanFeed({ announcement, update })).toEqual({ announcement, update })
    expect(cleanFeed({ announcement: update, update: { ...update, id: '5' } })).toEqual({ announcement: null, update: null })
    expect(cleanFeed({ announcement: { ...announcement, title: 'x'.repeat(500) } })?.announcement?.title).toHaveLength(80)
    expect(cleanFeed('nope')).toBeNull()
  })

  it('shows a post once, and never shows an update log to a fresh install', () => {
    const feed = cleanFeed({ announcement, update })
    expect(pendingPosts(feed, { seenAnnouncementId: null, seenUpdateId: null })).toEqual({ announcement, update: null })
    expect(pendingPosts(feed, { seenAnnouncementId: 6, seenUpdateId: 4 })).toEqual({ announcement, update })
    expect(pendingPosts(feed, { seenAnnouncementId: 7, seenUpdateId: 5 })).toEqual({ announcement: null, update: null })
    expect(pendingPosts(null, { seenAnnouncementId: 0, seenUpdateId: 0 })).toEqual({ announcement: null, update: null })
  })

  it('remembers what has been seen', () => {
    const merged = mergeSettings({ seenAnnouncementId: 7, seenUpdateId: -1, notifiedAnnouncementId: 'x' })
    expect([merged.seenAnnouncementId, merged.seenUpdateId, merged.notifiedAnnouncementId]).toEqual([7, null, null])
  })
})

describe('account client', () => {
  function setup(responses: Array<[number, unknown]>) {
    let token: string | null = null
    const calls: Array<{ url: string; auth: string | null }> = []
    const client = createAccountClient({
      baseUrl: () => 'http://127.0.0.1:8787',
      getToken: async () => token,
      setToken: async (value) => {
        token = value
      },
      fetch: (async (url: string, init?: RequestInit) => {
        const headers = new Headers(init?.headers)
        calls.push({ url, auth: headers.get('authorization') })
        const [status, body] = responses.shift() ?? [500, {}]
        return new Response(status === 204 ? null : JSON.stringify(body), { status })
      }) as typeof fetch
    })
    return { client, calls, token: () => token }
  }

  it('signs in, loads the account and signs out', async () => {
    const me = { email: 'a@example.com', tornId: null, linkCode: 'XN7K3F9Q', premiumUntil: null, premiumLifetime: false, premium: false }
    const { client, calls, token } = setup([
      [204, null],
      [200, { token: 'session-1' }],
      [200, me],
      [204, null]
    ])
    expect(await client.requestCode('a@example.com')).toBeNull()
    expect(await client.verify('a@example.com', '123456')).toBeNull()
    expect(token()).toBe('session-1')
    expect(await client.status()).toEqual({ signedIn: true, me, error: null })
    expect(calls[2]).toEqual({ url: 'http://127.0.0.1:8787/me', auth: 'Bearer session-1' })
    await client.signOut()
    expect(token()).toBeNull()
  })

  it('explains a wrong code and drops a dead session', async () => {
    const { client, token } = setup([
      [401, { error: 'locked' }],
      [200, { token: 'session-2' }],
      [401, { error: 'not_signed_in' }]
    ])
    expect(await client.verify('a@example.com', '000000')).toBe('Too many wrong tries, ask for a new code')
    await client.verify('a@example.com', '123456')
    expect(await client.status()).toEqual({ signedIn: false, me: null, error: null })
    expect(token()).toBeNull()
  })

  it('says so when the sign-in cannot be saved on this PC', async () => {
    const client = createAccountClient({
      baseUrl: () => 'http://127.0.0.1:8787',
      getToken: async () => null,
      setToken: async () => {
        throw new Error('This computer cannot encrypt saved keys, so nothing was stored')
      },
      fetch: (async () => new Response(JSON.stringify({ token: 'session-3' }), { status: 200 })) as typeof fetch
    })
    expect(await client.verify('a@example.com', '12345678')).toBe('This computer cannot encrypt saved keys, so nothing was stored')
  })

  it('reports an unreachable server', async () => {
    const client = createAccountClient({
      baseUrl: () => 'http://127.0.0.1:8787',
      getToken: async () => 'session',
      setToken: async () => undefined,
      fetch: (async () => {
        throw new Error('offline')
      }) as typeof fetch
    })
    expect(await client.requestCode('a@example.com')).toBe('Could not reach the server')
    expect(await client.status()).toEqual({ signedIn: true, me: null, error: 'Could not reach the server' })
  })
})
