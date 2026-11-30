import { useEffect, useMemo, useRef, useState, type TouchEvent } from 'react'
import { useFavorites } from '../../hooks/useFavorites'
import { useApp } from '../../hooks/useApp'
import { chronologicalPhotos, inPhotoEvent, matchesPhotoFilters, nearestDatedPhoto, timelinePosition, type PhotoFilters } from '../../photos/browser'
import { photoCaption, photoDate, photoUrl } from '../../photos/favorites'
import { photoSwipeDirection } from '../../photos/swipe'
import { HelpTip } from '../UI/HelpTip'
import { Icon } from '../UI/Icon'
import { PhotoViewer } from './PhotoViewer'

const initialFilters: PhotoFilters = { people: [], exact: false, topOnly: false, event: null, tag: null }

/** Browse the published favorites one at a time, in chronological order. */
export function PhotoBrowser() {
  const { manifest, error } = useFavorites()
  const { navigate } = useApp()
  const [filters, setFilters] = useState(initialFilters)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const photos = useMemo(() => chronologicalPhotos(manifest?.photos ?? []), [manifest])
  const people = useMemo(() => [...new Set(photos.flatMap((p) => p.people))].sort((a, b) => a.localeCompare(b)), [photos])
  const base = photos.filter((p) => matchesPhotoFilters(p, { ...filters, event: null, tag: null }))
  const tagBase = base.filter((p) => !filters.event || inPhotoEvent(p, filters.event))
  const tags = [...new Set(tagBase.flatMap((p) => p.tags ?? []))].sort((a, b) => a.localeCompare(b))
  const filtered = photos.filter((p) => matchesPhotoFilters(p, filters))
  const foundIndex = filtered.findIndex((p) => p.id === selectedId)
  const index = foundIndex >= 0 ? foundIndex : filtered.length - 1
  const current = filtered[index]
  const dated = filtered.flatMap((photo) => {
    const time = photo.taken_at ? Date.parse(photo.taken_at) : NaN
    return Number.isFinite(time) ? [{ photo, time }] : []
  })
  const min = dated[0]?.time ?? 0
  const max = dated.at(-1)?.time ?? 0
  const currentTime = current?.taken_at ? Date.parse(current.taken_at) : NaN
  const position = Number.isFinite(currentTime) ? timelinePosition(currentTime, min, max) : 0

  function jump(next: number) {
    if (filtered[next]) setSelectedId(filtered[next].id)
  }

  function changeFilters(next: PhotoFilters, startEvent = false) {
    const matches = photos.filter((photo) => matchesPhotoFilters(photo, next))
    setSelectedId(startEvent ? matches[0]?.id ?? null : current?.id ?? null)
    setFilters(next)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (open || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))) return
      if (event.key === 'ArrowLeft' && index > 0) {
        event.preventDefault()
        setSelectedId(filtered[index - 1].id)
      } else if (event.key === 'ArrowRight' && index < filtered.length - 1) {
        event.preventDefault()
        setSelectedId(filtered[index + 1].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [filtered, index, open])

  function startSwipe(event: TouchEvent<HTMLImageElement>) {
    const point = event.touches.length === 1 ? event.touches[0] : null
    touch.current = point ? { x: point.clientX, y: point.clientY } : null
  }
  function endSwipe(event: TouchEvent<HTMLImageElement>) {
    const start = touch.current
    touch.current = null
    if (!start || event.touches.length || event.changedTouches.length !== 1) return
    const direction = photoSwipeDirection(event.changedTouches[0].clientX - start.x, event.changedTouches[0].clientY - start.y)
    if (direction) {
      event.preventDefault()
      jump(index + direction)
    }
  }

  const eventOptions = (manifest?.events ?? []).flatMap((parent) => {
    if (parent.parent) return []
    return [parent, ...(manifest?.events ?? []).filter((event) => event.parent === parent.slug)]
  })
  const selectedEventKnown = eventOptions.some((event) => event.slug === filters.event)

  return (
    <section className="photo-browser">
      <header className="view-header">
        <h2><Icon name="photo" /> Photo browser</h2>
        <HelpTip topic="photos" />
        <span className="grow" />
        <button type="button" className="secondary small" onClick={() => navigate({ view: 'photos' })}>All photos</button>
      </header>
      {error ? <p className="error">{error}</p> : !manifest ? <p className="muted">Loading photos…</p> : (
        <>
          <p className="muted small">Browse favorites through time. Tap a photo to see it larger or send it.</p>
          {current ? (
            <button type="button" className="photo-browser-image" onClick={() => setOpen(true)} aria-label={`Open ${photoCaption(current)}`}>
              <img src={photoUrl(current.id, 1366)} alt={photoCaption(current)} onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { touch.current = null }} />
            </button>
          ) : <p className="muted">{photos.length ? 'No favorites match these filters.' : 'No favorites published yet.'}</p>}
          {current && <p className="photo-browser-caption">{photoCaption(current)}{current.sub_event ? ` · ${current.sub_event.split('/').at(-1)?.replace(/-/g, ' ')}` : ''}{current.tags?.length ? ` · ${current.tags.map((tag) => `#${tag}`).join(' ')}` : ''}</p>}
          <div className="photo-navigation" aria-label="Photo navigation">
            <button type="button" className="secondary small" onClick={() => jump(0)} disabled={index <= 0}>Furthest back</button>
            <button type="button" className="secondary small" onClick={() => jump(index - 1)} disabled={index <= 0}>Previous</button>
            <span className="muted small" aria-live="polite">{current ? index + 1 : 0} of {filtered.length}</span>
            <button type="button" className="secondary small" onClick={() => jump(index + 1)} disabled={!current || index === filtered.length - 1}>Next</button>
            <button type="button" className="secondary small" onClick={() => jump(filtered.length - 1)} disabled={!current || index === filtered.length - 1}>Most recent</button>
          </div>
          {dated.length > 0 && (
            <div className="photo-browser-timeline">
              <label htmlFor="photo-timeline">Timeline <span className="muted small">(dated photos)</span></label>
              <div className="photo-browser-track" aria-hidden="true">
                {(manifest.events ?? []).map((event) => {
                  const start = Date.parse(event.start)
                  const end = Date.parse(event.end)
                  if (!Number.isFinite(start) || !Number.isFinite(end) || end < min || start > max || !dated.some(({ time }) => time >= start && time <= end)) return null
                  const left = timelinePosition(start, min, max)
                  const right = timelinePosition(end, min, max)
                  return <span key={event.slug} className="photo-browser-band" title={event.name} style={{ left: `${left / 10}%`, width: `${Math.max(0.3, (right - left) / 10)}%` }} />
                })}
                {dated.filter((_, i) => i % Math.max(1, Math.ceil(dated.length / 300)) === 0).map(({ photo, time }) => (
                  <span key={photo.id} className="photo-browser-tick" style={{ left: `${timelinePosition(time, min, max) / 10}%` }} />
                ))}
              </div>
              <input id="photo-timeline" type="range" min="0" max="1000" value={position} disabled={min === max}
                aria-valuetext={current && Number.isFinite(currentTime) ? photoDate(current) : 'Undated photo'}
                onChange={(event) => {
                  const target = min + Number(event.target.value) / 1000 * (max - min)
                  const nearest = nearestDatedPhoto(filtered, target)
                  if (nearest) setSelectedId(nearest.id)
                }} />
              <div className="photo-browser-dates"><span>{photoDate(dated[0].photo)}</span><span>{photoDate(dated[dated.length - 1].photo)}</span></div>
            </div>
          )}
          <div className="photo-browser-filters">
            <div>
              <strong>People</strong>
              {filters.people.length > 0 && <div className="photo-browser-chips">
                {filters.people.map((name) => <button type="button" className="secondary small" key={name} onClick={() => changeFilters({ ...filters, people: filters.people.filter((n) => n !== name) })} aria-label={`Remove ${name} filter`}>{name} ×</button>)}
              </div>}
              <label className="photo-browser-select">Add a person
                <select value="" onChange={(event) => {
                  if (event.target.value) changeFilters({ ...filters, people: [...filters.people, event.target.value] })
                }}>
                  <option value="">Choose a person…</option>
                  {people.filter((name) => !filters.people.includes(name)).map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
              <label className="inline small"><input type="checkbox" checked={filters.exact} onChange={(event) => changeFilters({ ...filters, exact: event.target.checked })} /> Only these people</label>
              {photos.some((p) => p.top) && <label className="inline small"><input type="checkbox" checked={filters.topOnly} onChange={(event) => changeFilters({ ...filters, topOnly: event.target.checked })} /> Top picks only</label>}
            </div>
            <label className="photo-browser-select">Event
              <select aria-label="Event" value={filters.event ?? ''} onChange={(event) => changeFilters({ ...filters, event: event.target.value || null }, !!event.target.value)}>
                <option value="">All events</option>
                {!selectedEventKnown && filters.event && <option value={filters.event}>{filters.event}</option>}
                {eventOptions.map((event) => {
                  const count = base.filter((p) => inPhotoEvent(p, event.slug)).length
                  return count || event.slug === filters.event ? <option value={event.slug} key={event.slug}>{event.parent ? '↳ ' : ''}{event.name} ({count})</option> : null
                })}
              </select>
            </label>
            {photos.some((p) => p.tags?.length) && <label className="photo-browser-select">Tag
              <select aria-label="Tag" value={filters.tag ?? ''} onChange={(event) => changeFilters({ ...filters, tag: event.target.value || null })}>
                <option value="">All tags</option>
                {filters.tag && !tags.includes(filters.tag) && <option value={filters.tag}>{filters.tag} (0)</option>}
                {tags.map((tag) => <option key={tag} value={tag}>{tag} ({tagBase.filter((p) => p.tags?.includes(tag)).length})</option>)}
              </select>
            </label>}
            {(filters.people.length > 0 || filters.exact || filters.topOnly || filters.event || filters.tag) && (
              <button type="button" className="secondary small" onClick={() => changeFilters(initialFilters)}>Clear filters</button>
            )}
          </div>
          {open && current && <PhotoViewer photo={current} onClose={() => setOpen(false)} navigation={{
            index, total: filtered.length,
            onPrevious: index > 0 ? () => jump(index - 1) : undefined,
            onNext: index < filtered.length - 1 ? () => jump(index + 1) : undefined,
          }} />}
        </>
      )}
    </section>
  )
}
