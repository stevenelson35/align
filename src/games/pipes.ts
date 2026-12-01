import { seeded } from '../utils/match3'

/** Sides of a tile, clockwise from the top. */
export type Side = 0 | 1 | 2 | 3
export const DELTA: [number, number][] = [[-1, 0], [0, 1], [1, 0], [0, -1]]
export const opposite = (s: number) => (s + 2) % 4

/**
 * Each tile is a list of links: water entering any side of a link leaves by the link's other sides (a tee splits it,
 * a "weave" is two links that cross without touching).
 */
export const TILE_LINKS = {
  straight: [[0, 2]],
  curve: [[0, 1]],
  tee: [[0, 1, 2]],
  cross: [[0, 1, 2, 3]],
  weave: [[0, 2], [1, 3]],
  twin: [[0, 1], [2, 3]],
  wye: [[0, 1], [0, 3]],
} as const satisfies Record<string, readonly (readonly number[])[]>
export type TileType = keyof typeof TILE_LINKS
export const TILE_TYPES = Object.keys(TILE_LINKS) as TileType[]
export const TILE_NAMES: Record<TileType, string> = {
  straight: 'Straight', curve: 'Curve', tee: 'Split (T)', cross: 'Four-way', weave: 'Crossover', twin: 'Two curves', wye: 'Fork from top',
}

export interface Placed { type: TileType; rot: number }
export type Cell = Placed | 'rock' | null
export interface Board { size: number; cells: Cell[] }
/** Water coming in through `side` of `cell` (the outside edge for a source). */
export interface Port { cell: number; side: number }

export const linksOf = (p: Placed): number[][] => TILE_LINKS[p.type].map((link) => link.map((s) => (s + p.rot) % 4))
export const isPlaced = (c: Cell): c is Placed => !!c && c !== 'rock'
const key = (cell: number, side: number) => cell * 4 + side

export function neighbor(size: number, cell: number, side: number): number | null {
  const r = Math.floor(cell / size) + DELTA[side][0]
  const c = (cell % size) + DELTA[side][1]
  return r < 0 || c < 0 || r >= size || c >= size ? null : r * size + c
}

export interface Flow {
  /** Volume of water that has entered each (cell, side), keyed cell * 4 + side. */
  entries: Record<number, number>
  frontier: { cell: number; side: number; vol: number }[]
  reached: number
  leaked: number
  steps: number
}

/** Water of volume 1 arrives at `source`; into nothing (an empty cell, a rock, a wall) it just leaks. */
export function startFlow(board: Board, source: Port): Flow {
  const flow: Flow = { entries: {}, frontier: [], reached: 0, leaked: 0, steps: 0 }
  const cell = board.cells[source.cell]
  if (isPlaced(cell) && linksOf(cell).some((l) => l.includes(source.side))) {
    flow.entries[key(source.cell, source.side)] = 1
    flow.frontier.push({ cell: source.cell, side: source.side, vol: 1 })
  } else flow.leaked = 1
  return flow
}

/** Water moves on through one more tile. Where a tile splits it, the volume splits evenly. */
export function stepFlow(board: Board, flow: Flow, goal: Port): Flow {
  const next: Flow = { entries: { ...flow.entries }, frontier: [], reached: flow.reached, leaked: flow.leaked, steps: flow.steps + 1 }
  for (const { cell, side, vol } of flow.frontier) {
    const tile = board.cells[cell]
    if (!isPlaced(tile)) { next.leaked += vol; continue }
    const exits = [...new Set(linksOf(tile).filter((l) => l.includes(side)).flatMap((l) => l.filter((s) => s !== side)))]
    if (!exits.length) { next.leaked += vol; continue }
    for (const e of exits) {
      const v = vol / exits.length
      const to = neighbor(board.size, cell, e)
      if (to === null) {
        if (cell === goal.cell && e === goal.side) next.reached += v
        else next.leaked += v
        continue
      }
      const target = board.cells[to]
      const back = opposite(e)
      if (!isPlaced(target) || !linksOf(target).some((l) => l.includes(back)) || next.entries[key(to, back)] !== undefined) {
        next.leaked += v
        continue
      }
      next.entries[key(to, back)] = v
      next.frontier.push({ cell: to, side: back, vol: v })
    }
  }
  return next
}

export const flowDone = (flow: Flow) => flow.frontier.length === 0

/** Let the water run until it has all arrived or leaked. */
export function runFlow(board: Board, source: Port, goal: Port): Flow {
  let flow = startFlow(board, source)
  for (let i = 0; i < board.size * board.size * 4 + 4 && !flowDone(flow); i++) flow = stepFlow(board, flow, goal)
  return flow
}

/** Which of a tile's links hold water (parallel to TILE_LINKS[type]; unrotated). */
export function wetLinks(p: Placed, cell: number, flow: Flow): boolean[] {
  return TILE_LINKS[p.type].map((link) => link.some((s) => flow.entries[key(cell, (s + p.rot) % 4)] !== undefined))
}

/** Count cycles in the wet pipe network, keeping a crossover's separate pipes separate. */
export function wetNetwork(board: Board, flow: Flow): { tiles: number; loops: number } {
  const parents: number[] = []
  const sides: Record<number, number> = {}
  let tiles = 0
  let loops = 0
  const find = (n: number): number => {
    while (parents[n] !== n) n = parents[n]
    return n
  }
  const join = (a: number, b: number) => {
    const rootA = find(a), rootB = find(b)
    if (rootA === rootB) return false
    parents[rootA] = rootB
    return true
  }
  board.cells.forEach((tile, cell) => {
    if (!isPlaced(tile)) return
    const wet = wetLinks(tile, cell, flow)
    if (!wet.some(Boolean)) return
    tiles++
    linksOf(tile).forEach((link, i) => {
      if (!wet[i]) return
      const node = parents.length
      parents.push(node)
      for (const side of link) {
        const k = key(cell, side)
        if (sides[k] !== undefined) join(node, sides[k])
        else sides[k] = node
      }
    })
  })
  for (const [k, node] of Object.entries(sides)) {
    const cell = Math.floor(Number(k) / 4), side = Number(k) % 4
    const other = neighbor(board.size, cell, side)
    if (other === null || other <= cell) continue
    const otherKey = key(other, opposite(side))
    if (sides[otherKey] === undefined) continue
    if (flow.entries[Number(k)] === undefined && flow.entries[otherKey] === undefined) continue
    if (!join(node, sides[otherKey])) loops++
  }
  return { tiles, loops }
}

/** Points are awarded only for a completed run that delivers water to the goal. */
export function soloScore(board: Board, flow: Flow, elapsedMs: number) {
  const { tiles, loops } = wetNetwork(board, flow)
  const water = Math.round(flow.reached * 1000)
  const route = tiles * 10
  const loopBonus = loops * 100
  const time = Math.max(0, 300 - Math.floor(Math.max(0, elapsedMs) / 1000) * 2)
  return {
    tiles, loops, water, route, loopBonus, time,
    total: flowDone(flow) && flow.reached > 0 ? water + route + loopBonus + time : 0,
  }
}

// ---- Solo puzzles ----

export interface Puzzle {
  size: number
  board: Board
  source: Port
  goal: Port
  /** Tiles you can place (any order, any spot). */
  hand: TileType[]
  /** The starting pipe, where the water comes in. */
  startCell: number
  /** One way to solve it (cell → tile), for tests and hints. */
  solution: Record<number, Placed>
}

/** The rotation that makes `type` link both sides, or undefined. */
export function rotationFor(type: TileType, a: number, b: number): number | undefined {
  return [0, 1, 2, 3].find((rot) => linksOf({ type, rot }).some((l) => l.includes(a) && l.includes(b)))
}

function shuffle<T>(items: T[], rnd: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** A random self-avoiding route from the left edge to the right edge, as cell indexes. */
function randomRoute(size: number, rnd: () => number, minLen: number): number[] {
  const startRow = Math.floor(rnd() * size)
  for (let attempt = 0; attempt < 200; attempt++) {
    const path = [startRow * size]
    const seen = new Set(path)
    const walk = (): boolean => {
      const cell = path[path.length - 1]
      if (cell % size === size - 1 && path.length >= minLen) return true
      if (path.length > size * size * 0.6) return false
      for (const side of shuffle([0, 1, 2, 3], rnd)) {
        const to = neighbor(size, cell, side)
        if (to === null || seen.has(to)) continue
        path.push(to); seen.add(to)
        if (walk()) return true
        path.pop(); seen.delete(to)
      }
      return false
    }
    if (walk()) return path
  }
  return Array.from({ length: size }, (_, c) => startRow * size + c)
}

const sideBetween = (size: number, from: number, to: number) => DELTA.findIndex(([dr, dc]) => Math.floor(from / size) + dr === Math.floor(to / size) && (from % size) + dc === to % size)

const EXTRAS: TileType[] = ['tee', 'wye', 'weave', 'twin', 'cross', 'straight', 'curve']

/** A puzzle that can be solved: a hidden route, the tiles it needs, and a few spare ones (some tricky). */
export function makePuzzle(seed: number, size = 6): Puzzle {
  const rnd = seeded(seed)
  const route = randomRoute(size, rnd, size + 2)
  const sides = route.map((cell, i) => ({
    inSide: i === 0 ? 3 : sideBetween(size, cell, route[i - 1]),
    outSide: i === route.length - 1 ? 1 : sideBetween(size, cell, route[i + 1]),
  }))
  const types: TileType[] = sides.map(({ inSide, outSide }) => (opposite(inSide) === outSide ? 'straight' : 'curve'))
  const turns = Math.floor(rnd() * 4)
  // Turn the whole puzzle a quarter turn at a time, so the water can come from any edge.
  const rotCell = (cell: number) => { const r = Math.floor(cell / size), c = cell % size; return c * size + (size - 1 - r) }
  let cells = route
  for (let t = 0; t < turns; t++) cells = cells.map(rotCell)
  const sideTurn = (s: number) => (s + turns) % 4
  const startCell = cells[0]
  const board: Board = { size, cells: Array<Cell>(size * size).fill(null) }
  const startSide = sideTurn(sides[0].inSide)
  board.cells[startCell] = { type: types[0], rot: rotationFor(types[0], startSide, sideTurn(sides[0].outSide))! }
  const solution: Record<number, Placed> = {}
  cells.forEach((cell, i) => { solution[cell] = { type: types[i], rot: rotationFor(types[i], sideTurn(sides[i].inSide), sideTurn(sides[i].outSide))! } })
  const rocks = shuffle(Array.from({ length: size * size }, (_, i) => i).filter((i) => !cells.includes(i)), rnd).slice(0, Math.floor(size / 2))
  for (const r of rocks) board.cells[r] = 'rock'
  const extras = Array.from({ length: Math.max(3, Math.floor(route.length / 2)) }, () => EXTRAS[Math.floor(rnd() * EXTRAS.length)])
  return {
    size,
    board,
    source: { cell: startCell, side: startSide },
    goal: { cell: cells[cells.length - 1], side: sideTurn(1) },
    hand: shuffle([...types.slice(1), ...extras], rnd),
    startCell,
    solution,
  }
}
