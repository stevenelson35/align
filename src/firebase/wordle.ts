import { auth } from './config'
import type { WordleGuess } from '../games/wordle'

export interface WordleGameState {
  mode: 'daily' | 'custom'
  seed: string
  date?: string
  length: number
  guesses: WordleGuess[]
  startedAt: string
  elapsedMs: number
  complete: boolean
  solved: boolean
  abandoned?: boolean
  answer?: string
  challengeStatus?: 'pending' | 'waiting' | 'playing' | 'completed' | 'declined' | 'abandoned' | 'cancelled' | 'expired'
  ready?: boolean
  lobbyExpiresAt?: string
}

export interface DailyWordlePreview {
  date: string
  seed: string
  complete: boolean
  solved: boolean
  abandoned: boolean
  guessCount: number
}

export type WordleChallengeType = 'invite' | 'live-chosen' | 'random-live' | 'realtime-live'

async function wordleRequest<T>(action: string, values: Record<string, unknown> = {}): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new Error('Sign in to play Wordle.')
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Wordle took too long to respond. Your guess is still here. Check your connection and try again.'))
      controller.abort()
    }, 30000)
  })
  try {
    return await Promise.race([deadline, (async () => {
      const token = await user.getIdToken()
      if (controller.signal.aborted) throw new Error('Wordle request expired.')
      const response = await fetch(new URL('/wordle.php', window.location.origin), {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action, ...values }),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null
        throw new Error(result?.error || `Wordle service returned ${response.status}. Please try again.`)
      }
      const result = await response.json() as { error?: string } & T
      if (typeof result.error === 'string') throw new Error(result.error)
      return result
    })()])
  } catch (error) {
    if (error instanceof TypeError) throw new Error('Could not reach Wordle. Your guess is still here. Check your connection and try again.')
    throw error
  } finally {
    clearTimeout(timer)
  }
}

// The daily Wordle: today's, or (day: "2026-11-19") one from the last week, so a result someone shared yesterday
// plays the same word.
const onDay = (day?: string) => (day ? { date: day } : {})

export const getDailyWordlePreview = (day?: string) => wordleRequest<DailyWordlePreview>('daily_preview', onDay(day))

export const getDailyWordle = (day?: string) => wordleRequest<WordleGameState>('daily_status', onDay(day))

export const guessDailyWordle = (guess: string, day?: string, expectedGuessCount?: number) =>
  wordleRequest<WordleGameState>('daily_guess', { guess, expectedGuessCount, ...onDay(day) })

export const abandonDailyWordle = (day?: string) => wordleRequest<WordleGameState>('daily_abandon', onDay(day))

export const getWordleChallenge = (challengeId: string) =>
  wordleRequest<WordleGameState>('challenge_status', { challengeId })

export const guessWordleChallenge = (challengeId: string, guess: string, expectedGuessCount?: number) =>
  wordleRequest<WordleGameState>('challenge_guess', { challengeId, guess, expectedGuessCount })

export const declineWordleChallenge = (challengeId: string) =>
  wordleRequest<{ challengeStatus: 'declined' | 'cancelled' }>('challenge_decline', { challengeId })

export const readyWordleChallenge = (challengeId: string) =>
  wordleRequest<WordleGameState>('challenge_ready', { challengeId })

export const cancelWordleChallenge = (challengeId: string) =>
  wordleRequest<WordleGameState>('challenge_cancel', { challengeId })

export const abandonWordleChallenge = (challengeId: string) =>
  wordleRequest<WordleGameState>('challenge_abandon', { challengeId })

export const createWordleChallenge = (word: string | null, recipients: string[], challengeType: WordleChallengeType) =>
  wordleRequest<{ invited: number; participants: number; challengeId?: string; challengeIds?: Record<string, string> }>(
    'custom_create',
    { ...(word ? { word } : {}), recipients, challengeType },
  )
