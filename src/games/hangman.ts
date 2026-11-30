/** Turn-based Hangman (family play): the pure rules. The word is only lightly hidden (base64); this is a family game, not a vault. */
export const MAX_MISSES = 6
export const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('')

export type HangmanStatus = 'playing' | 'won' | 'lost' | 'ended'

export interface HangmanState {
  guesses: string[]
  turn: string
  status: HangmanStatus
  winner: string | null
}

/** Letters and single spaces only, lower case; '' when the word isn't usable. */
export function cleanWord(raw: string): string {
  const word = raw.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()
  return /[a-z]/.test(word) && word.length <= 30 ? word : ''
}

export const encodeWord = (word: string) => btoa(word)
export const decodeWord = (secret: string) => atob(secret)

/** The word as the players see it: guessed letters shown, the rest null (spaces always shown). */
export function maskedWord(word: string, guesses: string[]): (string | null)[] {
  return [...word].map((c) => (c === ' ' || guesses.includes(c) ? c : null))
}

export const missedLetters = (word: string, guesses: string[]) => guesses.filter((g) => !word.includes(g))
export const isSolved = (word: string, guesses: string[]) => maskedWord(word, guesses).every((c) => c !== null)

/** Whose go is after `current`: the players take turns in the order they were added. */
export function nextPlayer(players: string[], current: string): string {
  const i = players.indexOf(current)
  return players[(i + 1) % players.length]
}

/** What the game looks like after `uid` guesses `letter`; null if that isn't a legal move. */
export function applyGuess(word: string, players: string[], state: HangmanState, uid: string, letter: string): HangmanState | null {
  if (state.status !== 'playing' || state.turn !== uid || !LETTERS.includes(letter) || state.guesses.includes(letter)) return null
  const guesses = [...state.guesses, letter]
  if (isSolved(word, guesses)) return { guesses, turn: state.turn, status: 'won', winner: uid }
  if (missedLetters(word, guesses).length >= MAX_MISSES) return { guesses, turn: state.turn, status: 'lost', winner: null }
  return { guesses, turn: nextPlayer(players, uid), status: 'playing', winner: null }
}
