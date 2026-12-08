import { BOARD_INFO, FORUM_BOARDS, FORUM_PAGE, type AccountStatus, type ForumBoard, type ForumPost, type ForumThread } from '@app/shared'
import { useEffect, useState, type FormEvent } from 'react'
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
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  if (!status) return null
  if (!status.signedIn) {
    return (
      <div className="gate">
        <p className="small">Sign in to your free TDFW account to {action}. Reading is open to everyone.</p>
        <button type="button" className="chip" onClick={onAccount}>
          Go to Account
        </button>
      </div>
    )
  }
  if (status.me?.displayName) return null
  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    const result = await window.desktop.setForumName(name)
    setError(result.error)
    if (!result.error) refresh()
  }
  return (
    <form className="gate line" onSubmit={(event) => void save(event)}>
      <label className="grow">
        <span className="label">Pick the name people will see. Using your Torn name helps people know who you are.</span>
        <input value={name} maxLength={20} onChange={(event) => setName(event.target.value)} placeholder="3 to 20 letters or numbers" />
      </label>
      <button type="submit" className="primary">
        Save name
      </button>
      {error ? <p className="bad small">{error}</p> : null}
    </form>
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

function Thread({ id, onBack, canPost }: { id: number; onBack: () => void; canPost: boolean }) {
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

  return (
    <section className="tool-card">
      <button type="button" className="link" onClick={onBack}>
        Back to the board
      </button>
      {error ? <p className="bad">{error}</p> : null}
      {data ? (
        <>
          <div className="line spread">
            <h2>{data.thread.title}</h2>
            {data.thread.status ? <span className={`status-tag ${data.thread.status}`}>{STATUS_LABELS[data.thread.status]}</span> : null}
          </div>
          <article className="post first">
            <Author name={data.thread.author} staff={data.thread.staff} at={data.thread.createdAt} now={now} />
            <Body text={data.thread.body} />
          </article>
          {data.posts.map((post) => (
            <article key={post.id} className="post">
              <Author name={post.author} staff={post.staff} at={post.createdAt} now={now} />
              <Body text={post.body} />
            </article>
          ))}
          {data.thread.locked || data.thread.board === 'announcements' ? (
            <p className="small faint">{data.thread.board === 'announcements' ? 'Replies are off for announcements. Ask in General.' : 'This thread is locked.'}</p>
          ) : canPost ? (
            <form className="reply" onSubmit={(event) => void send(event)}>
              <textarea rows={4} maxLength={5000} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply" aria-label="Reply" />
              <div className="line end">
                <button type="submit" className="primary" disabled={!reply.trim()}>
                  Reply
                </button>
              </div>
              {replyError ? <p className="bad small">{replyError}</p> : null}
            </form>
          ) : null}
        </>
      ) : null}
    </section>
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
          <Thread id={open} canPost={canPost} onBack={() => setOpen(null)} />
          {!canPost ? <NameGate status={status} refresh={refresh} onAccount={onAccount} action="reply" /> : null}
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
          {board !== 'announcements' && !canPost ? <NameGate status={status} refresh={refresh} onAccount={onAccount} action="post" /> : null}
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
                        {thread.author}
                        {thread.staff ? ' (developer)' : ''}, {thread.replies} repl{thread.replies === 1 ? 'y' : 'ies'}, last post {timeAgo(new Date(thread.lastPostAt).getTime(), now).toLowerCase()}
                      </span>
                    </span>
                    {thread.status ? <span className={`status-tag ${thread.status}`}>{STATUS_LABELS[thread.status]}</span> : null}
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
      <p className="small faint">Be decent. Posts are public to everyone who uses TDFW, and the developer removes spam, scams and anything against Torn's rules.</p>
    </>
  )
}
