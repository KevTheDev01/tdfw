import type { CompanyBasics, CompanyDetail, CompanyEmployeeView, FactionBasics, CompanyPeer, CompanyStockLine, FactionMemberView, ItemInfo, ItemQuote } from '@app/shared'
import { TornApiError } from '../torn/api'

const BASE = 'https://api.torn.com/v2'

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function maybe(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

export function checked(body: unknown): Record<string, unknown> {
  const data = record(body)
  if (data.error !== undefined) {
    const error = record(data.error)
    throw new TornApiError(num(error.code), text(error.error, 'Torn returned an error'))
  }
  return data
}

export function parseItems(body: unknown): ItemInfo[] {
  return list(checked(body).items)
    .map((raw) => {
      const item = record(raw)
      const value = record(item.value)
      const shops = list(value.shops).map((entry) => {
        const shop = record(entry)
        return { country: text(shop.country, 'Torn'), shop: text(shop.shop, 'Shop'), buy: maybe(shop.buy_price), sell: maybe(shop.sell_price) }
      })
      if (shops.length === 0 && (maybe(value.buy_price) !== null || maybe(value.sell_price) !== null)) {
        const vendor = record(value.vendor)
        shops.push({ country: text(vendor.country, 'Torn'), shop: text(vendor.name, 'Shop'), buy: maybe(value.buy_price), sell: maybe(value.sell_price) })
      }
      return {
        id: num(item.id),
        name: text(item.name),
        type: text(item.type, 'Other'),
        description: text(item.description),
        effect: typeof item.effect === 'string' ? item.effect : null,
        image: text(item.image),
        market: num(value.market_price),
        circulation: num(item.circulation),
        tradable: item.is_tradable !== false,
        shops
      }
    })
    .filter((item) => item.id > 0 && item.name !== '')
}

export function parseQuote(body: unknown, itemId: number): ItemQuote {
  const market = record(checked(body).itemmarket)
  const listings = list(market.listings)
    .map((raw) => ({ price: num(record(raw).price), amount: num(record(raw).amount, 1) }))
    .filter((entry) => entry.price > 0)
    .sort((a, b) => a.price - b.price)
  const cached = maybe(market.cache_timestamp)
  return { itemId, average: maybe(record(market.item).average_price), listings, cachedAt: cached ? cached * 1000 : null }
}

export function parseInventory(body: unknown): Map<number, number> {
  const owned = new Map<number, number>()
  for (const raw of list(record(checked(body).inventory).items)) {
    const item = record(raw)
    const id = num(item.id)
    if (id > 0 && item.faction_owned !== true) owned.set(id, (owned.get(id) ?? 0) + Math.max(1, num(item.amount, 1)))
  }
  return owned
}

export function parseTravelInventory(body: unknown): { capacity: number; carried: Map<number, { name: string; quantity: number }> } {
  const data = record(checked(body).travelinventory)
  const capacity = record(data.capacity)
  const carried = new Map<number, { name: string; quantity: number }>()
  for (const raw of list(data.inventory)) {
    const item = record(record(raw).item)
    const id = num(item.id)
    if (id <= 0 || item.is_permanent === true) continue
    const entry = carried.get(id) ?? { name: text(item.name, `Item ${id}`), quantity: 0 }
    entry.quantity += 1
    carried.set(id, entry)
  }
  return { capacity: num(capacity.base) + num(capacity.special), carried }
}

export interface HofEntry {
  id: number
  name: string
  level: number
  workstats: number
  lastActionAt: number
  factionId: number | null
}

export function parseHof(body: unknown): HofEntry[] {
  return list(checked(body).hof).map((raw) => {
    const entry = record(raw)
    return {
      id: num(entry.id),
      name: text(entry.username, `Player ${num(entry.id)}`),
      level: num(entry.level),
      workstats: num(entry.value),
      lastActionAt: num(entry.last_action) * 1000,
      factionId: num(entry.faction_id) > 0 ? num(entry.faction_id) : null
    }
  })
}

export function parseJob(body: unknown): string | null {
  const job = checked(body).job
  if (job === null || job === undefined) return null
  const data = record(job)
  if (data.type === 'job') return `City job: ${text(data.name)}`
  if (data.type === 'company') return `Company: ${text(data.name)}`
  return null
}


export function parseCompany(body: unknown): CompanyBasics {
  const profile = record(checked(body).profile)
  const type = record(profile.type)
  const director = record(profile.director)
  const employees = record(profile.employees)
  const income = record(profile.income)
  const customers = record(profile.customers)
  const detail: CompanyDetail | null =
    profile.popularity !== undefined
      ? {
          popularity: num(profile.popularity),
          efficiency: num(profile.efficiency),
          environment: num(profile.environment),
          trains: num(profile.trains),
          advertisementBudget: num(profile.advertisement_budget),
          funds: num(profile.funds)
        }
      : null
  return {
    id: num(profile.id),
    name: text(profile.name, 'Your company'),
    typeId: num(type.id),
    typeName: text(type.name, 'Company'),
    rating: num(profile.rating),
    directorId: num(director.id),
    directorName: text(director.name),
    hired: num(employees.hired),
    capacity: num(employees.capacity),
    dailyIncome: num(income.daily),
    weeklyIncome: num(income.weekly),
    dailyCustomers: num(customers.daily),
    weeklyCustomers: num(customers.weekly),
    detail
  }
}

export function parseEmployees(body: unknown): CompanyEmployeeView[] {
  return list(checked(body).employees).map((raw) => {
    const employee = record(raw)
    const effectiveness = record(employee.effectiveness)
    const has = employee.effectiveness !== undefined
    return {
      id: num(employee.id),
      name: text(employee.name),
      position: text(record(employee.position).name, 'Employee'),
      daysInCompany: num(employee.days_in_company),
      lastActionAt: num(record(employee.last_action).timestamp) * 1000,
      effectiveness: has ? num(effectiveness.total) : null,
      addiction: has ? num(effectiveness.addiction) : null,
      inactivity: has ? num(effectiveness.inactivity) : null
    }
  })
}

export function parseStock(body: unknown): CompanyStockLine[] {
  return list(checked(body).stock).map((raw) => {
    const line = record(raw)
    return { name: text(line.name), inStock: num(line.in_stock), onOrder: num(line.on_order), soldAmount: num(line.sold_amount) }
  })
}

export function parsePeers(body: unknown): { peers: CompanyPeer[]; more: boolean } {
  const data = checked(body)
  const peers = list(data.search).map((raw) => {
    const company = record(raw)
    return {
      id: num(company.id),
      rating: num(company.rating),
      weeklyIncome: num(record(company.income).weekly),
      weeklyCustomers: num(record(company.customers).weekly)
    }
  })
  return { peers, more: typeof record(record(data._metadata).links).next === 'string' }
}


export function parseFaction(body: unknown): FactionBasics {
  const basic = record(checked(body).basic)
  return {
    id: num(basic.id),
    name: text(basic.name, 'Your faction'),
    tag: text(basic.tag),
    respect: num(basic.respect),
    capacity: num(basic.capacity),
    members: num(basic.members),
    leaderId: num(basic.leader_id),
    coLeaderId: num(basic.co_leader_id),
    bestChain: num(basic.best_chain)
  }
}

export function parseMembers(body: unknown): FactionMemberView[] {
  return list(checked(body).members).map((raw) => {
    const member = record(raw)
    return {
      id: num(member.id),
      name: text(member.name),
      position: text(member.position),
      level: num(member.level),
      daysInFaction: num(member.days_in_faction),
      lastActionAt: num(record(member.last_action).timestamp) * 1000,
      inOc: member.is_in_oc === true,
      state: text(record(member.status).state, 'Okay')
    }
  })
}

export class ToolsTornApi {
  constructor(
    private readonly key: string,
    private readonly call: typeof fetch = fetch
  ) {}

  private async get(path: string, params: Record<string, string | number> = {}): Promise<unknown> {
    const url = new URL(`${BASE}${path}`)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value))
    url.searchParams.set('comment', 'TDFW')
    url.searchParams.set('key', this.key)
    const response = await this.call(url, { signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw new TornApiError(0, `Torn answered ${response.status}`)
    return response.json()
  }

  async items(): Promise<ItemInfo[]> {
    return parseItems(await this.get('/torn/items', { cat: 'All' }))
  }

  async quote(itemId: number): Promise<ItemQuote> {
    return parseQuote(await this.get(`/market/${itemId}/itemmarket`, { limit: 20 }), itemId)
  }

  async inventory(cat: string): Promise<Map<number, number>> {
    return parseInventory(await this.get('/user/inventory', { cat }))
  }

  async travelInventory(): Promise<ReturnType<typeof parseTravelInventory>> {
    return parseTravelInventory(await this.get('/user/travelinventory'))
  }

  async hof(offset: number): Promise<HofEntry[]> {
    return parseHof(await this.get('/torn/hof', { cat: 'workstats', limit: 100, offset }))
  }

  async job(playerId: number): Promise<string | null> {
    return parseJob(await this.get(`/user/${playerId}/job`))
  }

  async company(): Promise<CompanyBasics> {
    return parseCompany(await this.get('/company/profile'))
  }

  async employees(): Promise<CompanyEmployeeView[]> {
    return parseEmployees(await this.get('/company/employees'))
  }

  async stock(): Promise<CompanyStockLine[]> {
    return parseStock(await this.get('/company/stock'))
  }

  async peers(typeId: number, offset: number): Promise<ReturnType<typeof parsePeers>> {
    return parsePeers(await this.get('/company/search', { filters: `type:Equal:${typeId}`, limit: 100, offset }))
  }

  async faction(): Promise<FactionBasics> {
    return parseFaction(await this.get('/faction/basic'))
  }

  async members(): Promise<FactionMemberView[]> {
    return parseMembers(await this.get('/faction/members'))
  }

  async chain(): Promise<number> {
    return num(record(checked(await this.get('/faction/chain')).chain).current)
  }
}
