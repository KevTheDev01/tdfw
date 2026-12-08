import { APP_PAGES, TORN_PAGES, type AppPage, type Bookmark } from '@app/shared'
import { useEffect, useMemo, useRef, useState } from 'react'

export interface PaletteItem {
  key: string
  label: string
  hint: string
  run: () => void
}

const APP_LABELS: Record<AppPage, string> = {
  torn: 'Torn',
  browser: 'Browser',
  tools: 'Tools: items, travel, hire, mail',
  war: 'War',
  faction: 'Faction',
  company: 'Company',
  community: 'Community forum',
  workshop: 'Workshop scripts',
  alerts: 'Alerts',
  reminders: 'Reminders',
  account: 'Account',
  settings: 'Settings'
}

export function paletteItems(bookmarks: Bookmark[], go: (page: AppPage) => void, extra: PaletteItem[]): PaletteItem[] {
  const open = (url: string): void => {
    go('torn')
    void window.desktop.openLink(url)
  }
  const seen = new Set<string>()
  const items: PaletteItem[] = []
  for (const bookmark of bookmarks) {
    seen.add(bookmark.url)
    items.push({ key: `b:${bookmark.url}`, label: bookmark.title, hint: 'Bookmark', run: () => open(bookmark.url) })
  }
  for (const page of Object.values(TORN_PAGES)) {
    if (!seen.has(page.url)) items.push({ key: `t:${page.url}`, label: page.label, hint: 'Torn', run: () => open(page.url) })
  }
  for (const page of APP_PAGES) {
    if (page !== 'torn') items.push({ key: `a:${page}`, label: APP_LABELS[page], hint: 'TDFW', run: () => go(page) })
  }
  return [...items, ...extra]
}

export function Palette({ items, onClose }: { items: PaletteItem[]; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)

  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return items.filter((item) => words.every((word) => `${item.label} ${item.hint}`.toLowerCase().includes(word))).slice(0, 12)
  }, [items, query])

  function choose(item: PaletteItem | undefined): void {
    if (!item) return
    onClose()
    item.run()
  }

  return (
    <dialog ref={box} className="palette" aria-label="Go to" onClose={onClose}>
      <input
        autoFocus
        value={query}
        placeholder="Go to a page, bookmark or setting"
        aria-label="Go to"
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActive((value) => Math.min(shown.length - 1, value + 1))
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActive((value) => Math.max(0, value - 1))
          }
          if (event.key === 'Enter') {
            event.preventDefault()
            choose(shown[active])
          }
        }}
      />
      <ul role="listbox" aria-label="Results">
        {shown.length === 0 ? <li className="faint none">Nothing matches.</li> : null}
        {shown.map((item, index) => (
          <li key={item.key} role="option" aria-selected={index === active}>
            <button type="button" onMouseEnter={() => setActive(index)} onClick={() => choose(item)}>
              <span>{item.label}</span>
              <span className="faint">{item.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  )
}
