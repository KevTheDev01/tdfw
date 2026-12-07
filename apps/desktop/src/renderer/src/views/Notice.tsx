import { APP, NOTICE_SECONDS } from '@app/shared'
import { useEffect, useRef, useState } from 'react'

export function Notice() {
  const box = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  const [left, setLeft] = useState<number>(NOTICE_SECONDS)

  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
    const timer = setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (left === 0) close.current?.focus()
  }, [left])

  return (
    <dialog
      ref={box}
      className="notice-box"
      aria-labelledby="notice-title"
      {...{ closedby: 'none' }}
      onCancel={(event) => event.preventDefault()}
      onClose={(event) => event.currentTarget.showModal()}
    >
      <h1 id="notice-title">Before you start</h1>
      <ul>
        <li>
          {APP.name} is <b>not an official Torn tool</b>. A player made it, and it is not affiliated with, endorsed by
          or sponsored by Torn.
        </li>
        <li>It is open source, so anyone can read exactly what it does.</li>
        <li>
          It is free. Premium is optional and paid in Xanax, inside the game. It is a thank-you to the developer.
        </li>
        <li>The servers are paid for out of the developer's own pocket.</li>
      </ul>
      <button
        ref={close}
        type="button"
        className="primary"
        disabled={left > 0}
        onClick={() => void window.desktop.patchSettings({ noticeSeen: true })}
      >
        {left > 0 ? `Close in ${left}` : 'Close'}
      </button>
    </dialog>
  )
}
