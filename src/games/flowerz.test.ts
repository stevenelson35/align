import { describe, expect, it } from 'vitest'
import { canPlaceFlower, cascade, findMatches, newFlowerzGame, placeFlower, type FlowerzCell, FLOWERZ_SIZE } from './flowerz'

const blank = (): FlowerzCell[] => Array(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
const blankCenters = () => Array<null>(FLOWERZ_SIZE * FLOWERZ_SIZE).fill(null)
const setup = (cells: FlowerzCell[]) => ({
  cells,
  centers: blankCenters(),
  queue: ['red', 'blue'] as any,
  level: 1,
  score: 0,
  moves: 0,
  over: false,
  queued: 0,
  levelStarted: false,
})

describe('Flowerz', () => {
  it('creates a new game with an initial board and queue', () => {
    const g = newFlowerzGame(() => 0.4)
    expect(g.cells.filter(Boolean)).toHaveLength(5)
    expect(g.queue.length).toBeGreaterThan(0)
    expect(g.level).toBe(1)
    expect(g.score).toBe(0)
    expect(g.centers).toHaveLength(FLOWERZ_SIZE * FLOWERZ_SIZE)
  })

  it('finds horizontal matches of 3+', () => {
    const cells = blank()
    const centers = blankCenters()
    for (let i = 0; i < 5; i++) cells[i] = 'red'
    const result = findMatches(cells, centers)
    expect(result.indices).toContain(0)
    expect(result.indices).toContain(1)
    expect(result.indices).toContain(2)
  })

  it('finds vertical matches of 3+', () => {
    const cells = blank()
    const centers = blankCenters()
    for (let i = 0; i < 5; i++) cells[i * FLOWERZ_SIZE] = 'blue'
    const result = findMatches(cells, centers)
    expect(result.indices).toHaveLength(5)
  })

  it('cascades flowers down after clearing matches', () => {
    const cells = blank()
    const centers = blankCenters()
    cells[0] = 'red'
    cells[FLOWERZ_SIZE] = 'blue'
    const [cascaded] = cascade(cells, centers)
    expect(cascaded[FLOWERZ_SIZE * FLOWERZ_SIZE - 1 - FLOWERZ_SIZE + 1]).toBe('red')
    expect(cascaded[FLOWERZ_SIZE * FLOWERZ_SIZE - 1]).toBe('blue')
  })

  it('places a flower and clears matching lines', () => {
    const cells = blank()
    for (let i = 0; i < 4; i++) cells[i] = 'red'
    const game = setup(cells)
    game.queue[0] = 'red'
    const result = placeFlower(game, 4)
    expect(result).not.toBeNull()
    expect(result?.score).toBeGreaterThan(0)
  })

  it('rejects placement on a filled cell', () => {
    const cells = blank()
    cells[0] = 'red'
    const game = setup(cells)
    expect(canPlaceFlower(cells, 0)).toBe(false)
    expect(placeFlower(game, 0)).toBeNull()
  })

  it('ends the game when board fills and queue is exhausted', () => {
    const cells = blank()
    const colors = ['blue', 'red', 'yellow'] as const
    for (let i = 0; i < cells.length - 1; i++) {
      cells[i] = colors[i % colors.length]
    }
    const game = setup(cells)
    game.queue = ['red']
    game.queued = game.queue.length - 1
    const result = placeFlower(game, cells.length - 1)
    expect(result?.over).toBe(true)
  })
})

