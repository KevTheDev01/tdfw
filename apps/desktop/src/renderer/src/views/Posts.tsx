import { APP, type FeedPost } from '@app/shared'
import { useEffect, useRef } from 'react'
import { useFeed } from '../hooks'

function PostBox({ post }: { post: FeedPost }) {
  const box = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const dismiss = (ok: boolean): void => void window.desktop.dismissPost(post.id, ok)
  const lines = post.body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

  return (
    <dialog ref={box} className="notice-box" aria-labelledby="post-title" onClose={() => dismiss(false)}>
      <h1 id="post-title">{post.title}</h1>
      {post.kind === 'update' ? (
        <ul>
          {lines.map((line, index) => (
            <li key={index}>{line.replace(/^[-*]\s*/, '')}</li>
          ))}
        </ul>
      ) : (
        lines.map((line, index) => <p key={index}>{line}</p>)
      )}
      <p className="small faint">From the developer of {APP.name}, not from Torn.</p>
      <div className="line">
        {post.kind === 'announcement' ? (
          <button type="button" className="primary" onClick={() => dismiss(true)}>
            OK
          </button>
        ) : null}
        <button type="button" onClick={() => dismiss(false)}>
          Close
        </button>
      </div>
    </dialog>
  )
}

export function Posts() {
  const feed = useFeed()
  const post = feed.announcement ?? feed.update
  return post ? <PostBox key={post.id} post={post} /> : null
}
