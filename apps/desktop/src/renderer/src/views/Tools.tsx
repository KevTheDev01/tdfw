import {
  APP,
  COUNTRY_INFO,
  FLOWER_SET,
  PLUSHIE_SET,
  preflight,
  PRICE_CHECK_MINUTES,
  PRICE_WATCH_LIMIT,
  searchItems,
  sellOptions,
  setProgress,
  TICKETS,
  TRADE_RATES,
  tradeText,
  tradeTotal,
  travelRows,
  tripProfit,
  type HireFilter,
  type ItemInfo,
  type ItemQuote,
  type MailTemplate,
  type StockResponse,
  type Ticket,
  type ToolsState,
  type TradeLine,
  type WatchDirection
} from '@app/shared'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { money, timeAgo, useHire, useNow, useSnapshot, useTools } from '../hooks'

type Tab = 'items' | 'travel' | 'hire' | 'mail'

const TABS: Array<[Tab, string]> = [
  ['items', 'Items'],
  ['travel', 'Travel'],
  ['hire', 'Hire'],
  ['mail', 'Mail templates']
]

export function useItems(): { items: ItemInfo[]; map: Map<number, ItemInfo>; error: string | null; loading: boolean } {
  const [items, setItems] = useState<ItemInfo[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    void window.desktop.listItems().then((result) => {
      setItems(result.data ?? [])
      setError(result.error)
      setLoading(false)
    })
  }, [])
  const map = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  return { items, map, error, loading }
}

function clockTime(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

export function ItemPicker({ items, onPick, placeholder }: { items: ItemInfo[]; onPick: (item: ItemInfo) => void; placeholder: string }) {
  const [query, setQuery] = useState('')
  const found = useMemo(() => searchItems(items, query, 12), [items, query])
  return (
    <div className="picker">
      <input value={query} placeholder={placeholder} onChange={(event) => setQuery(event.target.value)} aria-label={placeholder} />
      {found.length > 0 ? (
        <ul className="picker-list">
          {found.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(item)
                  setQuery('')
                }}
              >
                <span className="grow">{item.name}</span>
                <span className="small faint">{item.market > 0 ? money(item.market) : item.type}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function ItemDetail({ item, tools }: { item: ItemInfo; tools: ToolsState }) {
  const [quote, setQuote] = useState<ItemQuote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [price, setPrice] = useState('')
  const [direction, setDirection] = useState<WatchDirection>('below')
  const [watchError, setWatchError] = useState<string | null>(null)
  const watched = tools.watches.find((watch) => watch.itemId === item.id)

  useEffect(() => {
    setQuote(null)
    setError(null)
    setPrice(item.market > 0 ? String(Math.round(item.market * 0.9)) : '')
    if (!item.tradable) return
    void window.desktop.quoteItem(item.id).then((result) => {
      setQuote(result.data)
      setError(result.error)
    })
  }, [item.id])

  async function watch(event: FormEvent): Promise<void> {
    event.preventDefault()
    const value = Number(price.replace(/[^0-9]/g, ''))
    setWatchError(await window.desktop.addWatch({ itemId: item.id, price: value, direction }))
  }

  const options = sellOptions(item, quote)
  const abroad = item.shops.filter((shop) => shop.buy !== null)

  return (
    <section className="tool-card">
      <div className="line spread">
        <div>
          <h2>{item.name}</h2>
          <span className="small faint">
            {item.type}, {item.circulation.toLocaleString('en-GB')} in circulation
          </span>
        </div>
        <button type="button" className="chip" onClick={() => void window.desktop.openLink(`https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${item.id}`)}>
          Open on the Item Market
        </button>
      </div>
      <p className="small muted">{item.description}</p>
      {item.effect ? <p className="small">{item.effect}</p> : null}
      <dl className="facts-grid">
        <div>
          <dt>Market value</dt>
          <dd>{item.market > 0 ? money(item.market) : 'None'}</dd>
        </div>
        <div>
          <dt>Cheapest listing</dt>
          <dd>{quote?.listings[0] ? money(quote.listings[0].price) : item.tradable ? (error ? '-' : 'Loading') : 'Not tradable'}</dd>
        </div>
        <div>
          <dt>Average sold</dt>
          <dd>{quote?.average ? money(quote.average) : '-'}</dd>
        </div>
        {abroad.map((shop) => (
          <div key={`${shop.country}-${shop.shop}`}>
            <dt>
              {shop.shop}
              {shop.country !== 'Torn' ? `, ${shop.country}` : ''}
            </dt>
            <dd>{money(shop.buy ?? 0)}</dd>
          </div>
        ))}
      </dl>
      {error ? <p className="bad small">{error}</p> : null}
      {quote && quote.listings.length > 0 ? (
        <p className="small faint">
          Torn caches market listings for up to an hour, so these can be a little behind.
          {quote.cachedAt ? ` Last updated ${timeAgo(quote.cachedAt, Date.now()).toLowerCase()}.` : ''}
        </p>
      ) : null}
      {options.length > 0 ? (
        <>
          <h3 className="sub">Best place to sell</h3>
          <ol className="rank">
            {options.map((option, index) => (
              <li key={option.place} className={index === 0 ? 'best' : ''}>
                <span className="grow">
                  <b>{option.place}</b>
                  <span className="small muted block">{option.note}</span>
                </span>
                <b>{money(option.price)}</b>
              </li>
            ))}
          </ol>
          <p className="small faint">Prices before any fees.</p>
        </>
      ) : null}
      {item.tradable ? (
        <>
          <h3 className="sub">Price alert</h3>
          {watched ? (
            <p className="small">
              Watching for {watched.direction} {money(watched.price)}.{' '}
              <button type="button" className="link" onClick={() => void window.desktop.removeWatch(item.id)}>
                Stop watching
              </button>
            </p>
          ) : null}
          <form className="line" onSubmit={(event) => void watch(event)}>
            <label>
              <span className="label">Tell me when the cheapest is</span>
              <select value={direction} onChange={(event) => setDirection(event.target.value as WatchDirection)}>
                <option value="below">At or below</option>
                <option value="above">At or above</option>
              </select>
            </label>
            <label className="grow">
              <span className="label">Price</span>
              <input inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} />
            </label>
            <button type="submit" className="primary">
              {watched ? 'Change alert' : 'Watch'}
            </button>
          </form>
          {watchError ? <p className="bad small">{watchError}</p> : null}
        </>
      ) : null}
    </section>
  )
}

function Watches({ tools }: { tools: ToolsState }) {
  const now = useNow()
  return (
    <section className="tool-card">
      <div className="line spread">
        <h2>Price alerts</h2>
        <span className="small faint">
          {tools.watches.length} of {PRICE_WATCH_LIMIT}
        </span>
      </div>
      {tools.watches.length === 0 ? (
        <p className="small faint">
          Search an item and press Watch. You can watch up to {PRICE_WATCH_LIMIT}. Each one is checked every {PRICE_CHECK_MINUTES} minutes, using
          one API call from your key.
        </p>
      ) : (
        <ul className="list">
          {tools.watches.map((watch) => (
            <li key={watch.itemId}>
              <div className="grow">
                <b>{watch.name}</b>
                <div className="small muted">
                  {watch.direction === 'below' ? 'At or below' : 'At or above'} {money(watch.price)}
                  {watch.lastPrice !== null ? `, cheapest now ${money(watch.lastPrice)}` : ''}
                  {watch.checkedAt ? `, checked ${timeAgo(watch.checkedAt, now).toLowerCase()}` : ''}
                </div>
              </div>
              {watch.alertedAt ? <span className="tag new">Hit</span> : null}
              <button type="button" className="chip" onClick={() => void window.desktop.removeWatch(watch.itemId)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function Trade({ items, map }: { items: ItemInfo[]; map: Map<number, ItemInfo> }) {
  const [lines, setLines] = useState<TradeLine[]>([])
  const [copied, setCopied] = useState<number | null>(null)
  const total = tradeTotal(lines, map)
  return (
    <section className="tool-card">
      <h2>Trade calculator</h2>
      <ItemPicker
        items={items.filter((item) => item.tradable)}
        placeholder="Add an item to the trade"
        onPick={(item) => setLines((current) => (current.some((line) => line.itemId === item.id) ? current : [...current, { itemId: item.id, quantity: 1 }]))}
      />
      {lines.length > 0 ? (
        <>
          <table className="tool-table">
            <tbody>
              {lines.map((line) => {
                const item = map.get(line.itemId)
                return (
                  <tr key={line.itemId}>
                    <td>{item?.name}</td>
                    <td className="num">
                      <input
                        className="qty"
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(event) =>
                          setLines((current) => current.map((entry) => (entry.itemId === line.itemId ? { ...entry, quantity: Math.max(1, Number(event.target.value) || 1) } : entry)))
                        }
                        aria-label={`How many ${item?.name ?? ''}`}
                      />
                    </td>
                    <td className="num">{money((item?.market ?? 0) * line.quantity)}</td>
                    <td className="end">
                      <button type="button" className="link" onClick={() => setLines((current) => current.filter((entry) => entry.itemId !== line.itemId))}>
                        Remove
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="rates">
            {TRADE_RATES.map((rate) => (
              <button
                type="button"
                key={rate}
                className="rate"
                onClick={() => {
                  void window.desktop.copyText(tradeText(lines, map, rate))
                  setCopied(rate)
                }}
              >
                <span className="small muted">{rate}%</span>
                <b>{money((total * rate) / 100)}</b>
                <span className="small faint">{copied === rate ? 'Copied' : 'Copy'}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="small faint">Add items to see their total market value and what 98%, 97% or 95% comes to. Copy it straight into a trade chat.</p>
      )}
    </section>
  )
}

function Sets({ items }: { items: ItemInfo[] }) {
  const [owned, setOwned] = useState<Map<number, number> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function load(): Promise<void> {
    setLoading(true)
    const result = await window.desktop.ownedItems()
    setLoading(false)
    setError(result.error)
    if (result.data) setOwned(new Map(result.data))
  }

  const sets = owned ? [setProgress('Plushies', PLUSHIE_SET, items, owned), setProgress('Flowers', FLOWER_SET, items, owned)] : []
  return (
    <section className="tool-card">
      <div className="line spread">
        <h2>Set finisher</h2>
        <button type="button" className="chip" disabled={loading} onClick={() => void load()}>
          {owned ? 'Check again' : loading ? 'Checking' : 'Check my inventory'}
        </button>
      </div>
      {error ? <p className="bad small">{error}</p> : null}
      {!owned && !error ? <p className="small faint">See which plushies and flowers you are missing for a full museum set, and which country sells each one.</p> : null}
      {sets.map((set) => (
        <div key={set.title} className="set">
          <div className="line spread">
            <b>{set.title}</b>
            <span className="small muted">
              {set.complete} full set{set.complete === 1 ? '' : 's'}, a set is worth {money(set.setValue)}
            </span>
          </div>
          <ul className="set-grid">
            {set.pieces.map((piece) => (
              <li key={piece.name} className={piece.owned > 0 ? 'have' : 'need'}>
                <span className="grow">{piece.name.replace(' Plushie', '')}</span>
                <span className="small">{piece.owned > 0 ? `x${piece.owned}` : piece.where}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  )
}

function Items({ tools }: { tools: ToolsState }) {
  const { items, map, error, loading } = useItems()
  const [picked, setPicked] = useState<ItemInfo | null>(null)
  return (
    <>
      <section className="tool-card">
        <h2>Look up an item</h2>
        {loading ? <p className="small faint">Loading the item list from Torn.</p> : null}
        {error ? <p className="bad small">{error}</p> : null}
        <ItemPicker items={items} onPick={setPicked} placeholder="Search any item, like Xanax or Jaguar" />
      </section>
      {picked ? <ItemDetail item={picked} tools={tools} /> : null}
      <Watches tools={tools} />
      <Trade items={items} map={map} />
      <Sets items={items} />
    </>
  )
}

function Travel({ tools }: { tools: ToolsState }) {
  const now = useNow()
  const snapshot = useSnapshot()
  const { map } = useItems()
  const [stock, setStock] = useState<StockResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [country, setCountry] = useState<string>('all')
  const [capacityError, setCapacityError] = useState<string | null>(null)
  const capacity = tools.capacity ?? 5

  async function load(force: boolean): Promise<void> {
    const result = await window.desktop.travelStocks(force)
    setStock(result.data)
    setError(result.error)
  }

  useEffect(() => {
    void load(false)
    if (tools.capacity === null) void window.desktop.travelCapacity().then((result) => setCapacityError(result.error))
    const timer = setInterval(() => void load(false), 5 * 60_000)
    return () => clearInterval(timer)
  }, [])

  const rows = useMemo(() => (stock ? travelRows(stock, map, capacity, tools.ticket, Math.floor(now / 60_000) * 60_000) : []), [stock, map, capacity, tools.ticket, Math.floor(now / 60_000)])
  const shown = rows.filter((row) => (country === 'all' ? true : row.country === country)).slice(0, country === 'all' ? 25 : 60)
  const best = rows.find((row) => row.canBuy > 0 && row.profitEach > 0) ?? null
  const notes = snapshot ? preflight(snapshot, best ? { cost: best.cost, canBuy: best.canBuy, flight: best.flight } : null, now) : []
  const watching = (row: { country: string; itemId: number }): boolean => tools.restockWatches.some((watch) => watch.country === row.country && watch.itemId === row.itemId)
  const flying = snapshot?.travel.destination && snapshot.travel.landsAt && snapshot.travel.landsAt > now

  return (
    <>
      <section className="tool-card">
        <div className="line">
          <label>
            <span className="label">Ticket</span>
            <select value={tools.ticket} onChange={(event) => void window.desktop.travelSettings({ ticket: event.target.value as Ticket })}>
              {(Object.entries(TICKETS) as Array<[Ticket, { label: string }]>).map(([key, ticket]) => (
                <option key={key} value={key}>
                  {ticket.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Items you can carry</span>
            <input className="qty" type="number" min={1} max={1000} value={capacity} onChange={(event) => void window.desktop.travelSettings({ capacity: Math.max(1, Number(event.target.value) || 1) })} />
          </label>
          <label>
            <span className="label">Country</span>
            <select value={country} onChange={(event) => setCountry(event.target.value)}>
              <option value="all">Best everywhere</option>
              {Object.entries(COUNTRY_INFO).map(([code, info]) => (
                <option key={code} value={code}>
                  {info.name}
                </option>
              ))}
            </select>
          </label>
          <span className="grow" />
          <button type="button" className="chip" onClick={() => void window.desktop.travelCapacity().then((result) => setCapacityError(result.error))}>
            Read capacity from Torn
          </button>
        </div>
        {capacityError ? <p className="small bad">{capacityError}</p> : null}
        {flying ? (
          <p className="flying">
            Flying to <b>{snapshot?.travel.destination}</b>, landing at {clockTime(snapshot?.travel.landsAt ?? now)}.
          </p>
        ) : null}
      </section>

      {notes.length > 0 && !flying ? (
        <section className="tool-card">
          <h2>Before you fly</h2>
          <ul className="notes">
            {notes.map((note) => (
              <li key={note.text} className={note.tone}>
                {note.text}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="tool-card wide-card">
        <div className="line spread">
          <h2>Best runs if you leave now</h2>
          <button type="button" className="chip" onClick={() => void load(true)}>
            Refresh
          </button>
        </div>
        {error ? <p className="bad small">{error}</p> : null}
        {!stock && !error ? <p className="small faint">Loading stock from abroad.</p> : null}
        {stock ? (
          <div className="table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Where</th>
                  <th className="num">Profit each</th>
                  <th className="num">Stock now</th>
                  <th className="num">When you land</th>
                  <th className="num">Per trip</th>
                  <th className="num">Per hour</th>
                  <th>Next restock</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={`${row.country}-${row.itemId}`} className={row.stockOnLanding === 0 ? 'faint' : ''}>
                    <td>{row.name}</td>
                    <td>
                      {row.countryName}
                      <span className="small faint block">{row.flight} min</span>
                    </td>
                    <td className="num">{money(row.profitEach)}</td>
                    <td className="num">{row.stockNow.toLocaleString('en-GB')}</td>
                    <td className="num">
                      {row.stockOnLanding.toLocaleString('en-GB')}
                      {row.guess ? <span className="small faint block">rough</span> : null}
                    </td>
                    <td className="num">{money(row.profitTrip)}</td>
                    <td className="num">
                      <b>{money(row.profitHour)}</b>
                    </td>
                    <td>
                      {row.nextRestockAt ? (
                        <>
                          {clockTime(row.nextRestockAt)}
                          {row.leaveForRestockAt && row.leaveForRestockAt > now ? <span className="small faint block">leave {clockTime(row.leaveForRestockAt)}</span> : null}
                        </>
                      ) : (
                        <span className="faint">-</span>
                      )}
                    </td>
                    <td className="end">
                      <button
                        type="button"
                        className={watching(row) ? 'chip on' : 'chip'}
                        title="Alert me when it restocks, and when to leave to land on the restock"
                        onClick={() => void window.desktop.toggleRestock({ country: row.country, itemId: row.itemId, name: row.name })}
                      >
                        {watching(row) ? 'Watching' : 'Watch'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <p className="small faint">
          Stock comes from YATA through the TDFW server, every 5 minutes. Landing stock and restock times are estimates from the last two days.
          Market value is Torn's own.
        </p>
      </section>

      <section className="tool-card">
        <div className="line spread">
          <h2>Trip log</h2>
          {tools.trips.length > 0 ? (
            <button type="button" className="quiet" onClick={() => void window.desktop.clearTrips()}>
              Clear
            </button>
          ) : null}
        </div>
        {tools.trips.length === 0 ? (
          <p className="small faint">When you fly back from abroad with {APP.name} open, it records what you brought home and what it is worth.</p>
        ) : (
          <>
            <p className="small">
              Last {tools.trips.length} trips made about <b>{money(tools.trips.reduce((sum, trip) => sum + tripProfit(trip), 0))}</b> profit at today's market value.
            </p>
            <ul className="list">
              {tools.trips.slice(0, 15).map((trip) => (
                <li key={trip.id}>
                  <div className="grow">
                    <b>{trip.country}</b>
                    <div className="small muted">{trip.items.map((item) => `${item.quantity}x ${item.name}`).join(', ')}</div>
                    <div className="small faint">{new Date(trip.returnedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>
                  </div>
                  <b>{money(tripProfit(trip))}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  )
}

function Hire({ tools, onMail }: { tools: ToolsState; onMail: (player: { id: number; name: string }) => void }) {
  const hire = useHire()
  const now = useNow()
  const [filter, setFilter] = useState<HireFilter>(tools.hireFilter)
  const set = (patch: Partial<HireFilter>): void => setFilter((current) => ({ ...current, ...patch }))
  const number = (value: string): number => Math.max(0, Number(value.replace(/[^0-9]/g, '')) || 0)
  return (
    <>
      <section className="tool-card">
        <h2>Find employees</h2>
        <p className="small muted">Active players in your work stats range who are free to hire. Runs in the background, and TDFW tells you when it is done.</p>
        <form
          className="hire-form"
          onSubmit={(event) => {
            event.preventDefault()
            void window.desktop.startHire(filter)
          }}
        >
          <label>
            <span className="label">Work stats from</span>
            <input inputMode="numeric" value={filter.minStats.toLocaleString('en-GB')} onChange={(event) => set({ minStats: number(event.target.value) })} />
          </label>
          <label>
            <span className="label">to</span>
            <input inputMode="numeric" value={filter.maxStats.toLocaleString('en-GB')} onChange={(event) => set({ maxStats: number(event.target.value) })} />
          </label>
          <label>
            <span className="label">Active in the last</span>
            <select value={filter.activeDays} onChange={(event) => set({ activeDays: Number(event.target.value) })}>
              {[1, 2, 3, 7, 14].map((days) => (
                <option key={days} value={days}>
                  {days} day{days === 1 ? '' : 's'}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Up to level</span>
            <input className="qty" type="number" min={1} max={100} value={filter.maxLevel} onChange={(event) => set({ maxLevel: Math.min(100, Math.max(1, Number(event.target.value) || 100)) })} />
          </label>
          <label>
            <span className="label">Who</span>
            <select value={filter.jobless} onChange={(event) => set({ jobless: event.target.value as HireFilter['jobless'] })}>
              <option value="none">No job at all</option>
              <option value="city">No job or a city job</option>
              <option value="any">Anyone, even in a company</option>
            </select>
          </label>
          {hire.running ? (
            <button type="button" onClick={() => void window.desktop.stopHire()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="primary">
              Search
            </button>
          )}
        </form>
        {hire.phase ? (
          <div className="progress-line">
            {hire.running ? (
              <span className="progress" role="progressbar" aria-valuenow={Math.round(hire.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${Math.round(hire.progress * 100)}%` }} />
              </span>
            ) : null}
            <span className="small muted">
              {hire.phase}
              {hire.checked > 0 ? `. ${hire.found.length} found so far.` : ''}
            </span>
          </div>
        ) : null}
        {hire.error ? <p className="bad small">{hire.error}</p> : null}
      </section>
      {hire.found.length > 0 ? (
        <section className="tool-card">
          <h2>Candidates</h2>
          <div className="table-wrap">
            <table className="tool-table">
              <thead>
                <tr>
                  <th>Player</th>
                  <th className="num">Level</th>
                  <th className="num">Work stats</th>
                  <th>Last active</th>
                  <th>Job now</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {hire.found.map((candidate) => (
                  <tr key={candidate.id}>
                    <td>
                      <button type="button" className="link" onClick={() => void window.desktop.openProfile(candidate.id)}>
                        {candidate.name}
                      </button>
                      <span className="small faint"> [{candidate.id}]</span>
                    </td>
                    <td className="num">{candidate.level}</td>
                    <td className="num">{candidate.workstats.toLocaleString('en-GB')}</td>
                    <td>{timeAgo(candidate.lastActionAt, now)}</td>
                    <td>{candidate.job ?? 'None'}</td>
                    <td className="end">
                      <button type="button" className="chip" onClick={() => onMail({ id: candidate.id, name: candidate.name })}>
                        Mail
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </>
  )
}

function newTemplate(): MailTemplate {
  return { id: `t-${Date.now().toString(36)}`, name: '', subject: '', body: 'Hey, {Username}.\n\n' }
}

function Mail({ tools, player, onPlayer }: { tools: ToolsState; player: { id: number; name: string } | null; onPlayer: (player: { id: number; name: string } | null) => void }) {
  const [editing, setEditing] = useState<MailTemplate | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string>(tools.templates[0]?.id ?? '')
  const [name, setName] = useState(player?.name ?? '')
  const [id, setId] = useState(player ? String(player.id) : '')
  const [sent, setSent] = useState<string | null>(null)

  useEffect(() => {
    if (player) {
      setName(player.name)
      setId(String(player.id))
    }
  }, [player?.id])

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing) return
    const problem = await window.desktop.saveTemplate(editing)
    setError(problem)
    if (!problem) {
      setChosen(editing.id)
      setEditing(null)
    }
  }

  async function send(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.composeMail({ templateId: chosen, playerId: Number(id), name: name.trim() })
    setSent(problem ?? `Torn's mail page is open for ${name.trim()}. Press Fill in on the TDFW bar.`)
    if (!problem) onPlayer(null)
  }

  const template = tools.templates.find((item) => item.id === chosen) ?? null

  return (
    <>
      <section className="tool-card">
        <h2>Send a mail</h2>
        <p className="small muted">Opens Torn's mail page for that player with a TDFW bar on it. Press Fill in, check it, then Send.</p>
        <form className="line" onSubmit={(event) => void send(event)}>
          <label className="grow">
            <span className="label">Template</span>
            <select value={chosen} onChange={(event) => setChosen(event.target.value)}>
              {tools.templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grow">
            <span className="label">Player name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label>
            <span className="label">Player ID</span>
            <input className="qty" inputMode="numeric" value={id} onChange={(event) => setId(event.target.value.replace(/[^0-9]/g, ''))} />
          </label>
          <button type="submit" className="primary" disabled={!template || !name.trim() || !id}>
            Open in Torn
          </button>
        </form>
        {template ? (
          <div className="mail-preview">
            {template.subject ? (
              <p className="small">
                <b>Subject:</b> {template.subject}{' '}
                <button type="button" className="link" onClick={() => void window.desktop.copyText(template.subject)}>
                  Copy subject
                </button>
              </p>
            ) : null}
            <p className="pre">{template.body.replace(/\{(username|name)\}/gi, name.trim() || '{Username}').replace(/\{id\}/gi, id || '{ID}')}</p>
          </div>
        ) : null}
        {sent ? <p className="small">{sent}</p> : null}
      </section>
      <section className="tool-card">
        <div className="line spread">
          <h2>Your templates</h2>
          <button type="button" className="chip" onClick={() => setEditing(newTemplate())}>
            New template
          </button>
        </div>
        {editing ? (
          <form className="template-form" onSubmit={(event) => void save(event)}>
            <label>
              <span className="label">Name</span>
              <input value={editing.name} maxLength={60} onChange={(event) => setEditing({ ...editing, name: event.target.value })} placeholder="Job offer" />
            </label>
            <label>
              <span className="label">Subject</span>
              <input value={editing.subject} maxLength={100} onChange={(event) => setEditing({ ...editing, subject: event.target.value })} />
            </label>
            <label>
              <span className="label">Message</span>
              <textarea rows={7} maxLength={5000} value={editing.body} onChange={(event) => setEditing({ ...editing, body: event.target.value })} />
            </label>
            <div className="line end">
              <button type="button" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="primary">
                Save
              </button>
            </div>
            {error ? <p className="bad small">{error}</p> : null}
          </form>
        ) : null}
        <ul className="list">
          {tools.templates.map((item) => (
            <li key={item.id}>
              <div className="grow">
                <b>{item.name}</b>
                <div className="small muted clip">{item.body.split('\n').find((line) => line.trim()) ?? ''}</div>
              </div>
              <button type="button" className="chip" onClick={() => setEditing(item)}>
                Edit
              </button>
              <button type="button" className="chip" onClick={() => void window.desktop.removeTemplate(item.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export function ToolsView({ start }: { start?: Tab }) {
  const tools = useTools()
  const [tab, setTab] = useState<Tab>(start ?? 'items')
  const [player, setPlayer] = useState<{ id: number; name: string } | null>(null)
  if (!tools) return null
  return (
    <div className="tools">
      <nav className="tabs" aria-label="Tools">
        {TABS.map(([key, label]) => (
          <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </nav>
      {tab === 'items' ? <Items tools={tools} /> : null}
      {tab === 'travel' ? <Travel tools={tools} /> : null}
      {tab === 'hire' ? (
        <Hire
          tools={tools}
          onMail={(next) => {
            setPlayer(next)
            setTab('mail')
          }}
        />
      ) : null}
      {tab === 'mail' ? <Mail tools={tools} player={player} onPlayer={setPlayer} /> : null}
    </div>
  )
}
