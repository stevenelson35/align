export const FLOWERZ_SIZE = 7
export const FLOWERZ_COLORS = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
export type FlowerzColor = typeof FLOWERZ_COLORS[number]
export type FlowerzCell = FlowerzColor | 'butterfly' | 'stone' | null

export interface FlowerzGame {
  cells: FlowerzCell[]
  queue: FlowerzCell[]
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

/** For a given level, return the colors available, queue size, and butterfly chance. */
function levelConfig(level: number): { colors: readonly FlowerzColor[]; queueSize: number; butterflyChance: number } {
  const colorCount = Math.min(3 + Math.floor((level - 1) / 3), FLOWERZ_COLORS.length)
  const queueSize = 20 + (level - 1) * 3
  const butterflyChance = Math.min(0.02 + (level - 1) * 0.005, 0.08) // 2%-8% chance
  return { colors: FLOWERZ_COLORS.slice(0, colorCount), queueSize, butterflyChance }
}

/** Get stone block positions for a level. */
function getStonePositions(level: number): Set<number> {
  const stones = new Set<number>()
  if (level === 1) return stones
  
  const center = 3 // Middle of 7x7 grid
  
  if (level === 2) {
    stones.add(center * FLOWERZ_SIZE + center)
  } else if (level === 3) {
    stones.add(0)
    stones.add(FLOWERZ_SIZE - 1)
    stones.add((FLOWERZ_SIZE - 1) * FLOWERZ_SIZE)
    stones.add((FLOWERZ_SIZE - 1) * FLOWERZ_SIZE + FLOWERZ_SIZE - 1)
  } else if (level === 4) {
    // Plus symbol: center and 4 adjacent
    stones.add(center * FLOWERZ_SIZE + center)
    stones.add((center - 1) * FLOWERZ_SIZE + center)
    stones.add((center + 1) * FLOWERZ_SIZE + center)
    stones.add(center * FLOWERZ_SIZE + center - 1)
    stones.add(center * FLOWERZ_SIZE + center + 1)
  } else {
    // Higher levels: combination of patterns
    stones.add(center * FLOWERZ_SIZE + center)
    stones.add((center - 1) * FLOWERZ_SIZE + center)
    stones.add((center + 1) * FLOWERZ_SIZE + center)
    stones.add(center * FLOWERZ_SIZE + center - 1)
    stones.add(center * FLOWERZ_SIZE + center + 1)
    if (level >= 5) {
      stones.add(0)
      stones.add(FLOWERZ_SIZE - 1)
    }
  }
  
  return stones
}

/** Generate a random queue of flowers and butterflies for the level. */
function newQueue(level: number, random: Random): FlowerzCell[] {
  const { colors, queueSize, butterflyChance } = levelConfig(level)
  return Array.from({ length: queueSize }, () => 
    random() < butterflyChance ? 'butterfly' : randomColor(random, colors)
  )
}

/** Create an empty board with 5 initial flowers placed randomly, plus stone blocks. */
export function newFlowerzGame(random: Random = Math.random): FlowerzGame {
  const cells: FlowerzCell[] = Array(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
  const { colors } = levelConfig(1)
  
  // Place stone blocks for the level
  const stones = getStonePositions(1)
  for (const idx of stones) {
    cells[idx] = 'stone'
  }
  
  // Randomly place 5 initial flowers to avoid immediate matches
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

/** Find horizontal and vertical matches of 3+ identical colors. */
export function findMatches(cells: FlowerzCell[]): number[] {
  const matched = new Set<number>()
  
  // Horizontal matches
  for (let r = 0; r < FLOWERZ_SIZE; r++) {
    for (let c = 0; c < FLOWERZ_SIZE; c++) {
      const idx = r * FLOWERZ_SIZE + c
      const cell = cells[idx]
      if (!cell || typeof cell !== 'string' || cell === 'butterfly' || cell === 'stone') continue
      
      if (c === 0 || cells[r * FLOWERZ_SIZE + c - 1] !== cell) {
        let count = 1
        while (c + count < FLOWERZ_SIZE) {
          const next = cells[r * FLOWERZ_SIZE + c + count]
          if (next !== cell) break
          count++
        }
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
      const cell = cells[idx]
      if (!cell || typeof cell !== 'string' || cell === 'butterfly' || cell === 'stone') continue
      
      if (r === 0 || cells[(r - 1) * FLOWERZ_SIZE + c] !== cell) {
        let count = 1
        while (r + count < FLOWERZ_SIZE) {
          const next = cells[(r + count) * FLOWERZ_SIZE + c]
          if (next !== cell) break
          count++
        }
        if (count >= 3) {
          for (let i = 0; i < count; i++) matched.add((r + i) * FLOWERZ_SIZE + c)
        }
      }
    }
  }
  
  return [...matched]
}

/** Calculate match bonus based on quantity matched. */
function getMatchBonus(count: number): number {
  if (count <= 3) return 0
  if (count === 4) return 50
  if (count === 5) return 150
  if (count === 6) return 300
  if (count === 7) return 500
  if (count === 8) return 750
  return 1000 // 9+
}

/** Drop flowers from above to fill empty spaces, cascading until stable. */
export function cascade(cells: FlowerzCell[]): FlowerzCell[] {
  const result = [...cells]
  
  for (let col = 0; col < FLOWERZ_SIZE; col++) {
    const column: FlowerzCell[] = []
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      const cell = result[row * FLOWERZ_SIZE + col]
      if (cell !== null && cell !== 'stone') column.push(cell)
    }
    
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      if (result[row * FLOWERZ_SIZE + col] === 'stone') continue
      result[row * FLOWERZ_SIZE + col] = row < FLOWERZ_SIZE - column.length ? null : column[row - (FLOWERZ_SIZE - column.length)]
    }
  }
  
  return result
}

/** Check if a cell can accept a placement (empty and not stone). */
export function canPlaceFlower(cells: FlowerzCell[], index: number): boolean {
  return index >= 0 && index < cells.length && cells[index] === null
}

/** Start the next level after current level is complete. */
export function nextLevel(game: FlowerzGame, random: Random = Math.random): FlowerzGame {
  const nextLevelNum = game.level + 1
  // Start with the existing board (flowers that weren't cleared)
  const cells = [...game.cells]
  const { colors } = levelConfig(nextLevelNum)
  
  // Add stone blocks for new level
  const stones = getStonePositions(nextLevelNum)
  for (const idx of stones) {
    cells[idx] = 'stone'
  }
  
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
  const queueItem = game.queue[0]
  const queue = game.queue.slice(1)
  const { colors } = levelConfig(game.level)
  
  // Handle butterfly: change queued item to a random color
  const toPlace = queueItem === 'butterfly' ? randomColor(() => Math.random(), colors) : queueItem
  
  cells[index] = toPlace
  
  // Clear matches repeatedly until stable
  let totalCleared = 0
  for (let iteration = 0; iteration < 10; iteration++) {
    const matches = findMatches(cells)
    if (!matches.length) break
    
    totalCleared += matches.length
    for (const idx of matches) cells[idx] = null
  }
  
  const bonus = getMatchBonus(totalCleared)
  const baseScore = totalCleared * 10
  const newScore = game.score + baseScore + bonus
  const newMoves = game.moves + 1
  const isFull = !cells.some((c, i) => c === null && cells[i] !== 'stone')
  
  // Check if level is complete (all queued flowers placed)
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

/** Get colors for current level. */
export function getLevelColors(level: number): readonly FlowerzColor[] {
  return levelConfig(level).colors
}
