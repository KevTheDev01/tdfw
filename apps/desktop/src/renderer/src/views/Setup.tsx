import { APP, type AppSettings } from '@app/shared'
import { useState, type FormEvent } from 'react'
import { useHasKey, useTornStatus } from '../hooks'
import { TornStatusLine } from '../panels/ApiKey'
import { KEY_PAGE, KEY_READS, KeyTerms, Mark } from '../parts'
import { AlertChoices, Behaviour, QuietHours, Row } from './Settings'

const STEPS = ['Welcome', 'Connect', 'Alerts', 'Behaviour', 'Done'] as const

function Connect({ onNext }: { onNext: () => void }) {
  const [key, setKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [hasKey, refresh] = useHasKey()
  const status = useTornStatus()

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault()
    const problem = await window.desktop.setApiKey(key)
    setError(problem)
    if (!problem) {
      setKey('')
      refresh()
    }
  }

  return (
    <>
      <h1>Connect your Torn account</h1>
      <p className="muted">
        {APP.name} uses an API key, a 16 character code Torn gives you for tools like this. It is not your password, and
        you can delete it on Torn whenever you like. {KEY_READS}
      </p>
      <ol className="how">
        <li>
          <a href={KEY_PAGE} target="_blank" rel="noreferrer">
            Open Torn's key page
          </a>{' '}
          in your browser. It fills in a Limited Access key named {APP.name}.
        </li>
        <li>Press Create, copy the key, and paste it below.</li>
      </ol>
      <p className="small faint">
        Not logged in to Torn in your browser? Skip this step. Once you are in, log in on the Torn tab and add the key
        from Account, where the button opens Torn's key page right inside {APP.name}.
      </p>
      <KeyTerms />
      {hasKey ? null : (
        <form className="line" onSubmit={(event) => void save(event)}>
          <label className="grow">
            <span className="label">API key</span>
            <input value={key} autoFocus onChange={(event) => setKey(event.target.value)} placeholder="16 characters" />
          </label>
          <button type="submit" className="primary">
            Connect
          </button>
        </form>
      )}
      {error ? <p className="bad">{error}</p> : null}
      <TornStatusLine />
      <div className="setup-actions">
        <button type="button" className={status.state === 'ok' ? 'primary' : ''} onClick={onNext}>
          {status.state === 'ok' ? 'Next' : 'Skip for now'}
        </button>
      </div>
    </>
  )
}

export function Setup({ settings }: { settings: AppSettings }) {
  const [step, setStep] = useState(0)
  const [launch, setLaunch] = useState(true)
  const next = (): void => setStep((value) => Math.min(STEPS.length - 1, value + 1))
  const back = (): void => setStep((value) => Math.max(0, value - 1))

  return (
    <div className="setup">
      <div className="setup-card">
        <div className="setup-progress" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEPS.map((name, index) => (
            <span key={name} className={index === step ? 'current' : index < step ? 'done' : ''}>
              {name}
            </span>
          ))}
        </div>
        {step === 0 ? (
          <>
            <h1 className="setup-title">
              <Mark size={30} />
              {APP.fullName}
            </h1>
            <p>Torn in its own window, with alerts that reach you when the game is closed.</p>
            <ul className="plain-list">
              <li>Energy full, flight landed, chain about to drop: a Windows notification, every time.</li>
              <li>Your own reminders, linked to the Torn page you need.</li>
              <li>Bookmarks, notes and a daily checklist next to the game.</li>
            </ul>
            <p className="muted small">Setup takes about a minute. You log in to Torn on Torn's own page, and {APP.name} never asks for your password.</p>
            <div className="setup-actions">
              <button type="button" className="primary" onClick={next}>
                Set up {APP.name}
              </button>
            </div>
          </>
        ) : null}
        {step === 1 ? <Connect onNext={next} /> : null}
        {step === 2 ? (
          <>
            <h1>What should {APP.name} tell you about?</h1>
            <p className="muted">Tick what you care about. You can change this any time in Settings.</p>
            <AlertChoices settings={settings} />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <h1>How should alerts behave?</h1>
            <Behaviour settings={settings} />
            <QuietHours settings={settings} />
            <Row title={`Start ${APP.name} with Windows`} help="It opens quietly in the tray, so alerts keep working.">
              <input type="checkbox" aria-label={`Start ${APP.name} with Windows`} checked={launch} onChange={(event) => setLaunch(event.target.checked)} />
            </Row>
            <div className="line">
              <button type="button" className="chip" onClick={() => void window.desktop.testAlert('energy_full')}>
                Send a test alert
              </button>
            </div>
          </>
        ) : null}
        {step === 4 ? (
          <>
            <h1>You are set</h1>
            <ul className="plain-list">
              <li>
                <b>Torn</b> opens on the left. Log in on Torn's own page the first time.
              </li>
              <li>
                Press <kbd>Ctrl K</kbd> to jump to any page, bookmark or setting.
              </li>
              <li>
                The star next to your bookmarks saves the page you are on. Right-click one to move or remove it.
              </li>
              <li>
                <kbd>Ctrl Shift N</kbd> opens your notes and daily checklist beside the game.
              </li>
            </ul>
            <div className="setup-actions">
              <button
                type="button"
                className="primary"
                onClick={() => void window.desktop.patchSettings({ onboarded: true, launchAtLogin: launch })}
              >
                Open Torn
              </button>
            </div>
          </>
        ) : null}
        {step > 0 && step < 4 ? (
          <div className="setup-nav">
            <button type="button" className="icon-text" onClick={back}>
              Back
            </button>
            {step > 1 ? (
              <button type="button" className="primary" onClick={next}>
                Next
              </button>
            ) : null}
          </div>
        ) : null}
        <p className="small faint">{APP.disclaimer}</p>
      </div>
    </div>
  )
}
