import { useState } from 'react'
import type { Favorite } from '../../photos/favorites'
import { Icon } from '../UI/Icon'
import { PhotoGrid } from './PhotoGrid'
import { PhotoViewer } from './PhotoViewer'
import { HelpTip } from '../UI/HelpTip'
import { useApp } from '../../hooks/useApp'

/** #/photos: the favorites psort publishes, to look through and text. */
export function PhotosView() {
  const [open, setOpen] = useState<Favorite | null>(null)
  const { navigate } = useApp()
  return (
    <section>
      <header className="view-header">
        <h2>
          <Icon name="photo" /> Photos
        </h2>
        <HelpTip topic="photos" />
        <span className="grow" />
        <button type="button" className="small" onClick={() => navigate({ view: 'photos', browser: true })}>
          <Icon name="photo" /> Photo browser
        </button>
      </header>
      <p className="muted small">Favorites from the photo library. Tap one to see it larger or text it to someone.</p>
      <PhotoGrid onChoose={setOpen} />
      {open && <PhotoViewer photo={open} onClose={() => setOpen(null)} />}
    </section>
  )
}
