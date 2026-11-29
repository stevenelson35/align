import { DAILY_GAMES } from './catalog'

interface DailyStart {
  at: number
  hints: number
}

// Old device-wide keys have no owner, so they cannot safely be assigned to any account.
const startKey = (uid: string, id: string, seed: string) => `align-daily-start:${uid}:${id}:${seed}`
const listeners = new Set<() => void>()

export function readDailyStart(uid: string, id: string, seed: string): DailyStart | null {
  try {
    const value = JSON.parse(localStorage.getItem(startKey(uid, id, seed)) ?? 'null') as DailyStart | null
    return value && typeof value.at === 'number' && typeof value.hints === 'number' ? value : null
  } catch {
    return null
  }
}

export function saveDailyStart(uid: string, id: string, seed: string, start: DailyStart) {
  localStorage.setItem(startKey(uid, id, seed), JSON.stringify(start))
}

export function dailyFinishedHere(uid: string, id: string, seed: string): boolean {
  return localStorage.getItem(`${startKey(uid, id, seed)}:done`) === '1'
}

export function markDailyFinished(uid: string, id: string, seed: string) {
  localStorage.setItem(`${startKey(uid, id, seed)}:done`, '1')
  listeners.forEach((listener) => listener())
}

export function subscribeDailyFinished(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** A stable snapshot for React, including any completed Sum Up size. */
export function localDailyFinished(uid: string, day: string): string {
  return DAILY_GAMES.filter((id) => id !== 'wordle' && (
    id === 'combine'
      ? [3, 4, 5].some((size) => dailyFinishedHere(uid, id, `${day}-${size}`))
      : dailyFinishedHere(uid, id, day)
  )).join(',')
}
