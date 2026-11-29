import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dailyFinishedHere, localDailyFinished, markDailyFinished, readDailyStart, saveDailyStart } from './dailyStorage'

describe('daily puzzle progress on a shared device', () => {
  let values: Map<string, string>
  beforeEach(() => {
    values = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('keeps start times, hints and completions separate for each person and day', () => {
    saveDailyStart('a', 'trail', '2026-11-29', { at: 123, hints: 2 })
    markDailyFinished('a', 'trail', '2026-11-29')
    saveDailyStart('b', 'trail', '2026-11-29', { at: 456, hints: 0 })
    expect(readDailyStart('a', 'trail', '2026-11-29')).toEqual({ at: 123, hints: 2 })
    expect(readDailyStart('b', 'trail', '2026-11-29')).toEqual({ at: 456, hints: 0 })
    expect(dailyFinishedHere('a', 'trail', '2026-11-29')).toBe(true)
    expect(dailyFinishedHere('b', 'trail', '2026-11-29')).toBe(false)
    expect(localDailyFinished('a', '2026-11-30')).toBe('')
  })

  it('ignores legacy unowned flags and counts only the completed Sum Up size for its player', () => {
    values.set('align-daily-start:lights-out:2026-11-29:done', '1')
    values.set('align-daily-start:trail:2026-11-29', JSON.stringify({ at: 123, hints: 2 }))
    expect(localDailyFinished('a', '2026-11-29')).toBe('')
    expect(readDailyStart('a', 'trail', '2026-11-29')).toBeNull()
    markDailyFinished('a', 'combine', '2026-11-29-4')
    expect(dailyFinishedHere('a', 'combine', '2026-11-29-3')).toBe(false)
    expect(localDailyFinished('a', '2026-11-29')).toBe('combine')
    expect(localDailyFinished('b', '2026-11-29')).toBe('')
  })
})
