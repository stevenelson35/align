import { describe, expect, it } from 'vitest'
import { compareLightsOutScores, isLightsOutSolved, LIGHTS_OUT_BOTTOM_GUIDE, lightsOutBoard, lightsOutHint, lightsOutScramble, toggleLights } from './lightsOut'

describe('Lights Out', () => {
  it('toggles a cell and its in-bounds neighbors', () => {
    expect(toggleLights(Array(9).fill(false), 0, 3)).toEqual([true, true, false, true, false, false, false, false, false])
  })

  it('makes a repeatable, solvable puzzle', () => {
    const board = lightsOutBoard('challenge-1', 4)
    expect(board).toEqual(lightsOutBoard('challenge-1', 4))
    expect(board).toHaveLength(16)
    const solved = lightsOutScramble('challenge-1', 4).reduce((current, move) => toggleLights(current, move, 4), board)
    expect(isLightsOutSolved(solved)).toBe(true)
  })

  it('ranks fewer moves first, then less time', () => {
    expect(compareLightsOutScores({ moves: 10, ms: 5000 }, { moves: 11, ms: 1000 })).toBeLessThan(0)
    expect(compareLightsOutScores({ moves: 10, ms: 4000 }, { moves: 10, ms: 5000 })).toBeLessThan(0)
  })
})

describe('Lights Out hints', () => {
  function correctBottomRow(bottom: string, top: string) {
    let board = [...Array<boolean>(20).fill(false), ...[...bottom].map((bit) => bit === '1')]
    for (let column = 0; column < 5; column++) if (top[column] === '1') board = toggleLights(board, column)
    for (let row = 1; row < 5; row++) {
      for (let column = 0; column < 5; column++) {
        if (board[(row - 1) * 5 + column]) board = toggleLights(board, row * 5 + column)
      }
    }
    return isLightsOutSolved(board)
  }

  it('every visual guide correction solves its bottom-row pattern after chasing', () => {
    for (const { bottom, top } of LIGHTS_OUT_BOTTOM_GUIDE) {
      expect(correctBottomRow(bottom, top), `${bottom} -> ${top}`).toBe(true)
    }
  })

  it('the guide covers every solvable nonempty bottom-row-only pattern', () => {
    for (let mask = 1; mask < 32; mask++) {
      const bottom = mask.toString(2).padStart(5, '0')
      const solvable = Array.from({ length: 32 }, (_, top) => top.toString(2).padStart(5, '0')).some((top) => correctBottomRow(bottom, top))
      expect(LIGHTS_OUT_BOTTOM_GUIDE.some((entry) => entry.bottom === bottom), bottom).toBe(solvable)
    }
  })

  it('pressing each hint in turn switches every light off', () => {
    for (const seed of ['2026-11-27', '2026-11-28', 'practice-1']) {
      let board = lightsOutBoard(seed)
      const pressed: number[] = [3, 7]
      for (const i of pressed) board = toggleLights(board, i)
      for (let h = lightsOutHint(seed, pressed); h !== null; h = lightsOutHint(seed, pressed)) {
        board = toggleLights(board, h)
        pressed.push(h)
      }
      expect(isLightsOutSolved(board)).toBe(true)
    }
  })
})
