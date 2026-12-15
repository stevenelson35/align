import { describe, expect, it } from 'vitest'
import { dailyLeaderboard } from './dailyLeaderboard'

describe('daily games leaderboard', () => {
  it('counts completed games once, sorts by count then time, and includes a given-up Wordle', () => {
    const day = '2026-12-15'
    expect(dailyLeaderboard(day, [
      { uid: 'a', gameId: 'trail', seed: day, best: { ms: 5000 } },
      { uid: 'b', gameId: 'combine', seed: `${day}-3`, best: { ms: 8000 } },
      { uid: 'b', gameId: 'combine', seed: `${day}-4`, best: { ms: 4000 } },
      { uid: 'b', gameId: 'trail', seed: day, best: { ms: 2000 } },
      { uid: 'a', gameId: 'trail', seed: 'other', best: { ms: 1 } },
    ], [
      { uid: 'a', date: day, rows: [], complete: true, solved: false, abandoned: true, ms: 2000 },
      { uid: 'c', date: day, rows: [], complete: false, solved: false },
    ])).toEqual([{ uid: 'b', count: 2, totalMs: 6000 }, { uid: 'a', count: 2, totalMs: 7000 }])
  })

  it('places missing times after known times rather than treating them as zero', () => {
    expect(dailyLeaderboard('day', [], [
      { uid: 'a', date: 'day', rows: [], complete: true, solved: false },
      { uid: 'b', date: 'day', rows: [], complete: true, solved: true, ms: 100 },
    ]).map((row) => row.uid)).toEqual(['b', 'a'])
  })
})
