import { BOARD_INFO, FORUM_BOARDS, FORUM_PAGE, type AccountStatus, type ForumBoard, type ForumPost, type ForumThread } from '@app/shared'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { timeAgo, useNow } from '../hooks'

const STATUS_LABELS: Record<string, string> = { open: 'Open', planned: 'Planned', fixed: 'Fixed', declined: 'Declined' }

export function useAccount(): [AccountStatus | null, () => void] {
  const [status, setStatus] = useState<AccountStatus | null>(null)
  const refresh = (): void => {
    void window.desktop.accountStatus().then(setStatus)
  }
  useEffect(refresh, [])
  return [status, refresh]
}

export function NameGate({ status, refresh, onAccount, action }: { status: AccountStatus | null; refresh: () => void; onAccount: () => void; action: string }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!status) return null
  if (!status.signedIn) {
    return (
      <div className="gate line spread">
        <span className="small">Sign in to {action}.</span>
        <button type="button" className="chip" onClick={onAccount}>
          Sign in
        </button>
      </div>
    )
  }
  if (status.me?.displayName) return null
  async function link(): Promise<void> {
    setBusy(true)
    const result = await window.desktop.linkTornName()
    setBusy(false)
    setError(result.error)
    if (!result.error) refresh()
  }
  return (
    <div className="gate">
      <div className="line spread">
        <span className="small">Posts show your Torn name. Your key is checked once and never stored.</span>
        <button type="button" className="primary" disabled={busy} onClick={() => void link()}>
          {busy ? 'Checking' : 'Use my Torn name'}
        </button>
      </div>
      {error ? <p className="bad small">{error}</p> : null}
    </div>
  )
}

function Body({ text }: { text: string }) {
  return (
    <div className="post-body">
      {text.split('\n').map((line, index) => (
        <p key={index}>{line || ' '}</p>
      ))}
    </div>
  )
}

function Author({ name, staff, at, now }: { name: string; staff: boolean; at: string; now: number }) {
  return (
    <span className="small muted">
      <b className={staff ? 'staff' : ''}>{name}</b>
      {staff ? <span className="tag new">Developer</span> : null} {timeAgo(new Date(at).getTime(), now)}
    </span>
  )
}

function Thread({ id, onBack, canPost, gate }: { id: number; onBack: () => void; canPost: boolean; gate: ReactNode }) {
  const now = useNow()
  const [data, setData] = useState<{ thread: ForumThread; posts: ForumPost[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reply, setReply] = useState('')
  const [replyError, setReplyError] = useState<string | null>(null)

  const load = (): void => {
    void window.desktop.forumThread(id).then((result) => {
      setData(result.data)
      setError(result.error)
    })
  }
  useEffect(load, [id])

  async function send(event: FormEvent): Promise<void> {
    event.preventDefault()
    const result = await window.desktop.forumReply(id, reply)
    setReplyError(result.error)
    if (!result.error) {
      setReply('')
      load()
    }
  }

  const closed = data ? data.thread.locked || data.thread.board === 'announcements' : false
  return (
    <>
      <button type="button" className="link back" onClick={onBack}>
        Back to {data ? BOARD_INFO[data.thread.board].title : 'the board'}
      </button>
      {error ? <p className="bad">{error}</p> : null}
      {data ? (
        <>
          <article className="tool-card op">
            <div className="line spread">
              <h1>{data.thread.title}</h1>
              {data.thread.status ? <span className={`status-tag ${data.thread.status}`}>{STATUS_LABELS[data.thread.status]}</span> : null}
            </div>
            <Author name={data.thread.author} staff={data.thread.staff} at={data.thread.createdAt} now={now} />
            <Body text={data.thread.body} />
          </article>
          <section className="comments">
            <h2>
              {data.posts.length} comment{data.posts.length === 1 ? '' : 's'}
            </h2>
            {data.posts.map((post) => (
              <article key={post.id} className="comment">
                <Author name={post.author} staff={post.staff} at={post.createdAt} now={now} />
                <Body text={post.body} />
              </article>
            ))}
            {closed ? (
              <p className="small faint">{data.thread.board === 'announcements' ? 'Comments are off on announcements.' : 'This thread is locked.'}</p>
            ) : canPost ? (
              <form className="reply" onSubmit={(event) => void send(event)}>
                <textarea rows={3} maxLength={5000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a comment" aria-label="Write a comment" />
                <div className="line end">
                  <button type="submit" className="primary" disabled={!reply.trim()}>
                    Comment
                  </button>
                </div>
                {replyError ? <p className="bad small">{replyError}</p> : null}
              </form>
            ) : (
              gate
            )}
          </section>
        </>
      ) : null}
    </>
  )
}

function NewThread({ board, onDone }: { board: ForumBoard; onDone: (thread: ForumThread | null) => void }) {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState(board === 'bugs' ? 'What I did:\n\nWhat happened:\n\nWhat I expected:\n' : '')
  const [error, setError] = useState<string | null>(null)
  async function post(event: FormEvent): Promise<void> {
    event.preventDefault()
    const result = await window.desktop.forumPost(board, title, body)
    setError(result.error)
    if (result.data) onDone(result.data)
  }
  return (
    <form className="tool-card new-thread" onSubmit={(event) => void post(event)}>
      <h2>New thread in {BOARD_INFO[board].title}</h2>
      <p className="small faint">Start a topic. Others comment under it.</p>
      <label>
        <span className="label">Title</span>
        <input value={title} maxLength={100} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label>
        <span className="label">Message</span>
        <textarea rows={8} maxLength={5000} value={body} onChange={(event) => setBody(event.target.value)} />
      </label>
      <div className="line end">
        <button type="button" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button type="submit" className="primary" disabled={title.trim().length < 3 || !body.trim()}>
          Post
        </button>
      </div>
      {error ? <p className="bad small">{error}</p> : null}
    </form>
  )
}

export function CommunityView({ onAccount }: { onAccount: () => void }) {
  const now = useNow()
  const [status, refresh] = useAccount()
  const [board, setBoard] = useState<ForumBoard>('announcements')
  const [offset, setOffset] = useState(0)
  const [list, setList] = useState<{ total: number; threads: ForumThread[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<number | null>(null)
  const [writing, setWriting] = useState(false)
  const canPost = status?.signedIn === true && Boolean(status.me?.displayName)

  const load = (): void => {
    setList(null)
    void window.desktop.forumList(board, offset).then((result) => {
      setList(result.data)
      setError(result.error)
    })
  }
  useEffect(load, [board, offset])

  return (
    <>
      <nav className="tabs" aria-label="Boards">
        {FORUM_BOARDS.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={board === key}
            onClick={() => {
              setBoard(key)
              setOffset(0)
              setOpen(null)
              setWriting(false)
            }}
          >
            {BOARD_INFO[key].title}
          </button>
        ))}
      </nav>
      {open !== null ? (
        <>
          <Thread id={open} canPost={canPost} onBack={() => setOpen(null)} gate={<NameGate status={status} refresh={refresh} onAccount={onAccount} action="comment" />} />
        </>
      ) : writing ? (
        <NewThread
          board={board}
          onDone={(thread) => {
            setWriting(false)
            if (thread) {
              load()
              setOpen(thread.id)
            }
          }}
        />
      ) : (
        <section className="tool-card">
          <div className="line spread">
            <div>
              <h2>{BOARD_INFO[board].title}</h2>
              <span className="small muted">{BOARD_INFO[board].help}</span>
            </div>
            {board !== 'announcements' && canPost ? (
              <button type="button" className="primary" onClick={() => setWriting(true)}>
                New thread
              </button>
            ) : null}
          </div>
          {board !== 'announcements' && !canPost ? <NameGate status={status} refresh={refresh} onAccount={onAccount} action="start threads" /> : null}
          {error ? <p className="bad">{error}</p> : null}
          {!list && !error ? <p className="small faint">Loading.</p> : null}
          {list && list.threads.length === 0 ? <p className="small faint">Nothing here yet.</p> : null}
          {list && list.threads.length > 0 ? (
            <ul className="threads">
              {list.threads.map((thread) => (
                <li key={thread.id}>
                  <button type="button" onClick={() => setOpen(thread.id)}>
                    <span className="grow">
                      <b>
                        {thread.pinned ? <span className="tag">Pinned</span> : null}
                        {thread.locked ? <span className="tag">Locked</span> : null} {thread.title}
                      </b>
                      <span className="small muted block">
                        {thread.author}, {timeAgo(new Date(thread.lastPostAt).getTime(), now).toLowerCase()}
                      </span>
                    </span>
                    {thread.status ? <span className={`status-tag ${thread.status}`}>{STATUS_LABELS[thread.status]}</span> : null}
                    <span className="count" title="Comments">
                      {thread.replies}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {list && list.total > FORUM_PAGE ? (
            <div className="line spread">
              <button type="button" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - FORUM_PAGE))}>
                Newer
              </button>
              <span className="small faint">
                Page {offset / FORUM_PAGE + 1} of {Math.ceil(list.total / FORUM_PAGE)}
              </span>
              <button type="button" disabled={offset + FORUM_PAGE >= list.total} onClick={() => setOffset(offset + FORUM_PAGE)}>
                Older
              </button>
            </div>
          ) : null}
        </section>
      )}
      <p className="small faint">Posts are public. Spam, scams and rule breaking get removed.</p>
    </>
  )
}
