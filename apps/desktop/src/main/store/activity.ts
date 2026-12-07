import { ACTIVITY_LIMIT, TORN_PAGES, type ActivityEntry, type TornPage } from '@app/shared'
import { cleanLink } from '../torn/urls'
import { isRecord, readJson, writeJson } from './file'

export function cleanActivity(raw: unknown): ActivityEntry[] {
  if (!Array.isArray(raw)) return []
  const clean: ActivityEntry[] = []
  for (const item of raw) {
    if (!isRecord(item)) continue
    if (typeof item.id !== 'string' || typeof item.kind !== 'string') continue
    if (typeof item.title !== 'string' || typeof item.body !== 'string' || typeof item.at !== 'number') continue
    const legacy = typeof item.target === 'string' && item.target in TORN_PAGES ? TORN_PAGES[item.target as TornPage].url : null
    clean.push({
      id: item.id,
      kind: item.kind as ActivityEntry['kind'],
      title: item.title,
      body: item.body,
      at: item.at,
      link: cleanLink(item.link) ?? legacy,
      seen: item.seen === true,
      quiet: item.quiet === true
    })
    if (clean.length === ACTIVITY_LIMIT) break
  }
  return clean
}

export function addActivity(list: ActivityEntry[], entry: ActivityEntry): ActivityEntry[] {
  return [entry, ...list].slice(0, ACTIVITY_LIMIT)
}

export function markSeen(list: ActivityEntry[]): ActivityEntry[] {
  return list.some((entry) => !entry.seen) ? list.map((entry) => ({ ...entry, seen: true })) : list
}

export async function loadActivity(path: string): Promise<ActivityEntry[]> {
  return cleanActivity(await readJson(path))
}

export async function saveActivity(path: string, list: ActivityEntry[]): Promise<void> {
  await writeJson(path, list)
}
