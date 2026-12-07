import {
  APP,
  pageLabel,
  REMINDER_CONDITIONS,
  REMINDER_TARGETS,
  REMINDER_HOURS,
  REMINDER_LIMITS,
  TORN_PAGES,
  type Reminder,
  type ReminderClock,
  type ReminderCondition,
  type ReminderHours,
  type ReminderWhen
} from '@app/shared'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useReminders, useSettings } from '../hooks'

const IDEAS = ['Train at the gym', 'Put your cash somewhere safe', 'Use your refills', 'Check your stocks']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

type Kind = ReminderWhen['kind']

function whenLabel(reminder: Reminder): string {
  const when = reminder.when
  if (when.kind === 'open') return `Every time ${APP.name} opens`
  const condition = reminder.onlyIf === 'always' ? '' : `, ${REMINDER_CONDITIONS[reminder.onlyIf].toLowerCase()}`
  if (when.kind === 'every') return `Every ${when.hours === 1 ? 'hour' : `${when.hours} hours`}${condition}`
  const days = when.days.length === 7 ? 'Every day' : DAY_ORDER.filter((day) => when.days.includes(day)).map((day) => DAYS[day]).join(', ')
  return `${days} at ${when.time}, ${when.clock === 'tct' ? 'Torn time' : 'your time'}${condition}`
}

function NewReminder({ onDone }: { onDone: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const settings = useSettings()
  const [link, setLink] = useState('')
  const [current, setCurrent] = useState<{ title: string; url: string } | null>(null)
  const [text, setText] = useState('')
  const [kind, setKind] = useState<Kind>('daily')
  const [time, setTime] = useState('18:00')
  const [clock, setClock] = useState<ReminderClock>('local')
  const [days, setDays] = useState<number[]>(EVERY_DAY)
  const [hours, setHours] = useState<ReminderHours>(2)
  const [onlyIf, setOnlyIf] = useState<ReminderCondition>('always')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = box.current
    if (dialog && !dialog.open) dialog.showModal()
    void window.desktop.currentLink().then(setCurrent)
  }, [])

  function toggleDay(day: number): void {
    setDays((current) => (current.includes(day) ? current.filter((item) => item !== day) : [...current, day]))
  }

  async function add(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (kind === 'daily' && days.length === 0) {
      setError('Pick at least one day')
      return
    }
    const when: ReminderWhen = kind === 'open' ? { kind } : kind === 'every' ? { kind, hours } : { kind, time, clock, days }
    const problem = await window.desktop.addReminder({ text, when, onlyIf: kind === 'open' ? 'always' : onlyIf, link: link || null })
    setError(problem)
    if (!problem) onDone()
  }

  return (
    <dialog ref={box} className="form-box" aria-labelledby="new-reminder" onClose={onDone}>
      <form onSubmit={(event) => void add(event)}>
        <h1 id="new-reminder">New reminder</h1>
        <label className="field">
          <span className="label">Remind me to</span>
          <input
            value={text}
            maxLength={REMINDER_LIMITS.textLength}
            onChange={(event) => setText(event.target.value)}
            placeholder="Train at the gym"
            autoFocus
          />
        </label>
        <div className="ideas">
          {IDEAS.map((idea) => (
            <button type="button" className="chip" key={idea} onClick={() => setText(idea)}>
              {idea}
            </button>
          ))}
        </div>
        <label className="field">
          <span className="label">When</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as Kind)}>
            <option value="daily">On set days at a set time</option>
            <option value="every">Every few hours</option>
            <option value="open">Every time I open {APP.name}</option>
          </select>
        </label>
        {kind === 'daily' ? (
          <>
            <div className="field-row">
              <label className="field">
                <span className="label">Time</span>
                <input type="time" className="time" value={time} onChange={(event) => setTime(event.target.value)} />
              </label>
              <label className="field grow">
                <span className="label">Clock</span>
                <select value={clock} onChange={(event) => setClock(event.target.value as ReminderClock)}>
                  <option value="local">My time</option>
                  <option value="tct">Torn time (TCT)</option>
                </select>
              </label>
            </div>
            <div className="field">
              <span className="label">Days</span>
              <div className="days">
                {DAY_ORDER.map((day) => (
                  <button type="button" key={day} aria-pressed={days.includes(day)} onClick={() => toggleDay(day)}>
                    {DAYS[day]}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : null}
        {kind === 'every' ? (
          <label className="field">
            <span className="label">How often</span>
            <select value={hours} onChange={(event) => setHours(Number(event.target.value) as ReminderHours)}>
              {REMINDER_HOURS.map((value) => (
                <option key={value} value={value}>
                  {value === 1 ? 'Every hour' : `Every ${value} hours`}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {kind !== 'open' ? (
          <label className="field">
            <span className="label">Only remind me</span>
            <select value={onlyIf} onChange={(event) => setOnlyIf(event.target.value as ReminderCondition)}>
              {Object.entries(REMINDER_CONDITIONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          <span className="label">When I click it, open</span>
          <select value={link} onChange={(event) => setLink(event.target.value)}>
            <option value="">Nothing</option>
            {current && !pageLabel(current.url) ? <option value={current.url}>The page open in Torn now: {current.title}</option> : null}
            <optgroup label="Torn">
              {Object.values(TORN_PAGES).map((page) => (
                <option key={page.url} value={page.url}>
                  {page.label}
                </option>
              ))}
            </optgroup>
            {settings && settings.bookmarks.some((bookmark) => !pageLabel(bookmark.url)) ? (
              <optgroup label="Your bookmarks">
                {settings.bookmarks
                  .filter((bookmark) => !pageLabel(bookmark.url))
                  .map((bookmark) => (
                    <option key={bookmark.url} value={bookmark.url}>
                      {bookmark.title}
                    </option>
                  ))}
              </optgroup>
            ) : null}
          </select>
        </label>
        {error ? <p className="bad">{error}</p> : null}
        <div className="line end">
          <button type="button" onClick={onDone}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Add reminder
          </button>
        </div>
      </form>
    </dialog>
  )
}

function linkFor(reminder: Reminder): string | null {
  const page = REMINDER_TARGETS[reminder.onlyIf]
  return reminder.link ?? (page ? TORN_PAGES[page].url : null)
}

export function RemindersPanel({ adding, onAdding }: { adding: boolean; onAdding: (adding: boolean) => void }) {
  const reminders = useReminders()
  const setAdding = onAdding

  return (
    <section className="panel">
      <div className="line spread">
        <h2>Your reminders</h2>
        <button type="button" className="primary" onClick={() => setAdding(true)}>
          New reminder
        </button>
      </div>
      {reminders.length === 0 ? (
        <p className="faint">
          None yet. Add one for anything you keep forgetting, and link it to a Torn page so one click takes you there.
        </p>
      ) : (
        <ul className="list">
          {reminders.map((reminder) => (
            <li key={reminder.id}>
              <input
                type="checkbox"
                aria-label={`${reminder.text} on`}
                checked={reminder.on}
                onChange={(event) => void window.desktop.toggleReminder(reminder.id, event.target.checked)}
              />
              <div className="grow">
                <div className={reminder.on ? '' : 'faint'}>{reminder.text}</div>
                <div className="small faint">{whenLabel(reminder)}</div>
              </div>
              {linkFor(reminder) ? (
                <button type="button" className="chip" onClick={() => void window.desktop.openLink(linkFor(reminder) ?? '')}>
                  Open {pageLabel(linkFor(reminder) ?? '') ?? 'page'}
                </button>
              ) : null}
              <button type="button" className="icon-text" onClick={() => void window.desktop.removeReminder(reminder.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding ? <NewReminder onDone={() => setAdding(false)} /> : null}
    </section>
  )
}
