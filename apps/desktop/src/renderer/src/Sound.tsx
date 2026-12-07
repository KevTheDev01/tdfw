import type { Sound } from '@app/shared'
import { useEffect } from 'react'

const found = import.meta.glob<string>('./assets/*.ogg', { eager: true, query: '?url', import: 'default' })

const FILES = new Map<string, string>(
  Object.entries(found).map(([path, url]) => [path.replace('./assets/', '').replace('.ogg', ''), url])
)

export function SoundView() {
  useEffect(
    () =>
      window.desktop.onSound((sound: Sound) => {
        const file = FILES.get(sound)
        if (file) void new Audio(file).play().catch(() => undefined)
      }),
    []
  )
  return null
}
