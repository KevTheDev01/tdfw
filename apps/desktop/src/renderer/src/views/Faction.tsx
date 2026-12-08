import type { FactionReport } from '@app/shared'
import { useEffect, useState } from 'react'
import { timeAgo, useNow } from '../hooks'
import { AdviceList } from './Company'

export function FactionView({ onLink }: { onLink: (url: string) => void }) {
  const now = useNow()
  const [report, setReport] = useState<FactionReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [show, setShow] = useState<'quiet' | 'all'>('quiet')

  async function load(force: boolean): Promise<void> {
    setLoading(true)
    const result = await window.desktop.loadFaction(force)
    setReport(result.data)
    setError(result.error)
    setLoading(false)
  }

  useEffect(() => {
    void load(false)
  }, [])

  if (!report) {
    return (
      <section className="tool-card">
        <h1>Your faction</h1>
        {loading ? <p className="muted">Reading your faction from Torn.</p> : null}
        {error ? <p className="bad">{error}</p> : null}
        {error ? (
          <button type="button" onClick={() => void load(true)}>
            Try again
          </button>
        ) : null}
      </section>
    )
  }

  const { faction, members } = report
  const day = 86_400_000
  const active = members.filter((member) => now - member.lastActionAt < day).length
  const inOc = members.filter((member) => member.inOc).length
  const listed = show === 'quiet' ? members.filter((member) => now - member.lastActionAt >= 3 * day || !member.inOc) : members

  return (
    <>
      <section className="tool-card">
        <div className="line spread">
          <div>
            <h1>
              {faction.name} {faction.tag ? <span className="muted plain">[{faction.tag}]</span> : null}
            </h1>
            <span className="muted">{report.leader ? 'You run this faction, so you see the leader view.' : 'Member view'}</span>
          </div>
          <button type="button" className="chip" disabled={loading} onClick={() => void load(true)}>
            {loading ? 'Loading' : 'Refresh'}
          </button>
        </div>
        <dl className="facts-grid">
          <div>
            <dt>Members</dt>
            <dd>
              {members.length}/{faction.capacity}
            </dd>
          </div>
          <div>
            <dt>On today</dt>
            <dd>{active}</dd>
          </div>
          <div>
            <dt>In an organised crime</dt>
            <dd>{inOc}</dd>
          </div>
          <div>
            <dt>Chain</dt>
            <dd>{report.chain}</dd>
          </div>
          <div>
            <dt>Respect</dt>
            <dd>{faction.respect.toLocaleString('en-GB')}</dd>
          </div>
          <div>
            <dt>Best chain</dt>
            <dd>{faction.bestChain.toLocaleString('en-GB')}</dd>
          </div>
        </dl>
      </section>
      <section className="tool-card">
        <h2>{report.leader ? 'Keep it active' : 'What you can do'}</h2>
        <AdviceList advice={report.advice} onLink={onLink} />
      </section>
      <section className="tool-card">
        <div className="line spread">
          <h2>Members</h2>
          <div className="seg">
            <button type="button" aria-pressed={show === 'quiet'} onClick={() => setShow('quiet')}>
              Needs a nudge
            </button>
            <button type="button" aria-pressed={show === 'all'} onClick={() => setShow('all')}>
              Everyone
            </button>
          </div>
        </div>
        {listed.length === 0 ? (
          <p className="small faint">Everyone is active and in an organised crime.</p>
        ) : (
          <div className="table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Position</th>
                  <th className="num">Level</th>
                  <th className="num">Days in</th>
                  <th>OC</th>
                  <th>Last active</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((member) => (
                  <tr key={member.id} className={now - member.lastActionAt >= 7 * day ? 'warn-row' : ''}>
                    <td>
                      <button type="button" className="link" onClick={() => void window.desktop.openProfile(member.id)}>
                        {member.name}
                      </button>
                    </td>
                    <td>{member.position}</td>
                    <td className="num">{member.level}</td>
                    <td className="num">{member.daysInFaction}</td>
                    <td>{member.inOc ? 'Yes' : <span className="bad">No</span>}</td>
                    <td>{timeAgo(member.lastActionAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}
