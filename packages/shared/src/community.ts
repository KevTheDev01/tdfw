export const FORUM_BOARDS = ['announcements', 'bugs', 'suggestions', 'general'] as const
export type ForumBoard = (typeof FORUM_BOARDS)[number]

export const BOARD_INFO: Record<ForumBoard, { title: string; help: string }> = {
  announcements: { title: 'Announcements', help: 'News and updates from the developer.' },
  bugs: { title: 'Bugs and issues', help: 'Something broken? Say what you did and what happened.' },
  suggestions: { title: 'Suggestions', help: 'Ideas for new features or changes.' },
  general: { title: 'General', help: 'Anything else about TDFW or Torn.' }
}

export type ThreadStatus = 'open' | 'planned' | 'fixed' | 'declined'

export const FORUM_PAGE = 20

export interface ForumThread {
  id: number
  board: ForumBoard
  author: string
  staff: boolean
  title: string
  body: string
  replies: number
  pinned: boolean
  locked: boolean
  status: ThreadStatus | null
  createdAt: string
  lastPostAt: string
}

export interface ForumPost {
  id: number
  author: string
  staff: boolean
  body: string
  createdAt: string
}

export interface WorkshopScript {
  id: number
  author: string
  name: string
  description: string
  version: string | null
  installs: number
  updatedAt: string
}

export interface OwnScript extends WorkshopScript {
  listed: boolean
  pendingVersion: string | null
  reviewNote: string | null
  removed: boolean
}

export interface InstalledScript {
  key: string
  workshopId: number | null
  name: string
  version: string | null
  code: string
  matches: string[]
  runAt: 'document-start' | 'document-end' | 'document-idle'
  on: boolean
  installedAt: number
}

export const INSTALLED_LIMIT = 50

export interface ScriptMeta {
  name: string | null
  version: string | null
  matches: string[]
  runAt: InstalledScript['runAt']
}

export function scriptMeta(code: string): ScriptMeta {
  const header = /==UserScript==([\s\S]*?)==\/UserScript==/.exec(code)?.[1] ?? ''
  const field = (name: string): string[] =>
    [...header.matchAll(new RegExp(`@${name}[ \\t]+(.+)`, 'g'))].map((match) => (match[1] as string).trim()).filter(Boolean)
  const runAt = field('run-at')[0]
  return {
    name: field('name')[0] ?? null,
    version: field('version')[0] ?? null,
    matches: [...field('match'), ...field('include')],
    runAt: runAt === 'document-start' || runAt === 'document-idle' ? runAt : 'document-end'
  }
}

function patternToRegExp(pattern: string): RegExp {
  if (pattern === '*' || pattern === '<all_urls>') return /^https:\/\/([a-z0-9-]+\.)*torn\.com\//i
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`, 'i')
}

export function scriptMatches(matches: string[], url: string): boolean {
  return matches.some((pattern) => {
    try {
      return patternToRegExp(pattern).test(url)
    } catch {
      return false
    }
  })
}
