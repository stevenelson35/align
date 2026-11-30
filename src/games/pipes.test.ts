import { describe, expect, it } from 'vitest'
import { makePuzzle, runFlow, rotationFor, type Board, type Cell, type Placed } from './pipes'

const board = (size: number, put: Record<number, Placed | 'rock'>): Board => {
  const cells: Cell[] = Array(size * size).fill(null)
  for (const [i, c] of Object.entries(put)) cells[Number(i)] = c
  return { size, cells }
}
const p = (type: Placed['type'], rot = 0): Placed => ({ type, rot })
const goal = { cell: 2, side: 1 }

describe('pipes flow', () => {
  it('runs straight through to the goal', () => {
    // Row of three straights laid east-west (rotated once), water in from the west.
    const b = board(3, { 0: p('straight', 1), 1: p('straight', 1), 2: p('straight', 1) })
    const f = runFlow(b, { cell: 0, side: 3 }, goal)
    expect(f.reached).toBe(1)
    expect(f.leaked).toBe(0)
  })
  it('leaks into an empty cell', () => {
    const f = runFlow(board(3, { 0: p('straight', 1), 2: p('straight', 1) }), { cell: 0, side: 3 }, goal)
    expect(f.reached).toBe(0)
    expect(f.leaked).toBe(1)
  })
  it('splits evenly at a tee, and the other branch can leak', () => {
    // Tee at 0 (rot 3: W, N, E open... sides 3,0,1): water in from the west leaves north (wall) and east.
    const f = runFlow(board(3, { 0: p('tee', 3), 1: p('straight', 1), 2: p('straight', 1) }), { cell: 0, side: 3 }, goal)
    expect(f.reached).toBeCloseTo(0.5)
    expect(f.leaked).toBeCloseTo(0.5)
  })
  it('lets a weave cross without mixing', () => {
    // Water west→east through a weave; its north-south link stays dry.
    const f = runFlow(board(3, { 0: p('weave', 0), 1: p('straight', 1), 2: p('straight', 1) }), { cell: 0, side: 3 }, goal)
    expect(f.reached).toBe(1)
    expect(Object.keys(f.entries).map(Number).includes(0 * 4 + 0)).toBe(false)
  })
  it('finds the rotation that joins two sides', () => {
    expect(rotationFor('curve', 2, 3)).toBe(2)
    expect(rotationFor('straight', 0, 1)).toBeUndefined()
  })
})

describe('pipes puzzles', () => {
  it('are always solvable, and the hand holds what the solution needs', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const pz = makePuzzle(seed, 6)
      const solved: Board = { size: pz.size, cells: [...pz.board.cells] }
      for (const [cell, tile] of Object.entries(pz.solution)) solved.cells[Number(cell)] = tile
      expect(runFlow(solved, pz.source, pz.goal).reached).toBe(1)
      expect(runFlow(pz.board, pz.source, pz.goal).reached).toBe(0)
      const needed = Object.entries(pz.solution).filter(([cell]) => Number(cell) !== pz.startCell).map(([, t]) => t.type)
      const hand = [...pz.hand]
      for (const t of needed) hand.splice(hand.indexOf(t), 1)
      expect(hand.length).toBeGreaterThanOrEqual(3)
    }
  })
})
