import type { Reminder } from '@app/shared'
import { cleanReminders } from '../reminders/schedule'
import { readJson, writeJson } from './file'

export async function loadReminders(path: string): Promise<Reminder[]> {
  return cleanReminders(await readJson(path))
}

export async function saveReminders(path: string, reminders: Reminder[]): Promise<void> {
  await writeJson(path, reminders)
}
