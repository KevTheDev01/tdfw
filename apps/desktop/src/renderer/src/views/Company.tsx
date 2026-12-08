import type { Advice, CompanyReport } from '@app/shared'
import { useEffect, useState } from 'react'
import { money, timeAgo, useNow } from '../hooks'

const TREND: Record<CompanyReport['outlook']['trend'], { title: string; tone: string }> = {
  up: { title: 'Leaning up a star', tone: 'tone-up' },
  hold: { title: 'Holding its stars', tone: 'tone-hold' },
  down: { title: 'At risk of dropping a star', tone: 'tone-down' },
  unknown: { title: 'Not enough data to call it', tone: 'tone-hold' }
}

export function AdviceList({ advice, onLink }: { advice: Advice[]; onLink?: (url: string) => void }) {
  return (
    <ul className="advice">
      {advice.map((item) => (
        <li key={item.text} className={item.level}>
          <span className="grow">{item.text}</span>
          {item.link && onLink ? (
            <button type="button" className="chip" onClick={() => onLink(item.link as string)}>
              Open
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  )
}

export function Stars({ count }: { count: number }) {
  return (
    <span className="stars" aria-label={`${count} stars`}>
      {Array.from({ length: 10 }, (_value, index) => (
        <span key={index} className={index < count ? 'on' : ''} />
      ))}
    </span>
  )
}

function nextRanking(now: number): number {
  const date = new Date(now)
  const target = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + ((7 - date.getUTCDay()) % 7), 18)
  return target <= now ? target + 7 * 86_400_000 : target
}

function until(ms: number): string {
  const hours = Math.floor(ms / 3_600_000)
  const days = Math.floor(hours / 24)
  return days > 0 ? `${days}d ${hours % 24}h` : `${hours}h ${Math.floor((ms % 3_600_000) / 60_000)}m`
}

export function CompanyView({ onHire }: { onHire: () => void }) {
  const now = useNow()
  const [report, setReport] = useState<CompanyReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  async function load(force: boolean): Promise<void> {
    setLoading(true)
    const result = await window.desktop.loadCompany(force)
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
        <h1>Your company</h1>
        {loading ? <p className="muted">Reading your company and every company of the same type from Torn. This takes a few seconds.</p> : null}
        {error ? <p className="bad">{error}</p> : null}
        {error ? (
          <button type="button" onClick={() => void load(true)}>
            Try again
          </button>
        ) : null}
      </section>
    )
  }

  const { company, outlook } = report
  const trend = TREND[outlook.trend]
  const ranking = nextRanking(now)
  return (
    <>
      <section className="tool-card">
        <div className="line spread">
          <div>
            <h1>{company.name}</h1>
            <span className="muted">
              {company.typeName}, run by {company.directorName}
              {report.director ? ' (you)' : ''}
            </span>
          </div>
          <button type="button" className="chip" disabled={loading} onClick={() => void load(true)}>
            {loading ? 'Loading' : 'Refresh'}
          </button>
        </div>
        <Stars count={company.rating} />
        <dl className="facts-grid">
          <div>
            <dt>Daily income</dt>
            <dd>{money(company.dailyIncome)}</dd>
          </div>
          <div>
            <dt>Weekly income</dt>
            <dd>{money(company.weeklyIncome)}</dd>
          </div>
          <div>
            <dt>Weekly customers</dt>
            <dd>{company.weeklyCustomers.toLocaleString('en-GB')}</dd>
          </div>
          <div>
            <dt>Staff</dt>
            <dd>
              {company.hired}/{company.capacity}
            </dd>
          </div>
          {company.detail ? (
            <>
              <div>
                <dt>Popularity</dt>
                <dd>{company.detail.popularity}%</dd>
              </div>
              <div>
                <dt>Efficiency</dt>
                <dd>{company.detail.efficiency}%</dd>
              </div>
              <div>
                <dt>Environment</dt>
                <dd>{company.detail.environment}%</dd>
              </div>
              <div>
                <dt>Ad budget</dt>
                <dd>{money(company.detail.advertisementBudget)}</dd>
              </div>
            </>
          ) : null}
        </dl>
      </section>

      <section className={`tool-card outlook ${trend.tone}`}>
        <div className="line spread">
          <h2>{trend.title}</h2>
          <span className="small muted">Next ranking in {until(ranking - now)}</span>
        </div>
        <p className="small">
          {outlook.rankAtRating !== null
            ? `You are number ${outlook.rankAtRating} of ${outlook.peersAtRating + 1} ${company.typeName} companies at ${company.rating} stars by weekly income.`
            : `Fewer than three other ${company.typeName} companies sit at ${company.rating} stars, so there is nothing fair to compare with.`}
          {outlook.medianAtRating !== null ? ` The middle one makes ${money(outlook.medianAtRating)} a week.` : ''}
          {outlook.medianAbove !== null ? ` At ${company.rating + 1} stars the middle one makes ${money(outlook.medianAbove)}.` : ''}
        </p>
        <p className="small faint">
          An estimate from {report.peers.toLocaleString('en-GB')} companies of your type. Torn does not publish its formula, so treat this as a guide.
        </p>
      </section>

      <section className="tool-card">
        <div className="line spread">
          <h2>What to do</h2>
          {company.capacity > company.hired ? (
            <button type="button" className="chip" onClick={onHire}>
              Find employees
            </button>
          ) : null}
        </div>
        <AdviceList advice={report.advice} />
      </section>

      {report.employees.length > 0 ? (
        <section className="tool-card">
          <h2>Staff</h2>
          <div className="table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Role</th>
                  <th className="num">Days</th>
                  <th className="num">Effectiveness</th>
                  <th>Last active</th>
                </tr>
              </thead>
              <tbody>
                {report.employees.map((employee) => (
                  <tr key={employee.id} className={now - employee.lastActionAt > 3 * 86_400_000 ? 'warn-row' : ''}>
                    <td>
                      <button type="button" className="link" onClick={() => void window.desktop.openProfile(employee.id)}>
                        {employee.name}
                      </button>
                    </td>
                    <td>{employee.position}</td>
                    <td className="num">{employee.daysInCompany}</td>
                    <td className="num">{employee.effectiveness !== null ? `${employee.effectiveness}%` : '-'}</td>
                    <td>{timeAgo(employee.lastActionAt, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {report.stock && report.stock.length > 0 ? (
        <section className="tool-card">
          <h2>Stock</h2>
          <div className="table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th className="num">In stock</th>
                  <th className="num">On order</th>
                  <th className="num">Sold this week</th>
                  <th className="num">Days left</th>
                </tr>
              </thead>
              <tbody>
                {report.stock.map((line) => {
                  const perDay = line.soldAmount / 7
                  const days = perDay > 0 ? (line.inStock + line.onOrder) / perDay : null
                  return (
                    <tr key={line.name} className={days !== null && days < 2 ? 'warn-row' : ''}>
                      <td>{line.name}</td>
                      <td className="num">{line.inStock.toLocaleString('en-GB')}</td>
                      <td className="num">{line.onOrder.toLocaleString('en-GB')}</td>
                      <td className="num">{line.soldAmount.toLocaleString('en-GB')}</td>
                      <td className="num">{days === null ? '-' : days.toFixed(1)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  )
}
