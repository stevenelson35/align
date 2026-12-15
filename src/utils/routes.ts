import { SECTIONS } from './menu'
import { HELP_TOPICS, type HelpTopicId } from '../help/topics'
import { gameById } from '../games/catalog'

// Hash routes (/#/...) so Turbify's static hosting needs no rewrite rules (DESIGN.md §4).

export type Route =
  | { view: 'home' }
  | { view: 'mine' }
  | { view: 'family' }
  | { view: 'today' }
  /** Another day's view (today is `today`). */
  | { view: 'day'; day: string }
  | { view: 'work' }
  | { view: 'list'; listId: string; timeline: boolean; raceId?: string }
  | { view: 'boards' }
  /** A board; `itemId` opens one item's details (links in texts). */
  | { view: 'board'; boardId: string; itemId?: string }
  | { view: 'goals' }
  | { view: 'reveal' }
  | { view: 'games'; challengeId?: string; gameId?: string; day?: string; /** Playing through today's daily games (the bar). */ daily?: boolean }
  /** ✍ New blog post. */
  | { view: 'blog' }
  /** Favorite photos (psort). */
  | { view: 'photos'; browser?: boolean }
  /** The read-only wall display (a kitchen screen such as an Echo Show). */
  | { view: 'wall' }
  /** The calendar grid: a month or four weeks of day cells. */
  | { view: 'calendar' }
  /** Step-by-step learning paths with progress. */
  | { view: 'learn' }
  /** The family map (OwnTracks locations); `person` (a uid) centers it on them. */
  | { view: 'map'; person?: string }
  /** Help & about; `topic` scrolls to one section. */
  | { view: 'help'; topic?: HelpTopicId }
  | { view: 'goal'; goalId: string }
  /** A link to one task / item / note (e.g. in a text): opens it in its list. */
  | { view: 'task'; taskId: string }
  | { view: 'investment'; listId: string; symbol: string }
  /** Everyday phrases in other languages, with their flashcard sets. */
  | { view: 'languages' }
  /** The Daily as a page, all open (where Glider's "earn play time" links go). */
  | { view: 'daily' }
  /** The periodic table; `symbol` opens one element. */
  | { view: 'elements'; symbol?: string }
  /** Your Inbox (refactor phase 4). */
  | { view: 'inbox' }
  /** Everything in Align as a page (☰ on a phone). */
  | { view: 'library' }
  | { view: 'challenges'; raceId?: string }
  | { view: 'found-items' }
  /** One kind of list on its own page ("Gifts", "Notes"…: a section of the menu). */
  | { view: 'kind'; section: string }

export function parseRoute(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
  switch (parts[0]) {
    case 'all':
      return { view: 'home' }
    case 'mine':
    case 'family':
    case 'today':
    case 'work':
    case 'boards':
    case 'goals':
    case 'reveal':
    case 'blog':
    case 'wall':
    case 'calendar':
    case 'learn':
    case 'library':
    case 'inbox':
    case 'daily':
    case 'languages':
    case 'found-items':
      return { view: parts[0] }
    case 'challenges':
      return parts[1] ? { view: 'challenges', raceId: parts[1] } : { view: 'challenges' }
    case 'photos':
      return parts[1] === 'browse' ? { view: 'photos', browser: true } : { view: 'photos' }
    case 'map':
      return parts[1] ? { view: 'map', person: parts[1] } : { view: 'map' }
    case 'elements':
      return parts[1] ? { view: 'elements', symbol: parts[1] } : { view: 'elements' }
    case 'kind':
      if (parts[1] && SECTIONS.some((s) => s.title === parts[1])) return { view: 'kind', section: parts[1] }
      break
    case 'help':
      return HELP_TOPICS.some((t) => t.id === parts[1]) ? { view: 'help', topic: parts[1] as HelpTopicId } : { view: 'help' }
    case 'list':
      if (parts[1]) return parts[2] === 'race' && parts[3]
        ? { view: 'list', listId: parts[1], timeline: false, raceId: parts[3] }
        : { view: 'list', listId: parts[1], timeline: parts[2] === 'timeline' }
      break
    case 'board':
      if (parts[1]) return parts[2] ? { view: 'board', boardId: parts[1], itemId: parts[2] } : { view: 'board', boardId: parts[1] }
      break
    case 'task':
      if (parts[1]) return { view: 'task', taskId: parts[1] }
      break
    case 'investment':
      if (parts[1] && parts[2]) return { view: 'investment', listId: parts[1], symbol: parts[2] }
      break
    case 'goal':
      if (parts[1]) return { view: 'goal', goalId: parts[1] }
      break
    case 'games':
      if (parts[1] === 'daily' && !parts[2]) return { view: 'games', daily: true }
      if (parts[1] === 'daily' && parts[2]) return { view: 'games', gameId: parts[2], daily: true }
      if (parts[1] === 'play' && parts[2])
        return /^\d{4}-\d{2}-\d{2}$/.test(parts[3] ?? '') ? { view: 'games', gameId: parts[2], day: parts[3] } : { view: 'games', gameId: parts[2] }
      if (parts[1] && gameById(parts[1])) return { view: 'games', gameId: parts[1] }
      return parts[1] ? { view: 'games', challengeId: parts[1] } : { view: 'games' }
    case 'day':
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts[1] ?? '')) return { view: 'day', day: parts[1] }
      break
  }
  // Today is the start page.
  return { view: 'today' }
}

export function routeHash(route: Route): string {
  switch (route.view) {
    case 'home':
      return '#/all'
    case 'list':
      return `#/list/${encodeURIComponent(route.listId)}${route.raceId ? `/race/${encodeURIComponent(route.raceId)}` : route.timeline ? '/timeline' : ''}`
    case 'board':
      return `#/board/${encodeURIComponent(route.boardId)}${route.itemId ? `/${encodeURIComponent(route.itemId)}` : ''}`
    case 'task':
      return `#/task/${encodeURIComponent(route.taskId)}`
    case 'investment':
      return `#/investment/${encodeURIComponent(route.listId)}/${encodeURIComponent(route.symbol)}`
    case 'day':
      return `#/day/${route.day}`
    case 'goal':
      return `#/goal/${encodeURIComponent(route.goalId)}`
    case 'games':
      return route.challengeId ? `#/games/${encodeURIComponent(route.challengeId)}` : route.gameId ? `#/games/${route.daily ? 'daily' : 'play'}/${encodeURIComponent(route.gameId)}${route.day ? `/${route.day}` : ''}` : route.daily ? '#/games/daily' : '#/games'
    case 'challenges':
      return route.raceId ? `#/challenges/${encodeURIComponent(route.raceId)}` : '#/challenges'
    case 'photos':
      return route.browser ? '#/photos/browse' : '#/photos'
    case 'help':
      return route.topic ? `#/help/${route.topic}` : '#/help'
    case 'map':
      return route.person ? `#/map/${encodeURIComponent(route.person)}` : '#/map'
    case 'elements':
      return route.symbol ? `#/elements/${encodeURIComponent(route.symbol)}` : '#/elements'
    case 'kind':
      return `#/kind/${encodeURIComponent(route.section)}`
    default:
      return `#/${route.view}`
  }
}
