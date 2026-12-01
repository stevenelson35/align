import { describe, expect, it } from 'vitest'
import { canMoveFlower, flowerLines, moveFlower, newFlowersGame, type FlowerCell, type FlowersGame } from './flowers'

const blank = (): FlowerCell[] => Array(81).fill(null)
const game = (cells: FlowerCell[]): FlowersGame => ({ cells, next: ['red', 'blue', 'green'], score: 0, moves: 0, over: false })

describe('Flowers', () => {
  it('starts with five flowers and previews the next three', () => {
    const g = newFlowersGame(() => 0.4)
    expect(g.cells.filter(Boolean)).toHaveLength(5)
    expect(g.next).toHaveLength(3)
    expect(flowerLines(newFlowersGame(() => 0).cells)).toEqual([])
  })

  it('can jump to any empty square even when surrounded, but not onto a flower', () => {
    const cells = blank()
    cells[0] = 'blue'
    cells[1] = 'red'
    expect(canMoveFlower(cells, 0, 2)).toBe(true)
    cells[9] = 'red'
    expect(canMoveFlower(cells, 0, 10)).toBe(true)
    expect(canMoveFlower(cells, 0, 1)).toBe(false)
    expect(canMoveFlower(cells, -1, 2)).toBe(false)
    expect(moveFlower(game(cells), 0, 10, () => 0)?.moves).toBe(1)
  })

  it('clears horizontal, vertical and diagonal lines and counts a crossing once', () => {
    const cells = blank()
    for (let i = 0; i < 5; i++) {
      cells[2 * 9 + i] = 'red'
      cells[i * 9 + 2] = 'red'
      cells[(i + 4) * 9 + i + 4] = 'blue'
    }
    expect(flowerLines(cells)).toHaveLength(14)
    expect(new Set(flowerLines(cells)).size).toBe(14)
    expect(flowerLines(cells)).toContain(80)
  })

  it('clearing a move skips growth and retains the preview', () => {
    const cells = blank()
    for (let i = 0; i < 4; i++) cells[i] = 'red'
    cells[13] = 'red'
    const g = game(cells)
    const result = moveFlower(g, 13, 4, () => 0)
    expect(result).not.toBeNull()
    expect(result?.score).toBe(5)
    expect(result?.cells.every((cell) => cell === null)).toBe(true)
    expect(result?.next).toEqual(g.next)
    expect(g.cells[13]).toBe('red')
  })

  it('grows the preview on a non-clearing move and clears lines formed by growth', () => {
    const cells = blank()
    for (let i = 0; i < 4; i++) cells[i] = 'red'
    cells[10] = 'blue'
    const result = moveFlower(game(cells), 10, 11, () => 0)
    expect(result?.score).toBe(5)
    expect(result?.cells.slice(0, 5)).toEqual([null, null, null, null, null])
    expect(result?.cells.filter(Boolean)).toHaveLength(3)
    expect(result?.moves).toBe(1)
  })

  it('ends when growth fills the board without making a line', () => {
    const colors = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
    const cells: FlowerCell[] = Array.from({ length: 81 }, (_, i) => colors[(Math.floor(i / 9) * 2 + i % 9) % colors.length])
    cells[80] = null
    const result = moveFlower(game(cells), 79, 80, () => 0)
    expect(result?.over).toBe(true)
    expect(result?.cells.filter(Boolean)).toHaveLength(81)
    expect(moveFlower(result!, 0, 1)).toBeNull()
  })

  it('clears a line made by the last flower before checking whether the board is full', () => {
    const colors = ['blue', 'red', 'yellow', 'purple', 'pink', 'orange', 'green'] as const
    const cells: FlowerCell[] = Array.from({ length: 81 }, (_, i) => colors[(Math.floor(i / 9) * 2 + i % 9) % colors.length])
    for (let i = 0; i < 4; i++) cells[i] = 'red'
    cells[4] = 'blue'
    cells[13] = null
    const result = moveFlower(game(cells), 4, 13, () => 0)
    expect(result?.score).toBeGreaterThanOrEqual(5)
    expect(result?.cells[4]).toBeNull()
    expect(result?.over).toBe(false)
  })
})
