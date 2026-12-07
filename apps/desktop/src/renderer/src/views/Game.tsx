import type { Bookmark, GameAction } from '@app/shared'
import { useLayoutEffect, useRef } from 'react'
import { useGame } from '../hooks'
import { Back, Forward, Home, Reload, Star } from '../icons'

export function GameControls() {
  const game = useGame()
  const act = (action: GameAction): void => void window.desktop.gameAction(action)
  return (
    <div className="game-controls">
      <button type="button" className="icon-button" title="Back (Alt+Left)" aria-label="Back" disabled={!game.canGoBack} onClick={() => act('back')}>
        <Back />
      </button>
      <button type="button" className="icon-button" title="Forward (Alt+Right)" aria-label="Forward" disabled={!game.canGoForward} onClick={() => act('forward')}>
        <Forward />
      </button>
      <button type="button" className={game.loading ? 'icon-button spinning' : 'icon-button'} title="Reload (F5)" aria-label="Reload" onClick={() => act('reload')}>
        <Reload />
      </button>
      <button type="button" className="icon-button" title="Torn home" aria-label="Torn home" onClick={() => act('home')}>
        <Home />
      </button>
    </div>
  )
}

export function Bookmarks({ bookmarks }: { bookmarks: Bookmark[] }) {
  const game = useGame()
  const saved = bookmarks.some((bookmark) => bookmark.url === game.url)
  return (
    <div className="bookmarks">
      <div className="bookmark-list" role="toolbar" aria-label="Bookmarks" onWheel={(event) => (event.currentTarget.scrollLeft += event.deltaY)}>
        {bookmarks.map((bookmark, index) => (
          <button
            type="button"
            key={bookmark.url}
            className={bookmark.url === game.url ? 'bookmark current' : 'bookmark'}
            title={`${bookmark.title}. Right-click to move or remove.`}
            onClick={() => void window.desktop.openLink(bookmark.url)}
            onContextMenu={(event) => {
              event.preventDefault()
              void window.desktop.bookmarkMenu(index)
            }}
          >
            {bookmark.title}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={saved ? 'icon-button saved' : 'icon-button'}
        title={saved ? 'This page is bookmarked' : 'Bookmark this page'}
        aria-label={saved ? 'This page is bookmarked' : 'Bookmark this page'}
        disabled={!game.url || saved}
        onClick={() => void window.desktop.addBookmark()}
      >
        <Star />
      </button>
    </div>
  )
}

export function GameView({ shown, covered }: { shown: boolean; covered: boolean }) {
  const slot = useRef<HTMLDivElement>(null)
  const visible = shown && !covered

  useLayoutEffect(() => {
    const element = slot.current
    if (!element || !visible) {
      void window.desktop.setGameBounds(null)
      return
    }
    const send = (): void => {
      const box = element.getBoundingClientRect()
      void window.desktop.setGameBounds({ x: box.left, y: box.top, width: box.width, height: box.height })
    }
    send()
    const observer = new ResizeObserver(send)
    observer.observe(element)
    window.addEventListener('resize', send)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', send)
      void window.desktop.setGameBounds(null)
    }
  }, [visible])

  return <div ref={slot} className="game-slot" hidden={!shown} />
}
