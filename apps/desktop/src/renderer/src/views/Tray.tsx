import { APP } from '@app/shared'
import { useNow, useSettings, useSnapshot } from '../hooks'
import { BarRow, BARS, timers } from '../parts'

const STATES = { okay: 'Okay', hospital: 'In hospital', jail: 'In jail', traveling: 'Travelling', abroad: 'Abroad' } as const

export function TrayView() {
  const snapshot = useSnapshot()
  const now = useNow()
  const chainWarnSeconds = useSettings()?.chainWarnSeconds ?? 90
  return (
    <div className="tray">
      <div className="tray-head">
        <b>{snapshot?.name ?? APP.name}</b>
        <span className="ok">{snapshot ? STATES[snapshot.status.state] : ''}</span>
      </div>
      <div className="tray-body">
        {snapshot ? (
          <>
            {BARS.map(([name, label]) => (
              <BarRow key={name} name={name} label={label} bar={snapshot.bars[name]} now={now} />
            ))}
            <div className="timers">
              {timers(snapshot, now, chainWarnSeconds).map((timer) => (
                <div className="row" key={timer.label}>
                  <span className="muted">{timer.label}</span>
                  {timer.left ? <b className={timer.urgent ? 'bad' : ''}>{timer.left}</b> : <b className="ok">Ready</b>}
                </div>
              ))}
            </div>
          </>
        ) : (
          <p className="muted">No Torn stats yet. They arrive once the live Torn connection is built.</p>
        )}
      </div>
      <div className="tray-foot">
        <button type="button" className="primary grow" onClick={() => void window.desktop.openWindow('main')}>
          Open {APP.name}
        </button>
        <button type="button" onClick={() => void window.desktop.openWindow('settings')}>
          Settings
        </button>
      </div>
    </div>
  )
}
