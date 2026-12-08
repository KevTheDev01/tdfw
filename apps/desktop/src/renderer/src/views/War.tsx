import {
  ABROAD_MULTIPLIER,
  APP,
  attackUrl,
  capWarning,
  FACTION_CODE_PREFIX,
  hittable,
  hitsToBonus,
  payout,
  payoutText,
  profileUrl,
  sortTargets,
  warEta,
  type PayoutMethod,
  type WarClaimView,
  type WarReport,
  type WarState,
  type WarTarget
} from '@app/shared'
import { useMemo, useState, type FormEvent } from 'react'
import { useNow, useWar } from '../hooks'

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-GB')}`
}

const STATE_LABELS: Record<WarTarget['state'], string> = {
  okay: 'Okay',
  hospital: 'Hospital',
  traveling: 'Flying',
  abroad: 'Abroad',
  jail: 'Jail',
  federal: 'Federal jail',
  fallen: 'Fallen',
  other: 'Unknown'
}

function open(url: string, page: (url: string) => void): void {
  page(url)
}

function Score({ war, now }: { war: WarState; now: number }) {
  const info = war.war
  if (!info) return null
  const eta = warEta(info, now, war.leadPerHour)
  const total = Math.max(1, info.us.score + info.them.score)
  const ours = Math.round((info.us.score / total) * 100)
  const started = info.start <= now
  return (
    <section className="war-score">
      <div className="war-sides">
        <div>
          <span className="small faint">Us</span>
          <b>{info.us.name}</b>
          <span className="war-number">{Math.round(info.us.score).toLocaleString('en-GB')}</span>
        </div>
        <div className="right">
          <span className="small faint">Them</span>
          <b>{info.them.name}</b>
          <span className="war-number">{Math.round(info.them.score).toLocaleString('en-GB')}</span>
        </div>
      </div>
      <div className="war-tug" aria-hidden="true">
        <span style={{ width: `${ours}%` }} />
      </div>
      <div className="war-facts small">
        {!started ? (
          <span>
            Starts in <b>{clock(info.start - now)}</b>
          </span>
        ) : (
          <>
            <span>
              Lead <b>{Math.round(eta.lead).toLocaleString('en-GB')}</b> {eta.leader === 'tie' ? '' : eta.leader === 'us' ? 'to us' : 'to them'}
            </span>
            <span>
              Target now <b>{eta.currentTarget.toLocaleString('en-GB')}</b>
            </span>
            <span>
              {eta.endsAt === null ? (
                'No end in sight yet'
              ) : eta.endsAt <= now ? (
                'Target reached'
              ) : (
                <>
                  Ends in about <b>{clock(eta.endsAt - now)}</b>
                </>
              )}
            </span>
          </>
        )}
      </div>
    </section>
  )
}

function ClaimButton({ target, claim, me, busy, onClaim, onRelease }: {
  target: WarTarget
  claim: WarClaimView | undefined
  me: number | null
  busy: boolean
  onClaim: () => void
  onRelease: () => void
}) {
  const now = useNow()
  if (claim && claim.expiresAt > now) {
    const mine = claim.byId === me
    return (
      <button type="button" className={mine ? 'claim mine' : 'claim taken'} disabled={busy || !mine} onClick={onRelease} title={mine ? 'Release your claim' : `Claimed by ${claim.byName}`}>
        {mine ? 'You' : claim.byName} {clock(claim.expiresAt - now)}
      </button>
    )
  }
  return (
    <button type="button" className="claim" disabled={busy || target.state === 'fallen'} onClick={onClaim}>
      Claim
    </button>
  )
}

function Board({ war, roomOn, go }: { war: WarState; roomOn: boolean; go: (url: string) => void }) {
  const now = useNow()
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const targets = useMemo(() => sortTargets(war.targets, now), [war.targets, Math.floor(now / 5000)])
  const shown = all ? targets : targets.filter((target) => hittable(target, now) || (target.state === 'hospital' && target.until !== null && target.until - now < 10 * 60_000) || target.state === 'abroad')
  const claims = new Map(war.claims.map((claim) => [claim.targetId, claim]))

  async function act(id: number, run: () => Promise<string | null>): Promise<void> {
    setBusy(id)
    setError(await run())
    setBusy(null)
  }

  return (
    <section className="panel">
      <div className="line spread">
        <h2>Targets</h2>
        <div className="seg" role="group" aria-label="Which targets to show">
          <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>
            Hittable soon
          </button>
          <button type="button" aria-pressed={all} onClick={() => setAll(true)}>
            Everyone ({targets.length})
          </button>
        </div>
      </div>
      {error ? <p className="bad small">{error}</p> : null}
      {shown.length === 0 ? (
        <p className="faint">Nobody can be hit in the next 10 minutes. Switch to Everyone to see the whole faction.</p>
      ) : (
        <table className="war-board">
          <thead>
            <tr>
              <th>Name</th>
              <th className="num">Level</th>
              <th>Status</th>
              <th>Seen</th>
              {roomOn ? <th>Claim</th> : null}
              <th />
            </tr>
          </thead>
          <tbody>
            {shown.map((target) => {
              const ready = hittable(target, now)
              const left = target.until !== null ? target.until - now : null
              return (
                <tr key={target.id} className={ready ? 'ready' : ''}>
                  <td>
                    <button type="button" className="link" onClick={() => open(profileUrl(target.id), go)}>
                      {target.name}
                    </button>
                  </td>
                  <td className="num">{target.level}</td>
                  <td>
                    <span className={`state ${target.state}`}>{STATE_LABELS[target.state]}</span>
                    {left !== null && left > 0 && (target.state === 'hospital' || target.state === 'jail' || target.state === 'traveling') ? (
                      <span className="small"> {clock(left)}</span>
                    ) : null}
                    {target.state === 'abroad' ? <span className="tag">{ABROAD_MULTIPLIER}x</span> : null}
                    {target.state === 'abroad' || target.state === 'traveling' ? <div className="small faint">{target.description}</div> : null}
                  </td>
                  <td className={`seen ${target.lastAction}`}>{target.lastAction === 'online' ? 'Online' : target.lastAction === 'idle' ? 'Idle' : 'Offline'}</td>
                  {roomOn ? (
                    <td>
                      <ClaimButton
                        target={target}
                        claim={claims.get(target.id)}
                        me={war.room.playerId}
                        busy={busy === target.id}
                        onClaim={() => void act(target.id, () => window.desktop.claimTarget(target.id))}
                        onRelease={() => void act(target.id, () => window.desktop.releaseTarget(target.id))}
                      />
                    </td>
                  ) : null}
                  <td className="end">
                    <button type="button" className={ready ? 'primary' : ''} onClick={() => open(attackUrl(target.id), go)}>
                      Attack
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="small faint">Attack opens their attack page in the Torn tab. You still make every attack yourself.</p>
    </section>
  )
}

function Retals({ war, go }: { war: WarState; go: (url: string) => void }) {
  const now = useNow()
  const live = war.retals.filter((retal) => retal.until > now)
  if (live.length === 0) return null
  return (
    <section className="panel war-retals">
      <h2>Retaliation, 1.5x</h2>
      <ul className="list">
        {live.map((retal) => (
          <li key={retal.code}>
            <div className="grow">
              <b>{retal.attackerName}</b> hit {retal.victimId === war.room.playerId ? 'you' : retal.victimName}
              <div className="small faint">Hospitalise them in the next {clock(retal.until - now)} for 1.5x score</div>
            </div>
            <button type="button" className="primary" onClick={() => open(attackUrl(retal.attackerId), go)}>
              Attack
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Chain({ war, now }: { war: WarState; now: number }) {
  const chain = war.chain
  if (!chain) return null
  const left = hitsToBonus(chain.current)
  return (
    <div className={left === 1 ? 'war-chain hot' : 'war-chain'}>
      <span>
        Chain <b>{chain.current.toLocaleString('en-GB')}</b>
      </span>
      {chain.timeoutAt ? (
        <span>
          Drops in <b>{clock(chain.timeoutAt - now)}</b>
        </span>
      ) : null}
      {chain.nextBonus ? (
        <span>
          {left === 1 ? (
            <b>Next hit is bonus {chain.nextBonus}. Make it a war target.</b>
          ) : (
            <>
              Bonus {chain.nextBonus} in <b>{left}</b> hits
            </>
          )}
        </span>
      ) : null}
    </div>
  )
}

function JoinRoom({ war }: { war: WarState }) {
  const [busy, setBusy] = useState(false)
  if (war.room.joined) {
    return (
      <div className="war-room-line small">
        <span className={war.room.connected ? 'ok' : 'bad'}>{war.room.connected ? 'In your faction War Room' : war.room.error ?? 'Connecting to the War Room'}</span>
        <button type="button" className="icon-text" disabled={busy} onClick={() => {
          setBusy(true)
          void window.desktop.joinWar(false).finally(() => setBusy(false))
        }}>
          Leave
        </button>
      </div>
    )
  }
  return (
    <section className="panel war-join">
      <h2>Join your faction War Room</h2>
      <p className="faint">Share claims and retaliation alerts with everyone in your faction who uses TDFW. Free for every faction.</p>
      <table className="terms">
        <caption>How your API key is used for this</caption>
        <tbody>
          <tr><th>What is sent</th><td>Your key, once, to the TDFW server, which asks Torn which faction you are in</td></tr>
          <tr><th>Key storage</th><td>Not stored. It is thrown away straight after that check</td></tr>
          <tr><th>Shared with</th><td>Your faction: your name on claims, and enemy hits on you as retaliation alerts</td></tr>
          <tr><th>Kept on the server</th><td>Claims for 90 seconds and retaliations for 5 minutes, in memory only</td></tr>
        </tbody>
      </table>
      <div className="line end">
        <button type="button" className="primary" disabled={busy} onClick={() => {
          setBusy(true)
          void window.desktop.joinWar(true).finally(() => setBusy(false))
        }}>
          Join the War Room
        </button>
      </div>
    </section>
  )
}

function Terms({ war }: { war: WarState }) {
  const [hitCap, setHitCap] = useState(war.terms?.hitCap?.toString() ?? '')
  const [scoreCap, setScoreCap] = useState(war.terms?.scoreCap?.toString() ?? '')
  const [note, setNote] = useState(war.terms?.note ?? '')
  const [message, setMessage] = useState<string | null>(null)
  const level = capWarning(war.terms, war.myHits, war.myScore)

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    const parse = (value: string): number | null => (value.trim() === '' ? null : Math.max(1, Math.floor(Number(value))) || null)
    const error = await window.desktop.setWarTerms({ hitCap: parse(hitCap), scoreCap: parse(scoreCap), note })
    setMessage(error ?? 'Saved. Everyone in your faction War Room sees these now.')
  }

  return (
    <section className="panel">
      <h2>Termed war limits</h2>
      <p className="small">
        You have <b>{war.myHits}</b> war hits and <b>{war.myScore}</b> score this war.
        {war.terms?.hitCap ? <> Limit <b>{war.terms.hitCap}</b> hits.</> : null}
        {war.terms?.scoreCap ? <> Limit <b>{war.terms.scoreCap}</b> score.</> : null}
        {level === 'reached' ? <span className="tag bad-tag">Limit reached</span> : level === 'near' ? <span className="tag">Nearly there</span> : null}
      </p>
      {war.terms?.note ? <p className="war-note">{war.terms.note}</p> : null}
      {war.room.leader ? (
        <form className="war-terms" onSubmit={(event) => void save(event)}>
          <label className="field">
            <span className="label">Hits each</span>
            <input type="number" min="1" max="10000" value={hitCap} onChange={(event) => setHitCap(event.target.value)} placeholder="No limit" />
          </label>
          <label className="field">
            <span className="label">Score each</span>
            <input type="number" min="1" value={scoreCap} onChange={(event) => setScoreCap(event.target.value)} placeholder="No limit" />
          </label>
          <label className="field grow">
            <span className="label">Note to the faction</span>
            <input maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Leave offline targets, no hitting onliners" />
          </label>
          <button type="submit" className="primary">
            Save limits
          </button>
        </form>
      ) : (
        <p className="small faint">Your leader or co-leader sets these. TDFW warns you as you get close.</p>
      )}
      {message ? <p className="small">{message}</p> : null}
    </section>
  )
}

function Payout() {
  const [report, setReport] = useState<WarReport | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [pot, setPot] = useState('')
  const [cut, setCut] = useState('10')
  const [method, setMethod] = useState<PayoutMethod>('score')
  const [minimum, setMinimum] = useState('1')
  const [copied, setCopied] = useState(false)

  const rows = useMemo(
    () =>
      report
        ? payout(report.members, {
            pot: Number(pot.replace(/[^0-9]/g, '')) || 0,
            factionCutPercent: Number(cut) || 0,
            method,
            minAttacks: Number(minimum) || 0
          })
        : [],
    [report, pot, cut, method, minimum]
  )

  async function load(): Promise<void> {
    setLoading(true)
    const result = await window.desktop.warReport()
    setReport(result.report)
    setError(result.error)
    setLoading(false)
  }

  async function copy(): Promise<void> {
    if (!report) return
    await navigator.clipboard.writeText(payoutText(rows, `War payout: ${report.us.name} vs ${report.them.name}`))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="panel">
      <div className="line spread">
        <h2>Payout builder</h2>
        <button type="button" disabled={loading} onClick={() => void load()}>
          {report ? 'Reload last war' : 'Load last war'}
        </button>
      </div>
      {error ? <p className="bad small">{error}</p> : null}
      {!report ? (
        <p className="faint">Loads your faction's last finished ranked war from Torn, then splits the money however you choose.</p>
      ) : (
        <>
          <p className="small faint">
            {report.us.name} {Math.round(report.us.score)} vs {report.them.name} {Math.round(report.them.score)}
          </p>
          <div className="war-terms">
            <label className="field">
              <span className="label">Money to share</span>
              <input className="money" inputMode="numeric" value={pot} onChange={(event) => setPot(event.target.value)} placeholder="$0" />
            </label>
            <label className="field">
              <span className="label">Faction keeps, %</span>
              <input type="number" min="0" max="100" value={cut} onChange={(event) => setCut(event.target.value)} />
            </label>
            <label className="field">
              <span className="label">Split by</span>
              <select value={method} onChange={(event) => setMethod(event.target.value as PayoutMethod)}>
                <option value="score">Score</option>
                <option value="attacks">Hits</option>
                <option value="equal">Equal shares</option>
              </select>
            </label>
            <label className="field">
              <span className="label">Fewest hits to get paid</span>
              <input type="number" min="0" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
            </label>
          </div>
          <table className="war-board">
            <thead>
              <tr>
                <th>Member</th>
                <th className="num">Hits</th>
                <th className="num">Score</th>
                <th className="num">Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className={row.share > 0 ? '' : 'faint'}>
                  <td>{row.name}</td>
                  <td className="num">{row.attacks}</td>
                  <td className="num">{row.score.toFixed(2)}</td>
                  <td className="num">{money(row.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="line end">
            <button type="button" className="primary" onClick={() => void copy()}>
              {copied ? 'Copied' : 'Copy for Discord'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function Premium({ war }: { war: WarState }) {
  if (!war.room.joined) return null
  if (war.room.factionPremium) {
    return (
      <>
        {war.status === 'war' ? <Terms war={war} /> : null}
        <Payout />
        <p className="small faint">
          Faction premium until {war.room.factionPremiumUntil ? new Date(war.room.factionPremiumUntil).toLocaleDateString() : 'unknown'}.
        </p>
      </>
    )
  }
  return (
    <section className="panel war-premium">
      <h2>Faction premium</h2>
      <p className="faint">Termed war limits and the payout builder, for your whole faction at once.</p>
      <p>
        Send Xanax in Torn to {APP.xanaxTo.name} [{APP.xanaxTo.id}] with <b className="code">{FACTION_CODE_PREFIX}{war.factionId}</b> in the message. Each Xanax
        adds 3 days for everyone in your faction. Anyone in the faction can pay.
      </p>
    </section>
  )
}

export function WarView({ go }: { go: (url: string) => void }) {
  const war = useWar()
  const now = useNow()
  if (!war || war.status === 'loading') {
    return <p className="faint">Checking your faction's wars.</p>
  }
  if (war.status === 'nokey') return <p className="faint">Add your Torn API key in Account to see your faction's wars.</p>
  if (war.status === 'nofaction') return <p className="faint">You are not in a faction, so there is no war to show.</p>
  return (
    <>
      {war.message ? <p className="bad small">{war.message}</p> : null}
      {war.status === 'war' ? (
        <>
          <Score war={war} now={now} />
          <Chain war={war} now={now} />
          <JoinRoom war={war} />
          <Retals war={war} go={go} />
          <Board war={war} roomOn={war.room.joined && war.room.connected} go={go} />
        </>
      ) : (
        <>
          <section className="panel">
            <h2>No ranked war right now</h2>
            <p className="faint">TDFW checks every few minutes. When your faction is matched, the target board and score appear here.</p>
          </section>
          <JoinRoom war={war} />
        </>
      )}
      <Premium war={war} />
    </>
  )
}
