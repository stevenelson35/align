import { collection, doc, onSnapshot, serverTimestamp, setDoc, deleteField, updateDoc } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { db } from './config'

/** Who has ticked off which steps: uid → set of "path.step" keys. Members see everyone; others only themselves. */
export function useLearningProgress(uid: string, isMember: boolean) {
  const [state, setState] = useState<{ uid: string; done: Record<string, Set<string>> } | null>(null)
  useEffect(() => {
    const keys = (d: { done?: Record<string, boolean> }) => new Set(Object.keys(d.done ?? {}))
    if (isMember) {
      return onSnapshot(collection(db, 'learning'), (snap) => {
        const done: Record<string, Set<string>> = {}
        snap.docs.forEach((d) => { done[d.id] = keys(d.data()) })
        setState({ uid, done })
      }, () => setState({ uid, done: {} }))
    }
    return onSnapshot(doc(db, 'learning', uid), (d) => setState({ uid, done: { [uid]: keys(d.data() ?? {}) } }), () => setState({ uid, done: {} }))
  }, [uid, isMember])
  return state?.uid === uid ? state.done : {}
}

export async function setStepDone(uid: string, key: string, done: boolean) {
  const ref = doc(db, 'learning', uid)
  if (done) await setDoc(ref, { done: { [key]: true }, updatedAt: serverTimestamp() }, { merge: true })
  else await updateDoc(ref, { [`done.${key}`]: deleteField(), updatedAt: serverTimestamp() })
}
