import { today } from '../engine/dates'
import { doc, onSnapshot } from 'firebase/firestore'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { db } from '../firebase/config'
import { usePlay } from '../firebase/play'
import type { DailyBoard } from '../games/wordle'
import { dailyGamesDone } from '../utils/play'
import { localDailyFinished, subscribeDailyFinished } from '../games/dailyStorage'
import { useApp } from './useApp'

/** Which daily games this account finished today, including local completions awaiting their saved records. */
export function useDailyDone(): Set<string> {
  const app = useApp()
  const play = usePlay(app.uid, app.canPlay)
  const day = today()
  const [board, setBoard] = useState<DailyBoard | undefined>()
  const [lightsScore, setLightsScore] = useState<{ uid: string; day: string; exists: boolean } | null>(null)
  const localDone = useSyncExternalStore(subscribeDailyFinished, () => localDailyFinished(app.uid, day), () => '')
  useEffect(() => {
    if (!app.canPlay) return
    return onSnapshot(doc(db, 'wordleDailyBoards', `${day}_${app.uid}`),
      (snapshot) => setBoard(snapshot.exists() ? snapshot.data() as DailyBoard : undefined),
      (error) => console.error('Unable to load daily Wordle completion:', error))
  }, [app.uid, app.canPlay, day])
  useEffect(() => {
    if (!app.canPlay) return
    return onSnapshot(doc(db, 'gameScores', `${app.uid}_lights-out_${day}`),
      (snapshot) => setLightsScore({ uid: app.uid, day, exists: snapshot.exists() }),
      (error) => console.error('Unable to load daily Lights Out completion:', error))
  }, [app.uid, app.canPlay, day])
  const lightsCompleted = lightsScore?.uid === app.uid && lightsScore.day === day && lightsScore.exists
  return dailyGamesDone(play?.daily, day, board, app.uid, lightsCompleted, localDone ? localDone.split(',') : [])
}
