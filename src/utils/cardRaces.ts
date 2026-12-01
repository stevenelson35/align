import type { Timestamp } from 'firebase/firestore'
import type { List, Task } from '../types'

export interface RaceSet {
  listId: string
  cardIds: string[]
}

export interface RaceStage {
  sets: RaceSet[]
}

export interface CardRacePlayer {
  icon?: string
}

export interface CardRace {
  id: string
  title: string
  createdBy: string
  invited: string[]
  stages: RaceStage[]
  cardIds: string[]
  status: 'active' | 'ended'
  players?: Record<string, CardRacePlayer>
  createdAt: Timestamp | null
}

export interface RaceProgress {
  uid: string
  correct: Record<string, Timestamp | null>
}

export function eligibleRaceSet(list: List, cards: Task[]): boolean {
  if (list.kind !== 'cards' || list.visibility !== 'family' || !list.viewerVisible || !cards.length) return false
  const answers = cards.map((card) => (card.notes ?? '').trim().toLowerCase())
  return answers.every(Boolean) && new Set(answers).size >= 2
}

export interface RaceSetStats {
  done: number
  total: number
  complete: boolean
  finishedAt: number | null
}

export function raceSetStats(set: RaceSet, progress?: RaceProgress): RaceSetStats {
  const times = set.cardIds.map((id) => progress?.correct[id]?.toMillis() ?? null)
  const done = times.filter((time) => time !== null).length
  const complete = times.length > 0 && done === times.length
  return { done, total: times.length, complete, finishedAt: complete ? Math.max(...times.filter((time): time is number => time !== null)) : null }
}

/** The least unfinished cards across one set per stage; ties favor the set with more work done. */
export function raceStats(race: CardRace, progress?: RaceProgress) {
  const stages = race.stages.map((stage) => stage.sets.map((set) => raceSetStats(set, progress)))
  const setsDone = stages.flat().filter((set) => set.complete).length
  const cardsDone = new Set(race.cardIds.filter((id) => progress?.correct[id] != null)).size
  const best = stages.map((options) => [...options].sort((a, b) => (a.total - a.done) - (b.total - b.done) || b.done - a.done || a.total - b.total)[0])
  if (!best.length || best.some((set) => !set)) return { setsDone, cardsDone, remaining: null, percent: 0, finishedAt: null }
  const remaining = best.reduce((sum, set) => sum + set.total - set.done, 0)
  const total = best.reduce((sum, set) => sum + set.total, 0)
  const earliest = stages.map((options) => {
    const finished = options.flatMap((set) => set.finishedAt === null ? [] : [set.finishedAt])
    return finished.length ? Math.min(...finished) : null
  })
  return {
    setsDone, cardsDone, remaining,
    percent: total ? Math.round((total - remaining) / total * 100) : 0,
    finishedAt: earliest.every((time) => time !== null) ? Math.max(...earliest.filter((time): time is number => time !== null)) : null,
  }
}
