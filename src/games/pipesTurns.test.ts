import { describe, expect, it } from 'vitest'
import { applyAction, newTurnGame, scores, winners, type TurnGame } from './pipesTurns'

const game = (): TurnGame => newTurnGame(7, 6, ['a', 'b'])
const ok = (r: TurnGame | string) => { expect(typeof r).not.toBe('string'); return r as TurnGame }

describe('pipes turns', () => {
  it('sets up the same game from the same seed, with distinct water points and full hands', () => {
    const g = game()
    expect(newTurnGame(7, 6, ['a', 'b'])).toEqual(g)
    expect(new Set([...g.sources, ...g.goals]).size).toBe(4)
    expect(g.hands.a).toHaveLength(5)
    expect(g.board.filter((c) => c === 'rock').length).toBeGreaterThan(0)
  })
  it('keeps to turns and legal squares', () => {
    const g = game()
    expect(typeof applyAction(g, 'b', { kind: 'pass' })).toBe('string')
    const g2 = ok(applyAction(g, 'a', { kind: 'place', hand: 0, cell: g.board.indexOf(''), rot: 1 }))
    expect(g2.turn).toBe('b')
    expect(g2.hands.a).toHaveLength(4)
    expect(typeof applyAction(g2, 'b', { kind: 'place', hand: 0, cell: g.board.indexOf(''), rot: 0 })).toBe('string')
  })
  it('lets you take back only your own tile, exchange with the bag, and swap with a player', () => {
    const g = game()
    const cell = g.board.indexOf('')
    const g2 = ok(applyAction(g, 'a', { kind: 'place', hand: 0, cell, rot: 0 }))
    expect(typeof applyAction(g2, 'b', { kind: 'remove', cell })).toBe('string')
    const g3 = ok(applyAction(g2, 'b', { kind: 'exchange', hand: 0 }))
    expect(g3.bag).toHaveLength(g.bag.length)
    const g4 = ok(applyAction(g3, 'a', { kind: 'remove', cell }))
    expect(g4.board[cell]).toBe('')
    expect(g4.hands.a).toHaveLength(5)
    const g5 = ok(applyAction(g4, 'b', { kind: 'swap', hand: 0, other: 'a', otherHand: 1 }))
    expect(g5.hands.a[1]).toBe(g4.hands.b[0])
  })
  it('ends when everyone passes, and scores the water that reaches each goal', () => {
    let g = game()
    g = ok(applyAction(g, 'a', { kind: 'pass' }))
    g = ok(applyAction(g, 'b', { kind: 'pass' }))
    expect(g.status).toBe('done')
    expect(scores(g)).toEqual([0, 0])
    expect(winners(g)).toEqual(['a', 'b'])
  })
})
