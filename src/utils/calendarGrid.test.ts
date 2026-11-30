import { describe, expect, it } from 'vitest'
import type { Task } from '../types'
import { dayBands, eventMinutes, gridDays, stepAnchor } from './calendarGrid'

const task = (over: Partial<Task>): Task => ({ id: 't', listId: 'l', title: 'x', status: 'todo', durationDays: 1, ...over }) as Task
const event = (time: string | undefined, over: Partial<Task> = {}) => task({ calendar: { eventId: 'e', time }, startDate: '2026-12-02', ...over })

describe('calendar grid', () => {
  it('shows whole Sunday-first weeks for a month, and four weeks from this week', () => {
    const month = gridDays('month', '2026-12-15')
    expect(month[0]).toBe('2026-11-29')
    expect(month).toHaveLength(35)
    expect(month.at(-1)).toBe('2027-01-02')
    const weeks = gridDays('weeks', '2026-12-02')
    expect(weeks[0]).toBe('2026-11-29')
    expect(weeks).toHaveLength(28)
  })
  it('steps by a month or a week', () => {
    expect(stepAnchor('month', '2026-12-15', 1)).toBe('2027-01-01')
    expect(stepAnchor('month', '2026-01-15', -1)).toBe('2025-12-01')
    expect(stepAnchor('weeks', '2026-12-02', -1)).toBe('2026-11-25')
  })
  it('reads event times', () => {
    expect(eventMinutes(event('4:30 PM–5:00 PM'))).toEqual({ start: 990, end: 1020 })
    expect(eventMinutes(event('12:00 AM–12:30 PM'))).toEqual({ start: 0, end: 750 })
    expect(eventMinutes(event(undefined))).toBeUndefined()
  })
  it('places timed events by time of day, side by side when they overlap, and all-day ones apart', () => {
    const a = event('6:00 AM–12:00 PM', { id: 'a' })
    const b = event('9:00 AM–10:00 AM', { id: 'b' })
    const c = event('3:00 PM–4:00 PM', { id: 'c' })
    const allDay = event(undefined, { id: 'd' })
    const r = dayBands([a, b, c, allDay, task({ id: 'far', startDate: '2026-12-09' })], '2026-12-02')
    expect(r.untimed.map((t) => t.id)).toEqual(['d'])
    expect(r.timed.map((x) => [x.task.id, x.lane, x.lanes])).toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]])
    expect(r.timed[0]).toMatchObject({ top: 25, height: 25 })
  })
  it('splits a multi-day timed event across its days, and leaves finished to-dos off', () => {
    const e = event('10:00 PM–2:00 AM', { durationDays: 2 })
    expect(dayBands([e], '2026-12-02').timed[0].top).toBeCloseTo(91.67, 1)
    expect(dayBands([e], '2026-12-03').timed[0]).toMatchObject({ top: 0, height: expect.closeTo(8.33, 1) })
    expect(dayBands([task({ startDate: '2026-12-02', status: 'done' })], '2026-12-02').untimed).toHaveLength(0)
  })
})
