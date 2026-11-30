import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, deleteDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { encodeWord, type HangmanState, type HangmanStatus } from '../games/hangman'
import { db } from './config'

export interface HangmanGame {
  id: string
  host: string
  players: string[]
  participants: string[]
  secret: string
  guesses: string[]
  turn: string
  status: HangmanStatus
  winner: string | null
  createdAt?: { toMillis: () => number }
}

/** Every Hangman game you host or play in, newest first. */
export function useHangmanGames(uid: string, enabled: boolean) {
  const [state, setState] = useState<{ uid: string; games: HangmanGame[]; error: string | null } | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(query(collection(db, 'hangman'), where('participants', 'array-contains', uid)),
      (snap) => setState({
        uid,
        games: snap.docs.map((d) => ({ id: d.id, ...d.data() } as HangmanGame)).sort((a, b) => (b.createdAt?.toMillis() ?? Infinity) - (a.createdAt?.toMillis() ?? Infinity)),
        error: null,
      }),
      (error) => setState({ uid, games: [], error: error.message }))
  }, [uid, enabled])
  return state?.uid === uid && enabled ? { ...state, loading: false } : { games: [] as HangmanGame[], error: null, loading: enabled }
}

export async function startHangman(host: string, word: string, players: string[]) {
  const ref = doc(collection(db, 'hangman'))
  await setDoc(ref, {
    host, players, participants: [host, ...players], secret: encodeWord(word),
    guesses: [], turn: players[0], status: 'playing', winner: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  })
  return ref.id
}

export function saveHangmanMove(id: string, next: HangmanState) {
  return updateDoc(doc(db, 'hangman', id), { ...next, updatedAt: serverTimestamp() })
}

export function endHangman(id: string) {
  return updateDoc(doc(db, 'hangman', id), { status: 'ended', updatedAt: serverTimestamp() })
}

export function deleteHangman(id: string) {
  return deleteDoc(doc(db, 'hangman', id))
}
