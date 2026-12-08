export interface ItemShop {
  country: string
  shop: string
  buy: number | null
  sell: number | null
}

export interface ItemInfo {
  id: number
  name: string
  type: string
  description: string
  effect: string | null
  image: string
  market: number
  circulation: number
  tradable: boolean
  shops: ItemShop[]
}

export interface MarketListing {
  price: number
  amount: number
}

export interface ItemQuote {
  itemId: number
  average: number | null
  listings: MarketListing[]
  cachedAt: number | null
}

export const PRICE_WATCH_LIMIT = 10
export const PRICE_CHECK_MINUTES = 5

export type WatchDirection = 'below' | 'above'

export interface PriceWatch {
  itemId: number
  name: string
  price: number
  direction: WatchDirection
  lastPrice: number | null
  checkedAt: number | null
  alertedAt: number | null
}

export function priceHit(watch: Pick<PriceWatch, 'price' | 'direction'>, lowest: number | null): boolean {
  if (lowest === null) return false
  return watch.direction === 'below' ? lowest <= watch.price : lowest >= watch.price
}

export interface SellOption {
  place: string
  price: number
  note: string
}

export function sellOptions(item: ItemInfo, quote: ItemQuote | null): SellOption[] {
  const options: SellOption[] = []
  const lowest = quote?.listings[0]?.price ?? null
  if (item.tradable && lowest !== null) {
    options.push({ place: 'Item Market', price: Math.max(1, lowest - 1), note: 'Undercut the cheapest listing by $1 to sell fast' })
    options.push({ place: 'Your bazaar', price: Math.max(1, lowest - 1), note: 'Same price, no listing to manage on the market' })
  }
  if (item.tradable && item.market > 0) options.push({ place: 'Trade to a trader', price: Math.round(item.market * 0.97), note: 'Traders usually pay around 97% of market value' })
  const shop = item.shops.filter((entry) => entry.sell !== null && entry.sell > 0).sort((a, b) => (b.sell ?? 0) - (a.sell ?? 0))[0]
  if (shop?.sell) options.push({ place: `Sell to ${shop.shop}`, price: shop.sell, note: 'Instant, no buyer needed' })
  return options.sort((a, b) => b.price - a.price)
}

export function searchItems(items: ItemInfo[], query: string, limit = 40): ItemInfo[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const found = items.filter((item) => {
    const hay = `${item.name} ${item.type}`.toLowerCase()
    return words.every((word) => hay.includes(word))
  })
  const first = words[0] as string
  return found
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(first)) - Number(a.name.toLowerCase().startsWith(first)) || b.circulation - a.circulation)
    .slice(0, limit)
}

export interface TradeLine {
  itemId: number
  quantity: number
}

export const TRADE_RATES = [100, 98, 97, 95, 90] as const

export function tradeTotal(lines: TradeLine[], items: Map<number, ItemInfo>): number {
  return lines.reduce((sum, line) => sum + (items.get(line.itemId)?.market ?? 0) * line.quantity, 0)
}

export function tradeText(lines: TradeLine[], items: Map<number, ItemInfo>, rate: number): string {
  const rows = lines
    .filter((line) => items.has(line.itemId) && line.quantity > 0)
    .map((line) => {
      const item = items.get(line.itemId) as ItemInfo
      return `${line.quantity}x ${item.name} @ $${item.market.toLocaleString('en-GB')} = $${(item.market * line.quantity).toLocaleString('en-GB')}`
    })
  const total = tradeTotal(lines, items)
  const offer = Math.round((total * rate) / 100)
  return [...rows, `Total market value: $${total.toLocaleString('en-GB')}`, `Offer at ${rate}%: $${offer.toLocaleString('en-GB')}`].join('\n')
}

export const PLUSHIE_SET = [
  'Sheep Plushie',
  'Teddy Bear Plushie',
  'Kitten Plushie',
  'Jaguar Plushie',
  'Wolverine Plushie',
  'Nessie Plushie',
  'Red Fox Plushie',
  'Monkey Plushie',
  'Chamois Plushie',
  'Panda Plushie',
  'Lion Plushie',
  'Camel Plushie',
  'Stingray Plushie'
] as const

export const FLOWER_SET = [
  'Dahlia',
  'Orchid',
  'African Violet',
  'Cherry Blossom',
  'Peony',
  'Ceibo Flower',
  'Edelweiss',
  'Crocus',
  'Heather',
  'Tribulus Omanense',
  'Banana Orchid'
] as const

export interface SetPiece {
  name: string
  item: ItemInfo | null
  owned: number
  where: string
}

export interface SetProgress {
  title: string
  pieces: SetPiece[]
  complete: number
  missing: SetPiece[]
  setValue: number
}

export function setProgress(title: string, names: readonly string[], items: ItemInfo[], owned: Map<number, number>): SetProgress {
  const byName = new Map(items.map((item) => [item.name.toLowerCase(), item]))
  const pieces = names.map((name) => {
    const item = byName.get(name.toLowerCase()) ?? null
    const abroad = item?.shops.find((shop) => shop.country !== 'Torn' && shop.buy !== null)
    const home = item?.shops.find((shop) => shop.buy !== null)
    return { name, item, owned: item ? (owned.get(item.id) ?? 0) : 0, where: abroad?.country ?? home?.shop ?? 'Item Market' }
  })
  return {
    title,
    pieces,
    complete: pieces.length > 0 ? Math.min(...pieces.map((piece) => piece.owned)) : 0,
    missing: pieces.filter((piece) => piece.owned === 0),
    setValue: pieces.reduce((sum, piece) => sum + (piece.item?.market ?? 0), 0)
  }
}

export const COUNTRY_INFO = {
  mex: { name: 'Mexico', minutes: 26 },
  cay: { name: 'Cayman Islands', minutes: 35 },
  can: { name: 'Canada', minutes: 41 },
  haw: { name: 'Hawaii', minutes: 134 },
  uni: { name: 'United Kingdom', minutes: 159 },
  arg: { name: 'Argentina', minutes: 167 },
  swi: { name: 'Switzerland', minutes: 175 },
  jap: { name: 'Japan', minutes: 225 },
  chi: { name: 'China', minutes: 242 },
  uae: { name: 'UAE', minutes: 271 },
  sou: { name: 'South Africa', minutes: 297 }
} as const

export type CountryCode = keyof typeof COUNTRY_INFO

export const TICKETS = {
  standard: { label: 'Standard', factor: 1 },
  airstrip: { label: 'Airstrip', factor: 0.7 },
  private: { label: 'Private jet (WLT)', factor: 0.5 },
  business: { label: 'Business class', factor: 0.3 }
} as const

export type Ticket = keyof typeof TICKETS

export function flightMinutes(code: CountryCode, ticket: Ticket): number {
  return Math.round(COUNTRY_INFO[code].minutes * TICKETS[ticket].factor)
}

export function countryCode(name: string): CountryCode | null {
  const found = (Object.entries(COUNTRY_INFO) as Array<[CountryCode, { name: string }]>).find(([, info]) => info.name.toLowerCase() === name.toLowerCase())
  return found ? found[0] : null
}

export interface StockItem {
  id: number
  name: string
  quantity: number
  cost: number
  updatedAt: string
  lastRestockAt: string | null
  restockEveryMinutes: number | null
  restockSize: number | null
  drainPerHour: number | null
}

export interface StockCountry {
  code: string
  name: string
  updatedAt: string | null
  items: StockItem[]
}

export interface StockResponse {
  source: string
  countries: StockCountry[]
}

const HOUR = 3_600_000

export function nextRestock(item: StockItem, after: number): number | null {
  if (!item.lastRestockAt || !item.restockEveryMinutes || item.restockEveryMinutes <= 0) return null
  const every = item.restockEveryMinutes * 60_000
  const last = new Date(item.lastRestockAt).getTime()
  if (last > after) return last
  return last + Math.ceil((after - last + 1) / every) * every
}

export function stockAt(item: StockItem, at: number): { quantity: number; guess: boolean } {
  const seen = new Date(item.updatedAt).getTime()
  const drain = item.drainPerHour ?? 0
  const guess = item.drainPerHour === null || item.restockEveryMinutes === null
  const restock = nextRestock(item, seen)
  if (restock !== null && restock <= at && item.restockSize) {
    const every = (item.restockEveryMinutes as number) * 60_000
    const lastBefore = restock + Math.floor((at - restock) / every) * every
    return { quantity: Math.max(0, Math.round(item.restockSize - (drain * (at - lastBefore)) / HOUR)), guess }
  }
  return { quantity: Math.max(0, Math.round(item.quantity - (drain * (at - seen)) / HOUR)), guess }
}

export interface TravelRow {
  country: CountryCode
  countryName: string
  itemId: number
  name: string
  cost: number
  value: number
  profitEach: number
  stockNow: number
  landsAt: number
  stockOnLanding: number
  guess: boolean
  canBuy: number
  profitTrip: number
  profitHour: number
  flight: number
  nextRestockAt: number | null
  leaveForRestockAt: number | null
}

export function travelRows(stock: StockResponse, items: Map<number, ItemInfo>, capacity: number, ticket: Ticket, now: number): TravelRow[] {
  const rows: TravelRow[] = []
  for (const country of stock.countries) {
    if (!(country.code in COUNTRY_INFO)) continue
    const code = country.code as CountryCode
    const flight = flightMinutes(code, ticket)
    const landsAt = now + flight * 60_000
    for (const item of country.items) {
      const value = items.get(item.id)?.market ?? 0
      if (value <= 0) continue
      const landing = stockAt(item, landsAt)
      const canBuy = Math.min(capacity, landing.quantity)
      const profitEach = value - item.cost
      const profitTrip = canBuy * profitEach
      const restock = nextRestock(item, now)
      rows.push({
        country: code,
        countryName: COUNTRY_INFO[code].name,
        itemId: item.id,
        name: item.name,
        cost: item.cost,
        value,
        profitEach,
        stockNow: item.quantity,
        landsAt,
        stockOnLanding: landing.quantity,
        guess: landing.guess,
        canBuy,
        profitTrip,
        profitHour: Math.round(profitTrip / ((flight * 2) / 60)),
        flight,
        nextRestockAt: restock,
        leaveForRestockAt: restock !== null ? restock - flight * 60_000 : null
      })
    }
  }
  return rows.sort((a, b) => b.profitHour - a.profitHour)
}

export interface RestockWatch {
  country: CountryCode
  itemId: number
  name: string
  alertedFor: string | null
}

export const RESTOCK_WATCH_LIMIT = 10

export interface Trip {
  id: string
  country: string
  returnedAt: number
  items: Array<{ itemId: number; name: string; quantity: number; cost: number; value: number }>
}

export function tripProfit(trip: Trip): number {
  return trip.items.reduce((sum, item) => sum + (item.value - item.cost) * item.quantity, 0)
}

export interface PreflightNote {
  tone: 'good' | 'warn'
  text: string
}

export function preflight(
  snapshot: { bars: { energy: { current: number; max: number }; nerve: { current: number; max: number } }; walletCash: number; cooldowns: { drug: number | null } },
  plan: { cost: number; canBuy: number; flight: number } | null,
  now: number
): PreflightNote[] {
  const notes: PreflightNote[] = []
  const { energy, nerve } = snapshot.bars
  if (energy.current >= energy.max * 0.8) notes.push({ tone: 'warn', text: `Spend your energy first. You have ${energy.current}/${energy.max} and it stops refilling at full while you fly.` })
  if (nerve.current >= nerve.max * 0.8) notes.push({ tone: 'warn', text: `Do some crimes first. Nerve is at ${nerve.current}/${nerve.max}.` })
  if (plan) {
    const need = plan.cost * plan.canBuy
    if (snapshot.walletCash < need) notes.push({ tone: 'warn', text: `Take $${need.toLocaleString('en-GB')} to fill up. You have $${snapshot.walletCash.toLocaleString('en-GB')} on you.` })
    else notes.push({ tone: 'good', text: `You have enough cash for a full load ($${need.toLocaleString('en-GB')}).` })
    const drug = snapshot.cooldowns.drug
    if (drug === null || drug <= now + plan.flight * 2 * 60_000) notes.push({ tone: 'good', text: 'Your drug cooldown ends before you are back, so take one now if you use them.' })
  }
  if (notes.length === 0) notes.push({ tone: 'good', text: 'Nothing to sort out. Have a good flight.' })
  return notes
}

export interface MailTemplate {
  id: string
  name: string
  subject: string
  body: string
}

export const TEMPLATE_LIMIT = 30

export const DEFAULT_TEMPLATES: MailTemplate[] = [
  {
    id: 'job-offer',
    name: 'Job offer',
    subject: 'Job offer',
    body: 'Hey, {Username}.\n\nAre you interested in joining my company?\n\nLet me know and I will send you an invite.'
  }
]

export function fillTemplate(text: string, player: { name: string; id: number }): string {
  return text.replace(/\{(username|name)\}/gi, player.name).replace(/\{id\}/gi, String(player.id))
}

export function composeUrl(playerId: number): string {
  return `https://www.torn.com/messages.php#/p=compose&XID=${playerId}`
}

export interface HireCandidate {
  id: number
  name: string
  level: number
  workstats: number
  lastActionAt: number
  factionId: number | null
  job: string | null
}

export interface HireFilter {
  minStats: number
  maxStats: number
  activeDays: number
  maxLevel: number
  jobless: 'none' | 'city' | 'any'
}

export const DEFAULT_HIRE_FILTER: HireFilter = { minStats: 10_000, maxStats: 100_000, activeDays: 3, maxLevel: 100, jobless: 'city' }

export function hireFits(candidate: Pick<HireCandidate, 'workstats' | 'lastActionAt' | 'level'>, filter: HireFilter, now: number): boolean {
  return (
    candidate.workstats >= filter.minStats &&
    candidate.workstats <= filter.maxStats &&
    candidate.level <= filter.maxLevel &&
    now - candidate.lastActionAt <= filter.activeDays * 86_400_000
  )
}

export function jobOk(job: string | null, wanted: HireFilter['jobless']): boolean {
  if (wanted === 'any') return true
  if (job === null) return true
  return wanted === 'city' && job.startsWith('City job')
}

export interface CompanyPeer {
  id: number
  rating: number
  weeklyIncome: number
  weeklyCustomers: number
}

export type CompanyTrend = 'up' | 'hold' | 'down' | 'unknown'

export interface CompanyOutlook {
  trend: CompanyTrend
  likelyRating: number | null
  peersAtRating: number
  medianAtRating: number | null
  medianAbove: number | null
  rankAtRating: number | null
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? (sorted[middle] as number) : Math.round(((sorted[middle - 1] as number) + (sorted[middle] as number)) / 2)
}

export function companyOutlook(mine: CompanyPeer, peers: CompanyPeer[]): CompanyOutlook {
  const others = peers.filter((peer) => peer.id !== mine.id && peer.weeklyIncome > 0)
  const byRating = new Map<number, number[]>()
  for (const peer of others) byRating.set(peer.rating, [...(byRating.get(peer.rating) ?? []), peer.weeklyIncome])
  const same = byRating.get(mine.rating) ?? []
  const above = byRating.get(mine.rating + 1) ?? []
  const below = byRating.get(mine.rating - 1) ?? []
  const medianSame = median(same)
  const rankAtRating = same.length > 0 ? same.filter((income) => income > mine.weeklyIncome).length + 1 : null
  const base: Omit<CompanyOutlook, 'trend' | 'likelyRating'> = { peersAtRating: same.length, medianAtRating: medianSame, medianAbove: median(above), rankAtRating }
  if (mine.weeklyIncome <= 0 || same.length < 3) return { ...base, trend: 'unknown', likelyRating: null }
  const sameMin = Math.min(...same)
  const aboveMin = above.length >= 3 ? Math.min(...[...above].sort((a, b) => a - b).slice(0, Math.ceil(above.length * 0.25))) : null
  const belowTop = below.length >= 3 ? [...below].sort((a, b) => b - a)[Math.floor(below.length * 0.25)] ?? null : null
  if (mine.rating < 10 && aboveMin !== null && mine.weeklyIncome >= aboveMin) return { ...base, trend: 'up', likelyRating: mine.rating + 1 }
  if (mine.rating > 1 && belowTop !== null && mine.weeklyIncome <= belowTop && mine.weeklyIncome <= sameMin * 1.05) return { ...base, trend: 'down', likelyRating: mine.rating - 1 }
  return { ...base, trend: 'hold', likelyRating: mine.rating }
}

export interface CompanyEmployeeView {
  id: number
  name: string
  position: string
  daysInCompany: number
  lastActionAt: number
  effectiveness: number | null
  addiction: number | null
  inactivity: number | null
}

export interface CompanyStockLine {
  name: string
  inStock: number
  onOrder: number
  soldAmount: number
}

export interface CompanyDetail {
  popularity: number
  efficiency: number
  environment: number
  trains: number
  advertisementBudget: number
  funds: number
}

export interface Advice {
  level: 'act' | 'watch' | 'good'
  text: string
  link?: string
}

export function companyAdvice(
  input: {
    hired: number
    capacity: number
    employees: CompanyEmployeeView[]
    stock: CompanyStockLine[] | null
    detail: CompanyDetail | null
    outlook: CompanyOutlook
    director: boolean
  },
  now: number
): Advice[] {
  const out: Advice[] = []
  const day = 86_400_000
  if (input.capacity > input.hired) out.push({ level: 'act', text: `${input.capacity - input.hired} job${input.capacity - input.hired === 1 ? ' is' : 's are'} empty. Every empty seat costs you income. Use Hire to find someone.` })
  for (const employee of input.employees) {
    const away = Math.floor((now - employee.lastActionAt) / day)
    if (away >= 3) out.push({ level: away >= 7 ? 'act' : 'watch', text: `${employee.name} has not been on for ${away} days. Inactive staff drag everyone's effectiveness down.` })
    if (employee.addiction !== null && employee.addiction <= -5) out.push({ level: 'watch', text: `${employee.name} is losing ${Math.abs(employee.addiction)} effectiveness to addiction. Tell them to visit rehab.` })
    if (employee.effectiveness !== null && employee.effectiveness < 60 && away < 3) out.push({ level: 'watch', text: `${employee.name} is only ${employee.effectiveness}% effective in ${employee.position}. A role that fits their stats would help.` })
  }
  if (input.stock) {
    for (const line of input.stock) {
      const perDay = line.soldAmount / 7
      if (perDay > 0 && line.inStock + line.onOrder < perDay * 2) out.push({ level: 'act', text: `${line.name} will run out within two days. Order more, empty shelves lose customers.` })
    }
  }
  if (input.detail) {
    if (input.detail.advertisementBudget === 0) out.push({ level: 'act', text: 'You are spending nothing on adverts. Even a small daily budget brings in customers.' })
    if (input.detail.trains > 0) out.push({ level: 'watch', text: `You have ${input.detail.trains} train${input.detail.trains === 1 ? '' : 's'} to give out. Training staff raises their stats and effectiveness.` })
    if (input.detail.environment < 50) out.push({ level: 'watch', text: `Environment is ${input.detail.environment}%. Upgrades like better staff rooms push it up.` })
    if (input.detail.efficiency < 50) out.push({ level: 'watch', text: `Efficiency is ${input.detail.efficiency}%. Staff in the right roles with good stats raise it.` })
    if (input.detail.popularity < 50) out.push({ level: 'watch', text: `Popularity is ${input.detail.popularity}%. Adverts and keeping stock in raise it.` })
  }
  if (input.outlook.trend === 'down') out.unshift({ level: 'act', text: 'Your weekly income is below most companies at your star level, so you are at risk of dropping a star at the next ranking. Fix the red items below first.' })
  if (input.outlook.trend === 'up') out.unshift({ level: 'good', text: 'Your weekly income is in line with companies a star above you. Keep it up until the ranking.' })
  if (!input.director) out.push({ level: 'watch', text: 'Only the director can see stock, adverts and upgrades. Share this page with them.' })
  if (out.length === 0) out.push({ level: 'good', text: 'Nothing needs fixing right now.' })
  return out
}

export interface FactionMemberView {
  id: number
  name: string
  position: string
  level: number
  daysInFaction: number
  lastActionAt: number
  inOc: boolean
  state: string
}

export function factionAdvice(
  input: { members: FactionMemberView[]; capacity: number; me: number; leader: boolean; chain: number; ocReady: number | null },
  now: number
): Advice[] {
  const out: Advice[] = []
  const day = 86_400_000
  const me = input.members.find((member) => member.id === input.me)
  const active = input.members.filter((member) => now - member.lastActionAt < 3 * day)
  const gone = input.members.filter((member) => now - member.lastActionAt >= 7 * day)
  const quiet = input.members.filter((member) => now - member.lastActionAt >= 3 * day && now - member.lastActionAt < 7 * day)
  const noOc = active.filter((member) => !member.inOc)
  if (me && !me.inOc) out.push({ level: 'act', text: 'You are not in an organised crime. Join one, it pays you and the faction.', link: 'https://www.torn.com/factions.php?step=your#/tab=crimes' })
  if (input.leader) {
    const free = input.capacity - input.members.length
    if (gone.length > 0) out.push({ level: 'act', text: `${gone.length} member${gone.length === 1 ? ' has' : 's have'} not been on for a week or more: ${gone.slice(0, 8).map((member) => member.name).join(', ')}${gone.length > 8 ? ' and more' : ''}. Their spots could go to active players.` })
    if (quiet.length > 0) out.push({ level: 'watch', text: `${quiet.length} member${quiet.length === 1 ? ' has' : 's have'} gone quiet for 3 to 7 days. A friendly nudge now keeps them.` })
    if (noOc.length > 0) out.push({ level: 'act', text: `${noOc.length} active member${noOc.length === 1 ? ' is' : 's are'} not in an organised crime: ${noOc.slice(0, 8).map((member) => member.name).join(', ')}${noOc.length > 8 ? ' and more' : ''}.` })
    if (free > 0) out.push({ level: 'watch', text: `${free} spot${free === 1 ? ' is' : 's are'} free. A full faction of active players chains and wars better.` })
    if (input.chain === 0 && active.length >= 5) out.push({ level: 'watch', text: 'No chain is running. A short chain with whoever is online keeps people busy and earns respect.' })
    const fresh = input.members.filter((member) => member.daysInFaction <= 7)
    if (fresh.length > 0) out.push({ level: 'good', text: `${fresh.length} new member${fresh.length === 1 ? '' : 's'} this week. Say hello and point them at an organised crime.` })
  } else {
    if (input.chain > 0) out.push({ level: 'watch', text: `Your faction is on a ${input.chain} chain. A few hits from you keep it alive.` })
    out.push({ level: 'good', text: 'Be online and in faction chat during wars and chains, and keep your revive setting open to your faction.' })
  }
  if (out.length === 0) out.push({ level: 'good', text: 'Your faction looks healthy.' })
  return out
}

export interface WebSite {
  url: string
  title: string
  visits: number
  lastAt: number
}

export const WEB_SITES_LIMIT = 60

export interface WebState {
  url: string | null
  title: string
  loading: boolean
  canGoBack: boolean
  canGoForward: boolean
}

export const WEB_ACTIONS = ['back', 'forward', 'reload', 'stop', 'external'] as const

export type WebAction = (typeof WEB_ACTIONS)[number]

export function webAddress(input: string): string | null {
  const raw = input.trim()
  if (raw === '') return null
  if (/^https?:\/\//i.test(raw)) return /^https?:\/\/[^\s/]+\.[^\s]*$/i.test(raw) || /^https?:\/\/localhost/i.test(raw) ? raw : null
  if (!/\s/.test(raw) && /^[^./:]+(\.[^./:]+)+(:\d+)?(\/.*)?$/.test(raw)) return `https://${raw}`
  return `https://www.google.com/search?q=${encodeURIComponent(raw)}`
}

export type UpdateStage = 'available' | 'downloading' | 'ready' | 'manual' | 'failed'

export interface UpdateInfo {
  version: string
  notes: string[]
  url: string
  stage: UpdateStage
  percent: number
  error: string | null
}

export function newerVersion(latest: string, current: string): boolean {
  const parts = (value: string): number[] => value.replace(/^v/i, '').split(/[.-]/).slice(0, 3).map((part) => Number.parseInt(part, 10) || 0)
  const a = parts(latest)
  const b = parts(current)
  for (let index = 0; index < 3; index += 1) {
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) > (b[index] ?? 0)
  }
  return false
}

export function releaseNotes(body: string): string[] {
  const lines = body.split('\n')
  const start = lines.findIndex((line) => /^#+\s*what'?s new/i.test(line.trim()))
  if (start === -1) return []
  const end = lines.findIndex((line, index) => index > start && /^#+\s/.test(line.trim()))
  return lines
    .slice(start + 1, end === -1 ? undefined : end)
    .join('\n')
    .split('\n')
    .map((line) =>
      line
        .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^#+\s*/, '')
        .replace(/^[-*]\s+/, '')
        .replace(/[*_`]/g, '')
        .trim()
    )
    .filter((line) => line !== '' && !/^sha-?256|virustotal|^[a-f0-9]{64}/i.test(line))
    .slice(0, 30)
}

export interface HireState {
  running: boolean
  progress: number
  phase: string
  checked: number
  found: HireCandidate[]
  error: string | null
  finishedAt: number | null
}

export interface ToolsState {
  watches: PriceWatch[]
  restockWatches: RestockWatch[]
  ticket: Ticket
  capacity: number | null
  templates: MailTemplate[]
  trips: Trip[]
  hireFilter: HireFilter
  sites: WebSite[]
  lastUrl: string | null
}

export const TRIP_LIMIT = 100

export interface CompanyBasics {
  id: number
  name: string
  typeId: number
  typeName: string
  rating: number
  directorId: number
  directorName: string
  hired: number
  capacity: number
  dailyIncome: number
  weeklyIncome: number
  dailyCustomers: number
  weeklyCustomers: number
  detail: CompanyDetail | null
}

export interface CompanyReport {
  company: CompanyBasics
  director: boolean
  employees: CompanyEmployeeView[]
  stock: CompanyStockLine[] | null
  outlook: CompanyOutlook
  peers: number
  advice: Advice[]
  at: number
}

export interface FactionBasics {
  id: number
  name: string
  tag: string
  respect: number
  capacity: number
  members: number
  leaderId: number
  coLeaderId: number
  bestChain: number
}

export interface FactionReport {
  faction: FactionBasics
  leader: boolean
  members: FactionMemberView[]
  chain: number
  advice: Advice[]
  at: number
}

export interface Result<T> {
  data: T | null
  error: string | null
}

export type InGameKind = 'mail' | 'travel' | 'item' | 'company' | 'faction' | 'attack'

export interface InGamePlace {
  kind: InGameKind
  itemId: number | null
  playerId: number | null
}

function param(text: string, name: string): string | null {
  const match = new RegExp(`[?&#/]${name}=([^&#/]+)`, 'i').exec(text)
  return match ? decodeURIComponent(match[1] as string) : null
}

export function inGamePlace(url: string): InGamePlace | null {
  const match = /^https:\/\/(?:www\.)?torn\.com\/([^?#]*)(\?[^#]*)?(#.*)?$/i.exec(url)
  if (!match) return null
  const path = (match[1] ?? '').toLowerCase()
  const query = match[2] ?? ''
  const hash = match[3] ?? ''
  const sid = (param(query, 'sid') ?? '').toLowerCase()
  const number = (value: string | null): number | null => (value && /^\d{1,9}$/.test(value) ? Number(value) : null)
  if (path === 'messages.php' && /p=compose/i.test(hash)) return { kind: 'mail', itemId: null, playerId: number(param(hash, 'XID')) }
  if ((path === 'page.php' && sid === 'travel') || path === 'travelagency.php') return { kind: 'travel', itemId: null, playerId: null }
  if (path === 'page.php' && sid === 'itemmarket') {
    const itemId = number(param(hash, 'itemID'))
    return itemId ? { kind: 'item', itemId, playerId: null } : null
  }
  if (path === 'companies.php') return { kind: 'company', itemId: null, playerId: null }
  if (path === 'factions.php') return { kind: 'faction', itemId: null, playerId: null }
  if (path === 'loader.php' && sid === 'attack') return { kind: 'attack', itemId: null, playerId: number(param(query, 'user2ID')) }
  return null
}

export function nameFromRecipient(value: string): string {
  return value.replace(/\s*\[\d+\]\s*$/, '').trim()
}

export interface InGameMail {
  templates: MailTemplate[]
  preset: { templateId: string | null; name: string | null; id: number | null }
}

export interface InGameTravel {
  rows: TravelRow[]
  capacity: number
  ticket: Ticket
  error: string | null
}

export interface InGameItem {
  item: ItemInfo | null
  lowest: number | null
  options: SellOption[]
  watch: PriceWatch | null
  error: string | null
}

export interface InGameCompany {
  name: string
  rating: number
  trend: CompanyTrend
  advice: Advice[]
  error: string | null
}

export interface InGameWar {
  status: string
  message: string | null
  us: { name: string; score: number } | null
  them: { name: string; score: number } | null
  endsAt: number | null
  targets: Array<{ id: number; name: string; level: number; state: string; until: number | null; claimedBy: string | null; mine: boolean }>
  retals: Array<{ attackerId: number; attackerName: string; victimName: string; until: number }>
  chain: { current: number; timeoutAt: number | null; nextBonus: number | null } | null
}

export interface InGameFaction {
  war: InGameWar | null
  advice: Advice[]
  error: string | null
}

export interface InGameConfig {
  on: boolean
}
