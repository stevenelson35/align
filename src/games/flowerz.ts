export const FLOWERZ_SIZE = 7
export const FLOWERZ_COLORS = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
export type FlowerzColor = typeof FLOWERZ_COLORS[number]
export type FlowerzCell = FlowerzColor | null

export interface FlowerzGame {
  cells: FlowerzCell[]
  queue: FlowerzColor[]
  level: number
  score: number
  moves: number
  over: boolean
  queued: number
  levelStarted: boolean
}

type Random = () => number

const randomColor = (random: Random, colors: readonly FlowerzColor[]): FlowerzColor =>
  colors[Math.floor(random() * colors.length)]

/** For a given level, return the colors available and queue size. */
function levelConfig(level: number): { colors: readonly FlowerzColor[]; queueSize: number } {
  const colorCount = Math.min(3 + Math.floor((level - 1) / 3), FLOWERZ_COLORS.length)
  const queueSize = 20 + (level - 1) * 3
  return { colors: FLOWERZ_COLORS.slice(0, colorCount), queueSize }
}

/** Generate a random queue of flowers for the level. */
function newQueue(level: number, random: Random): FlowerzColor[] {
  const { colors, queueSize } = levelConfig(level)
  return Array.from({ length: queueSize }, () => randomColor(random, colors))
}

/** Create an empty board with 5 initial flowers placed randomly. */
export function newFlowerzGame(random: Random = Math.random): FlowerzGame {
  const cells: FlowerzCell[] = Array(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
  const { colors } = levelConfig(1)
  
  // Randomly place 5 initial flowers to avoid immediate matches.
  let placed = 0
  while (placed < 5) {
    const idx = Math.floor(random() * cells.length)
    if (cells[idx] === null) {
      cells[idx] = randomColor(random, colors)
      placed++
    }
  }
  
  return {
    cells,
    queue: newQueue(1, random),
    level: 1,
    score: 0,
    moves: 0,
    over: false,
    queued: 0,
    levelStarted: false,
  }
}

/** Find horizontal matches of 3+ identical colors. */
export function findMatches(cells: FlowerzCell[]): number[] {
  const matched = new Set<number>()
  
  // Horizontal matches
  for (let r = 0; r < FLOWERZ_SIZE; r++) {
    for (let c = 0; c < FLOWERZ_SIZE; c++) {
      const idx = r * FLOWERZ_SIZE + c
      const color = cells[idx]
      if (!color) continue
      
      if (c === 0 || cells[r * FLOWERZ_SIZE + c - 1] !== color) {
        let count = 1
        while (c + count < FLOWERZ_SIZE && cells[r * FLOWERZ_SIZE + c + count] === color) count++
        if (count >= 3) {
          for (let i = 0; i < count; i++) matched.add(r * FLOWERZ_SIZE + c + i)
        }
      }
    }
  }
  
  // Vertical matches
  for (let c = 0; c < FLOWERZ_SIZE; c++) {
    for (let r = 0; r < FLOWERZ_SIZE; r++) {
      const idx = r * FLOWERZ_SIZE + c
      const color = cells[idx]
      if (!color) continue
      
      if (r === 0 || cells[(r - 1) * FLOWERZ_SIZE + c] !== color) {
        let count = 1
        while (r + count < FLOWERZ_SIZE && cells[(r + count) * FLOWERZ_SIZE + c] === color) count++
        if (count >= 3) {
          for (let i = 0; i < count; i++) matched.add((r + i) * FLOWERZ_SIZE + c)
        }
      }
    }
  }
  
  return [...matched]
}

/** Drop flowers from above to fill empty spaces, cascading until stable. */
export function cascade(cells: FlowerzCell[]): FlowerzCell[] {
  const result = [...cells]
  
  for (let col = 0; col < FLOWERZ_SIZE; col++) {
    const column: FlowerzColor[] = []
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      const cell = result[row * FLOWERZ_SIZE + col]
      if (cell !== null) column.push(cell)
    }
    
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      result[row * FLOWERZ_SIZE + col] = row < FLOWERZ_SIZE - column.length ? null : column[row - (FLOWERZ_SIZE - column.length)]
    }
  }
  
  return result
}

/** Check if a cell can accept a placement (empty and not over-full after cascade). */
export function canPlaceFlower(cells: FlowerzCell[], index: number): boolean {
  return index >= 0 && index < cells.length && cells[index] === null
}

/** Start the next level after current level is complete. */
export function nextLevel(game: FlowerzGame, random: Random = Math.random): FlowerzGame {
  const nextLevelNum = game.level + 1
  // Start with the existing board (flowers that weren't cleared)
  const cells = [...game.cells]
  const { colors } = levelConfig(nextLevelNum)
  
  // Add 5 new initial flowers to the now-current board
  let placed = 0
  while (placed < 5) {
    const idx = Math.floor(random() * cells.length)
    if (cells[idx] === null) {
      cells[idx] = randomColor(random, colors)
      placed++
    }
  }
  
  return {
    cells,
    queue: newQueue(nextLevelNum, random),
    level: nextLevelNum,
    score: game.score,
    moves: 0,
    over: false,
    queued: 0,
    levelStarted: false,
  }
}

export function placeFlower(game: FlowerzGame, index: number): FlowerzGame | null {
  if (game.over || !canPlaceFlower(game.cells, index) || game.queue.length === 0) return null
  
  let cells = [...game.cells]
  const flower = game.queue[0]
  const queue = game.queue.slice(1)
  
  cells[index] = flower
  
  // Clear matches repeatedly until stable (no gravity - cells stay where they are).
  let cleared = 0
  for (let iteration = 0; iteration < 10; iteration++) {
    const matches = findMatches(cells)
    if (!matches.length) break
    
    cleared += matches.length
    for (const idx of matches) cells[idx] = null
  }
  
  const newScore = game.score + cleared * 10
  const newMoves = game.moves + 1
  const isFull = !cells.includes(null)
  
  // Check if level is complete (all queued flowers placed).
  const levelComplete = queue.length === 0
  const over = levelComplete || (isFull && queue.length === 0)
  
  return {
    cells,
    queue,
    level: game.level,
    score: newScore,
    moves: newMoves,
    over,
    queued: game.queued + 1,
    levelStarted: true,
  }
}
