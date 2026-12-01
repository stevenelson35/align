export const FLOWER_SIZE = 9
export const FLOWER_COLORS = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
export type FlowerColor = typeof FLOWER_COLORS[number]
export type FlowerCell = FlowerColor | null

export interface FlowersGame {
  cells: FlowerCell[]
  next: FlowerColor[]
  score: number
  moves: number
  over: boolean
}

type Random = () => number

const randomColor = (random: Random): FlowerColor => FLOWER_COLORS[Math.floor(random() * FLOWER_COLORS.length)]
const nextFlowers = (random: Random): FlowerColor[] => Array.from({ length: 3 }, () => randomColor(random))

function grow(cells: FlowerCell[], flowers: FlowerColor[], random: Random) {
  for (const flower of flowers) {
    const empty = cells.flatMap((cell, i) => cell === null ? [i] : [])
    if (!empty.length) break
    cells[empty[Math.floor(random() * empty.length)]] = flower
  }
}

export function newFlowersGame(random: Random = Math.random): FlowersGame {
  const cells: FlowerCell[] = Array(FLOWER_SIZE * FLOWER_SIZE).fill(null)
  grow(cells, Array.from({ length: 5 }, () => randomColor(random)), random)
  const initialLine = flowerLines(cells)
  if (initialLine.length) {
    const color = cells[initialLine[0]]
    cells[initialLine[0]] = FLOWER_COLORS[(FLOWER_COLORS.findIndex((c) => c === color) + 1) % FLOWER_COLORS.length]
  }
  return { cells, next: nextFlowers(random), score: 0, moves: 0, over: false }
}

/** A flower may travel horizontally and vertically through empty cells, but not through other flowers. */
export function canMoveFlower(cells: FlowerCell[], from: number, to: number): boolean {
  const size = FLOWER_SIZE
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 ||
      from >= cells.length || to >= cells.length || !cells[from] || cells[to] !== null) return false
  const seen = new Set([from])
  const queue = [from]
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i], row = Math.floor(cell / size), col = cell % size
    for (const [r, c] of [[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]) {
      if (r < 0 || r >= size || c < 0 || c >= size) continue
      const neighbor = r * size + c
      if (cells[neighbor] !== null || seen.has(neighbor)) continue
      if (neighbor === to) return true
      seen.add(neighbor)
      queue.push(neighbor)
    }
  }
  return false
}

/** All flowers in horizontal, vertical or diagonal lines of at least five; crossings count only once. */
export function flowerLines(cells: FlowerCell[]): number[] {
  const found = new Set<number>()
  for (let r = 0; r < FLOWER_SIZE; r++) {
    for (let c = 0; c < FLOWER_SIZE; c++) {
      const color = cells[r * FLOWER_SIZE + c]
      if (!color) continue
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const prevR = r - dr, prevC = c - dc
        if (prevR >= 0 && prevR < FLOWER_SIZE && prevC >= 0 && prevC < FLOWER_SIZE &&
            cells[prevR * FLOWER_SIZE + prevC] === color) continue
        const line: number[] = []
        let row = r, col = c
        while (row >= 0 && row < FLOWER_SIZE && col >= 0 && col < FLOWER_SIZE &&
               cells[row * FLOWER_SIZE + col] === color) {
          line.push(row * FLOWER_SIZE + col)
          row += dr; col += dc
        }
        if (line.length >= 5) line.forEach((i) => found.add(i))
      }
    }
  }
  return [...found]
}

/** Move one flower; a clearing move skips growth. New flowers can also complete lines. */
export function moveFlower(game: FlowersGame, from: number, to: number, random: Random = Math.random): FlowersGame | null {
  if (game.over || !canMoveFlower(game.cells, from, to)) return null
  const cells = [...game.cells]
  cells[to] = cells[from]
  cells[from] = null
  let cleared = flowerLines(cells)
  let next = game.next
  if (!cleared.length) {
    grow(cells, game.next, random)
    next = nextFlowers(random)
    cleared = flowerLines(cells)
  }
  for (const cell of cleared) cells[cell] = null
  return { cells, next, score: game.score + cleared.length, moves: game.moves + 1, over: !cells.includes(null) }
}
