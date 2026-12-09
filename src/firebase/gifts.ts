// Gift lists' data: the secret companion list (made when the first surprise idea is added) and claims. Claims are
// queried by recipient, never for lists meant for you (the rules would refuse, and the point is not to know).
import { collection, doc, increment, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import type { GiftClaim, GiftClaimStatus, GiftPlan, Household, List, Task } from '../types'
import { recipientKey, secretListFor, secretSharedWith } from '../utils/gifts'
import { db } from './config'
import { createList } from './db'

/** Live claims on gifts for these recipients (recipient keys; yours must not be among them). */
export function useGiftClaims(recipients: string[], sharedLists: string[] = []): { claims: GiftClaim[]; error: string | null } {
  const [byKey, setByKey] = useState<Record<string, GiftClaim[]>>({})
  const [error, setError] = useState<string | null>(null)
  const key = [...new Set(recipients)].sort().join('|')
  const groupKey = [...new Set(sharedLists)].sort().join('|')
  useEffect(() => {
    const unsubs = (key ? key.split('|') : []).map((r) =>
      onSnapshot(
        query(collection(db, 'giftClaims'), where('recipientId', '==', r)),
        (snap) => setByKey((prev) => ({ ...prev, [r]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GiftClaim, 'id'>) })) })),
        (err) => setError(err.message),
      ),
    )
    for (const id of groupKey ? groupKey.split('|') : []) {
      unsubs.push(onSnapshot(collection(db, 'giftSharedGroups', id, 'claims'),
        (snap) => setByKey((prev) => ({ ...prev, [`group:${id}`]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GiftClaim, 'id'>) })) })),
        (err) => setError(err.message)))
    }
    return () => unsubs.forEach((u) => u())
  }, [key, groupKey])
  const wanted = new Set([...(key ? key.split('|') : []), ...(groupKey ? groupKey.split('|').map((id) => `group:${id}`) : [])])
  return { claims: Object.entries(byKey).flatMap(([r, list]) => (wanted.has(r) ? list : [])), error }
}

/** Claim some of a gift (or change how many / the note / bought). One claim per person per item. */
export function saveClaim(list: List, item: { id: string; title: string }, uid: string, patch: { qty: number; bought: boolean; note?: string; amount?: number }) {
  const ref = list.recipientIds
    ? doc(db, 'giftSharedGroups', list.id, 'claims', `${item.id}_${uid}`)
    : doc(db, 'giftClaims', `${item.id}_${uid}`)
  const data = {
    listId: list.id,
    itemId: item.id,
    recipientId: list.recipientIds ? `group:${list.id}` : recipientKey(list),
    claimedBy: uid,
    title: item.title.slice(0, 500),
    qty: Math.min(99, Math.max(1, Math.round(patch.qty))),
    bought: patch.bought,
    ...(patch.note?.trim() ? { note: patch.note.trim().slice(0, 500) } : {}),
    ...(patch.amount && patch.amount > 0 ? { amount: Math.min(100000, Math.round(patch.amount * 100) / 100) } : {}),
    updatedAt: serverTimestamp(),
  }
  return runTransaction(db, async (transaction) => {
    const previous = await transaction.get(ref)
    transaction.set(ref, data)
    if (!previous.exists()) transaction.set(doc(db, 'giftClaimStatus', item.id), { listId: list.id, count: increment(1) }, { merge: true })
  })
}

export async function removeClaim(itemId: string, uid: string, list?: List) {
  const ref = list?.recipientIds
    ? doc(db, 'giftSharedGroups', list.id, 'claims', `${itemId}_${uid}`)
    : doc(db, 'giftClaims', `${itemId}_${uid}`)
  await runTransaction(db, async (transaction) => {
    const previous = await transaction.get(ref)
    if (previous.exists()) {
      transaction.delete(ref)
      transaction.update(doc(db, 'giftClaimStatus', itemId), { count: increment(-1) })
    }
    transaction.delete(doc(db, 'giftPlans', uid, 'items', itemId))
  })
}

/** Only anonymous counts are read, and only after the recipient opts in. */
export function useGiftClaimStatus(itemIds: string[], enabled: boolean) {
  const key = enabled ? [...new Set(itemIds)].sort().join('|') : ''
  const [data, setData] = useState<Record<string, Pick<GiftClaimStatus, 'count'>>>({})
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const unsubs = (key ? key.split('|') : []).map((id) =>
      onSnapshot(doc(db, 'giftClaimStatus', id),
        (snap) => setData((previous) => ({ ...previous, [id]: { count: snap.exists() ? snap.data().count : 0 } })),
        (err) => setError(err.message)))
    return () => unsubs.forEach((unsubscribe) => unsubscribe())
  }, [key])
  return { status: enabled ? data : {}, error: enabled ? error : null }
}

/** Private shopping details are never stored on the shared claim. */
export function useGiftPlans(uid: string, enabled: boolean) {
  const [data, setData] = useState<{ uid: string; plans: Record<string, GiftPlan> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    return onSnapshot(collection(db, 'giftPlans', uid, 'items'),
      (snapshot) => setData({ uid, plans: Object.fromEntries(snapshot.docs.map((d) => [d.id, d.data() as GiftPlan])) }),
      (err) => setError(err.message))
  }, [uid, enabled])
  return { plans: enabled && data?.uid === uid ? data.plans : {}, error }
}

export function saveGiftPlan(uid: string, itemId: string, patch: GiftPlan) {
  return setDoc(doc(db, 'giftPlans', uid, 'items', itemId), patch, { merge: true })
}

/** The secret companion of a member's gift list: found among your lists, or made (shared with everyone but them). */
export async function ensureSecretList(list: List, lists: List[], household: Household, uid: string): Promise<List> {
  const found = secretListFor(list, lists)
  if (found) return found
  const recipientId = list.recipientId!
  const data = {
    name: `${list.name} (secret ideas)`,
    kind: 'gifts' as const,
    recipientId,
    giftSecret: true,
    secretOf: list.id,
    visibility: 'shared' as const,
    sharedWith: secretSharedWith(household, recipientId, uid),
    ownerId: uid,
    viewerVisible: false,
    defaultContext: 'family' as const,
  }
  const id = await createList(data)
  return { id, ...data }
}

/** New priorities on a gift list (1 = most wanted), in one write; each keeps its other gift fields. */
export async function setGiftRanks(changes: { id: string; rank: number }[], items: { id: string; gift?: Task['gift'] }[]) {
  for (let i = 0; i < changes.length; i += 400) {
    const batch = writeBatch(db)
    for (const c of changes.slice(i, i + 400)) {
      const gift = items.find((t) => t.id === c.id)?.gift ?? {}
      batch.update(doc(db, 'tasks', c.id), { gift: { ...gift, rank: c.rank }, updatedAt: serverTimestamp() })
    }
    await batch.commit()
  }
}

/** Opens the "Add an idea" form when a gift list opens (its id), once: set by Make my wish list. */
export const ADD_IDEA_KEY = 'align-gift-add-idea'

/**
 * Make my wish list, in one tap: "Sam’s wish list", for you, seen by Everyone (the family and view-only relatives),
 * who quietly mark what they're getting. Returns its id.
 */
export async function makeWishList(uid: string, name: string): Promise<string> {
  const id = await createList({ name: `${name}’s wish list`, kind: 'gifts', recipientId: uid, visibility: 'family', viewerVisible: true, ownerId: uid, defaultContext: 'family' })
  sessionStorage.setItem(ADD_IDEA_KEY, id)
  return id
}
