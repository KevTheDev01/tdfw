import {
  ALERT_GROUPS,
  ALERT_HELP,
  ALERT_IDS,
  ALERT_LABELS,
  APP,
  CHAIN_POLL_SECONDS,
  CHAIN_WARN_SECONDS,
  DEFAULT_ALERT_SETTINGS,
  POLL_SECONDS_OPTIONS,
  SOUND_GROUPS,
  SOUND_LABELS,
  WALLET_WARN,
  walletLimit,
  ZOOM_LEVELS,
  type AppSettings,
  type ChainWarnSeconds,
  type PollSeconds,
  type Sound
} from '@app/shared'
import { useEffect, useState, type ReactNode } from 'react'
import { useSettings, useSnapshot } from '../hooks'

function dollars(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`
}

function seconds(value: number): string {
  if (value % 60 !== 0) return `${value} seconds`
  return value === 60 ? '1 minute' : `${value / 60} minutes`
}

function SoundPicker({ value, label, onPick }: { value: Sound | 'mixed'; label: string; onPick: (sound: Sound) => void }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => {
        const sound = event.target.value as Sound
        onPick(sound)
        void window.desktop.playSound(sound)
      }}
    >
      {value === 'mixed' ? <option value="mixed">Different for each alert</option> : null}
      <option value="none">{SOUND_LABELS.none}</option>
      {SOUND_GROUPS.map((group) => (
        <optgroup key={group.title} label={group.title}>
          {group.sounds.map((sound) => (
            <option key={sound} value={sound}>
              {SOUND_LABELS[sound]}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  )
}

export function Row({ title, help, children }: { title: string; help?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="grow">
        <div>{title}</div>
        {help ? <div className="small faint">{help}</div> : null}
      </div>
      {children}
    </div>
  )
}

export function AlertChoices({ settings }: { settings: AppSettings }) {
  return (
    <div className="choices">
      {ALERT_GROUPS.map((group) => (
        <fieldset key={group.title}>
          <legend>{group.title}</legend>
          {group.ids.map((id) => (
            <label className="choice" key={id}>
              <input
                type="checkbox"
                checked={settings.alerts[id].on}
                onChange={(event) => void window.desktop.setAlert(id, { on: event.target.checked })}
              />
              <span className="grow">
                <span className="block">{ALERT_LABELS[id]}</span>
                <span className="small faint">{ALERT_HELP[id]}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  )
}

export function Behaviour({ settings }: { settings: AppSettings }) {
  const alerts = ALERT_IDS.map((id) => settings.alerts[id])
  const allSticky = alerts.every((alert) => alert.sticky)
  const noneSticky = alerts.every((alert) => !alert.sticky)
  const sounds = new Set(alerts.map((alert) => alert.sound))
  const silent = sounds.size === 1 && sounds.has('none')
  return (
    <>
      <Row title="Keep alerts on screen until I close them" help={allSticky || noneSticky ? undefined : 'Some alerts are set differently. Changing this sets them all.'}>
        <input
          type="checkbox"
          aria-label="Keep alerts on screen until I close them"
          checked={allSticky}
          ref={(element) => {
            if (element) element.indeterminate = !allSticky && !noneSticky
          }}
          onChange={(event) => void window.desktop.setAllAlerts({ sticky: event.target.checked })}
        />
      </Row>
      <Row title="Play sounds" help={silent ? 'Alerts are silent.' : 'Each alert has its own sound. Change them under Fine-tune each alert.'}>
        <input
          type="checkbox"
          aria-label="Play sounds"
          checked={!silent}
          onChange={(event) => {
            if (!event.target.checked) return void window.desktop.setAllAlerts({ sound: 'none' })
            for (const id of ALERT_IDS) void window.desktop.setAlert(id, { sound: DEFAULT_ALERT_SETTINGS[id].sound === 'none' ? 'chime' : DEFAULT_ALERT_SETTINGS[id].sound })
            void window.desktop.playSound('chime')
          }}
        />
      </Row>
    </>
  )
}

export function QuietHours({ settings }: { settings: AppSettings }) {
  const quiet = settings.quiet
  return (
    <Row title="Quiet hours" help="No pop-ups or sounds between these times. Alerts still land on the Alerts page.">
      <input
        type="checkbox"
        aria-label="Quiet hours on"
        checked={quiet.on}
        onChange={(event) => void window.desktop.patchSettings({ quiet: { ...quiet, on: event.target.checked } })}
      />
      <input
        type="time"
        className="time"
        aria-label="Quiet hours start"
        disabled={!quiet.on}
        value={quiet.from}
        onChange={(event) => void window.desktop.patchSettings({ quiet: { ...quiet, from: event.target.value } })}
      />
      <span className="faint">to</span>
      <input
        type="time"
        className="time"
        aria-label="Quiet hours end"
        disabled={!quiet.on}
        value={quiet.to}
        onChange={(event) => void window.desktop.patchSettings({ quiet: { ...quiet, to: event.target.value } })}
      />
    </Row>
  )
}

function FineTune({ settings }: { settings: AppSettings }) {
  return (
    <details className="fine">
      <summary>Fine-tune each alert</summary>
      <table>
        <thead>
          <tr>
            <th>Alert</th>
            <th>Stays</th>
            <th>Sound</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {ALERT_IDS.map((id) => (
            <tr key={id} className={settings.alerts[id].on ? '' : 'off'}>
              <td>{ALERT_LABELS[id]}</td>
              <td>
                <input
                  type="checkbox"
                  aria-label={`${ALERT_LABELS[id]} stays on screen`}
                  checked={settings.alerts[id].sticky}
                  onChange={(event) => void window.desktop.setAlert(id, { sticky: event.target.checked })}
                />
              </td>
              <td>
                <SoundPicker value={settings.alerts[id].sound} label={`${ALERT_LABELS[id]} sound`} onPick={(sound) => void window.desktop.setAlert(id, { sound })} />
              </td>
              <td>
                <button type="button" className="chip" aria-label={`Test ${ALERT_LABELS[id]}`} onClick={() => void window.desktop.testAlert(id)}>
                  Test
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

function CashLimit({ settings, level }: { settings: AppSettings; level: number | null }) {
  const [draft, setDraft] = useState(String(settings.walletWarnAt ?? ''))

  useEffect(() => {
    setDraft(String(settings.walletWarnAt ?? ''))
  }, [settings.walletWarnAt])

  const digits = draft.replace(/[^0-9]/g, '')
  const auto = settings.walletWarnAt === null

  function save(): void {
    const value = Number(digits)
    if (value >= WALLET_WARN.min && value <= WALLET_WARN.max) void window.desktop.patchSettings({ walletWarnAt: value })
    else setDraft(String(settings.walletWarnAt ?? ''))
  }

  return (
    <Row
      title="Cash warning"
      help={`Warns you when the cash you carry passes this.${auto && level !== null ? ` Right now that is ${dollars(walletLimit(null, level))}, set for level ${level}.` : ''}`}
    >
      <select
        aria-label="Cash warning mode"
        value={auto ? 'auto' : 'own'}
        onChange={(event) => void window.desktop.patchSettings({ walletWarnAt: event.target.value === 'auto' ? null : walletLimit(null, level ?? 100) })}
      >
        <option value="auto">Set for my level</option>
        <option value="own">My own amount</option>
      </select>
      {auto ? null : (
        <input
          className="money"
          aria-label="Cash warning amount in dollars"
          inputMode="numeric"
          value={digits === '' ? '' : Number(digits).toLocaleString('en-US')}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save()
          }}
        />
      )}
    </Row>
  )
}

export function SettingsView() {
  const settings = useSettings()
  const snapshot = useSnapshot()
  if (!settings) return null
  return (
    <div className="page">
      <div className="page-inner">
        <section className="group">
          <h2>What pops up</h2>
          <AlertChoices settings={settings} />
        </section>
        <section className="group">
          <h2>How alerts behave</h2>
          <Behaviour settings={settings} />
          <QuietHours settings={settings} />
          <FineTune settings={settings} />
        </section>
        <section className="group">
          <h2>Torn window</h2>
          <Row title="Show bookmarks" help="Right-click a bookmark to move or remove it. The star adds the page you are on.">
            <input
              type="checkbox"
              aria-label="Show bookmarks"
              checked={settings.showBookmarks}
              onChange={(event) => void window.desktop.patchSettings({ showBookmarks: event.target.checked })}
            />
          </Row>
          <Row title="Zoom" help="Fit to window shrinks Torn a little in small windows so nothing is cut off.">
            <select
              aria-label="Zoom"
              value={settings.zoom ?? 'auto'}
              onChange={(event) => void window.desktop.patchSettings({ zoom: event.target.value === 'auto' ? null : Number(event.target.value) })}
            >
              <option value="auto">Fit to window</option>
              {ZOOM_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {Math.round(level * 100)}%
                </option>
              ))}
            </select>
          </Row>
        </section>
        <section className="group">
          <h2>Timing</h2>
          <Row title="Check Torn every" help="Each check is one API call. 30 seconds uses 2 of your 100 calls a minute.">
            <select value={settings.pollSeconds} onChange={(event) => void window.desktop.setPollSeconds(Number(event.target.value) as PollSeconds)}>
              {POLL_SECONDS_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {seconds(value)}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Chain warning" help={`How long before a chain drops to warn you. During a chain, ${APP.name} checks every ${CHAIN_POLL_SECONDS} seconds.`}>
            <select value={settings.chainWarnSeconds} onChange={(event) => void window.desktop.patchSettings({ chainWarnSeconds: Number(event.target.value) as ChainWarnSeconds })}>
              {CHAIN_WARN_SECONDS.map((value) => (
                <option key={value} value={value}>
                  {seconds(value)} left
                </option>
              ))}
            </select>
          </Row>
          <CashLimit settings={settings} level={snapshot?.level ?? null} />
        </section>
        <section className="group">
          <h2>{APP.name}</h2>
          <Row title="Look" help="Light, dark, or match Windows.">
            <div className="seg">
              {(['system', 'light', 'dark'] as const).map((theme) => (
                <button type="button" key={theme} aria-pressed={settings.theme === theme} onClick={() => void window.desktop.patchSettings({ theme })}>
                  {theme === 'system' ? 'Windows' : theme === 'light' ? 'Light' : 'Dark'}
                </button>
              ))}
            </div>
          </Row>
          <Row title="TDFW panels inside Torn" help="Mail templates on the compose page, best runs on the travel page, prices on the Item Market, war and faction checks on faction pages.">
            <input type="checkbox" aria-label="TDFW panels inside Torn" checked={settings.inGame} onChange={(event) => void window.desktop.patchSettings({ inGame: event.target.checked })} />
          </Row>
          <Row title={`Start ${APP.name} with Windows`} help="It opens quietly in the tray, so alerts keep working.">
            <input
              type="checkbox"
              aria-label={`Start ${APP.name} with Windows`}
              checked={settings.launchAtLogin}
              onChange={(event) => void window.desktop.patchSettings({ launchAtLogin: event.target.checked })}
            />
          </Row>
          <Row title="Run setup again" help="Walks you through the key, alerts and quiet hours again. Nothing is lost.">
            <button type="button" onClick={() => void window.desktop.patchSettings({ onboarded: false })}>
              Run setup
            </button>
          </Row>
        </section>
        <p className="small faint">{APP.disclaimer}</p>
      </div>
    </div>
  )
}
