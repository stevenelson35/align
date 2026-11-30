import { describe, expect, it } from 'vitest'
import { applyGuess, cleanWord, decodeWord, encodeWord, maskedWord, nextPlayer, type HangmanState } from './hangman'

const start = (turn = 'a'): HangmanState => ({ guesses: [], turn, status: 'playing', winner: null })

describe('hangman', () => {
  it('cleans and round-trips words', () => {
    expect(cleanWord('  Ice  Cream! ')).toBe('ice cream')
    expect(cleanWord('123')).toBe('')
    expect(decodeWord(encodeWord('ice cream'))).toBe('ice cream')
  })
  it('shows guessed letters and spaces', () => {
    expect(maskedWord('a b', ['a'])).toEqual(['a', ' ', null])
  })
  it('passes the turn around the players, wrapping', () => {
    expect(nextPlayer(['a', 'b', 'c'], 'c')).toBe('a')
    expect(nextPlayer(['a'], 'a')).toBe('a')
  })
  it('rejects moves out of turn, repeats and non-letters', () => {
    expect(applyGuess('cat', ['a', 'b'], start(), 'b', 'c')).toBeNull()
    const s = applyGuess('cat', ['a', 'b'], start(), 'a', 'c')!
    expect(s.turn).toBe('b')
    expect(applyGuess('cat', ['a', 'b'], s, 'b', 'c')).toBeNull()
    expect(applyGuess('cat', ['a', 'b'], s, 'b', '1')).toBeNull()
  })
  it('crowns whoever completes the word', () => {
    const s = applyGuess('at', ['a', 'b'], { ...start(), guesses: ['a'], turn: 'b' }, 'b', 't')!
    expect(s).toMatchObject({ status: 'won', winner: 'b' })
  })
  it('loses after six misses', () => {
    let s = start()
    for (const l of 'bdefgh') s = applyGuess('cat', ['a'], s, 'a', l)!
    expect(s).toMatchObject({ status: 'lost', winner: null })
  })
})
