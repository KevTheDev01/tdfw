/// <reference lib="dom" />
import { inGamePlace, nameFromRecipient, type InGameCompany, type InGameFaction, type InGameItem, type InGameMail, type InGamePlace, type InGameTravel, type InGameWar } from '@app/shared'
import { ipcRenderer } from 'electron'

const CSS = `
:host { all: initial; display: block; margin: 0 0 10px; font: 12px/1.45 Arial, Helvetica, sans-serif; color: #333; }
.panel { border-radius: 5px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,.25); background: #f2f2f2; }
.head { display: flex; align-items: center; gap: 8px; padding: 0 10px; height: 30px; background: linear-gradient(180deg, #555 0%, #333 100%); color: #fff; font-weight: bold; cursor: pointer; user-select: none; }
.head .mark { display: inline-grid; place-items: center; width: 18px; height: 18px; background: #86bb3f; color: #10180a; font-size: 11px; border-radius: 3px; }
.head .title { flex: 1; }
.head .toggle { opacity: .7; font-weight: normal; }
.body { padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.body[hidden] { display: none; }
.row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.grow { flex: 1; min-width: 0; }
.muted { color: #777; }
.small { font-size: 11px; }
.good { color: #5b8c19; }
.bad { color: #c0392e; }
b { font-weight: bold; }
button, select, input { font: inherit; }
button { height: 24px; padding: 0 10px; border: 1px solid #aaa; border-radius: 3px; background: linear-gradient(180deg, #fff, #ddd); color: #333; cursor: pointer; }
button.go { background: linear-gradient(180deg, #9ccf55, #6f9f2c); border-color: #5b8424; color: #fff; font-weight: bold; }
button:disabled { opacity: .5; cursor: default; }
select, input { height: 24px; padding: 0 6px; border: 1px solid #bbb; border-radius: 3px; background: #fff; color: #333; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; font-weight: normal; color: #777; padding: 2px 6px 4px 0; }
td { padding: 5px 6px 5px 0; border-top: 1px solid #ddd; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
a { color: #3d7ec1; text-decoration: none; }
a:hover { text-decoration: underline; }
.tip { padding: 6px 8px; background: #fff; border-left: 3px solid #bbb; }
.tip.act { border-left-color: #c0392e; }
.tip.watch { border-left-color: #dab43c; }
.tip.good { border-left-color: #86bb3f; }
.score { display: flex; justify-content: space-between; font-size: 13px; }
.tug { height: 6px; background: #c0392e; border-radius: 3px; overflow: hidden; }
.tug span { display: block; height: 100%; background: #86bb3f; }
.dark .panel { background: #2e2e2e; color: #ddd; }
.dark .muted, .dark th { color: #999; }
.dark td { border-top-color: #444; }
.dark .tip { background: #383838; border-left-color: #555; }
.dark select, .dark input { background: #222; color: #ddd; border-color: #555; }
.dark button { background: linear-gradient(180deg, #555, #3c3c3c); color: #eee; border-color: #222; }
.dark button.go { background: linear-gradient(180deg, #86bb3f, #5f8e25); color: #fff; }
.dark a { color: #74a9e0; }
.dark .good { color: #a3d355; }
.dark .bad { color: #ee8076; }
`

type Child = HTMLElement | string | null | false

function h(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (key === 'class') node.className = String(value)
    else if (key === 'text') node.textContent = String(value)
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value as EventListener)
    else node.setAttribute(key, String(value))
  }
  for (const child of children) if (child) node.append(child)
  return node
}

function money(value: number): string {
  return `$${Math.round(value).toLocaleString('en-GB')}`
}

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function left(until: number | null): string {
  if (!until) return ''
  const seconds = Math.max(0, Math.round((until - Date.now()) / 1000))
  const minutes = Math.floor(seconds / 60)
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

function isDark(): boolean {
  return document.body?.classList.contains('dark-mode') === true || document.documentElement.classList.contains('dark-mode')
}

let host: HTMLElement | null = null
let root: ShadowRoot | null = null
let current = ''
let refresh: ReturnType<typeof setInterval> | null = null
let token = 0

function mount(): ShadowRoot {
  if (host && host.isConnected && root) return root
  host = h('div', { id: 'tdfw-panel' })
  root = host.attachShadow({ mode: 'closed' })
  const anchor = document.querySelector('.content-wrapper')
  const title = anchor?.querySelector(':scope > .content-title')
  if (anchor && title) title.after(host)
  else if (anchor) anchor.prepend(host)
  else {
    host.style.cssText = 'position:fixed;right:14px;bottom:14px;width:380px;max-width:calc(100vw - 28px);z-index:99999'
    document.body.append(host)
  }
  return root
}

function unmount(): void {
  host?.remove()
  host = null
  root = null
  if (refresh) clearInterval(refresh)
  refresh = null
}

function panel(title: string, ...content: Child[]): void {
  const shadow = mount()
  const key = `tdfw-collapsed:${title}`
  let collapsed = false
  try {
    collapsed = localStorage.getItem(key) === '1'
  } catch {
    collapsed = false
  }
  const body = h('div', { class: 'body' }, ...content)
  body.hidden = collapsed
  const toggle = h('span', { class: 'toggle', text: collapsed ? 'Show' : 'Hide' })
  const head = h(
    'div',
    {
      class: 'head',
      role: 'button',
      tabindex: '0',
      onclick: () => {
        body.hidden = !body.hidden
        toggle.textContent = body.hidden ? 'Show' : 'Hide'
        try {
          localStorage.setItem(key, body.hidden ? '1' : '0')
        } catch {
          return
        }
      }
    },
    h('span', { class: 'mark', text: 'T' }),
    h('span', { class: 'title', text: title }),
    toggle
  )
  shadow.replaceChildren(h('style', { text: CSS }), h('div', { class: isDark() ? 'dark' : '' }, h('div', { class: 'panel' }, head, body)))
}

function tips(advice: Array<{ level: string; text: string }>): HTMLElement {
  return h('div', { class: 'row', style: 'flex-direction:column;align-items:stretch;gap:4px' }, ...advice.map((item) => h('div', { class: `tip ${item.level}`, text: item.text })))
}

function open(page: string): void {
  void ipcRenderer.invoke('ingame:open', page)
}

function find<T extends Element>(selectors: string[]): T | null {
  for (const selector of selectors) {
    const found = document.querySelector<T>(selector)
    if (found) return found
  }
  return null
}

function setValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fillBody(text: string): boolean {
  const frame = find<HTMLIFrameElement>(['iframe[id$="_ifr"]', '.mce-edit-area iframe', 'iframe.tox-edit-area__iframe'])
  const frameBody = frame?.contentDocument?.body
  if (frameBody) {
    frameBody.innerHTML = text.split('\n').map((line) => `<p>${line ? escapeHtml(line) : '<br>'}</p>`).join('')
    frameBody.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  const area = find<HTMLTextAreaElement>(['textarea[name*="message" i]', 'textarea[id*="message" i]', 'form textarea', 'textarea'])
  if (area) {
    setValue(area, text)
    return true
  }
  const editable = find<HTMLElement>(['[contenteditable="true"]'])
  if (editable) {
    editable.innerText = text
    editable.dispatchEvent(new Event('input', { bubbles: true }))
    return true
  }
  return false
}

function recipient(): string {
  const field = find<HTMLInputElement>(['input[name*="user" i]', 'input[id*="user" i]', 'input[name="sendto" i]', 'input[placeholder*="name" i]', 'input[class*="user" i]'])
  return field ? nameFromRecipient(field.value) : ''
}

async function mailPanel(place: InGamePlace, mine: number): Promise<void> {
  const data = (await ipcRenderer.invoke('ingame:mail', place.playerId)) as InGameMail
  if (mine !== token) return
  if (data.templates.length === 0) {
    panel('TDFW mail templates', h('div', { class: 'muted', text: 'No templates yet.' }), h('button', { onclick: () => open('mail'), text: 'Make one in TDFW' }))
    return
  }
  const select = h('select', {}, ...data.templates.map((template) => h('option', { value: template.id, text: template.name }))) as HTMLSelectElement
  if (data.preset.templateId) select.value = data.preset.templateId
  const name = h('input', { placeholder: 'Their name', value: data.preset.name ?? '' }) as HTMLInputElement
  const status = h('div', { class: 'small muted', text: 'Fills the subject and message. You still press Send yourself.' })
  const fill = (): void => {
    const template = data.templates.find((item) => item.id === select.value)
    if (!template) return
    const who = name.value.trim() || recipient() || 'there'
    const id = place.playerId ?? data.preset.id ?? 0
    const body = template.body.replace(/\{(username|name)\}/gi, who).replace(/\{id\}/gi, String(id))
    const subject = find<HTMLInputElement>(['input[name*="subject" i]', 'input[id*="subject" i]', 'input[placeholder*="subject" i]', 'input.subject'])
    if (subject && template.subject) setValue(subject, template.subject.replace(/\{(username|name)\}/gi, who))
    if (fillBody(body)) {
      status.className = 'small good'
      status.textContent = `Filled in for ${who}. Check it, then press Send.`
    } else {
      void ipcRenderer.invoke('ingame:copy', body)
      status.className = 'small'
      status.textContent = 'Could not find the message box, so the message is copied. Click in the message box and press Ctrl+V.'
    }
  }
  panel('TDFW mail templates', h('div', { class: 'row' }, select, name, h('button', { class: 'go', onclick: fill, text: 'Fill in' }), h('button', { onclick: () => open('mail'), text: 'Edit templates' })), status)
}

async function travelPanel(mine: number): Promise<void> {
  const data = (await ipcRenderer.invoke('ingame:travel')) as InGameTravel
  if (mine !== token) return
  if (data.error) {
    panel('TDFW best runs', h('div', { class: 'bad', text: data.error }))
    return
  }
  const table = h(
    'table',
    {},
    h('tr', {}, h('th', { text: 'Item' }), h('th', { text: 'Where' }), h('th', { class: 'num', text: 'On landing' }), h('th', { class: 'num', text: 'Per trip' }), h('th', { class: 'num', text: 'Per hour' })),
    ...data.rows.map((row) =>
      h(
        'tr',
        {},
        h('td', { text: row.name }),
        h('td', {}, `${row.countryName} `, h('span', { class: 'muted small', text: `${row.flight}m` })),
        h('td', { class: 'num' }, row.stockOnLanding.toLocaleString('en-GB'), row.guess ? h('span', { class: 'muted small', text: ' ~' }) : null),
        h('td', { class: 'num', text: money(row.profitTrip) }),
        h('td', { class: 'num' }, h('b', { text: money(row.profitHour) }))
      )
    )
  )
  panel(
    'TDFW best runs if you leave now',
    table,
    h('div', { class: 'row small muted' }, h('span', { class: 'grow', text: `${data.capacity} items, ${data.ticket} ticket. Stock via YATA.` }), h('button', { onclick: () => open('travel'), text: 'Full planner' }))
  )
}

async function itemPanel(place: InGamePlace, mine: number): Promise<void> {
  const data = (await ipcRenderer.invoke('ingame:item', place.itemId)) as InGameItem
  if (mine !== token || !data.item) return
  const item = data.item
  const price = h('input', { value: String(data.watch?.price ?? Math.round(item.market * 0.9)), style: 'width:110px', inputmode: 'numeric' }) as HTMLInputElement
  const status = h('span', { class: 'small muted', text: data.watch ? `Watching for ${money(data.watch.price)} or less` : '' })
  const watch = async (): Promise<void> => {
    const result = (await ipcRenderer.invoke('ingame:watch', item.id, Number(price.value.replace(/[^0-9]/g, '')))) as string | null
    status.className = result ? 'small bad' : 'small good'
    status.textContent = result ?? `TDFW will tell you when it is ${money(Number(price.value.replace(/[^0-9]/g, '')))} or less`
  }
  const best = data.options[0]
  panel(
    `TDFW ${item.name}`,
    h(
      'div',
      { class: 'row' },
      h('span', {}, 'Market value ', h('b', { text: money(item.market) })),
      data.lowest !== null ? h('span', {}, 'Cheapest ', h('b', { text: money(data.lowest) })) : null,
      best ? h('span', {}, 'Best to sell: ', h('b', { text: `${best.place} ${money(best.price)}` })) : null
    ),
    data.error ? h('div', { class: 'small bad', text: data.error }) : null,
    h('div', { class: 'row' }, h('span', { text: 'Alert me at or below' }), price, h('button', { class: 'go', onclick: () => void watch(), text: data.watch ? 'Change' : 'Watch' }), status)
  )
}

async function companyPanel(mine: number): Promise<void> {
  const data = (await ipcRenderer.invoke('ingame:company')) as InGameCompany
  if (mine !== token) return
  if (data.error) {
    panel('TDFW company check', h('div', { class: 'muted', text: data.error }))
    return
  }
  const trend = data.trend === 'up' ? ['good', 'Leaning up a star'] : data.trend === 'down' ? ['bad', 'At risk of dropping a star'] : ['', 'Holding its stars']
  panel(
    'TDFW company check',
    h('div', { class: 'row' }, h('b', { class: trend[0] ?? '', text: trend[1] ?? '' }), h('span', { class: 'muted', text: `${data.name}, ${data.rating} stars` })),
    tips(data.advice),
    h('div', { class: 'row' }, h('button', { onclick: () => open('company'), text: 'Open in TDFW' }), h('button', { onclick: () => open('hire'), text: 'Find employees' }))
  )
}

function warPanel(war: InGameWar, attack: boolean): void {
  const total = war.us && war.them ? Math.max(1, war.us.score + war.them.score) : 1
  const claim = async (id: number, mine: boolean): Promise<void> => {
    await ipcRenderer.invoke(mine ? 'ingame:release' : 'ingame:claim', id)
    void show(true)
  }
  const rows = war.targets.slice(0, attack ? 5 : 8).map((target) =>
    h(
      'tr',
      {},
      h('td', {}, h('a', { href: `https://www.torn.com/loader.php?sid=attack&user2ID=${target.id}`, text: target.name }), h('span', { class: 'muted small', text: ` ${target.level}` })),
      h('td', { class: target.state === 'okay' ? 'good' : 'muted', text: target.state === 'okay' ? 'Hittable' : `${target.state} ${left(target.until)}` }),
      h(
        'td',
        { class: 'num' },
        target.claimedBy && !target.mine
          ? h('span', { class: 'small muted', text: target.claimedBy })
          : h('button', { class: target.mine ? 'go' : '', onclick: () => void claim(target.id, target.mine), text: target.mine ? 'Mine' : 'Claim' })
      )
    )
  )
  panel(
    'TDFW war room',
    war.us && war.them
      ? h('div', {}, h('div', { class: 'score' }, h('b', { text: `${war.us.name} ${Math.round(war.us.score).toLocaleString('en-GB')}` }), h('b', { text: `${Math.round(war.them.score).toLocaleString('en-GB')} ${war.them.name}` })), h('div', { class: 'tug' }, h('span', { style: `width:${Math.round((war.us.score / total) * 100)}%` })))
      : null,
    war.endsAt ? h('div', { class: 'small muted', text: `Ends around ${clock(war.endsAt)} at the current pace` }) : null,
    war.chain && war.chain.current > 0 ? h('div', { class: war.chain.timeoutAt && war.chain.timeoutAt - Date.now() < 90_000 ? 'bad' : '' }, `Chain ${war.chain.current}`, war.chain.timeoutAt ? `, ${left(war.chain.timeoutAt)} left` : '', war.chain.nextBonus ? `, bonus at ${war.chain.nextBonus}` : '') : null,
    ...war.retals.slice(0, 3).map((retal) => h('div', { class: 'tip act' }, 'Retal ', h('a', { href: `https://www.torn.com/loader.php?sid=attack&user2ID=${retal.attackerId}`, text: retal.attackerName }), ` hit ${retal.victimName}, ${left(retal.until)} left`)),
    rows.length > 0 ? h('table', {}, ...rows) : h('div', { class: 'muted', text: 'Nobody to hit right now.' }),
    h('div', { class: 'row' }, h('button', { onclick: () => open('war'), text: 'Full war board' }))
  )
}

async function factionPanel(place: InGamePlace, mine: number): Promise<void> {
  const data = (await ipcRenderer.invoke('ingame:faction', place.kind === 'attack')) as InGameFaction
  if (mine !== token) return
  if (data.war) return warPanel(data.war, place.kind === 'attack')
  if (place.kind === 'attack') return unmount()
  if (data.error) {
    panel('TDFW faction check', h('div', { class: 'muted', text: data.error }))
    return
  }
  panel('TDFW faction check', tips(data.advice), h('div', { class: 'row' }, h('button', { onclick: () => open('faction'), text: 'Open in TDFW' })))
}

async function show(force = false): Promise<void> {
  const url = location.href
  if (!force && url === current) return
  current = url
  const mine = ++token
  const place = inGamePlace(url)
  if (refresh) clearInterval(refresh)
  refresh = null
  if (!place) return unmount()
  const config = (await ipcRenderer.invoke('ingame:config')) as { on: boolean }
  if (!config.on || mine !== token) return unmount()
  try {
    if (place.kind === 'mail') await mailPanel(place, mine)
    if (place.kind === 'travel') await travelPanel(mine)
    if (place.kind === 'item') await itemPanel(place, mine)
    if (place.kind === 'company') await companyPanel(mine)
    if (place.kind === 'faction' || place.kind === 'attack') {
      await factionPanel(place, mine)
      refresh = setInterval(() => void show(true), 15_000)
    }
  } catch {
    if (mine === token) unmount()
  }
}

function start(): void {
  void show(true)
  window.addEventListener('hashchange', () => void show())
  window.addEventListener('popstate', () => void show())
  setInterval(() => {
    if (location.href !== current) void show()
    else if (host && !host.isConnected) void show(true)
  }, 1000)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
else start()
