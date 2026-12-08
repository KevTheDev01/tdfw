import {
  companyAdvice,
  companyOutlook,
  factionAdvice,
  fillTemplate,
  flightMinutes,
  hireFits,
  jobOk,
  newerVersion,
  nextRestock,
  preflight,
  priceHit,
  releaseNotes,
  scriptMatches,
  scriptMeta,
  sellOptions,
  setProgress,
  stockAt,
  tradeText,
  tradeTotal,
  travelRows,
  webAddress,
  type ItemInfo,
  type StockItem
} from '@app/shared'
import { describe, expect, it } from 'vitest'
import { installable, scriptsFor, wrapScript } from '../src/main/scripts'
import { cleanTools, visitSite } from '../src/main/tools/store'
import { parseHof, parseItems, parseJob, parseQuote, parseTravelInventory } from '../src/main/tools/torn'
import { latestRelease } from '../src/main/update'

const NOW = Date.UTC(2026, 11, 8, 12, 0, 0)
const MINUTE = 60_000

function item(patch: Partial<ItemInfo>): ItemInfo {
  return { id: 1, name: 'Xanax', type: 'Drug', description: '', effect: null, image: '', market: 800_000, circulation: 1000, tradable: true, shops: [], ...patch }
}

describe('items', () => {
  it('ranks where to sell for the most money', () => {
    const options = sellOptions(item({ shops: [{ country: 'Torn', shop: 'Pharmacy', buy: null, sell: 500_000 }] }), {
      itemId: 1,
      average: 790_000,
      listings: [{ price: 810_000, amount: 3 }],
      cachedAt: NOW
    })
    expect(options[0]).toMatchObject({ place: 'Item Market', price: 809_999 })
    expect(options[options.length - 1]).toMatchObject({ place: 'Sell to Pharmacy', price: 500_000 })
  })

  it('fires price alerts in the right direction', () => {
    expect(priceHit({ price: 800_000, direction: 'below' }, 799_000)).toBe(true)
    expect(priceHit({ price: 800_000, direction: 'below' }, 801_000)).toBe(false)
    expect(priceHit({ price: 800_000, direction: 'above' }, 801_000)).toBe(true)
    expect(priceHit({ price: 800_000, direction: 'above' }, null)).toBe(false)
  })

  it('totals a trade and writes it out', () => {
    const map = new Map([[1, item({})], [2, item({ id: 2, name: 'Feathery Hotel Coupon', market: 12_000_000 })]])
    const lines = [{ itemId: 1, quantity: 5 }, { itemId: 2, quantity: 1 }]
    expect(tradeTotal(lines, map)).toBe(16_000_000)
    expect(tradeText(lines, map, 97)).toContain('Offer at 97%: $15,520,000')
  })

  it('shows what is missing from a plushie set and where to buy it', () => {
    const items = [
      item({ id: 258, name: 'Jaguar Plushie', type: 'Plushie', market: 10_000, shops: [{ country: 'Mexico', shop: 'General Store', buy: 9_000, sell: null }] }),
      item({ id: 186, name: 'Sheep Plushie', type: 'Plushie', market: 500, shops: [{ country: 'Torn', shop: 'Toy Shop', buy: 300, sell: 150 }] })
    ]
    const set = setProgress('Plushies', ['Sheep Plushie', 'Jaguar Plushie'], items, new Map([[186, 2]]))
    expect(set.complete).toBe(0)
    expect(set.missing.map((piece) => [piece.name, piece.where])).toEqual([['Jaguar Plushie', 'Mexico']])
    expect(set.setValue).toBe(10_500)
  })
})

describe('travel', () => {
  const stock: StockItem = {
    id: 258,
    name: 'Jaguar Plushie',
    quantity: 300,
    cost: 10_000,
    updatedAt: new Date(NOW).toISOString(),
    lastRestockAt: new Date(NOW - 50 * MINUTE).toISOString(),
    restockEveryMinutes: 60,
    restockSize: 1000,
    drainPerHour: 600
  }

  it('knows flight times by ticket', () => {
    expect(flightMinutes('mex', 'standard')).toBe(26)
    expect(flightMinutes('jap', 'business')).toBe(68)
  })

  it('predicts the next restock and stock when you land', () => {
    expect(nextRestock(stock, NOW)).toBe(NOW + 10 * MINUTE)
    expect(stockAt(stock, NOW + 5 * MINUTE)).toEqual({ quantity: 250, guess: false })
    expect(stockAt(stock, NOW + 20 * MINUTE)).toEqual({ quantity: 900, guess: false })
    expect(stockAt({ ...stock, drainPerHour: null, restockEveryMinutes: null }, NOW + 20 * MINUTE)).toEqual({ quantity: 300, guess: true })
  })

  it('ranks runs by profit per hour and caps by what you can carry', () => {
    const rows = travelRows(
      { source: 'YATA', countries: [{ code: 'mex', name: 'Mexico', updatedAt: null, items: [stock] }, { code: 'jap', name: 'Japan', updatedAt: null, items: [{ ...stock, id: 2, name: 'Cherry Blossom', cost: 500 }] }] },
      new Map([[258, item({ id: 258, market: 15_000 })], [2, item({ id: 2, market: 5_000 })]]),
      29,
      'standard',
      NOW
    )
    expect(rows[0]).toMatchObject({ country: 'mex', canBuy: 29, profitEach: 5_000, profitTrip: 145_000 })
    expect(rows[0]?.profitHour).toBe(Math.round(145_000 / (52 / 60)))
  })

  it('reminds you to spend energy and take cash', () => {
    const notes = preflight(
      { bars: { energy: { current: 150, max: 150 }, nerve: { current: 10, max: 60 } }, walletCash: 100, cooldowns: { drug: null } },
      { cost: 10_000, canBuy: 29, flight: 26 },
      NOW
    )
    expect(notes.map((note) => note.tone)).toEqual(['warn', 'warn', 'good'])
  })
})

describe('mail and hiring', () => {
  it('fills the player name and ID into a template', () => {
    expect(fillTemplate('Hey, {Username}.\nAre you interested in joining my company? [{ID}] {name}', { name: 'Sharky', id: 42 })).toBe(
      'Hey, Sharky.\nAre you interested in joining my company? [42] Sharky'
    )
  })

  it('filters candidates by stats, level, activity and job', () => {
    const filter = { minStats: 1000, maxStats: 5000, activeDays: 3, maxLevel: 30, jobless: 'city' as const }
    expect(hireFits({ workstats: 3000, level: 20, lastActionAt: NOW - 86_400_000 }, filter, NOW)).toBe(true)
    expect(hireFits({ workstats: 3000, level: 20, lastActionAt: NOW - 5 * 86_400_000 }, filter, NOW)).toBe(false)
    expect(hireFits({ workstats: 9000, level: 20, lastActionAt: NOW }, filter, NOW)).toBe(false)
    expect(jobOk(null, 'none')).toBe(true)
    expect(jobOk('City job: Grocer', 'none')).toBe(false)
    expect(jobOk('City job: Grocer', 'city')).toBe(true)
    expect(jobOk('Company: Big Pharma', 'city')).toBe(false)
  })
})

describe('company and faction', () => {
  const peers = [1, 2, 3, 4, 5].map((id) => ({ id, rating: 5, weeklyIncome: id * 1_000_000, weeklyCustomers: 0 }))
  const above = [6, 7, 8, 9].map((id) => ({ id, rating: 6, weeklyIncome: id * 1_000_000, weeklyCustomers: 0 }))
  const below = [10, 11, 12].map((id) => ({ id, rating: 4, weeklyIncome: (id - 9) * 400_000, weeklyCustomers: 0 }))

  it('calls a star up, down or holding from peer income', () => {
    expect(companyOutlook({ id: 99, rating: 5, weeklyIncome: 6_500_000, weeklyCustomers: 0 }, [...peers, ...above]).trend).toBe('up')
    expect(companyOutlook({ id: 99, rating: 5, weeklyIncome: 3_200_000, weeklyCustomers: 0 }, [...peers, ...above]).trend).toBe('hold')
    expect(companyOutlook({ id: 99, rating: 5, weeklyIncome: 500_000, weeklyCustomers: 0 }, [...peers, ...below]).trend).toBe('down')
    expect(companyOutlook({ id: 99, rating: 5, weeklyIncome: 500_000, weeklyCustomers: 0 }, []).trend).toBe('unknown')
  })

  it('gives company fixes', () => {
    const advice = companyAdvice(
      {
        hired: 8,
        capacity: 10,
        employees: [{ id: 1, name: 'Ghost', position: 'Cleaner', daysInCompany: 30, lastActionAt: NOW - 8 * 86_400_000, effectiveness: 90, addiction: 0, inactivity: -10 }],
        stock: [{ name: 'Beer', inStock: 10, onOrder: 0, soldAmount: 700 }],
        detail: { popularity: 80, efficiency: 80, environment: 80, trains: 3, advertisementBudget: 0, funds: 1 },
        outlook: { trend: 'down', likelyRating: 4, peersAtRating: 5, medianAtRating: 1, medianAbove: null, rankAtRating: 5 },
        director: true
      },
      NOW
    )
    const text = advice.map((entry) => entry.text).join('\n')
    expect(advice[0]?.level).toBe('act')
    expect(text).toContain('2 jobs are empty')
    expect(text).toContain('Ghost has not been on for 8 days')
    expect(text).toContain('Beer will run out')
    expect(text).toContain('nothing on adverts')
    expect(text).toContain('3 trains')
  })

  it('tells leaders who to nudge and members what to do', () => {
    const members = [
      { id: 1, name: 'Me', position: 'Leader', level: 50, daysInFaction: 100, lastActionAt: NOW, inOc: true, state: 'Okay' },
      { id: 2, name: 'Gone', position: 'Member', level: 20, daysInFaction: 100, lastActionAt: NOW - 10 * 86_400_000, inOc: false, state: 'Okay' },
      { id: 3, name: 'Busy', position: 'Member', level: 20, daysInFaction: 3, lastActionAt: NOW, inOc: false, state: 'Okay' }
    ]
    const leader = factionAdvice({ members, capacity: 10, me: 1, leader: true, chain: 0, ocReady: null }, NOW).map((entry) => entry.text).join('\n')
    expect(leader).toContain('Gone')
    expect(leader).toContain('not in an organised crime: Busy')
    expect(leader).toContain('7 spots are free')
    const member = factionAdvice({ members, capacity: 10, me: 3, leader: false, chain: 12, ocReady: null }, NOW)
    expect(member[0]?.text).toContain('You are not in an organised crime')
  })
})

describe('reading Torn', () => {
  it('reads items with abroad shops', () => {
    const items = parseItems({
      items: [{ id: 258, name: 'Jaguar Plushie', type: 'Plushie', description: 'Soft', effect: null, image: '', is_tradable: true, circulation: 5, value: { market_price: 10_000, shops: [{ country: 'Mexico', shop: 'General Store', buy_price: 9_000, sell_price: null }] } }]
    })
    expect(items[0]).toMatchObject({ id: 258, market: 10_000, shops: [{ country: 'Mexico', buy: 9_000 }] })
  })

  it('reads market listings cheapest first', () => {
    const quote = parseQuote({ itemmarket: { item: { average_price: 900 }, listings: [{ price: 1000, amount: 1 }, { price: 950, amount: 2 }], cache_timestamp: 100 } }, 1)
    expect(quote.listings[0]?.price).toBe(950)
    expect(quote.cachedAt).toBe(100_000)
  })

  it('counts what you carry home and your capacity', () => {
    const travel = parseTravelInventory({
      travelinventory: {
        capacity: { base: 15, special: 14 },
        inventory: [
          { id: 1, item: { id: 258, name: 'Jaguar Plushie', is_permanent: false } },
          { id: 2, item: { id: 258, name: 'Jaguar Plushie', is_permanent: false } },
          { id: 3, item: { id: 9, name: 'Suitcase', is_permanent: true } },
          { id: 4, item: null }
        ]
      }
    })
    expect(travel.capacity).toBe(29)
    expect([...travel.carried]).toEqual([[258, { name: 'Jaguar Plushie', quantity: 2 }]])
  })

  it('reads the work stats leaderboard and jobs', () => {
    expect(parseHof({ hof: [{ id: 5, username: 'Worker', level: 30, value: 12345, last_action: 100, faction_id: 0 }] })[0]).toEqual({
      id: 5,
      name: 'Worker',
      level: 30,
      workstats: 12345,
      lastActionAt: 100_000,
      factionId: null
    })
    expect(parseJob({ job: null })).toBeNull()
    expect(parseJob({ job: { type: 'job', name: 'Grocer' } })).toBe('City job: Grocer')
    expect(parseJob({ job: { type: 'company', name: 'Big Pharma' } })).toBe('Company: Big Pharma')
    expect(() => parseJob({ error: { code: 6, error: 'Incorrect ID' } })).toThrow()
  })
})

describe('scripts and browser', () => {
  const code = `// ==UserScript==
// @name Chain timer
// @version 1.2
// @match https://www.torn.com/factions.php*
// @run-at document-idle
// ==/UserScript==
GM_addStyle('.x{}')`

  it('reads userscript headers and matches Torn pages only', () => {
    expect(scriptMeta(code)).toEqual({ name: 'Chain timer', version: '1.2', matches: ['https://www.torn.com/factions.php*'], runAt: 'document-idle' })
    expect(scriptMatches(['https://www.torn.com/factions.php*'], 'https://www.torn.com/factions.php?step=your')).toBe(true)
    expect(scriptMatches(['https://www.torn.com/factions.php*'], 'https://www.torn.com/gym.php')).toBe(false)
    const made = installable(code, { key: 'k', workshopId: null, fallbackName: 'x', now: NOW })
    expect(typeof made).toBe('object')
    expect(installable(code.replace('www.torn.com/factions.php*', 'evil.example/*'), { key: 'k', workshopId: null, fallbackName: 'x', now: NOW })).toContain('torn.com')
    if (typeof made === 'object') {
      expect(scriptsFor([made], 'https://www.torn.com/factions.php', 'idle')).toHaveLength(1)
      expect(scriptsFor([made], 'https://www.torn.com/factions.php', 'ready')).toHaveLength(0)
      expect(scriptsFor([{ ...made, on: false }], 'https://www.torn.com/factions.php', 'idle')).toHaveLength(0)
      expect(wrapScript(made)).toContain("GM_addStyle('.x{}')")
      expect(() => new Function(wrapScript(made))).not.toThrow()
    }
  })

  it('turns typing into an address or a Google search', () => {
    expect(webAddress('github.com/KevTheDev01')).toBe('https://github.com/KevTheDev01')
    expect(webAddress('https://yata.yt')).toBe('https://yata.yt')
    expect(webAddress('best torn gym')).toBe('https://www.google.com/search?q=best%20torn%20gym')
    expect(webAddress('   ')).toBeNull()
  })

  it('remembers sites, most recent first, without duplicates', () => {
    const once = visitSite([], 'https://a.com/', 'A', 1)
    const twice = visitSite(visitSite(once, 'https://b.com/', 'B', 2), 'https://a.com/', '', 3)
    expect(twice.map((site) => [site.url, site.visits, site.title])).toEqual([
      ['https://a.com/', 2, 'A'],
      ['https://b.com/', 1, 'B']
    ])
  })

  it('cleans saved tool settings and keeps the starter template', () => {
    const tools = cleanTools({ watches: [{ itemId: 1, name: 'Xanax', price: 5, direction: 'up' }, { itemId: -1 }], ticket: 'rocket', capacity: 9999 })
    expect(tools.watches).toEqual([{ itemId: 1, name: 'Xanax', price: 5, direction: 'below', lastPrice: null, checkedAt: null, alertedAt: null }])
    expect(tools.ticket).toBe('standard')
    expect(tools.capacity).toBeNull()
    expect(tools.templates[0]?.body).toContain('{Username}')
  })
})

describe('updates', () => {
  it('compares versions', () => {
    expect(newerVersion('v0.2.0', '0.1.1')).toBe(true)
    expect(newerVersion('0.1.1', '0.1.1')).toBe(false)
    expect(newerVersion('0.1.10', '0.1.9')).toBe(true)
    expect(newerVersion('0.1.0', '0.2.0')).toBe(false)
  })

  it('turns release notes into a clean update log', () => {
    expect(releaseNotes("## What's new\n- War Room\n- [Tools](https://x) page\n\n## Download\nSHA256: abc")).toEqual(['War Room', 'Tools page'])
    expect(releaseNotes('## Download\nSHA-256: abc')).toEqual([])
  })

  it('only offers newer, published releases', async () => {
    const reply = (body: unknown) => (async () => new Response(JSON.stringify(body))) as unknown as typeof fetch
    expect(await latestRelease('0.1.1', reply({ tag_name: 'v0.2.0', body: "## What's new\n- New", html_url: 'https://github.com/KevTheDev01/tdfw/releases/tag/v0.2.0' }))).toEqual({
      version: '0.2.0',
      notes: ['New'],
      url: 'https://github.com/KevTheDev01/tdfw/releases/tag/v0.2.0'
    })
    expect(await latestRelease('0.2.0', reply({ tag_name: 'v0.2.0', body: '' }))).toBeNull()
    expect(await latestRelease('0.1.0', reply({ tag_name: 'v0.2.0', draft: true }))).toBeNull()
    expect((await latestRelease('0.1.0', reply({ tag_name: 'v0.2.0', html_url: 'https://evil.example' })))?.url).toBe('https://github.com/KevTheDev01/tdfw/releases/latest')
  })
})

describe('in-game panels', () => {
  it('knows which Torn page wants which panel', async () => {
    const { inGamePlace, nameFromRecipient } = await import('@app/shared')
    expect(inGamePlace('https://www.torn.com/messages.php#/p=compose&XID=123')).toEqual({ kind: 'mail', itemId: null, playerId: 123 })
    expect(inGamePlace('https://www.torn.com/messages.php#/p=inbox')).toBeNull()
    expect(inGamePlace('https://www.torn.com/page.php?sid=travel')?.kind).toBe('travel')
    expect(inGamePlace('https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=206')).toEqual({ kind: 'item', itemId: 206, playerId: null })
    expect(inGamePlace('https://www.torn.com/page.php?sid=ItemMarket#/market/view=category')).toBeNull()
    expect(inGamePlace('https://www.torn.com/companies.php')?.kind).toBe('company')
    expect(inGamePlace('https://www.torn.com/factions.php?step=your#/war/rank')?.kind).toBe('faction')
    expect(inGamePlace('https://www.torn.com/loader.php?sid=attack&user2ID=42')).toEqual({ kind: 'attack', itemId: null, playerId: 42 })
    expect(inGamePlace('https://www.torn.com/gym.php')).toBeNull()
    expect(inGamePlace('https://evil.example/messages.php#/p=compose')).toBeNull()
    expect(nameFromRecipient('TigerrSharky [123] ')).toBe('TigerrSharky')
  })
})
