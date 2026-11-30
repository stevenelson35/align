import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where, type Timestamp } from 'firebase/firestore'
import { db } from './config'

export interface FoundItem {
  id: string
  ownerId: string
  name: string
  email: string
  active: boolean
  createdAt: Timestamp
}

export interface FoundReport {
  id: string
  name: string
  contact: string
  message: string
  createdAt: Timestamp
  emailStatus: 'pending' | 'sent' | 'failed'
}

export function subscribeFoundItems(uid: string, receive: (items: FoundItem[]) => void, fail: (message: string) => void) {
  return onSnapshot(query(collection(db, 'foundItems'), where('ownerId', '==', uid)), (snap) => {
    receive(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FoundItem)).sort((a, b) => a.name.localeCompare(b.name)))
  }, (err) => fail(err.message))
}

export function subscribeFoundReports(code: string, receive: (reports: FoundReport[]) => void, fail: (message: string) => void) {
  return onSnapshot(collection(db, 'foundItems', code, 'reports'), (snap) => {
    receive(snap.docs.map((d) => ({ id: d.id, ...d.data() } as FoundReport)).sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0)))
  }, (err) => fail(err.message))
}

export async function createFoundItem(uid: string, name: string, email: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  const code = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  await setDoc(doc(db, 'foundItems', code), { ownerId: uid, name: name.trim(), email: email.trim(), active: true, createdAt: serverTimestamp() })
  return code
}

export function updateFoundItem(code: string, changes: { name?: string; email?: string; active?: boolean }) {
  return updateDoc(doc(db, 'foundItems', code), changes)
}

export function deleteFoundReport(code: string, reportId: string) {
  return deleteDoc(doc(db, 'foundItems', code, 'reports', reportId))
}
