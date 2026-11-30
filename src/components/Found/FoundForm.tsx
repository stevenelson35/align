import { useState, type FormEvent } from 'react'
import { calendarSyncUrl } from '../../firebase/calendarSync'

export function FoundForm({ code }: { code: string }) {
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!calendarSyncUrl) return setError('Reporting is not set up. Please try again later.')
    if (!message.trim() && !contact.trim()) return setError('Please add a note or contact information.')
    setBusy(true)
    setError('')
    try {
      const response = await fetch(calendarSyncUrl, { method: 'POST', body: JSON.stringify({ action: 'foundReport', code, name, contact, message }) })
      if (!response.ok) throw new Error('The service did not answer. Please try again.')
      const result: { ok?: boolean; error?: string } = await response.json()
      if (!result.ok) throw new Error(result.error || 'The report could not be sent.')
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The report could not be sent.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="found-public">
      <h1>Found something?</h1>
      {done ? <p>Thank you! Your report was sent to the owner.</p> : (
        <form className="found-form" onSubmit={(e) => void submit(e)}>
          <p>Thank you for helping. Send a note to the owner; you don’t need an account.</p>
          <label>Your name (optional)<input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></label>
          <label>Email or phone (optional)<input maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} autoComplete="off" /></label>
          <p className="muted small">Without contact information, the owner may not be able to reply.</p>
          <label>Note (optional)<textarea maxLength={2000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
          <p className="muted small">Your message and contact details are sent privately to the item’s owner. Please provide a note or contact information.</p>
          {error && <p className="error" role="alert">{error}</p>}
          <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send to owner'}</button>
        </form>
      )}
    </main>
  )
}
