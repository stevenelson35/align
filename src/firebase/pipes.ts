import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import type { TurnGame } from '../games/pipesTurns'
import { newTurnGame } from '../games/pipesTurns'
import { db } from './config'

export type PipesGame = TurnGame & { id: string; host: string; seed: number; participants: string[]; createdAt?: { toMillis: () => number } }

/** Every Pipes game you're in, newest first. */
export function usePipesGames(uid: string, enabled: boolean) {
  const [state, setState] = useState<{ uid: string; games: PipesGame[]; error: string | null } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(query(collection(db, 'pipes'), where('participants', 'array-contains', uid)),
      (snap) => setState({
        uid,
        games: snap.docs.map((d) => ({ id: d.id, ...d.data() } as PipesGame)).sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity)),
        error: null,
      }),
      (error) => setState({ uid, games: [], error: error.message }))
  }, [uid, enabled])
  return state?.uid === uid && enabled ? { ...state, loading: false } : { games: [] as PipesGame[], error: null, loading: enabled }
}

/** `players` includes the host, who goes first. */
export async function startPipes(host: string, players: string[], size: number) {
  const seed = Math.floor(Math.random() * 2 ** 31)
  const game = newTurnGame(seed, size, players)
  const ref = doc(collection(db, 'pipes'))
  await setDoc(ref, { ...game, host, seed, participants: players, createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  return ref.id
}

export function savePipesMove(id: string, g: TurnGame) {
  return updateDoc(doc(db, 'pipes', id), {
    board: g.board, hands: g.hands, bag: g.bag, turn: g.turn, status: g.status, moves: g.moves, passes: g.passes,
    updatedAt: serverTimestamp(),
  })
}

export function endPipes(id: string) {
  return updateDoc(doc(db, 'pipes', id), { status: 'done', updatedAt: serverTimestamp() })
}

export function deletePipes(id: string) {
  return deleteDoc(doc(db, 'pipes', id))
}
