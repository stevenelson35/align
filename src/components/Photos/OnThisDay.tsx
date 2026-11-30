import { useState } from 'react'
import { useFavorites } from '../../hooks/useFavorites'
import { useDailyFlag } from '../../hooks/useDailyFlag'
import { photoCaption, photoDate, photosForDay, photoUrl, yearsAgo, type Favorite } from '../../photos/favorites'
import { PhotoViewer } from './PhotoViewer'
import { SectionHeader } from '../UI/SectionHeader'
import { useApp } from '../../hooks/useApp'
import { Icon } from '../UI/Icon'
import { useTodaySelect } from '../../hooks/useTodaySection'

/**
 * "On this day": favorites taken on this date in earlier years, on the day view. With none, the nearest date within
 * a week ("Near this day"), or else a few from the archive (the same pick all day).
 */
export function OnThisDay({ day }: { day: string }) {
  const { manifest } = useFavorites()
  const { navigate } = useApp()
  // Shown each morning; Hide lasts for the rest of the day.
  const [hidden, saveHidden] = useDailyFlag('align-on-this-day-hidden', false)
  const select = useTodaySelect()
  const setHidden = (next: boolean) => {
    if (!next) select()
    saveHidden(next)
  }
  const [open, setOpen] = useState<Favorite | null>(null)
  const found = manifest ? photosForDay(manifest.photos, day) : null
  const photos = found?.photos ?? []
  const openIndex = open ? photos.findIndex((photo) => photo.id === open.id) : -1
  if (!photos.length) return null // while loading, or if the list can't be reached: it's a nice extra
  const title = found!.kind === 'same' ? 'On This Day' : found!.kind === 'near' ? 'Near This Day' : 'Archive Pics'
  const label = (p: Favorite) => {
    const ago = yearsAgo(p, day) === 1 ? '1 year ago' : `${yearsAgo(p, day)} years ago`
    return found!.kind === 'same' ? ago : found!.kind === 'near' ? photoDate(p).replace(/, \d{4}$/, '') + ` · ${ago}` : photoDate(p)
  }
  return (
    <div className="day-section on-this-day">
      <SectionHeader icon="photo" title={title} count={photos.length} onTitleClick={() => setHidden(!hidden)} expanded={!hidden} help="onThisDay">
        <button type="button" className="link small" onClick={() => navigate({ view: 'photos' })} title="All the favorite photos" aria-label="All photos">
          <Icon name="photo" /> All
        </button>
        <button type="button" className="link small" onClick={() => navigate({ view: 'photos', browser: true })} title="Browse favorite photos">
          Browse
        </button>
        <button type="button" className="link small" onClick={() => setHidden(!hidden)} aria-expanded={!hidden}>
          {hidden ? 'Show' : 'Hide'}
        </button>
      </SectionHeader>
      {!hidden && (
        <div className="photo-strip">
          {photos.map((p) => (
            <button key={p.id} type="button" className="photo-cell" onClick={() => setOpen(p)} title={photoCaption(p)}>
              <img src={photoUrl(p.id, 640)} alt={photoCaption(p)} loading="lazy" />
              <span className="photo-years">{label(p)}</span>
            </button>
          ))}
        </div>
      )}
      {open && (
        <PhotoViewer
          photo={open}
          onClose={() => setOpen(null)}
          navigation={openIndex < 0 ? undefined : {
            index: openIndex,
            total: photos.length,
            onPrevious: openIndex > 0 ? () => setOpen(photos[openIndex - 1]) : undefined,
            onNext: openIndex < photos.length - 1 ? () => setOpen(photos[openIndex + 1]) : undefined,
          }}
        />
      )}
    </div>
  )
}
