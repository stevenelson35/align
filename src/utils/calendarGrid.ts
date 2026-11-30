import { addDays } from '../engine/dates'
import { finish } from '../engine/scheduling'
import type { Task } from '../types'
import { isFinished } from './tasks'

export type CalendarMode = 'month' | 'weeks'
export const WEEKS_SHOWN = 4

const dow = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
const startOfWeek = (day: string) => addDays(day, -dow(day))

/** The days a grid shows, whole weeks from Sunday: the month containing `anchor`, or four weeks from its week. */
export function gridDays(mode: CalendarMode, anchor: string): string[] {
  if (mode === 'weeks') {
    const first = startOfWeek(anchor)
    return Array.from({ length: WEEKS_SHOWN * 7 }, (_, i) => addDays(first, i))
  }
  const first = `${anchor.slice(0, 7)}-01`
  const next = new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 1)).toISOString().slice(0, 10)
  const last = addDays(next, -1)
  const start = startOfWeek(first)
  const weeks = Math.ceil((dow(first) + Number(last.slice(8))) / 7)
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i))
}

/** Where ‹ › move the anchor: a month, or a week. */
export function stepAnchor(mode: CalendarMode, anchor: string, dir: 1 | -1): string {
  if (mode === 'weeks') return addDays(anchor, 7 * dir)
  const d = new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1 + dir, 1))
  return d.toISOString().slice(0, 10)
}

const toMinutes = (h: string, m: string, ap: string) => ((Number(h) % 12) + (ap.toUpperCase() === 'P' ? 12 : 0)) * 60 + Number(m)

/** A calendar event's start and end, in minutes after midnight ("4:30 PM–5:00 PM"); undefined for all-day or not an event. */
export function eventMinutes(t: Pick<Task, 'calendar'>): { start: number; end: number } | undefined {
  const m = t.calendar?.time?.match(/^(\d{1,2}):(\d{2})\s*([AP])M\s*[–-]\s*(\d{1,2}):(\d{2})\s*([AP])M/i)
  return m ? { start: toMinutes(m[1], m[2], m[3]), end: toMinutes(m[4], m[5], m[6]) } : undefined
}

/** What goes on the calendar: events, and to-dos with a date that aren't finished. */
export function isOnCalendar(t: Task): boolean {
  if (t.calendar) return !!t.startDate
  return !isFinished(t) && !!(t.startDate || t.targetDate)
}

export interface Band {
  task: Task
  /** Percent of the day (0 = midnight, 100 = the next midnight). */
  top: number
  height: number
  lane: number
  lanes: number
}

export interface DayBands {
  /** All-day events and to-dos without a time of day. */
  untimed: Task[]
  timed: Band[]
}

/** One day's activities, the timed ones placed along the day (overlapping ones side by side). */
export function dayBands(tasks: Task[], day: string): DayBands {
  const untimed: Task[] = []
  const timed: Band[] = []
  for (const task of tasks) {
    if (!isOnCalendar(task)) continue
    const first = task.startDate ?? task.targetDate!
    const last = (task.startDate ? finish(task as Required<Pick<Task, 'startDate' | 'durationDays'>>) : undefined) ?? first
    if (day < first || day > last) continue
    const span = eventMinutes(task)
    if (!span) {
      untimed.push(task)
      continue
    }
    // A multi-day event fills the days between; it starts at its time on the first day and ends at its time on the last.
    const crossesMidnight = span.end <= span.start && first === last
    const from = day === first ? span.start : 0
    const to = day === last && !crossesMidnight ? span.end : 1440
    const height = Math.max(((to - from) / 1440) * 100, 3)
    timed.push({ task, top: (from / 1440) * 100, height: Math.min(height, 100 - (from / 1440) * 100), lane: 0, lanes: 1 })
  }
  timed.sort((a, b) => a.top - b.top)
  // Lanes: each band takes the first lane free by its start; a cluster of overlapping bands shares its widest lane count.
  let cluster: Band[] = []
  let laneEnds: number[] = []
  const close = () => {
    for (const b of cluster) b.lanes = laneEnds.length
    cluster = []
    laneEnds = []
  }
  for (const b of timed) {
    if (cluster.length && laneEnds.every((end) => end <= b.top)) close()
    let lane = laneEnds.findIndex((end) => end <= b.top)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = b.top + b.height
    b.lane = lane
    cluster.push(b)
  }
  close()
  return { untimed, timed }
}

const PALETTE = ['#1f6feb', '#d63384', '#1a7f37', '#e8590c', '#6f42c1', '#0c8599', '#c2255c', '#5c940d']

/** A steady color per title, so the same activity looks the same on every day. */
export function bandColor(t: Pick<Task, 'title' | 'listId'>): string {
  let h = 0
  for (const c of `${t.listId}${t.title}`) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
