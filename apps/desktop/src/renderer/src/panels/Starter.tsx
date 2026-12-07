import { STARTER_STEPS, TORN_PAGES, type Snapshot, type StarterStep } from '@app/shared'
import { KEY_PAGE } from '../parts'

function isDone(step: StarterStep, snapshot: Snapshot, hasKey: boolean): boolean {
  if (step.id === 'key') return hasKey
  if (step.id === 'job') return snapshot.hasJob
  if (step.id === 'education') return snapshot.educationEndsAt !== null
  return snapshot.inFaction
}

export function StarterPanel({ snapshot, hasKey }: { snapshot: Snapshot; hasKey: boolean }) {
  const done = STARTER_STEPS.filter((step) => isDone(step, snapshot, hasKey)).length
  return (
    <section className="panel">
      <div className="line spread">
        <h2>
          Getting started <span className="faint plain">{done} of {STARTER_STEPS.length} done</span>
        </h2>
        <button type="button" className="quiet" onClick={() => void window.desktop.patchSettings({ starterDismissed: true })}>
          Hide
        </button>
      </div>
      <ul className="list">
        {STARTER_STEPS.map((step) => {
          const ticked = isDone(step, snapshot, hasKey)
          return (
            <li key={step.id}>
              <span className={ticked ? 'dot done' : 'dot'} aria-hidden="true" />
              <div className="grow">
                <div className={ticked ? 'faint' : ''}>
                  {step.title}
                  <span className="sr">{ticked ? ', done' : ', to do'}</span>
                </div>
                <div className="small faint">{step.help}</div>
              </div>
              {step.id === 'key' && !ticked ? (
                <button type="button" className="chip" onClick={() => void window.desktop.openLink(KEY_PAGE)}>
                  Create a key
                </button>
              ) : null}
              {step.target && !ticked ? (
                <button type="button" className="chip" onClick={() => void window.desktop.goTo(step.target ?? 'home')}>
                  Open {TORN_PAGES[step.target].label}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
