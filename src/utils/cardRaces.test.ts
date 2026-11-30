import { describe, expect, it } from 'vitest'
import { Timestamp } from 'firebase/firestore'
import { raceStats, type CardRace, type RaceProgress } from './cardRaces'

const race: CardRace = {
  id: 'r', title: 'Race', createdBy: 'a', invited: ['a', 'b'], status: 'active', createdAt: Timestamp.fromMillis(10),
  stages: [
    { sets: [{ listId: 'one', cardIds: ['a', 'b', 'c'] }, { listId: 'two', cardIds: ['d', 'e'] }] },
    { sets: [{ listId: 'three', cardIds: ['f', 'g'] }, { listId: 'four', cardIds: ['h'] }] },
  ],
  cardIds: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
}
const progress = (times: Record<string, number | null>): RaceProgress => ({
  uid: 'a', correct: Object.fromEntries(Object.entries(times).map(([id, t]) => [id, t === null ? null : Timestamp.fromMillis(t)])),
})

describe('flashcard race routes', () => {
  it('chooses the route with the fewest cards remaining, not the most completed sets', () => {
    const stats = raceStats(race, progress({ a: 12, b: 13, d: 14, e: 15, f: 16 }))
    expect(stats).toMatchObject({ setsDone: 1, cardsDone: 5, remaining: 1, percent: 75, finishedAt: null })
  })
  it('uses the earliest complete choice at each stage to preserve first finish', () => {
    const stats = raceStats(race, progress({ a: 20, b: 30, c: 40, d: 21, e: 22, f: 24, g: 25, h: 31 }))
    expect(stats).toMatchObject({ remaining: 0, percent: 100, finishedAt: 25 })
  })
  it('does not count pending or absent timestamps as completed', () => {
    expect(raceStats(race, progress({ d: 20, e: null, h: 22 }))).toMatchObject({ setsDone: 1, cardsDone: 2, remaining: 1, finishedAt: null })
  })
})
