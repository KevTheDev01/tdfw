import { DEFAULT_DAILY, NOTES_LIMIT, type DailyItem, type Notebook } from '@app/shared'
import { isRecord, readJson, writeJson } from './file'

const DAILY_LIMIT = 30

function cleanDaily(raw: unknown): DailyItem[] | null {
  if (!Array.isArray(raw)) return null
  const seen = new Set<string>()
  const clean: DailyItem[] = []
  for (const item of raw) {
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.text !== 'string') continue
    const text = item.text.replace(/\s+/g, ' ').trim().slice(0, 120)
    if (text === '' || item.id === '' || item.id.length > 64 || seen.has(item.id)) continue
    seen.add(item.id)
    clean.push({ id: item.id, text })
    if (clean.length === DAILY_LIMIT) break
  }
  return clean
}

export function cleanNotebook(raw: unknown): Notebook {
  const source = isRecord(raw) ? raw : {}
  const daily = cleanDaily(source.daily) ?? DEFAULT_DAILY.map((item) => ({ ...item }))
  const ids = new Set(daily.map((item) => item.id))
  const done = Array.isArray(source.dailyDone) ? source.dailyDone.filter((id): id is string => typeof id === 'string' && ids.has(id)) : []
  return {
    notes: typeof source.notes === 'string' ? source.notes.slice(0, NOTES_LIMIT) : '',
    daily,
    dailyDone: [...new Set(done)],
    dailyDay: typeof source.dailyDay === 'string' ? source.dailyDay : null
  }
}

export function forDay(notebook: Notebook, day: string): Notebook {
  return notebook.dailyDay === day ? notebook : { ...notebook, dailyDone: [], dailyDay: day }
}

export function toggleDaily(notebook: Notebook, id: string, done: boolean, day: string): Notebook {
  const today = forDay(notebook, day)
  if (!today.daily.some((item) => item.id === id)) return today
  const rest = today.dailyDone.filter((item) => item !== id)
  return { ...today, dailyDone: done ? [...rest, id] : rest }
}

export function addDaily(notebook: Notebook, id: string, text: string): Notebook {
  const added = cleanDaily([...notebook.daily, { id, text }])
  return added && added.length > notebook.daily.length ? { ...notebook, daily: added } : notebook
}

export function removeDaily(notebook: Notebook, id: string): Notebook {
  return {
    ...notebook,
    daily: notebook.daily.filter((item) => item.id !== id),
    dailyDone: notebook.dailyDone.filter((item) => item !== id)
  }
}

export async function loadNotebook(path: string): Promise<Notebook> {
  return cleanNotebook(await readJson(path))
}

export async function saveNotebook(path: string, notebook: Notebook): Promise<void> {
  await writeJson(path, notebook)
}
