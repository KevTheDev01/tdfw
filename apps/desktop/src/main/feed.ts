import type { AppSettings, FeedPost, FeedResponse, PostKind } from '@app/shared'
import { isRecord } from './store/file'

function cleanPost(raw: unknown, kind: PostKind): FeedPost | null {
  if (!isRecord(raw) || raw.kind !== kind) return null
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id < 1) return null
  if (typeof raw.title !== 'string' || typeof raw.body !== 'string' || typeof raw.at !== 'string') return null
  return { id: raw.id, kind, title: raw.title.slice(0, 80), body: raw.body.slice(0, 2000), at: raw.at }
}

export function cleanFeed(raw: unknown): FeedResponse | null {
  if (!isRecord(raw)) return null
  return { announcement: cleanPost(raw.announcement, 'announcement'), update: cleanPost(raw.update, 'update') }
}

function unseen(post: FeedPost | null, seenId: number | null): FeedPost | null {
  return post && seenId !== null && post.id > seenId ? post : null
}

export function pendingPosts(
  feed: FeedResponse | null,
  seen: Pick<AppSettings, 'seenAnnouncementId' | 'seenUpdateId'>
): FeedResponse {
  return {
    announcement: unseen(feed?.announcement ?? null, seen.seenAnnouncementId ?? 0),
    update: unseen(feed?.update ?? null, seen.seenUpdateId)
  }
}
