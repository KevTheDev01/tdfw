import {
  ALERT_TARGETS,
  type AlertEvent,
  type AlertId,
  type AlertSettings,
  type Bar,
  type Snapshot,
  type TornPage
} from '@app/shared'

export interface AlertLimits {
  walletWarnAt: number
  chainWarnSeconds: number
}

export interface CatchUp {
  title: string
  body: string
  target: TornPage | null
}

const CHAIN_MINIMUM = 10

function isFull(bar: Bar): boolean {
  return bar.current >= bar.max
}

function filled(prev: Bar, next: Bar): boolean {
  return !isFull(prev) && isFull(next)
}

function finished(prevEnd: number | null, nextEnd: number | null, prevAt: number, nextAt: number): boolean {
  const wasActive = prevEnd !== null && prevEnd > prevAt
  const isActive = nextEnd !== null && nextEnd > nextAt
  return wasActive && !isActive
}

function chainSecondsLeft(snapshot: Snapshot): number | null {
  if (snapshot.chain.timeoutAt === null) return null
  return (snapshot.chain.timeoutAt - snapshot.at) / 1000
}

function chainDropping(prev: Snapshot, next: Snapshot, warnSeconds: number): boolean {
  const left = chainSecondsLeft(next)
  if (left === null || left <= 0 || left > warnSeconds) return false
  if (next.chain.current < CHAIN_MINIMUM) return false
  const before = chainSecondsLeft(prev)
  const sameTimer = prev.chain.timeoutAt === next.chain.timeoutAt
  return !(sameTimer && before !== null && before <= warnSeconds)
}

export function money(amount: number): string {
  return `$${Math.round(amount).toLocaleString('en-US')}`
}

export function evaluateAlerts(
  prev: Snapshot | null,
  next: Snapshot,
  settings: AlertSettings,
  limits: AlertLimits
): AlertEvent[] {
  if (!prev) return []
  const found: Array<{ id: AlertId; title: string; body: string }> = []
  const bars = next.bars

  if (filled(prev.bars.energy, bars.energy)) {
    found.push({ id: 'energy_full', title: 'Energy is full', body: `${bars.energy.current}/${bars.energy.max}. Time to train.` })
  }
  if (filled(prev.bars.nerve, bars.nerve)) {
    found.push({ id: 'nerve_full', title: 'Nerve is full', body: `${bars.nerve.current}/${bars.nerve.max}. Time for crimes.` })
  }
  if (filled(prev.bars.happy, bars.happy)) {
    found.push({ id: 'happy_full', title: 'Happy is full', body: `${bars.happy.current}/${bars.happy.max}` })
  }
  if (prev.travel.landsAt !== null && next.travel.landsAt === null && next.status.state !== 'traveling') {
    const where = prev.travel.destination ?? 'your destination'
    found.push({ id: 'landed', title: 'You have landed', body: `Arrived in ${where}` })
  }
  if (finished(prev.cooldowns.drug, next.cooldowns.drug, prev.at, next.at)) {
    found.push({ id: 'drug_cooldown_over', title: 'Drug cooldown over', body: 'You can take another drug' })
  }
  if (finished(prev.cooldowns.booster, next.cooldowns.booster, prev.at, next.at)) {
    found.push({ id: 'booster_cooldown_over', title: 'Booster cooldown over', body: 'You can use another booster' })
  }
  if (finished(prev.cooldowns.medical, next.cooldowns.medical, prev.at, next.at)) {
    found.push({ id: 'medical_cooldown_over', title: 'Medical cooldown over', body: 'You can use medical items again' })
  }
  const wasLocked = prev.status.state === 'hospital' || prev.status.state === 'jail'
  if (wasLocked && next.status.state === 'okay') {
    found.push({ id: 'out_of_hospital_or_jail', title: `Out of ${prev.status.state}`, body: 'You are back to Okay' })
  }
  if (chainDropping(prev, next, limits.chainWarnSeconds)) {
    const left = Math.max(0, Math.round(chainSecondsLeft(next) ?? 0))
    found.push({ id: 'chain_dropping', title: 'Chain about to drop', body: `${next.chain.current} hits, ${left} seconds left` })
  }
  if (finished(prev.organisedCrimeReadyAt, next.organisedCrimeReadyAt, prev.at, next.at)) {
    found.push({ id: 'organised_crime_ready', title: 'Organised crime ready', body: 'Your organised crime can be started' })
  }
  if (finished(prev.educationEndsAt, next.educationEndsAt, prev.at, next.at)) {
    found.push({ id: 'education_finished', title: 'Education finished', body: 'Your course is complete. Start the next one.' })
  }
  if (finished(prev.bankInvestmentEndsAt, next.bankInvestmentEndsAt, prev.at, next.at)) {
    found.push({
      id: 'bank_investment_finished',
      title: 'Bank investment finished',
      body: 'Your money is sitting in the bank earning nothing. Invest it again.'
    })
  }
  if (prev.walletCash < limits.walletWarnAt && next.walletCash >= limits.walletWarnAt) {
    found.push({
      id: 'wallet_exposed',
      title: 'You are carrying a lot of cash',
      body: `${money(next.walletCash)} on hand. Put it somewhere safe before you get mugged.`
    })
  }

  return found
    .filter((alert) => settings[alert.id].on)
    .map((alert) => ({
      ...alert,
      sticky: settings[alert.id].sticky,
      sound: settings[alert.id].sound,
      at: next.at,
      target: ALERT_TARGETS[alert.id]
    }))
}

export function catchUp(next: Snapshot, settings: AlertSettings, limits: AlertLimits): CatchUp | null {
  const lines: Array<{ id: AlertId; text: string }> = []
  if (isFull(next.bars.energy)) lines.push({ id: 'energy_full', text: 'Energy is full' })
  if (isFull(next.bars.nerve)) lines.push({ id: 'nerve_full', text: 'Nerve is full' })
  if (isFull(next.bars.happy)) lines.push({ id: 'happy_full', text: 'Happy is full' })
  if (next.walletCash >= limits.walletWarnAt) {
    lines.push({ id: 'wallet_exposed', text: `${money(next.walletCash)} on hand` })
  }
  const wanted = lines.filter((line) => settings[line.id].on)
  const first = wanted[0]
  if (!first) return null
  return {
    title: 'Since you were last here',
    body: `${wanted.map((line) => line.text).join('. ')}.`,
    target: ALERT_TARGETS[first.id]
  }
}
