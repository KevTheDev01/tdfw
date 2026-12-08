import { APP, type AccountStatus } from '@app/shared'
import { useCallback, useEffect, useState, type FormEvent } from 'react'

export function AccountPanel() {
  const [status, setStatus] = useState<AccountStatus | null>(null)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setStatus(await window.desktop.accountStatus())
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function request(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.accountRequestCode(email)
    setError(problem)
    setSent(!problem)
  }

  async function verify(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.accountVerify(email, code)
    setError(problem)
    if (!problem) {
      setCode('')
      setSent(false)
      await refresh()
    }
  }

  async function signOut(): Promise<void> {
    await window.desktop.accountSignOut()
    await refresh()
  }

  const me = status?.me

  return (
    <section className="panel">
      <h2>{APP.name} account</h2>
      {status?.signedIn ? (
        <>
          {me ? (
            <>
              <p>
                Signed in as <b>{me.email}</b>
              </p>
              <p className={me.premium ? 'ok' : 'muted'}>
                {me.premiumLifetime
                  ? 'Lifetime premium'
                  : me.premium && me.premiumUntil
                    ? `Premium until ${new Date(me.premiumUntil).toLocaleDateString()}`
                    : 'No premium yet'}
              </p>
              {me.premiumLifetime ? null : (
                <p className="muted">
                  To get premium, send Xanax in Torn to {APP.xanaxTo.name} [{APP.xanaxTo.id}] with this code in the message: <b className="code">{me.linkCode}</b>
                </p>
              )}
            </>
          ) : (
            <p className="bad">{status.error ?? 'Could not load your account'}</p>
          )}
          <div className="line">
            <button type="button" onClick={() => void refresh()}>
              Refresh
            </button>
            <button type="button" onClick={() => void signOut()}>
              Sign out
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">
            Optional, and only needed for premium. Signing up and signing in are the same: enter your email and we send
            you a code. There is no password, and you should never type your Torn password into this app.
          </p>
          <form className="line" onSubmit={(event) => void request(event)}>
            <label className="grow">
              <span className="label">Email</span>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <button type="submit" className={sent ? '' : 'primary'}>
              Email me a code
            </button>
          </form>
          {sent ? (
            <form className="line" onSubmit={(event) => void verify(event)}>
              <label className="grow">
                <span className="label">Code from the email</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  inputMode="numeric"
                  placeholder="8 digits"
                />
              </label>
              <button type="submit" className="primary">
                Sign in
              </button>
            </form>
          ) : null}
        </>
      )}
      {error ? <p className="bad">{error}</p> : null}
    </section>
  )
}
