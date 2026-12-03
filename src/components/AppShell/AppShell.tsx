import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AppContext, type PanelMode, type AppState, type PendingShift } from '../../context/AppContext'
import { useData } from '../../hooks/useApp'
import { useHashRoute } from '../../hooks/useHashRoute'
import type { Household, HouseholdMember, List } from '../../types'
import { canEditTask, type Shareable } from '../../utils/tasks'
import { ChatPanel } from '../Chat/ChatPanel'
import { GoalCelebrations } from '../Goals/GoalCelebrations'
import { SparksKeeper } from '../Goals/SparksKeeper'
import { RevealFinale } from '../Rewards/RevealFinale'
import { Celebrations } from '../UI/Celebrations'
import { ShiftDialog } from '../Dependencies/ShiftDialog'
import { ListEditor } from '../Tasks/ListEditor'
import { ItemDetails } from '../Tasks/ItemDetails'
import { TaskDetails } from '../Tasks/TaskDetails'
import { AppSkeleton } from './AppSkeleton'
import { SearchDialog } from './SearchDialog'
import { SettingsDialog } from './SettingsDialog'
import { MainView } from './MainView'
import { PageBar } from '../UI/PageBar'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { routeHash } from '../../utils/routes'
import { MENU_OPEN_KEY, MENU_SCROLL_KEY } from '../../utils/menu'
import { InboxProvider } from '../../context/InboxProvider'
import { claimDevice } from '../../firebase/places'
import { InboxBanner } from '../Inbox/InboxBanner'
import { WallView } from '../Wall/WallView'

interface Props {
  uid: string
  household: Household
  member: HouseholdMember
}

export function AppShell({ uid, household, member }: Props) {
  const data = useData()
  // Notifications on this phone follow whoever signs in on it (people who switch logins on one phone).
  useEffect(() => {
    if (!member.bot) void claimDevice(uid).catch(() => undefined)
  }, [uid, member.bot])
  const [route, navigate] = useHashRoute()
  const [selectedTaskId, selectTask] = useState<string | null>(null)
  const [shift, proposeShift] = useState<PendingShift | null>(null)
  const [listEditor, setListEditor] = useState<{ list: List | null; kind?: List['kind']; onCreated?: (id: string) => void } | null>(null)
  const [chat, setChat] = useState<{ open: boolean; draft: string; key: number }>({ open: false, draft: '', key: 0 })
  // On a wide screen the menu is pinned at the left by default (no overlap); unpinned, it floats over the page.
  // Pinned, ☰ hides or shows it. Both choices are remembered on this device.
  const [pinned, setPinned] = useState(() => localStorage.getItem('align.menuPinned') !== '0')
  const [pinnedHidden, setPinnedHidden] = useState(() => localStorage.getItem('align.menuHidden') === '1')
  const [floatOpen, setFloatOpen] = useState(false)
  const sidebarOpen = pinned ? !pinnedHidden : floatOpen
  const toggleMenu = () => {
    if (pinned) {
      localStorage.setItem('align.menuHidden', pinnedHidden ? '0' : '1')
      setPinnedHidden(!pinnedHidden)
    } else setFloatOpen((o) => !o)
  }
  const togglePin = () => {
    localStorage.setItem('align.menuPinned', pinned ? '0' : '1')
    localStorage.removeItem('align.menuHidden')
    setPinnedHidden(false)
    setFloatOpen(false)
    setPinned(!pinned)
  }
  // Settings belongs to the page it was opened on: going to another page (e.g. "More in Help" in a tip) closes it.
  const [settingsOpen, setSettingsOpen] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [textingId, setTextingId] = useState<string | null>(null)
  // How the entry panel opens (openEntry), and a counter so opening the same entry in a new mode starts fresh.
  const [panel, setPanel] = useState<{ mode: PanelMode; n: number }>({ mode: 'view', n: 0 })
  // The breadcrumb's "Menu" / "Links": open the menu with that section expanded. The menu reads its open section
  // when it mounts, so it's stored and the menu remounted.
  const [menuKey, setMenuKey] = useState(0)
  // On a phone the menu is the Library page; on a wide screen it opens over the page.
  const narrow = useNarrow()
  const openMenu = useCallback((section?: string) => {
    if (section) {
      localStorage.setItem(MENU_OPEN_KEY, section)
      sessionStorage.setItem(MENU_SCROLL_KEY, section) // the menu scrolls it to the top when it opens
    }
    setMenuKey((k) => k + 1)
    if (narrow) navigate({ view: 'library' })
    else if (pinned) {
      localStorage.removeItem('align.menuHidden')
      setPinnedHidden(false)
    } else setFloatOpen(true)
  }, [narrow, navigate, pinned])
  const openSettings = useCallback(() => {
    setFloatOpen(false)
    setSettingsOpen(routeHash(route))
  }, [route])

  const canEdit = useCallback((t: Shareable) => canEditTask(t, uid, member.role), [uid, member.role])
  const openChat = useCallback((draft = '') => setChat((c) => ({ open: true, draft, key: c.key + 1 })), [])
  const go = useCallback(
    (r: AppState['route']) => {
      setFloatOpen(false)
      selectTask(null) // on a phone the task panel covers the page, so a new view must not open behind it
      navigate(r)
    },
    [navigate],
  )

  // A link to one task (#/task/<id>, e.g. from a text) shows its list with that task open. Derived, not stored:
  // picking another task or closing the panel moves to the plain list address.
  const linked =
    route.view === 'task' ? (data.tasks.find((t) => t.id === route.taskId) ?? data.listItems.find((t) => t.id === route.taskId)) : undefined
  const shownTaskId = linked ? linked.id : selectedTaskId
  const choose = useCallback(
    (id: string | null) => {
      if (route.view === 'task') navigate(linked ? { view: 'list', listId: linked.listId, timeline: false } : { view: 'today' })
      selectTask(id)
      setTextingId(null)
      setPanel((p) => ({ mode: 'view', n: p.n + 1 }))
    },
    [route.view, linked, navigate],
  )
  const openEntry = useCallback(
    (id: string, mode: PanelMode = 'view') => {
      choose(id)
      setPanel((p) => ({ mode, n: p.n + 1 }))
    },
    [choose],
  )
  const textAbout = useCallback(
    (id: string) => {
      choose(id)
      setTextingId(id)
    },
    [choose],
  )

  const app = useMemo<AppState>(
    () => ({
      uid,
      household,
      member,
      isMember: member.role === 'member',
      canPlay: (member.role === 'member' || member.role === 'viewer') && !member.bot,
      route,
      navigate: go,
      selectedTaskId: shownTaskId,
      selectTask: choose,
      textAbout,
      openEntry,
      panelMode: panel.mode,
      textingId,
      openSettings,
      openMenu,
      proposeShift,
      editList: (list, kind, onCreated) => setListEditor({ list, kind, onCreated }),
      canEdit,
      openChat,
    }),
    [uid, household, member, route, go, shownTaskId, choose, textAbout, openEntry, panel.mode, textingId, openSettings, openMenu, canEdit, openChat],
  )

  const selectedTask = data.tasks.find((t) => t.id === shownTaskId)
  const selectedItem = selectedTask ? undefined : data.listItems.find((t) => t.id === shownTaskId)
  const selectedItemList = selectedItem && data.lists.find((l) => l.id === selectedItem.listId)

  // Keyboard shortcuts (desktop): "/" search, "n" new task (chat quick add), "t" today. Not while typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (e.key === '/') {
        e.preventDefault()
        setSearchOpen(true)
      } else if (e.key === 'n' && member.role === 'member') {
        e.preventDefault()
        openChat('add task ')
      } else if (e.key === 't') {
        go({ view: 'today' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, openChat, member.role])

  // A new page starts at the top (picking a list lower down the menu used to leave you scrolled down).
  const mainRef = useRef<HTMLElement>(null)
  // Moving between Help topics stays on the same page (it scrolls to the topic itself).
  const pageKey = route.view === 'task' ? 'task' : route.view === 'help' ? 'help' : route.view === 'elements' ? 'elements' : JSON.stringify(route)
  useEffect(() => {
    window.scrollTo(0, 0)
    mainRef.current?.scrollTo?.(0, 0)
  }, [pageKey])
  const pageCrumbs =
    route.view === 'boards' ? (
      <span aria-current="page">All boards</span>
    ) : route.view === 'board' ? (
      <>
        <button type="button" className="link" onClick={() => go({ view: 'boards' })}>
          All boards
        </button>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{data.boards.find((board) => board.id === route.boardId)?.name ?? 'Voting board'}</span>
      </>
    ) : undefined

  // Escape closes the desktop menu, like clicking outside it.
  useEffect(() => {
    if (!sidebarOpen || pinned) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFloatOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sidebarOpen, pinned])

  // The wall display fills the screen on its own: no top bar, menu or panels.
  if (route.view === 'wall') {
    return <AppContext.Provider value={app}>{data.loaded ? <WallView /> : <AppSkeleton note="Loading…" />}</AppContext.Provider>
  }

  return (
    <AppContext.Provider value={app}>
      <InboxProvider uid={uid}>
      <div className="app-shell">
        <InboxBanner />
        <TopBar
          member={member}
          onInbox={() => go({ view: 'inbox' })}
          onHome={() => go({ view: 'today' })}
          onMenu={() => (!narrow ? toggleMenu() : route.view !== 'library' ? go({ view: 'library' }) : window.history.length > 1 ? window.history.back() : go({ view: 'today' }))}
          menuOpen={narrow ? route.view === 'library' : sidebarOpen}
          onChat={() => setChat((c) => ({ ...c, open: !c.open }))}
          onSettings={openSettings}
          onSearch={() => setSearchOpen(true)}
        />
        <div className="app-body">
          {!narrow && <Sidebar key={menuKey} open={sidebarOpen} pinned={pinned} onTogglePin={togglePin} onSettings={openSettings} />}
          {sidebarOpen && !pinned && !narrow && <div className="sidebar-backdrop" onClick={() => setFloatOpen(false)} aria-hidden="true" />}
          <main className="main-panel" ref={mainRef}>
            {data.error && (
              <p className="error card">
                Couldn't load data: {data.error}{' '}
                <button type="button" className="secondary small" onClick={() => window.location.reload()}>
                  Reload
                </button>
              </p>
            )}
            {/* Every page but Home gets a way back Home (list pages put it beside their breadcrumb). */}
            {/* The Library has its own header that stays at the top, with ↩ Home in it. */}
            {data.loaded && !['today', 'list', 'task', 'library'].includes(route.view) && (
              <PageBar crumbs={pageCrumbs} hideGames={route.view === 'calendar'} back={route.view === 'games' && route.gameId === 'hangman'
                ? { label: 'Games', onClick: () => go({ view: 'games' }) } : undefined} />
            )}
            {data.loaded ? (
              <>
                <MainView />
              </>
            ) : <AppSkeleton note="Step 4 of 4: loading your lists…" />}
          </main>
          {selectedTask && (
            <aside className="right-panel">
              {/* Re-keyed on each open so the requested panel mode starts fresh. */}
              <TaskDetails key={`${selectedTask.id}:${panel.n}`} task={selectedTask} />
            </aside>
          )}
          {selectedItem && selectedItemList && (
            <aside className="right-panel">
              <ItemDetails key={`${selectedItem.id}:${panel.n}`} item={selectedItem} list={selectedItemList} />
            </aside>
          )}
        </div>
        {chat.open && <ChatPanel key={chat.key} initialDraft={chat.draft} onClose={() => setChat((c) => ({ ...c, open: false }))} />}
        {shift && <ShiftDialog shift={shift} onClose={() => proposeShift(null)} />}
        {listEditor && <ListEditor list={listEditor.list} kind={listEditor.kind} onCreated={listEditor.onCreated} onClose={() => setListEditor(null)} />}
        {settingsOpen === routeHash(route) && <SettingsDialog onClose={() => setSettingsOpen(null)} />}
        {searchOpen && <SearchDialog onClose={() => setSearchOpen(false)} />}
        {data.loaded && <GoalCelebrations />}
        {data.loaded && app.isMember && <SparksKeeper />}
        {data.loaded && app.isMember && <RevealFinale />}
        <Celebrations />
      </div>
      </InboxProvider>
    </AppContext.Provider>
  )
}

/** Phone-width (the layout's breakpoint), live as the window resizes or the phone unfolds. */
function useNarrow() {
  const query = '(max-width: 760px)'
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const on = () => setNarrow(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return narrow
}
