import { seeded } from '../utils/match3'
import { TILE_TYPES, runFlow, type Board, type Cell, type Port, type TileType } from './pipes'

export const MAX_PLAYERS = 4
export const HAND_SIZE = 5
export const BAG_EXTRA = 10

/** Stored as strings so Firestore holds them plainly: "" empty, "rock", or "type.rot.ownerIndex". */
export interface TurnGame {
  size: number
  players: string[]
  board: string[]
  /** Each player's tiles (types). */
  hands: Record<string, TileType[]>
  /** Spare tiles to swap for, drawn from the front. */
  bag: TileType[]
  /** Where each player's water comes in and goes out, as cell * 4 + side, in player order. */
  sources: number[]
  goals: number[]
  turn: string
  status: 'playing' | 'done'
  moves: number
  /** Turns passed in a row; everyone passing ends the game. */
  passes: number
}

export type Action =
  | { kind: 'place'; hand: number; cell: number; rot: number }
  | { kind: 'exchange'; hand: number }
  | { kind: 'remove'; cell: number }
  | { kind: 'swap'; hand: number; other: string; otherHand: number }
  | { kind: 'pass' }

const WEIGHTED: TileType[] = ['straight', 'straight', 'straight', 'curve', 'curve', 'curve', 'tee', 'weave', 'twin', 'wye', 'cross']
const port = (n: number): Port => ({ cell: Math.floor(n / 4), side: n % 4 })

function perimeter(size: number): number[] {
  const out: number[] = []
  for (let c = 0; c < size; c++) out.push(c * 4 + 0, ((size - 1) * size + c) * 4 + 2)
  for (let r = 0; r < size; r++) out.push(r * size * 4 + 3, (r * size + size - 1) * 4 + 1)
  return out
}

/** A new game, all of it decided by the seed: sources and goals on the edges, a few rocks, and everyone's tiles. */
export function newTurnGame(seed: number, size: number, players: string[]): TurnGame {
  const rnd = seeded(seed)
  const pick = <T,>(items: T[]) => items[Math.floor(rnd() * items.length)]
  const slots = perimeter(size).sort(() => rnd() - 0.5)
  const sources: number[] = []
  const goals: number[] = []
  const farApart = (a: number, b: number) => {
    const [pa, pb] = [port(a), port(b)]
    return Math.abs(Math.floor(pa.cell / size) - Math.floor(pb.cell / size)) + Math.abs((pa.cell % size) - (pb.cell % size)) >= size - 1
  }
  for (const _ of players) {
    const s = slots.shift()!
    const g = slots.findIndex((x) => farApart(s, x))
    sources.push(s)
    goals.push(slots.splice(g < 0 ? 0 : g, 1)[0])
  }
  const used = new Set([...sources, ...goals].map((n) => port(n).cell))
  const board = Array<string>(size * size).fill('')
  const free = Array.from({ length: size * size }, (_, i) => i).filter((i) => !used.has(i)).sort(() => rnd() - 0.5)
  for (const r of free.slice(0, size - 1)) board[r] = 'rock'
  const hands: Record<string, TileType[]> = {}
  for (const uid of players) hands[uid] = Array.from({ length: HAND_SIZE }, () => pick(WEIGHTED))
  const bag = Array.from({ length: BAG_EXTRA }, () => pick(WEIGHTED))
  return { size, players, board, hands, bag, sources, goals, turn: players[0], status: 'playing', moves: 0, passes: 0 }
}

export function toBoard(g: Pick<TurnGame, 'size' | 'board'>): Board {
  const cells: Cell[] = g.board.map((s) => {
    if (!s) return null
    if (s === 'rock') return 'rock'
    const [type, rot] = s.split('.')
    return TILE_TYPES.includes(type as TileType) ? { type: type as TileType, rot: Number(rot) } : null
  })
  return { size: g.size, cells }
}

export const ownerOf = (s: string): number => (s && s !== 'rock' ? Number(s.split('.')[2]) : -1)

/** How much of each player's water reaches their own goal right now (0–1), in player order. */
export function scores(g: TurnGame): number[] {
  const board = toBoard(g)
  return g.players.map((_, i) => runFlow(board, port(g.sources[i]), port(g.goals[i])).reached)
}

export function winners(g: TurnGame): string[] {
  const s = scores(g)
  const best = Math.max(...s)
  return g.players.filter((_, i) => Math.abs(s[i] - best) < 1e-9)
}

const nextPlayer = (g: TurnGame) => g.players[(g.players.indexOf(g.turn) + 1) % g.players.length]

/** What's left after a legal action by `uid`, or an error message. */
export function applyAction(g: TurnGame, uid: string, a: Action): TurnGame | string {
  if (g.status !== 'playing') return 'The game is over.'
  if (g.turn !== uid) return 'It is not your turn.'
  const me = g.players.indexOf(uid)
  const next: TurnGame = { ...g, board: [...g.board], hands: { ...g.hands, [uid]: [...g.hands[uid]] }, bag: [...g.bag] }
  const hand = next.hands[uid]
  let passed = false
  switch (a.kind) {
    case 'place': {
      const t = hand[a.hand]
      if (!t) return 'Pick a tile first.'
      if (next.board[a.cell] !== '') return 'That square is taken.'
      hand.splice(a.hand, 1)
      next.board[a.cell] = `${t}.${((a.rot % 4) + 4) % 4}.${me}`
      break
    }
    case 'exchange': {
      const t = hand[a.hand]
      if (!t || !next.bag.length) return 'No tile to exchange.'
      hand[a.hand] = next.bag.shift()!
      next.bag.push(t)
      break
    }
    case 'remove': {
      if (ownerOf(next.board[a.cell]) !== me) return 'You can only take back your own tiles.'
      hand.push(next.board[a.cell].split('.')[0] as TileType)
      next.board[a.cell] = ''
      break
    }
    case 'swap': {
      const other = g.hands[a.other]
      if (!other || a.other === uid) return 'Pick another player.'
      const mine = hand[a.hand], theirs = other[a.otherHand]
      if (!mine || !theirs) return 'Pick a tile from each hand.'
      hand[a.hand] = theirs
      next.hands[a.other] = [...other]
      next.hands[a.other][a.otherHand] = mine
      break
    }
    case 'pass':
      passed = true
      break
  }
  next.moves = g.moves + 1
  next.passes = passed ? g.passes + 1 : 0
  next.turn = nextPlayer(g)
  const noTiles = g.players.every((p) => next.hands[p].length === 0)
  const boardFull = !next.board.includes('')
  if (next.passes >= g.players.length || noTiles || boardFull) next.status = 'done'
  return next
}
