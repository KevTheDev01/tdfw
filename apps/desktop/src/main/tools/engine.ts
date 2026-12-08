import {
  companyAdvice,
  companyOutlook,
  COUNTRY_INFO,
  countryCode,
  factionAdvice,
  flightMinutes,
  hireFits,
  jobOk,
  nextRestock,
  PRICE_CHECK_MINUTES,
  priceHit,
  TRIP_LIMIT,
  type CompanyPeer,
  type CompanyReport,
  type FactionReport,
  type HireCandidate,
  type HireFilter,
  type HireState,
  type ItemInfo,
  type ItemQuote,
  type Snapshot,
  type StockResponse,
  type ToolsState,
  type Trip
} from '@app/shared'
import { TornApiError } from '../torn/api'
import type { HofEntry, ToolsTornApi } from './torn'

const ITEMS_MAX_AGE = 12 * 60 * 60 * 1000
const STOCK_MAX_AGE = 4 * 60 * 1000
const PACE_MS = 900
const HIRE_CHECKS = 60

export interface ToolAlert {
  kind: 'price_alert' | 'restock_alert'
  title: string
  body: string
  link: string | null
}

export interface ToolsDeps {
  api: () => Promise<ToolsTornApi | null>
  stocks: () => Promise<StockResponse | null>
  state: () => ToolsState
  update: (patch: Partial<ToolsState>) => void
  loadItems: () => Promise<{ at: number; items: ItemInfo[] } | null>
  saveItems: (cache: { at: number; items: ItemInfo[] }) => Promise<void>
  onAlert: (alert: ToolAlert) => void
  onHire: (state: HireState) => void
  onHireDone: (found: number) => void
  playerId: () => number | null
  now?: () => number
  sleep?: (ms: number) => Promise<void>
}

export function message(error: unknown): string {
  if (error instanceof TornApiError) {
    if (error.code === 7 || error.code === 6) return 'Torn says your key cannot see that. You may not be in a company or faction, or your role cannot see it.'
    if (error.code === 16) return 'Your key does not have the access level needed for this. A Limited Access key works.'
    if (error.code === 5) return 'Too many requests to Torn right now. Try again in a minute.'
    return `Torn said: ${error.message}`
  }
  return 'Could not reach Torn. Try again shortly.'
}

export class ToolsEngine {
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private items: { at: number; items: ItemInfo[] } | null = null
  private itemsLoading: Promise<ItemInfo[]> | null = null
  private stock: { at: number; data: StockResponse } | null = null
  private timers: Array<ReturnType<typeof setInterval>> = []
  private lastAbroad: string | null = null
  private tripFor: number | null = null
  private hire: HireState = { running: false, progress: 0, phase: '', checked: 0, found: [], error: null, finishedAt: null }
  private hireStop = false
  private company: CompanyReport | null = null
  private faction: FactionReport | null = null

  constructor(private readonly deps: ToolsDeps) {
    this.now = deps.now ?? Date.now
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  start(): void {
    this.stop()
    this.timers.push(setInterval(() => void this.checkPrices().catch(() => undefined), PRICE_CHECK_MINUTES * 60_000))
    this.timers.push(setInterval(() => void this.checkRestocks().catch(() => undefined), 5 * 60_000))
    setTimeout(() => {
      void this.checkPrices().catch(() => undefined)
      void this.checkRestocks().catch(() => undefined)
    }, 20_000)
  }

  stop(): void {
    for (const timer of this.timers) clearInterval(timer)
    this.timers = []
  }

  get hireState(): HireState {
    return this.hire
  }

  async itemList(): Promise<ItemInfo[]> {
    if (this.items && this.now() - this.items.at < ITEMS_MAX_AGE) return this.items.items
    if (!this.items) this.items = await this.deps.loadItems().catch(() => null)
    if (this.items && this.now() - this.items.at < ITEMS_MAX_AGE) return this.items.items
    this.itemsLoading ??= (async () => {
      try {
        const api = await this.deps.api()
        if (!api) return this.items?.items ?? []
        const items = await api.items()
        this.items = { at: this.now(), items }
        await this.deps.saveItems(this.items).catch(() => undefined)
        return items
      } finally {
        this.itemsLoading = null
      }
    })()
    try {
      return await this.itemsLoading
    } catch (error) {
      if (this.items) return this.items.items
      throw error
    }
  }

  async itemMap(): Promise<Map<number, ItemInfo>> {
    return new Map((await this.itemList()).map((item) => [item.id, item]))
  }

  async quote(itemId: number): Promise<ItemQuote> {
    const api = await this.deps.api()
    if (!api) throw new Error('Add your API key in Account first.')
    return api.quote(itemId)
  }

  async owned(): Promise<Map<number, number>> {
    const api = await this.deps.api()
    if (!api) throw new Error('Add your API key in Account first.')
    const plushies = await api.inventory('Plushie')
    const flowers = await api.inventory('Flower')
    return new Map([...plushies, ...flowers])
  }

  async capacity(): Promise<number> {
    const api = await this.deps.api()
    if (!api) throw new Error('Add your API key in Account first.')
    return (await api.travelInventory()).capacity
  }

  async stocks(force = false): Promise<StockResponse> {
    if (!force && this.stock && this.now() - this.stock.at < STOCK_MAX_AGE) return this.stock.data
    const data = await this.deps.stocks()
    if (!data) {
      if (this.stock) return this.stock.data
      throw new Error('Could not load travel stock from the TDFW server.')
    }
    this.stock = { at: this.now(), data }
    return data
  }

  async checkPrices(): Promise<void> {
    const watches = this.deps.state().watches
    if (watches.length === 0) return
    const api = await this.deps.api()
    if (!api) return
    const next: typeof watches = []
    for (const watch of watches) {
      try {
        const quote = await api.quote(watch.itemId)
        const lowest = quote.listings[0]?.price ?? null
        const hit = priceHit(watch, lowest)
        if (hit && watch.alertedAt === null) {
          this.deps.onAlert({
            kind: 'price_alert',
            title: `${watch.name} is at $${(lowest as number).toLocaleString('en-GB')}`,
            body: `You asked to know when it goes ${watch.direction} $${watch.price.toLocaleString('en-GB')} on the Item Market.`,
            link: `https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${watch.itemId}`
          })
        }
        next.push({ ...watch, lastPrice: lowest, checkedAt: this.now(), alertedAt: hit ? (watch.alertedAt ?? this.now()) : null })
      } catch {
        next.push(watch)
      }
      await this.sleep(500)
    }
    const current = this.deps.state().watches
    this.deps.update({ watches: current.map((watch) => next.find((item) => item.itemId === watch.itemId && item.price === watch.price) ?? watch) })
  }

  async checkRestocks(): Promise<void> {
    const watches = this.deps.state().restockWatches
    if (watches.length === 0) return
    const data = await this.stocks(true)
    const ticket = this.deps.state().ticket
    const now = this.now()
    let changed = false
    const next = watches.map((watch) => {
      const item = data.countries.find((country) => country.code === watch.country)?.items.find((entry) => entry.id === watch.itemId)
      if (!item) return watch
      const country = COUNTRY_INFO[watch.country].name
      const restocked = item.lastRestockAt && now - new Date(item.lastRestockAt).getTime() < 15 * 60_000 ? `stock:${item.lastRestockAt}` : null
      if (restocked && watch.alertedFor !== restocked && item.quantity > 0) {
        changed = true
        this.deps.onAlert({ kind: 'restock_alert', title: `${watch.name} restocked in ${country}`, body: `${item.quantity.toLocaleString('en-GB')} in stock now.`, link: 'https://www.torn.com/page.php?sid=travel' })
        return { ...watch, alertedFor: restocked }
      }
      const restock = nextRestock(item, now)
      const flight = flightMinutes(watch.country, ticket) * 60_000
      if (restock !== null) {
        const leaveAt = restock - flight
        const key = `leave:${restock}`
        if (leaveAt <= now + 5 * 60_000 && leaveAt > now - 5 * 60_000 && watch.alertedFor !== key) {
          changed = true
          this.deps.onAlert({
            kind: 'restock_alert',
            title: `Fly to ${country} now`,
            body: `${watch.name} should restock about when you land, at ${new Date(restock).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. This is an estimate.`,
            link: 'https://www.torn.com/page.php?sid=travel'
          })
          return { ...watch, alertedFor: key }
        }
      }
      return watch
    })
    if (changed) this.deps.update({ restockWatches: next })
  }

  async onSnapshot(snapshot: Snapshot): Promise<void> {
    if (snapshot.practice) return
    const destination = snapshot.travel.destination
    if (snapshot.status.state === 'abroad' || (destination && destination !== 'Torn')) {
      if (destination && destination !== 'Torn') this.lastAbroad = destination
      return
    }
    if (destination !== 'Torn' || !snapshot.travel.landsAt || this.tripFor === snapshot.travel.landsAt || !this.lastAbroad) return
    this.tripFor = snapshot.travel.landsAt
    const country = this.lastAbroad
    this.lastAbroad = null
    try {
      const api = await this.deps.api()
      if (!api) return
      const { carried } = await api.travelInventory()
      if (carried.size === 0) return
      const items = await this.itemMap().catch(() => new Map<number, ItemInfo>())
      const code = countryCode(country)
      const stock = code ? await this.stocks().catch(() => null) : null
      const costs = new Map((stock?.countries.find((entry) => entry.code === code)?.items ?? []).map((item) => [item.id, item.cost]))
      const trip: Trip = {
        id: `${snapshot.travel.landsAt}`,
        country,
        returnedAt: snapshot.travel.landsAt,
        items: [...carried].map(([itemId, entry]) => {
          const info = items.get(itemId)
          const abroadCost = info?.shops.find((shop) => shop.country === country)?.buy ?? null
          return { itemId, name: entry.name, quantity: entry.quantity, cost: costs.get(itemId) ?? abroadCost ?? 0, value: info?.market ?? 0 }
        })
      }
      this.deps.update({ trips: [trip, ...this.deps.state().trips.filter((item) => item.id !== trip.id)].slice(0, TRIP_LIMIT) })
    } catch {
      this.tripFor = null
    }
  }

  private setHire(patch: Partial<HireState>): void {
    this.hire = { ...this.hire, ...patch }
    this.deps.onHire(this.hire)
  }

  stopHire(): void {
    this.hireStop = true
  }

  async startHire(filter: HireFilter): Promise<void> {
    if (this.hire.running) return
    const api = await this.deps.api()
    if (!api) {
      this.setHire({ error: 'Add your API key in Account first.' })
      return
    }
    this.hireStop = false
    this.setHire({ running: true, progress: 0.02, phase: 'Finding your stat range on the leaderboard', checked: 0, found: [], error: null, finishedAt: null })
    try {
      let lookups = 0
      const page = async (offset: number): Promise<HofEntry[]> => {
        const entries = await api.hof(offset)
        lookups += 1
        if (this.hire.progress < 0.3) this.setHire({ progress: Math.min(0.3, 0.02 + lookups * 0.015) })
        await this.sleep(PACE_MS)
        return entries
      }
      let low = 0
      let high = 100
      let first = await page(0)
      while (first.length === 100 && (first[first.length - 1] as HofEntry).workstats > filter.maxStats && high < 2_000_000 && !this.hireStop) {
        low = high
        high *= 2
        first = await page(high)
      }
      while (high - low > 100 && !this.hireStop) {
        const middle = Math.floor((low + high) / 200) * 100
        const entries = await page(middle)
        if (entries.length > 0 && (entries[entries.length - 1] as HofEntry).workstats > filter.maxStats) low = middle
        else high = middle
      }
      this.setHire({ phase: 'Picking active players in your range', progress: Math.max(this.hire.progress, 0.3) })
      const now = this.now()
      const pool: HofEntry[] = []
      let offset = low
      for (let pages = 0; pages < 20 && pool.length < HIRE_CHECKS * 2 && !this.hireStop; pages += 1) {
        const entries = await page(offset)
        if (entries.length === 0) break
        pool.push(...entries.filter((entry) => hireFits(entry, filter, now) && entry.id !== this.deps.playerId()))
        if ((entries[entries.length - 1] as HofEntry).workstats < filter.minStats) break
        offset += 100
      }
      pool.sort((a, b) => b.lastActionAt - a.lastActionAt)
      const total = Math.min(HIRE_CHECKS, pool.length)
      this.setHire({ phase: `Checking jobs for ${total} active players`, progress: 0.4 })
      const found: HireCandidate[] = []
      let checked = 0
      for (const entry of pool.slice(0, HIRE_CHECKS)) {
        if (this.hireStop) break
        try {
          const job = await api.job(entry.id)
          checked += 1
          if (jobOk(job, filter.jobless)) {
            found.push({ ...entry, job })
            this.setHire({ found: [...found], checked, progress: 0.4 + (checked / Math.max(1, total)) * 0.6 })
          } else this.setHire({ checked, progress: 0.4 + (checked / Math.max(1, total)) * 0.6 })
        } catch (error) {
          if (error instanceof TornApiError && error.code === 5) await this.sleep(10_000)
        }
        await this.sleep(PACE_MS)
      }
      this.setHire({ running: false, progress: 1, phase: this.hireStop ? 'Stopped' : found.length > 0 ? 'Done' : 'Done. Nobody fitted, so try a wider range, more days or Anyone.', finishedAt: this.now() })
      if (!this.hireStop) this.deps.onHireDone(found.length)
    } catch (error) {
      this.setHire({ running: false, error: message(error), finishedAt: this.now() })
    }
  }

  async companyReport(force: boolean): Promise<CompanyReport> {
    if (!force && this.company && this.now() - this.company.at < 10 * 60_000) return this.company
    const api = await this.deps.api()
    if (!api) throw new Error('Add your API key in Account first.')
    const company = await api.company()
    if (!company.id) throw new Error('You are not in a company. Use Hire to look at jobs, or the job centre in Torn.')
    const me = this.deps.playerId()
    const director = me !== null && company.directorId === me
    const employees = await api.employees().catch(() => [])
    const stock = director ? await api.stock().catch(() => null) : null
    const peers: CompanyPeer[] = []
    for (let offset = 0; offset < 1500; offset += 100) {
      const page = await api.peers(company.typeId, offset).catch(() => ({ peers: [], more: false }))
      peers.push(...page.peers)
      if (!page.more || page.peers.length === 0) break
      await this.sleep(400)
    }
    const outlook = companyOutlook(
      { id: company.id, rating: company.rating, weeklyIncome: company.weeklyIncome, weeklyCustomers: company.weeklyCustomers },
      peers
    )
    const advice = companyAdvice(
      { hired: company.hired, capacity: company.capacity, employees, stock, detail: director ? company.detail : null, outlook, director },
      this.now()
    )
    this.company = { company, director, employees, stock, outlook, peers: peers.length, advice, at: this.now() }
    return this.company
  }

  async factionReport(force: boolean): Promise<FactionReport> {
    if (!force && this.faction && this.now() - this.faction.at < 5 * 60_000) return this.faction
    const api = await this.deps.api()
    if (!api) throw new Error('Add your API key in Account first.')
    const faction = await api.faction()
    if (!faction.id) throw new Error('You are not in a faction.')
    const members = await api.members()
    const chain = await api.chain().catch(() => 0)
    const me = this.deps.playerId() ?? 0
    const mine = members.find((member) => member.id === me)
    const leader = me === faction.leaderId || me === faction.coLeaderId || /leader/i.test(mine?.position ?? '')
    const advice = factionAdvice({ members, capacity: faction.capacity, me, leader, chain, ocReady: null }, this.now())
    const sorted = [...members].sort((a, b) => a.lastActionAt - b.lastActionAt)
    this.faction = { faction, leader, members: sorted, chain, advice, at: this.now() }
    return this.faction
  }

  forget(): void {
    this.company = null
    this.faction = null
    this.items = null
    this.lastAbroad = null
  }
}

