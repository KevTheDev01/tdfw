import { autoZoom, DEFAULT_DAILY } from '@app/shared'
import { describe, expect, it } from 'vitest'
import { shortcutFor } from '../src/main/game'
import { Poller } from '../src/main/poller'
import { cleanBookmarks, mergeSettings } from '../src/main/store/settings'
import { addDaily, cleanNotebook, forDay, removeDaily, toggleDaily } from '../src/main/store/notebook'
import { TornApiClient, TornApiError, toSnapshot } from '../src/main/torn/api'

const NOW = Date.UTC(2026, 11, 6, 17, 0, 0)

const SAMPLE = {
  level: 22,
  name: 'Hexly',
  player_id: 3268572,
  age: 963,
  status: { description: 'Okay', state: 'Okay', until: 0 },
  job: { job: 'Employee', position: 'Store Manager', company_id: 12345, company_name: 'Sharky' },
  faction: { faction_id: 9876, faction_name: 'The Vanguard Group' },
  server_time: NOW / 1000,
  happy: { current: 2775, maximum: 2775, increment: 5, interval: 900, ticktime: 100, fulltime: 0 },
  life: { current: 900, maximum: 1023, increment: 61, interval: 300, ticktime: 30, fulltime: 600 },
  energy: { current: 1000, maximum: 150, increment: 5, interval: 600, ticktime: 200, fulltime: 0 },
  nerve: { current: 30, maximum: 39, increment: 1, interval: 300, ticktime: 90, fulltime: 2490 },
  chain: { current: 0, maximum: 10, timeout: 0, modifier: 1, cooldown: 0 },
  cooldowns: { drug: 1200, medical: 0, booster: 0 },
  travel: { destination: 'Torn', method: 'Standard', timestamp: 0, departed: 0, time_left: 0 },
  money_onhand: 348015,
  city_bank: { amount: 0, time_left: 0 },
  education_current: 0,
  education_timeleft: 0
}

describe('live Torn data', () => {
  it('turns an API reply into bars, timers and status', () => {
    const snapshot = toSnapshot(SAMPLE, NOW)
    expect(snapshot).toMatchObject({
      at: NOW,
      name: 'Hexly',
      playerId: 3268572,
      level: 22,
      ageDays: 963,
      hasJob: true,
      inFaction: true,
      walletCash: 348015,
      status: { state: 'okay', until: null },
      travel: { destination: null, landsAt: null },
      chain: { current: 0, timeoutAt: null },
      educationEndsAt: null,
      bankInvestmentEndsAt: null
    })
    expect(snapshot.practice).toBeUndefined()
    expect(snapshot.bars.energy).toEqual({ current: 1000, max: 150, fullAt: null })
    expect(snapshot.bars.nerve).toEqual({ current: 30, max: 39, fullAt: NOW + 2490 * 1000 })
    expect(snapshot.cooldowns).toEqual({ drug: NOW + 1_200_000, booster: null, medical: null })
  })

  it('reads flights, hospital, chains, courses and investments', () => {
    const snapshot = toSnapshot(
      {
        ...SAMPLE,
        status: { state: 'Hospital', until: NOW / 1000 + 300 },
        travel: { destination: 'Mexico', timestamp: NOW / 1000 + 600, time_left: 600 },
        chain: { current: 142, maximum: 250, timeout: 75 },
        education_timeleft: 86_400,
        city_bank: { amount: 2_000_000_000, time_left: 3600 },
        job: { job: 'None', company_id: 0 },
        faction: { faction_id: 0 }
      },
      NOW
    )
    expect(snapshot.status).toEqual({ state: 'hospital', until: NOW + 300_000 })
    expect(snapshot.travel).toEqual({ destination: 'Mexico', landsAt: NOW + 600_000 })
    expect(snapshot.chain).toEqual({ current: 142, timeoutAt: NOW + 75_000 })
    expect(snapshot.educationEndsAt).toBe(NOW + 86_400_000)
    expect(snapshot.bankInvestmentEndsAt).toBe(NOW + 3_600_000)
    expect(snapshot.hasJob).toBe(false)
    expect(snapshot.inFaction).toBe(false)
  })

  it('survives missing or odd fields', () => {
    const snapshot = toSnapshot({ name: 'x', energy: { current: 'lots' }, status: { state: 'Fallen' } }, NOW)
    expect(snapshot.bars.energy).toEqual({ current: 0, max: 1, fullAt: null })
    expect(snapshot.status.state).toBe('okay')
    expect(snapshot.level).toBe(1)
  })

  it('reports Torn errors and which ones mean the key must go', () => {
    expect(() => toSnapshot({ error: { code: 2, error: 'Incorrect key' } }, NOW)).toThrow('Incorrect key')
    for (const [code, gone] of [[2, true], [10, true], [13, true], [18, true], [5, false], [9, false]] as const) {
      expect(new TornApiError(code, 'x').keyGone).toBe(gone)
    }
  })

  it('asks Torn for the right selections and passes the key safely', async () => {
    const urls: string[] = []
    const client = new TornApiClient(
      'abcDEF1234567890',
      (async (url: string) => {
        urls.push(url)
        return new Response(JSON.stringify(SAMPLE), { status: 200 })
      }) as typeof fetch,
      () => NOW
    )
    expect((await client.fetchSnapshot()).name).toBe('Hexly')
    expect(urls[0]).toBe(
      'https://api.torn.com/user/?selections=profile,bars,cooldowns,travel,money,education&key=abcDEF1234567890&comment=TDFW'
    )
  })

  it('throws away a reply that arrives after the client was swapped', async () => {
    let release: (value: Response) => void = () => undefined
    const slow = new TornApiClient('abcDEF1234567890', (() => new Promise<Response>((resolve) => (release = resolve))) as typeof fetch, () => NOW)
    const seen: string[] = []
    const poller = new Poller(slow, { intervalMs: 60_000, onSnapshot: (next) => seen.push(next.name) })
    const pending = poller.pollNow()
    poller.setClient(null)
    release(new Response(JSON.stringify(SAMPLE), { status: 200 }))
    await pending
    expect(seen).toEqual([])
    expect(poller.latest).toBeNull()
  })
})

describe('desktop extras', () => {
  it('fits Torn into small windows', () => {
    expect(autoZoom(1600)).toBe(1)
    expect(autoZoom(1120)).toBe(1)
    expect(autoZoom(1000)).toBe(0.89)
    expect(autoZoom(400)).toBe(0.67)
  })

  it('knows its keyboard shortcuts', () => {
    const key = (key: string, extra: Partial<{ control: boolean; alt: boolean; shift: boolean; meta: boolean }> = {}) =>
      shortcutFor({ key, control: false, alt: false, shift: false, meta: false, ...extra })
    expect(key('ArrowLeft', { alt: true })).toBe('back')
    expect(key('F5')).toBe('reload')
    expect(key('k', { control: true })).toBe('palette')
    expect(key('N', { control: true, shift: true })).toBe('notes')
    expect(key('=', { control: true })).toBe('zoom-in')
    expect(key('0', { control: true })).toBe('zoom-reset')
    expect(key('k')).toBeNull()
    expect(key('ArrowLeft')).toBeNull()
  })

  it('keeps bookmarks to real Torn pages, without repeats', () => {
    expect(
      cleanBookmarks([
        { title: '  Gym  ', url: 'https://www.torn.com/gym.php' },
        { title: 'Gym again', url: 'https://www.torn.com/gym.php' },
        { title: 'Phish', url: 'https://evil.example/' },
        { title: '', url: 'https://www.torn.com/bank.php' },
        'junk'
      ])
    ).toEqual([{ title: 'Gym', url: 'https://www.torn.com/gym.php' }])
    expect(mergeSettings({}).bookmarks.length).toBeGreaterThan(3)
    expect(mergeSettings({ bookmarks: [] }).bookmarks).toEqual([])
    expect(mergeSettings({ zoom: 0.9 }).zoom).toBe(0.9)
    expect(mergeSettings({ zoom: 3 }).zoom).toBeNull()
  })

  it('resets the daily list at Torn midnight and keeps notes', () => {
    const fresh = cleanNotebook(null)
    expect(fresh.daily).toEqual(DEFAULT_DAILY)
    const ticked = toggleDaily(fresh, 'gym', true, '2026-12-06')
    expect(ticked).toMatchObject({ dailyDone: ['gym'], dailyDay: '2026-12-06' })
    expect(toggleDaily(ticked, 'nope', true, '2026-12-06').dailyDone).toEqual(['gym'])
    expect(forDay(ticked, '2026-12-06').dailyDone).toEqual(['gym'])
    expect(forDay(ticked, '2026-12-07')).toMatchObject({ dailyDone: [], dailyDay: '2026-12-07' })
    const added = addDaily(ticked, 'x', '  Buy   plushies ')
    expect(added.daily.at(-1)).toEqual({ id: 'x', text: 'Buy plushies' })
    expect(addDaily(ticked, 'y', '   ').daily).toHaveLength(ticked.daily.length)
    expect(removeDaily(ticked, 'gym').dailyDone).toEqual([])
    expect(cleanNotebook({ notes: 'a'.repeat(30_000), daily: [], dailyDone: ['ghost'] })).toMatchObject({ daily: [], dailyDone: [] })
    expect(cleanNotebook({ notes: 'a'.repeat(30_000) }).notes).toHaveLength(20_000)
  })
})
