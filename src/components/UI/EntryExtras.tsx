import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../../hooks/useApp'
import type { Comment } from '../../types'
import type { Details } from '../../utils/details'
import { TextForm } from '../Tasks/TextAbout'
import { Comments } from './Comments'
import { DetailsView } from './Details'
import { Icon, type IconName } from './Icon'
import { HelpTip } from './HelpTip'
import { RelatedNotes } from './RelatedNotes'
import type { Readers } from '../../utils/audience'
import { ItemIcon } from './ItemIcon'

/** What a text about an entry says: its title, when (if anything), and a link that opens it. */
export interface TextSubject {
  title: string
  when: string
  link: string
  /** Who can open it (Send warns if the person picked can't). */
  readers?: Readers
}

/**
 * The block every entry shows below its own fields, the same everywhere (tasks, checklist items, notes, links,
 * voting items, goals): the note, links (names; addresses on request), pictures, comments, and Text about this.
 * "Text" on a comment opens the text form with that comment as the message.
 */
export function EntryExtras({
  details,
  alt,
  thread,
  text,
  startTextOpen = false,
  noteIds,
  notesOpen = false,
  afterDetails,
  commentsNote,
}: {
  details: Partial<Details>
  alt: string
  /** The entry's comment thread (commentThread in db.ts). */
  thread: string
  text: TextSubject
  startTextOpen?: boolean
  /** Notes it refers to (shown, each opening in place). */
  noteIds?: string[]
  /** Open the notes in place (a gift idea whose details live in its note). */
  notesOpen?: boolean
  /** Below the details (a gift idea's "Make it a note…"). */
  afterDetails?: ReactNode
  /** A line above the comments (e.g. a gift: the recipient can read them). */
  commentsNote?: ReactNode
}) {
  const { isMember, panelMode } = useApp()
  // Opened with Comment (a row's ⋯ menu): bring the comments into view.
  const commentsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (panelMode === 'comment') setTimeout(() => commentsRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 80)
  }, [panelMode])
  const [seed, setSeed] = useState<{ key: number; message: string } | null>(startTextOpen ? { key: 0, message: '' } : null)
  const textComment = (c: Comment) => {
    setSeed({ key: Date.now(), message: c.text })
    // The form sits just below the comments; bring it into view on a phone.
    setTimeout(() => document.querySelector('.entry-extras .text-about textarea')?.scrollIntoView({ block: 'center' }), 50)
  }
  return (
    <div className="entry-extras">
      <DetailsView note={details.note} links={details.links} images={details.images} alt={alt} />
      {afterDetails}
      <RelatedNotes noteIds={noteIds} open={notesOpen} />
      <div className="entry-section" ref={commentsRef}>
        <h4>
          <Icon name="message" /> Comments
          <HelpTip topic="details" label="comments, links and pictures" />
        </h4>
        {commentsNote && <p className="muted small">{commentsNote}</p>}
        <Comments thread={thread} onText={textComment} />
      </div>
      {isMember && (
        <TextForm key={seed?.key ?? 'closed'} subject={text} startOpen={seed !== null} initialMessage={seed?.message ?? ''} label="Send about this" />
      )}
    </div>
  )
}

/** One fact about an entry in its view: an icon and a short line ("Due Fri, Oct 24", "Family Inbox · Everyone"). */
export function EntryFact({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <li className="entry-fact">
      <Icon name={icon} /> <span>{children}</span>
    </li>
  )
}

/**
 * The side panel's view of an entry (before Edit): what it is, Edit and ✕ at the top, the title, its facts, any
 * extra content, then the common EntryExtras block.
 */
export function EntryPanel({
  kind,
  title,
  customIcon,
  onEdit,
  onClose,
  closeLabel,
  facts,
  children,
}: {
  kind: string
  title: string
  customIcon?: string
  onEdit?: () => void
  onClose: () => void
  closeLabel?: string
  facts?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="task-details entry-panel">
      <header className="row panel-header">
        <span className="grow muted small entry-kind">{kind}</span>
        {onEdit && (
          <button type="button" className="small" onClick={onEdit}>
            <Icon name="edit" /> Edit
          </button>
        )}
        <button type="button" className={closeLabel ? 'small' : 'link'} onClick={onClose} aria-label={closeLabel ?? 'Close'}>
          {closeLabel ? <><Icon name="back" /> {closeLabel}</> : '✕'}
        </button>
      </header>
      <h2 className="entry-title"><ItemIcon value={customIcon} /> {title}</h2>
      {facts && <ul className="entry-facts">{facts}</ul>}
      {children}
    </div>
  )
}
