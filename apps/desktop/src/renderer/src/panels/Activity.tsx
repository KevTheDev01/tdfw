import { pageLabel, type ActivityEntry } from '@app/shared'
import { timeAgo, useNow } from '../hooks'

export function ActivityPanel({ activity, fresh }: { activity: ActivityEntry[]; fresh: Set<string> }) {
  const now = useNow()
  return (
    <section className="panel">
      <div className="line spread">
        <h2>Recent alerts</h2>
        {activity.length > 0 ? (
          <button type="button" className="quiet" onClick={() => void window.desktop.clearActivity()}>
            Clear
          </button>
        ) : null}
      </div>
      {activity.length === 0 ? (
        <p className="faint">No alerts yet.</p>
      ) : (
        <ul className="list scroll">
          {activity.map((entry) => (
            <li key={entry.id}>
              <div className="grow">
                <div>
                  <b>{entry.title}</b>
                  {fresh.has(entry.id) ? <span className="tag new">New</span> : null}
                  {entry.quiet ? <span className="tag">Quiet hours</span> : null}
                </div>
                <div className="small muted">{entry.body}</div>
                <div className="small faint">{timeAgo(entry.at, now)}</div>
              </div>
              {entry.link ? (
                <button type="button" className="chip" onClick={() => void window.desktop.openLink(entry.link ?? '')}>
                  Open {pageLabel(entry.link) ?? 'page'}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
