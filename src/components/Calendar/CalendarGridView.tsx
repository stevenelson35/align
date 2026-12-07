import { useMemo, useState } from 'react'
import { today } from '../../engine/dates'
import { useApp, useData } from '../../hooks/useApp'
import { bandColor, dayBands, gridDays, isOnCalendar, stepAnchor, type CalendarMode } from '../../utils/calendarGrid'
import { relativeDay } from '../../utils/day'
import { formatDay } from '../../engine/dates'
import { googleCalendarDayUrl } from '../../utils/calendar'
import { sortTasks } from '../../utils/tasks'
import { HelpTip } from '../UI/HelpTip'
import { Icon } from '../UI/Icon'

const MODE_KEY = 'align.calendarMode'
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/**
 * A month (or four weeks from this week) as small day cells: the date number, with a color band for each activity
 * placed along the cell by its time of day. All-day things are thin strips across the top. Tapping a day shows
 * its details beside (wide screens) or below the grid.
 */
export function CalendarGridView() {
  const app = useApp()
  const { tasks } = useData()
  const now = today()
  const [mode, setMode] = useState<CalendarMode>(() => (localStorage.getItem(MODE_KEY) === 'month' ? 'month' : 'weeks'))
  const [anchor, setAnchor] = useState(now)
  const [selected, setSelected] = useState(now)
  const items = useMemo(() => tasks.filter(isOnCalendar), [tasks])
  const days = gridDays(mode, anchor)
  const pick = (m: CalendarMode) => {
    localStorage.setItem(MODE_KEY, m)
    setMode(m)
  }
  const title = mode === 'month'
    ? new Date(`${anchor.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : `${formatDay(days[0])} – ${formatDay(days[days.length - 1])}`
  const chosen = sortTasks(dayBands(items, selected).untimed.concat(dayBands(items, selected).timed.map((b) => b.task)), 'date')

  return (
    <section className="calendar-grid-view">
      <header className="view-header day-header">
        <button type="button" className="link header-icon day-arrow" onClick={() => setAnchor(stepAnchor(mode, anchor, -1))} aria-label={mode === 'month' ? 'Previous month' : 'Previous week'}>
          <Icon name="chevron-left" />
        </button>
        <h2>{title}</h2>
        <HelpTip topic="calendar" label="Calendar" />
        <button type="button" className="link header-icon day-arrow" onClick={() => setAnchor(stepAnchor(mode, anchor, 1))} aria-label={mode === 'month' ? 'Next month' : 'Next week'}>
          <Icon name="chevron-right" />
        </button>
        <button type="button" className="link small" onClick={() => { setAnchor(now); setSelected(now) }}>Today</button>
        <span className="grow" />
        <span className="segmented" role="group" aria-label="How much to show">
          <button type="button" className={mode === 'weeks' ? 'on' : ''} aria-pressed={mode === 'weeks'} onClick={() => pick('weeks')}>4 weeks</button>
          <button type="button" className={mode === 'month' ? 'on' : ''} aria-pressed={mode === 'month'} onClick={() => pick('month')}>Month</button>
        </span>
      </header>
      <div className="cal-layout">
        <div className="cal-grid" role="grid" aria-label={title}>
          {WEEKDAYS.map((d, i) => <span key={i} className="cal-dow" aria-hidden="true">{d}</span>)}
          {days.map((day) => {
            const { untimed, timed } = dayBands(items, day)
            const outside = mode === 'month' && day.slice(0, 7) !== anchor.slice(0, 7)
            const count = untimed.length + timed.length
            return (
              <button
                key={day}
                type="button"
                role="gridcell"
                className={`cal-cell${day === now ? ' today' : ''}${day === selected ? ' selected' : ''}${outside ? ' outside' : ''}`}
                aria-label={`${formatDay(day)}, ${count} ${count === 1 ? 'thing' : 'things'}`}
                aria-selected={day === selected}
                onClick={() => setSelected(day)}
              >
                {untimed.length > 0 && (
                  <span className="cal-strips" aria-hidden="true">
                    {untimed.slice(0, 4).map((t) => <i key={t.id} style={{ background: bandColor(t) }} />)}
                  </span>
                )}
                {timed.map((b) => (
                  <i
                    key={b.task.id}
                    className="cal-band"
                    aria-hidden="true"
                    style={{ background: bandColor(b.task), top: `${b.top}%`, height: `${b.height}%`, left: `${(b.lane / b.lanes) * 100}%`, width: `${100 / b.lanes}%` }}
                  />
                ))}
                <span className="cal-num">{Number(day.slice(8))}</span>
              </button>
            )
          })}
        </div>
        <aside className="cal-detail card" aria-live="polite">
          <h3>{relativeDay(selected, now) || formatDay(selected)} <span className="muted small">{relativeDay(selected, now) ? formatDay(selected) : ''}</span></h3>
          {chosen.length === 0 && <p className="muted small">Nothing on this day.</p>}
          <ul className="cal-events">
            {chosen.map((t) => (
              <li key={t.id}>
                <button type="button" className="link" onClick={() => app.openEntry(t.id, 'view')}>
                  <i className="cal-swatch" style={{ background: bandColor(t) }} aria-hidden="true" />
                  <span className="cal-when">{t.calendar ? t.calendar.time ?? 'All day' : 'To do'}</span>
                  <span>{t.title}</span>
                  {t.calendar?.location && <span className="muted small"> · {t.calendar.location}</span>}
                </button>
              </li>
            ))}
          </ul>
          <a className="button-link" href={googleCalendarDayUrl(selected)} target="_blank" rel="noopener noreferrer" title="Opens this day in Google Calendar (new tab), where you can edit it">
            Open / edit this day in Google Calendar
          </a>
        </aside>
      </div>
    </section>
  )
}
