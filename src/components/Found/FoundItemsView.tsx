import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { auth } from '../../firebase/config'
import { calendarSyncUrl } from '../../firebase/calendarSync'
import { createFoundItem, deleteFoundReport, subscribeFoundItems, subscribeFoundReports, updateFoundItem, type FoundItem, type FoundReport } from '../../firebase/foundItems'
import { useApp } from '../../hooks/useApp'
import { HelpTip } from '../UI/HelpTip'
import { Icon } from '../UI/Icon'

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

export function FoundItemsView() {
  const { uid, isMember } = useApp()
  const [items, setItems] = useState<FoundItem[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState(auth.currentUser?.email ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!isMember) return
    return subscribeFoundItems(uid, setItems, setError)
  }, [uid, isMember])
  async function create(e: FormEvent) {
    e.preventDefault()
    if (!name.trim() || !email.trim()) return setError('Enter an item name and an email for alerts.')
    setBusy(true)
    setError('')
    try {
      const code = await createFoundItem(uid, name, email)
      setName('')
      setSelected(code)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  if (!isMember) return <p>Found item stickers are for household members.</p>
  const item = items.find((i) => i.id === selected)
  return (
    <section className="found-items">
      <header className="view-header"><h2>Found item stickers</h2><HelpTip topic="foundItems" /></header>
      <p>Make a sticker for something you might lose. Your items and reports are private to you.</p>
      {!calendarSyncUrl && <p className="error">Found-item reporting is not configured. Do not use printed stickers until it is set up.</p>}
      <form className="found-create card" onSubmit={(e) => void create(e)}>
        <h3>New item</h3>
        <label>Item name (private)<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Email for alerts<input required type="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create sticker'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <h3>Your items</h3>
      {!items.length && <p className="muted">No stickers yet.</p>}
      <div className="found-item-list">
        {items.map((entry) => <button key={entry.id} className="secondary" type="button" aria-pressed={selected === entry.id} onClick={() => setSelected(entry.id)}>{entry.name}{entry.active ? '' : ' · off'}</button>)}
      </div>
      {item && <ItemDetails key={item.id} item={item} />}
    </section>
  )
}

function ItemDetails({ item }: { item: FoundItem }) {
  const [reports, setReports] = useState<FoundReport[]>([])
  const [error, setError] = useState('')
  const [name, setName] = useState(item.name)
  const [email, setEmail] = useState(item.email)
  const [busy, setBusy] = useState(false)
  useEffect(() => subscribeFoundReports(item.id, setReports, setError), [item.id])
  async function save(changes: { name?: string; email?: string; active?: boolean }) {
    setBusy(true)
    setError('')
    try { await updateFoundItem(item.id, changes) } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  async function remove(reportId: string) {
    if (!window.confirm('Delete this report?')) return
    try { await deleteFoundReport(item.id, reportId) } catch (err) { setError(errorText(err)) }
  }
  return (
    <div className="found-details">
      <form className="found-form card" onSubmit={(e) => { e.preventDefault(); void save({ name: name.trim(), email: email.trim() }) }}>
        <h3>{item.name}</h3>
        <label>Item name (private)<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Email for alerts<input required type="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <div className="found-actions">
          <button type="submit" disabled={busy}>Save changes</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void save({ active: !item.active })}>{item.active ? 'Turn code off' : 'Turn code on'}</button>
        </div>
        <p className="muted small">{item.active ? 'This code can receive reports.' : 'This code is off; it cannot receive reports.'} If a code is misused, turn it off and create a new sticker.</p>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <StickerDesigner code={item.id} active={item.active} />
      <h3>Reports ({reports.length})</h3>
      {!reports.length && <p className="muted">No reports yet.</p>}
      {reports.map((report) => (
        <article className="card found-report" key={report.id}>
          <p><strong>{report.name || 'Someone'}</strong> · {report.createdAt?.toDate().toLocaleString() ?? 'Saving…'}</p>
          {report.contact && <p>Contact: {report.contact}</p>}
          {report.message && <p className="found-message">{report.message}</p>}
          {report.emailStatus !== 'sent' && <p className="error small">{report.emailStatus === 'failed' ? 'Email alert failed; the report is saved here.' : 'Email alert status is not confirmed.'}</p>}
          <button className="secondary small" type="button" onClick={() => void remove(report.id)}>Delete report</button>
        </article>
      ))}
    </div>
  )
}

function StickerDesigner({ code, active }: { code: string; active: boolean }) {
  const [shape, setShape] = useState<'round' | 'rounded' | 'square'>('rounded')
  const [color, setColor] = useState('#1759a8')
  const [size, setSize] = useState('55')
  const [words, setWords] = useState('Scan if found')
  const [identifier, setIdentifier] = useState('')
  const [icon, setIcon] = useState<'none' | 'star' | 'heart' | 'paw'>('none')
  const [copies, setCopies] = useState('1')
  const url = `${window.location.origin}${window.location.pathname}#/found/${code}`
  const style = { '--sticker-size': `${size}mm`, '--sticker-color': color } as CSSProperties
  const sticker = (key: number) => (
    <div key={key} className={`found-sticker ${shape}`} style={style}>
      <div className="found-sticker-heading">{icon !== 'none' && <Icon name={icon} />} {words}</div>
      <QRCodeSVG value={url} level="M" marginSize={4} title="Scan to contact the owner" />
      {identifier && <div className="found-sticker-id">{identifier}</div>}
    </div>
  )
  return (
    <section className="found-designer card">
      <h3>Design and print</h3>
      <div className="found-options">
        <label>Shape<select value={shape} onChange={(e) => setShape(e.target.value as typeof shape)}><option value="rounded">Rounded square</option><option value="square">Square</option><option value="round">Circle</option></select></label>
        <label>Border color<input type="color" value={color} onChange={(e) => setColor(e.target.value)} /></label>
        <label>Size<select value={size} onChange={(e) => setSize(e.target.value)}><option value="45">45 mm</option><option value="55">55 mm</option><option value="70">70 mm</option></select></label>
        <label>Words<input maxLength={24} value={words} onChange={(e) => setWords(e.target.value)} /></label>
        <label>Printed identifier (optional)<input maxLength={20} value={identifier} onChange={(e) => setIdentifier(e.target.value)} /></label>
        <label>Icon<select value={icon} onChange={(e) => setIcon(e.target.value as typeof icon)}><option value="none">None</option><option value="star">Star</option><option value="heart">Heart</option><option value="paw">Paw</option></select></label>
        <label>Copies<select value={copies} onChange={(e) => setCopies(e.target.value)}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
      </div>
      <p className="muted small">Anything printed is visible to anyone. The QR stays black and white. Print at actual size, then test the sticker with a phone. For blank sheets, cut around the shapes; pre-cut sheets may need different alignment.</p>
      {!active && <p className="error">This code is off. Turn it on before using this sticker.</p>}
      {window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? <p className="error">This sticker points to this local server, not the live site.</p> : null}
      <div className="found-preview">{sticker(0)}</div>
      <button type="button" disabled={!active} onClick={() => window.print()}><Icon name="print" /> Print stickers</button>
      {createPortal(<div className="found-print-sheet">{Array.from({ length: Number(copies) }, (_, i) => sticker(i))}</div>, document.body)}
    </section>
  )
}
