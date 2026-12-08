import type { Bar, Snapshot } from '@app/shared'
import { timeLeft } from './hooks'

export const BARS = [
  ['energy', 'Energy'],
  ['nerve', 'Nerve'],
  ['happy', 'Happy'],
  ['life', 'Life']
] as const

export const KEY_PAGE = 'https://www.torn.com/preferences.php#tab=api?step=addNewKey&title=TDFW&type=3'

export const KEY_READS =
  'It reads your bars, cooldowns, travel, cash on hand, education, bank investment, your faction chain and organised crime, and during a ranked war the enemy faction and your own attacks. The tools you open also read item prices, your plushies and flowers, travel capacity, your company and faction, and the work stats leaderboard. It never needs a Full Access key.'

const KEY_TERMS = [
  ['Data storage', 'Only on this PC'],
  ['Data sharing', 'Nobody. If you join a War Room, your claims and enemy hits on you are shared with your faction'],
  ['Purpose of use', 'Your own alerts, reminders and tools'],
  ['Key storage and sharing', 'Stored encrypted on this PC, never shared. Only if you join a War Room or link your forum name is it sent once to the TDFW server to check who you are, then thrown away'],
  ['Key access level', 'Limited Access']
] as const

export function KeyTerms() {
  return (
    <table className="terms">
      <caption>How your API key is used</caption>
      <tbody>
        {KEY_TERMS.map(([field, value]) => (
          <tr key={field}>
            <th scope="row">{field}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M5 9H45V22H32V56H18V22H5Z" fill="currentColor" />
      <circle cx="50" cy="48.5" r="7.5" fill="var(--green)" />
    </svg>
  )
}

export function BarRow({ name, label, bar, now }: { name: string; label: string; bar: Bar; now: number }) {
  const percent = Math.round((bar.current / bar.max) * 100)
  return (
    <div className="bar">
      <div className="bar-head">
        <span className="muted">{label}</span>
        <span>
          <b>
            {bar.current}/{bar.max}
          </b>{' '}
          <span className="faint">{timeLeft(bar.fullAt, now) ?? 'full'}</span>
        </span>
      </div>
      <div className="track">
        <div className={`fill ${name}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  )
}

export interface Timer {
  label: string
  left: string | null
  urgent: boolean
}

export function timers(snapshot: Snapshot, now: number, chainWarnSeconds: number): Timer[] {
  const list: Timer[] = [
    { label: 'Drug', left: timeLeft(snapshot.cooldowns.drug, now), urgent: false },
    { label: 'Booster', left: timeLeft(snapshot.cooldowns.booster, now), urgent: false }
  ]
  const landing = timeLeft(snapshot.travel.landsAt, now)
  if (landing) list.push({ label: `Lands in ${snapshot.travel.destination ?? ''}`.trim(), left: landing, urgent: false })
  const chain = timeLeft(snapshot.chain.timeoutAt, now)
  if (chain && snapshot.chain.current > 0) {
    const secondsLeft = ((snapshot.chain.timeoutAt ?? now) - now) / 1000
    list.push({ label: `Chain ${snapshot.chain.current}`, left: chain, urgent: secondsLeft <= chainWarnSeconds })
  }
  return list
}
