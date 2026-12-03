export const FLOWERZ_SIZE = 7
export const FLOWERZ_COLORS = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
export type FlowerzColor = typeof FLOWERZ_COLORS[number]
export type FlowerzCell = FlowerzColor | { type: 'butterfly'; color: FlowerzColor } | 'stone' | null

export interface FlowerzGame {
  cells: FlowerzCell[]
  centers: (FlowerzColor | null)[]  // Center color for each cell, parallel to cells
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

/** Get stone block positions for a level.
 * Caps stone density to ensure board remains playable: stones should not exceed 40% of board.
 */
function getStonePositions(level: number): Set<number> {
  const stones = new Set<number>()
  if (level === 1) return stones
  
  const center = 3 // Middle of 7x7 grid
  const maxStones = Math.floor((FLOWERZ_SIZE * FLOWERZ_SIZE) * 0.4) // Max 40% stones to stay playable
  
  if (level === 2) {
    // Level 2: single center stone
    stones.add(center * FLOWERZ_SIZE + center)
  } else if (level === 3) {
    // Level 3: three stones in each corner
    addCornerTriangle(stones, 0, 0) // Top-left
    addCornerTriangle(stones, 0, FLOWERZ_SIZE - 1) // Top-right
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, 0) // Bottom-left
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1) // Bottom-right
  } else if (level === 4) {
    // Level 4: three stones in each corner + center stone
    addCornerTriangle(stones, 0, 0)
    addCornerTriangle(stones, 0, FLOWERZ_SIZE - 1)
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, 0)
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1)
    stones.add(center * FLOWERZ_SIZE + center)
  } else if (level === 5) {
    // Level 5: three stones in each corner + center plus
    addCornerTriangle(stones, 0, 0)
    addCornerTriangle(stones, 0, FLOWERZ_SIZE - 1)
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, 0)
    addCornerTriangle(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1)
    addPlusPattern(stones, center, center)
  } else if (level === 6) {
    // Level 6: use corner triangles instead of rings to keep density down
    addCornerRing(stones, 0, 0) // Top-left
    addCornerRing(stones, 0, FLOWERZ_SIZE - 1) // Top-right
    addCornerRing(stones, FLOWERZ_SIZE - 1, 0) // Bottom-left
    addCornerRing(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1) // Bottom-right
  } else if (level === 7) {
    // Level 7: corner rings + center
    addCornerRing(stones, 0, 0)
    addCornerRing(stones, 0, FLOWERZ_SIZE - 1)
    addCornerRing(stones, FLOWERZ_SIZE - 1, 0)
    addCornerRing(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1)
    stones.add(center * FLOWERZ_SIZE + center)
  } else if (level === 8) {
    // Level 8: corner rings + center plus
    addCornerRing(stones, 0, 0)
    addCornerRing(stones, 0, FLOWERZ_SIZE - 1)
    addCornerRing(stones, FLOWERZ_SIZE - 1, 0)
    addCornerRing(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1)
    addPlusPattern(stones, center, center)
  } else {
    // Higher levels: same pattern but cap density
    addCornerRing(stones, 0, 0)
    addCornerRing(stones, 0, FLOWERZ_SIZE - 1)
    addCornerRing(stones, FLOWERZ_SIZE - 1, 0)
    addCornerRing(stones, FLOWERZ_SIZE - 1, FLOWERZ_SIZE - 1)
    addPlusPattern(stones, center, center)
  }
  
  // Cap stone density at 40% to ensure playability
  if (stones.size > maxStones) {
    // Convert to array, sort by distance from center, and keep the closest ones
    const stoneArray = Array.from(stones)
    stoneArray.sort((a, b) => {
      const aRow = Math.floor(a / FLOWERZ_SIZE), aCol = a % FLOWERZ_SIZE
      const bRow = Math.floor(b / FLOWERZ_SIZE), bCol = b % FLOWERZ_SIZE
      const aDist = Math.abs(aRow - center) + Math.abs(aCol - center)
      const bDist = Math.abs(bRow - center) + Math.abs(bCol - center)
      return aDist - bDist
    })
    return new Set(stoneArray.slice(0, maxStones))
  }
  
  return stones
}

/** Add a triangular pattern of 3 stones pointing inward from a corner */
function addCornerTriangle(stones: Set<number>, cornerRow: number, cornerCol: number): void {
  // Add the corner itself
  stones.add(cornerRow * FLOWERZ_SIZE + cornerCol)
  
  // Add the two adjacent cells (along the edges, not diagonal)
  const directions = cornerRow === 0 ? (cornerCol === 0 ? [[0, 1], [1, 0]] : [[0, -1], [1, 0]]) : (cornerCol === 0 ? [[0, 1], [-1, 0]] : [[0, -1], [-1, 0]])
  for (const [dr, dc] of directions) {
    const r = cornerRow + dr
    const c = cornerCol + dc
    if (r >= 0 && r < FLOWERZ_SIZE && c >= 0 && c < FLOWERZ_SIZE) {
      stones.add(r * FLOWERZ_SIZE + c)
    }
  }
}

/** Add a plus/cross pattern: center + 4 adjacent cells */
function addPlusPattern(stones: Set<number>, centerRow: number, centerCol: number): void {
  stones.add(centerRow * FLOWERZ_SIZE + centerCol)
  if (centerRow > 0) stones.add((centerRow - 1) * FLOWERZ_SIZE + centerCol)
  if (centerRow < FLOWERZ_SIZE - 1) stones.add((centerRow + 1) * FLOWERZ_SIZE + centerCol)
  if (centerCol > 0) stones.add(centerRow * FLOWERZ_SIZE + (centerCol - 1))
  if (centerCol < FLOWERZ_SIZE - 1) stones.add(centerRow * FLOWERZ_SIZE + (centerCol + 1))
}

/** Add a ring of 7 stones at a corner (3 on each edge + 1 corner) */
function addCornerRing(stones: Set<number>, cornerRow: number, cornerCol: number): void {
  // Add corner itself
  stones.add(cornerRow * FLOWERZ_SIZE + cornerCol)
  
  // Add 3 along row edge
  const rowDir = cornerRow === 0 ? 1 : -1
  for (let i = 1; i <= 3; i++) {
    const r = cornerRow + rowDir * i
    if (r >= 0 && r < FLOWERZ_SIZE) {
      stones.add(r * FLOWERZ_SIZE + cornerCol)
    }
  }
  
  // Add 3 along column edge
  const colDir = cornerCol === 0 ? 1 : -1
  for (let i = 1; i <= 3; i++) {
    const c = cornerCol + colDir * i
    if (c >= 0 && c < FLOWERZ_SIZE) {
      stones.add(cornerRow * FLOWERZ_SIZE + c)
    }
  }
}

/** Generate a random queue of flowers and butterflies for the level. */
function newQueue(level: number, random: Random): FlowerzCell[] {
  const { colors, queueSize, butterflyChance } = levelConfig(level)
  return Array.from({ length: queueSize }, () => 
    random() < butterflyChance ? { type: 'butterfly', color: randomColor(random, colors) } : randomColor(random, colors)
  )
}

/** Create an empty board with 5 initial flowers placed randomly, plus stone blocks. */
export function newFlowerzGame(random: Random = Math.random): FlowerzGame {
  const cells: FlowerzCell[] = Array(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
  const centers: (FlowerzColor | null)[] = Array(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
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
      // 30% chance for a flower to have a different center color
      if (random() < 0.3) {
        const otherColors = FLOWERZ_COLORS.filter(c => c !== cells[idx])
        centers[idx] = randomColor(random, otherColors as readonly FlowerzColor[])
      }
      placed++
    }
  }
  
  return {
    cells,
    centers,
    queue: newQueue(1, random),
    level: 1,
    score: 0,
    moves: 0,
    over: false,
    queued: 0,
    levelStarted: false,
  }
}

/** Find horizontal and vertical matches of 3+ identical petal colors. Returns matched indices and their center colors. */
export function findMatches(cells: FlowerzCell[], centers: (FlowerzColor | null)[]): { indices: number[]; centerColors: Map<number, FlowerzColor> } {
  const matched = new Set<number>()
  const centerColors = new Map<number, FlowerzColor>()
  const visited = new Set<number>()
  
  // Helper to get petal color
  const getPetalColor = (cell: FlowerzCell): FlowerzColor | null => {
    if (!cell || cell === 'stone') return null
    if (typeof cell === 'object' && cell.type === 'butterfly') return null
    if (typeof cell === 'string') return cell
    return null
  }
  
  // Check if a region has 3+ flowers in a continuous row or column
  const regionHasLine = (region: Set<number>, color: FlowerzColor): Set<number> => {
    const matchedInRegion = new Set<number>()
    
    // Check rows
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      let consecutive = 0
      let consecutiveIndices: number[] = []
      
      for (let col = 0; col < FLOWERZ_SIZE; col++) {
        const idx = row * FLOWERZ_SIZE + col
        if (region.has(idx) && getPetalColor(cells[idx]) === color) {
          consecutive++
          consecutiveIndices.push(idx)
        } else {
          if (consecutive >= 3) {
            consecutiveIndices.forEach(i => matchedInRegion.add(i))
          }
          consecutive = 0
          consecutiveIndices = []
        }
      }
      if (consecutive >= 3) {
        consecutiveIndices.forEach(i => matchedInRegion.add(i))
      }
    }
    
    // Check columns
    for (let col = 0; col < FLOWERZ_SIZE; col++) {
      let consecutive = 0
      let consecutiveIndices: number[] = []
      
      for (let row = 0; row < FLOWERZ_SIZE; row++) {
        const idx = row * FLOWERZ_SIZE + col
        if (region.has(idx) && getPetalColor(cells[idx]) === color) {
          consecutive++
          consecutiveIndices.push(idx)
        } else {
          if (consecutive >= 3) {
            consecutiveIndices.forEach(i => matchedInRegion.add(i))
          }
          consecutive = 0
          consecutiveIndices = []
        }
      }
      if (consecutive >= 3) {
        consecutiveIndices.forEach(i => matchedInRegion.add(i))
      }
    }
    
    return matchedInRegion
  }
  
  // Flood fill to find all connected flowers of the same petal color
  const floodFill = (startIdx: number, color: FlowerzColor): Set<number> => {
    const region = new Set<number>()
    const queue: number[] = [startIdx]
    visited.add(startIdx)
    
    while (queue.length > 0) {
      const idx = queue.shift()!
      region.add(idx)
      
      const r = Math.floor(idx / FLOWERZ_SIZE)
      const c = idx % FLOWERZ_SIZE
      
      // Check all 4 adjacent cells
      const neighbors = [
        r > 0 ? (r - 1) * FLOWERZ_SIZE + c : -1,  // up
        r < FLOWERZ_SIZE - 1 ? (r + 1) * FLOWERZ_SIZE + c : -1,  // down
        c > 0 ? r * FLOWERZ_SIZE + (c - 1) : -1,  // left
        c < FLOWERZ_SIZE - 1 ? r * FLOWERZ_SIZE + (c + 1) : -1,  // right
      ]
      
      for (const nIdx of neighbors) {
        if (nIdx < 0 || visited.has(nIdx)) continue
        if (getPetalColor(cells[nIdx]) === color) {
          visited.add(nIdx)
          queue.push(nIdx)
        }
      }
    }
    
    return region
  }
  
  // Find all regions of matching petal color
  for (let idx = 0; idx < cells.length; idx++) {
    if (visited.has(idx)) continue
    const petalColor = getPetalColor(cells[idx])
    if (!petalColor) continue
    
    const region = floodFill(idx, petalColor)
    
    // Only match regions that contain 3+ flowers in a continuous row or column
    const matchedInRegion = regionHasLine(region, petalColor)
    if (matchedInRegion.size > 0) {
      for (const regionIdx of matchedInRegion) {
        matched.add(regionIdx)
        if (centers[regionIdx]) {
          centerColors.set(regionIdx, centers[regionIdx]!)
        }
      }
    }
  }
  
  return { indices: [...matched], centerColors }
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
export function cascade(cells: FlowerzCell[], centers: (FlowerzColor | null)[]): [FlowerzCell[], (FlowerzColor | null)[]] {
  const result = [...cells]
  const resultCenters = [...centers]
  
  for (let col = 0; col < FLOWERZ_SIZE; col++) {
    const column: { cell: FlowerzCell; center: FlowerzColor | null }[] = []
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      const cell = result[row * FLOWERZ_SIZE + col]
      if (cell !== null && cell !== 'stone') {
        column.push({ cell, center: resultCenters[row * FLOWERZ_SIZE + col] })
      }
    }
    
    for (let row = 0; row < FLOWERZ_SIZE; row++) {
      if (result[row * FLOWERZ_SIZE + col] === 'stone') continue
      const idx = row * FLOWERZ_SIZE + col
      if (row < FLOWERZ_SIZE - column.length) {
        result[idx] = null
        resultCenters[idx] = null
      } else {
        const item = column[row - (FLOWERZ_SIZE - column.length)]
        result[idx] = item.cell
        resultCenters[idx] = item.center
      }
    }
  }
  
  return [result, resultCenters]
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
  const centers = [...game.centers]
  const { colors } = levelConfig(nextLevelNum)
  
  // Add stone blocks for new level
  const stones = getStonePositions(nextLevelNum)
  for (const idx of stones) {
    cells[idx] = 'stone'
    centers[idx] = null
  }
  
  // Add 5 new initial flowers to the now-current board
  let placed = 0
  while (placed < 5) {
    const idx = Math.floor(random() * cells.length)
    if (cells[idx] === null) {
      cells[idx] = randomColor(random, colors)
      if (random() < 0.3) {
        const otherColors = FLOWERZ_COLORS.filter(c => c !== cells[idx])
        centers[idx] = randomColor(random, otherColors as readonly FlowerzColor[])
      } else {
        centers[idx] = null
      }
      placed++
    }
  }
  
  return {
    cells,
    centers,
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
  if (game.over || game.queue.length === 0) return null
  
  let cells = [...game.cells]
  let centers = [...game.centers]
  const queueItem = game.queue[0]!  // We checked queue.length above
  const queue = game.queue.slice(1)
  
  // Extract butterfly color if it's a butterfly
  let butterflyColor: FlowerzColor | null = null
  if (typeof queueItem === 'object' && queueItem.type === 'butterfly') {
    butterflyColor = queueItem.color
  }
  
  const currentCell = cells[index]
  
  // Case 1: Butterfly placed on empty cell - create a flower of butterfly's color
  if (butterflyColor && currentCell === null) {
    cells[index] = butterflyColor
    centers[index] = null
  }
  // Case 2: Butterfly placed on existing flower - change flower to butterfly's color
  else if (butterflyColor && currentCell && typeof currentCell === 'string' && currentCell !== 'stone') {
    cells[index] = butterflyColor
    centers[index] = null
  }
  // Case 3: Regular flower placed on empty cell
  else if (!butterflyColor && currentCell === null) {
    const flowerColor = queueItem as FlowerzColor
    cells[index] = flowerColor
    centers[index] = null
  }
  // Case 4: Can't place on occupied cell
  else if (!butterflyColor && currentCell !== null) {
    return null
  }
  // Case 5: Butterfly can't be placed on stone
  else if (butterflyColor && currentCell === 'stone') {
    return null
  }
  
  // Clear matches with cascade mechanics (no gravity - just match/transform in place)
  let totalCleared = 0
  let cascadeCount = 0
  let cascadeScore = 0
  
  for (let iteration = 0; iteration < 10; iteration++) {
    const matchResult = findMatches(cells, centers)
    if (!matchResult.indices.length) break
    
    cascadeCount++
    const matched = matchResult.indices
    totalCleared += matched.length
    
    // Process matches: if has center, transform to center color; otherwise clear
    for (const idx of matched) {
      const centerColor = centers[idx]
      if (centerColor) {
        // Transform to center color (single-color flower, no new center)
        cells[idx] = centerColor
        centers[idx] = null
      } else {
        // Clear the cell
        cells[idx] = null
        centers[idx] = null
      }
    }
    
    // No gravity/cascade dropping - just check for new matches in place
    // Cascade bonus: multiply score by cascade depth
    const bonus = getMatchBonus(matched.length) * (1 + cascadeCount * 0.5)
    cascadeScore += bonus
  }
  
  // Add base score and cascade bonus
  const baseScore = totalCleared * 10
  const emptyBoard = !cells.some(c => c !== null && c !== 'stone')
  const emptyBoardBonus = emptyBoard ? 1000 : 0  // Large bonus for clearing entire board
  const newScore = game.score + baseScore + cascadeScore + emptyBoardBonus
  
  const newMoves = game.moves + 1
  const isFull = !cells.some((c, idx) => c === null && cells[idx] !== 'stone')
  
  // Game ends when: (1) all queue is gone, OR (2) board is full and next item can't be placed
  const levelComplete = queue.length === 0
  let over = levelComplete
  if (isFull && queue.length > 0) {
    // Board is full, check if next item can be placed (check for empty cells or butterflies that work on existing flowers)
    const nextItem = queue[0]
    const canPlaceNext = nextItem === null || typeof nextItem === 'object' && nextItem.type === 'butterfly'
      ? true  // Butterflies can go on existing flowers
      : cells.some(c => c === null)  // Regular flowers need empty cells
    over = !canPlaceNext
  }
  
  return {
    cells,
    centers,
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

/** Get sample flowers to display for the current level.
 * Returns an array of { petalColor, centerColor } objects showing:
 * - Single-color flowers for each active color
 * - One two-color example for each active color (petal paired with next active color as center)
 */
export function getLevelFlowerSamples(level: number): Array<{ petalColor: FlowerzColor; centerColor: FlowerzColor | null }> {
  const activeColors = levelConfig(level).colors
  const samples: Array<{ petalColor: FlowerzColor; centerColor: FlowerzColor | null }> = []
  
  // Add single-color samples for each active color
  for (const color of activeColors) {
    samples.push({ petalColor: color, centerColor: null })
  }
  
  // Add two-color examples: each active color paired with the next one
  for (let i = 0; i < activeColors.length; i++) {
    const petal = activeColors[i]
    const center = activeColors[(i + 1) % activeColors.length]
    samples.push({ petalColor: petal, centerColor: center })
  }
  
  return samples
}
