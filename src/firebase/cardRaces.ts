import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import type { CardRace, RaceProgress, RaceStage } from '../utils/cardRaces'
import { db } from './config'

export function useCardRaces(uid: string, enabled: boolean) {
  const [state, setState] = useState<{ uid: string; races: CardRace[]; error: string | null; online: boolean } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(query(collection(db, 'cardRaces'), where('invited', 'array-contains', uid)), { includeMetadataChanges: true },
      (snap) => setState({ uid, races: snap.docs.map((d) => ({ id: d.id, ...d.data() } as CardRace)), error: null, online: !snap.metadata.fromCache }),
      (error) => setState({ uid, races: [], error: error.message, online: false }))
  }, [uid, enabled])
  return state?.uid === uid && enabled ? { ...state, loading: false } : { races: [], error: null, loading: enabled, online: false }
}

export function useRaceProgress(raceId: string, enabled = true) {
  const [state, setState] = useState<{ raceId: string; players: RaceProgress[]; error: string | null } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(db, 'cardRaces', raceId, 'progress'),
      (snap) => setState({ raceId, players: snap.docs.map((d) => ({ uid: d.id, ...d.data() } as RaceProgress)), error: null }),
      (error) => setState({ raceId, players: [], error: error.message }))
  }, [raceId, enabled])
  return enabled && state?.raceId === raceId ? { ...state, loading: false } : { players: [], error: null, loading: true }
}

export async function createCardRace(uid: string, title: string, invited: string[], stages: RaceStage[]) {
  const cardIds = stages.flatMap((stage) => stage.sets.flatMap((set) => set.cardIds))
  const ref = doc(collection(db, 'cardRaces'))
  await setDoc(ref, { title: title.trim(), createdBy: uid, invited: [...new Set([uid, ...invited])], stages, cardIds, status: 'active', createdAt: serverTimestamp() })
}

export function endCardRace(id: string) {
  return updateDoc(doc(db, 'cardRaces', id), { status: 'ended' })
}

/** Save the first correct answer per card in each active race, without overwriting its server time. */
export async function recordRaceAnswer(uid: string, cardId: string, races: CardRace[]) {
  for (const race of races.filter((r) => r.status === 'active' && r.cardIds.includes(cardId))) {
    const ref = doc(db, 'cardRaces', race.id, 'progress', uid)
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(ref)
      const progress = snap.data() as Omit<RaceProgress, 'uid'> | undefined
      if (progress?.correct?.[cardId]) return
      transaction.set(ref, { lastCard: cardId, correct: { [cardId]: serverTimestamp() } }, { merge: true })
    })
  }
}

export function saveCardRacePlayer(raceId: string, uid: string, icon: string) {
  return updateDoc(doc(db, 'cardRaces', raceId), { [`players.${uid}.icon`]: icon })
}
