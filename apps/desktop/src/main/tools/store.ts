import {
  COUNTRY_INFO,
  DEFAULT_HIRE_FILTER,
  DEFAULT_TEMPLATES,
  INSTALLED_LIMIT,
  PRICE_WATCH_LIMIT,
  RESTOCK_WATCH_LIMIT,
  TEMPLATE_LIMIT,
  TICKETS,
  TRIP_LIMIT,
  WEB_SITES_LIMIT,
  type CountryCode,
  type HireFilter,
  type InstalledScript,
  type MailTemplate,
  type PriceWatch,
  type RestockWatch,
  type Ticket,
  type ToolsState,
  type Trip,
  type WebSite
} from '@app/shared'
import { isRecord, readJson, writeJson } from '../store/file'

function int(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null
}

function str(value: unknown, max: number): string | null {
  return typeof value === 'string' ? value.slice(0, max) : null
}

function list<T>(value: unknown, clean: (raw: unknown) => T | null, limit: number): T[] {
  if (!Array.isArray(value)) return []
  return value.map(clean).filter((item): item is T => item !== null).slice(0, limit)
}

export function cleanWatch(raw: unknown): PriceWatch | null {
  if (!isRecord(raw)) return null
  const itemId = int(raw.itemId, 1, 10_000_000)
  const price = int(raw.price, 1, 1e13)
  const name = str(raw.name, 80)
  if (!itemId || !price || !name) return null
  return {
    itemId,
    name,
    price,
    direction: raw.direction === 'above' ? 'above' : 'below',
    lastPrice: int(raw.lastPrice, 0, 1e13),
    checkedAt: int(raw.checkedAt, 0, 1e14),
    alertedAt: int(raw.alertedAt, 0, 1e14)
  }
}

export function cleanRestock(raw: unknown): RestockWatch | null {
  if (!isRecord(raw)) return null
  const itemId = int(raw.itemId, 1, 10_000_000)
  const name = str(raw.name, 80)
  if (!itemId || !name || typeof raw.country !== 'string' || !(raw.country in COUNTRY_INFO)) return null
  return { country: raw.country as CountryCode, itemId, name, alertedFor: str(raw.alertedFor, 80) }
}

export function cleanTemplate(raw: unknown): MailTemplate | null {
  if (!isRecord(raw)) return null
  const id = str(raw.id, 60)
  const name = str(raw.name, 60)?.trim()
  const body = str(raw.body, 5000)
  if (!id || !name || body === null || body.trim() === '') return null
  return { id, name, subject: (str(raw.subject, 100) ?? '').trim(), body }
}

function cleanTrip(raw: unknown): Trip | null {
  if (!isRecord(raw)) return null
  const id = str(raw.id, 60)
  const country = str(raw.country, 40)
  const returnedAt = int(raw.returnedAt, 0, 1e14)
  if (!id || !country || returnedAt === null) return null
  const items = list(
    raw.items,
    (entry) => {
      if (!isRecord(entry)) return null
      const itemId = int(entry.itemId, 1, 10_000_000)
      const quantity = int(entry.quantity, 1, 10_000)
      if (!itemId || !quantity) return null
      return { itemId, name: str(entry.name, 80) ?? `Item ${itemId}`, quantity, cost: int(entry.cost, 0, 1e12) ?? 0, value: int(entry.value, 0, 1e13) ?? 0 }
    },
    200
  )
  return { id, country, returnedAt, items }
}

function cleanSite(raw: unknown): WebSite | null {
  if (!isRecord(raw)) return null
  const url = str(raw.url, 2000)
  if (!url || !/^https?:\/\//i.test(url)) return null
  return { url, title: str(raw.title, 200) ?? url, visits: int(raw.visits, 1, 1e9) ?? 1, lastAt: int(raw.lastAt, 0, 1e14) ?? 0 }
}

export function cleanHireFilter(raw: unknown): HireFilter {
  if (!isRecord(raw)) return { ...DEFAULT_HIRE_FILTER }
  const minStats = int(raw.minStats, 0, 1e9) ?? DEFAULT_HIRE_FILTER.minStats
  const maxStats = int(raw.maxStats, 1, 1e9) ?? DEFAULT_HIRE_FILTER.maxStats
  return {
    minStats: Math.min(minStats, maxStats),
    maxStats: Math.max(minStats, maxStats),
    activeDays: int(raw.activeDays, 1, 30) ?? DEFAULT_HIRE_FILTER.activeDays,
    maxLevel: int(raw.maxLevel, 1, 100) ?? DEFAULT_HIRE_FILTER.maxLevel,
    jobless: raw.jobless === 'none' || raw.jobless === 'any' ? raw.jobless : 'city'
  }
}

export function cleanTools(raw: unknown): ToolsState {
  const data = isRecord(raw) ? raw : {}
  const templates = Array.isArray(data.templates) ? list(data.templates, cleanTemplate, TEMPLATE_LIMIT) : DEFAULT_TEMPLATES
  return {
    watches: list(data.watches, cleanWatch, PRICE_WATCH_LIMIT),
    restockWatches: list(data.restockWatches, cleanRestock, RESTOCK_WATCH_LIMIT),
    ticket: typeof data.ticket === 'string' && data.ticket in TICKETS ? (data.ticket as Ticket) : 'standard',
    capacity: int(data.capacity, 1, 1000),
    templates,
    trips: list(data.trips, cleanTrip, TRIP_LIMIT),
    hireFilter: cleanHireFilter(data.hireFilter),
    sites: list(data.sites, cleanSite, WEB_SITES_LIMIT),
    lastUrl: typeof data.lastUrl === 'string' && /^https?:\/\//i.test(data.lastUrl) ? data.lastUrl.slice(0, 2000) : null
  }
}

export function cleanInstalled(raw: unknown): InstalledScript | null {
  if (!isRecord(raw)) return null
  const key = str(raw.key, 80)
  const name = str(raw.name, 80)
  const code = str(raw.code, 400_000)
  if (!key || !name || !code) return null
  const matches = list(raw.matches, (value) => str(value, 300), 30)
  const runAt = raw.runAt === 'document-start' || raw.runAt === 'document-idle' ? raw.runAt : 'document-end'
  return {
    key,
    workshopId: int(raw.workshopId, 1, 1e9),
    name,
    version: str(raw.version, 20),
    code,
    matches,
    runAt,
    on: raw.on !== false,
    installedAt: int(raw.installedAt, 0, 1e14) ?? 0
  }
}

export async function loadTools(path: string): Promise<ToolsState> {
  return cleanTools(await readJson(path))
}

export async function saveTools(path: string, state: ToolsState): Promise<void> {
  await writeJson(path, state)
}

export async function loadScripts(path: string): Promise<InstalledScript[]> {
  return list(await readJson(path), cleanInstalled, INSTALLED_LIMIT)
}

export async function saveScripts(path: string, scripts: InstalledScript[]): Promise<void> {
  await writeJson(path, scripts)
}

export function visitSite(sites: WebSite[], url: string, title: string, now: number): WebSite[] {
  const found = sites.find((site) => site.url === url)
  const next = found ? { ...found, title: title || found.title, visits: found.visits + 1, lastAt: now } : { url, title: title || url, visits: 1, lastAt: now }
  return [next, ...sites.filter((site) => site.url !== url)].slice(0, WEB_SITES_LIMIT)
}

export function retitleSite(sites: WebSite[], url: string, title: string): WebSite[] {
  return sites.map((site) => (site.url === url && title ? { ...site, title: title.slice(0, 200) } : site))
}
