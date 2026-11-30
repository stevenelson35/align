import { useEffect, useState, type ReactNode } from 'react'
import { useApp, useData } from '../../hooks/useApp'
import type { List, Task } from '../../types'
import { safeUrl } from '../../utils/links'
import type { Route } from '../../utils/routes'
import { AUDIENCE_ICON, audienceLabel, audienceOf } from '../../utils/audience'
import { BLOG_URL } from '../../blog/post'
import { isFinished, isItemList } from '../../utils/tasks'
import { Icon } from '../UI/Icon'
import { MENU_OPEN_KEY, MENU_SCROLL_KEY, menuSectionOf } from '../../utils/menu'

function NavLink({ route, label, color, count, also = [] }: { route: Route; label: ReactNode; color?: string; count?: number; /** Other views it stands for (Tasks: its filtered variants). */ also?: Route['view'][] }) {
  const app = useApp()
  const active =
    also.includes(app.route.view) ||
    JSON.stringify({ ...app.route, timeline: undefined, person: undefined }) === JSON.stringify({ ...route, timeline: undefined, person: undefined })
  return (
    <button type="button" className={`nav-link${active ? ' active' : ''}`} onClick={() => app.navigate(route)}>
      {color && <span className="dot" style={{ background: color }} />}
      <span className="grow">{label}</span>
      {count !== undefined && count > 0 && <span className="muted small">{count}</span>}
    </button>
  )
}

const OPEN_KEY = MENU_OPEN_KEY

/**
 * A collapsible menu section. One is open at a time (opening one closes the others), and the open one is
 * remembered on this device. A collapsed heading is highlighted when the page you're on is inside it.
 */
function Section({ title, count, active, isOpen, onToggle, children }: { title: string; count: number; active: boolean; isOpen: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div className={`nav-section${isOpen ? ' open' : ''}`} data-section={title}>
      <button type="button" className={`nav-heading${active && !isOpen ? ' has-active' : ''}`} onClick={onToggle} aria-expanded={isOpen}>
        <span className="caret">{isOpen ? '▾' : '▸'}</span>
        <span className="grow">{title}</span>
        {count > 0 && <span className="muted small">{count}</span>}
      </button>
      {isOpen && children}
    </div>
  )
}

/** The ☰ menu on wide screens (on a phone, ☰ opens the Library page instead). */
export function Sidebar({ open, pinned, onTogglePin, onSettings }: { open: boolean; pinned: boolean; onTogglePin: () => void; onSettings: () => void }) {
  return (
    <nav className={`sidebar${open ? ' open' : ''}${pinned ? ' pinned' : ''}`} aria-label="Main menu" aria-hidden={!open} inert={!open}>
      <button type="button" className="link small sidebar-pin" onClick={onTogglePin} aria-pressed={pinned} title={pinned ? 'Let the menu float over the page' : 'Keep the menu at the left of the page'}>
        <Icon name="pin" /> {pinned ? 'Unpin menu' : 'Pin menu'}
      </button>
      <MenuContents onSettings={onSettings} />
    </nav>
  )
}

/** Everything in Align: pages, every list by kind, voting boards, settings (the wide-screen menu). */
function MenuContents({ onSettings }: { onSettings: () => void }) {
  const { uid, member, isMember, editList, route } = useApp()
  const [openSection, setOpenSection] = useState<string | null>(() => localStorage.getItem(OPEN_KEY))
  // Opened from the breadcrumb ("Menu › Links"): scroll that section to the top of the menu.
  useEffect(() => {
    const target = sessionStorage.getItem(MENU_SCROLL_KEY)
    if (!target) return
    sessionStorage.removeItem(MENU_SCROLL_KEY)
    requestAnimationFrame(() => document.querySelector(`.sidebar [data-section="${CSS.escape(target)}"]`)?.scrollIntoView({ block: 'start' }))
  }, [])
  const toggle = (title: string) => {
    const next = openSection === title ? null : title
    if (next) localStorage.setItem(OPEN_KEY, next)
    else localStorage.removeItem(OPEN_KEY)
    setOpenSection(next)
  }
  const activeListId = route.view === 'list' ? route.listId : null
  const { lists, boards, tasks, listItems } = useData()
  // Your pinned links (Pin to my menu), in the order you pinned them; ones you can no longer see drop out.
  const pinned = (member.pinnedLinks ?? []).map((id) => listItems.find((t) => t.id === id)).filter((t): t is Task => !!t && !!safeUrl(t.url))
  // Unfinished tasks or unchecked items; for notes, how many there are.
  const openCount = (l: List) =>
    (isItemList(l) ? listItems : tasks).filter((t) => t.listId === l.id && (l.kind === 'notes' || l.kind === 'links' || !isFinished(t))).length
  const color = (l: List) => `var(--color-${l.visibility})`

  // A gift list's secret companion shows inside the gift list, not on its own.
  const inSection = (title: string) =>
    lists.filter((l) => menuSectionOf(l) === title && !l.giftSecret && (l.visibility !== 'private' || l.ownerId === uid))
  const sections: { title: string; lists: List[]; color: string }[] = [
    { title: 'Lists', lists: inSection('Lists'), color: '' },
    { title: 'Projects', lists: inSection('Projects'), color: 'var(--color-project)' },
    { title: 'Checklists', lists: inSection('Checklists'), color: '' },
    { title: 'Notes', lists: inSection('Notes'), color: '' },
    { title: 'Links', lists: inSection('Links'), color: '' },
    { title: 'Pick lists', lists: inSection('Pick lists'), color: '' },
    { title: 'Flashcards', lists: inSection('Flashcards'), color: '' },
    { title: 'Contacts', lists: inSection('Contacts'), color: '' },
    { title: 'Gifts', lists: inSection('Gifts'), color: '' },
  ]


  return (
    <>
      <NavLink route={{ view: 'today' }} label="Today" />
      <NavLink route={{ view: 'inbox' }} label={<><Icon name="mail" /> Inbox</>} />
      <NavLink route={{ view: 'home' }} label={<><Icon name="todo" /> Tasks</>} also={['mine', 'family', 'work']} />
      <NavLink route={{ view: 'goals' }} label={<><Icon name="goal" /> Goals</>} also={['goal']} />
      <NavLink route={{ view: 'calendar' }} label={<><Icon name="calendar" /> Calendar</>} />
      <NavLink route={{ view: 'learn' }} label={<><Icon name="star" /> Learn</>} />
      {isMember && <NavLink route={{ view: 'games' }} label={<><Icon name="sparkle" /> Games</>} />}
      {isMember && <NavLink route={{ view: 'found-items' }} label={<><Icon name="link" /> Found item stickers</>} />}
      {isMember && <NavLink route={{ view: 'blog' }} label={<><Icon name="compose" /> New blog post</>} />}
      <NavLink route={{ view: 'photos' }} label={<><Icon name="photo" /> Photos</>} />
      <a className="nav-link" href={BLOG_URL} target="_blank" rel="noopener noreferrer">
        <span className="grow">
          <Icon name="blog" /> Travelin' On blog
        </span>
        <Icon name="external" label="opens blog.itsallonesong.com" />
      </a>
      {pinned.map((t) => (
        <a key={t.id} className="nav-link pinned-link" href={safeUrl(t.url)!} target="_blank" rel="noopener noreferrer" title={t.url}>
          <span className="grow">
            <Icon name="link" /> {t.title}
          </span>
          <Icon name="external" label="opens in a new tab" />
        </a>
      ))}


      {sections.map((s) => (
        <Section
          key={s.title}
          title={s.title}
          count={s.lists.length}
          active={s.lists.some((l) => l.id === activeListId)}
          isOpen={openSection === s.title}
          onToggle={() => toggle(s.title)}
        >
          {s.lists.map((l) => (
            <NavLink
              key={l.id}
              route={{ view: 'list', listId: l.id, timeline: false }}
              label={l.visibility === 'family' ? l.name : <>{l.name} <Icon name={AUDIENCE_ICON[audienceOf(l)]} label={audienceLabel(audienceOf(l))} /></>}
              color={s.color || color(l)}
              count={openCount(l)}
            />
          ))}
          {s.lists.length === 0 && <p className="muted small">None yet</p>}
        </Section>
      ))}
      {isMember && (
        <button type="button" className="secondary small" onClick={() => editList(null)}>
          + New list
        </button>
      )}

      <Section
        title="Voting"
        count={boards.length}
        active={route.view === 'boards' || route.view === 'board'}
        isOpen={openSection === 'Voting'}
        onToggle={() => toggle('Voting')}
      >
        <NavLink route={{ view: 'boards' }} label="All boards" />
        {boards.map((b) => (
          <NavLink key={b.id} route={{ view: 'board', boardId: b.id }} label={b.name} />
        ))}
      </Section>
      <div className="nav-section">
        <button type="button" className="nav-link" onClick={onSettings}>
          <Icon name="settings" /> Settings
        </button>
        {isMember && <NavLink route={{ view: 'map' }} label={<><Icon name="map" /> Family map</>} />}
        <NavLink route={{ view: 'wall' }} label={<><Icon name="calendar" /> Wall display</>} />
        <NavLink route={{ view: 'help' }} label={<><Icon name="help" /> Help & about</>} />
      </div>
    </>
  )
}
