import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: { currentUser: null as { getIdToken: () => Promise<string> } | null },
}))

vi.mock('./config', () => ({ auth: mocks.auth }))

import { abandonDailyWordle, abandonWordleChallenge, cancelWordleChallenge, createWordleChallenge, declineWordleChallenge, getDailyWordle, getDailyWordlePreview, guessDailyWordle, guessWordleChallenge, readyWordleChallenge } from './wordle'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.currentUser = { getIdToken: vi.fn().mockResolvedValue('id-token') }
  vi.stubGlobal('window', { location: { origin: 'https://align.example' } })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Wordle API responses', () => {
  it('unlocks a stalled request after 30 seconds and aborts its fetch', async () => {
    vi.useFakeTimers()
    let signal: AbortSignal | undefined
    vi.stubGlobal('fetch', vi.fn((_url, options) => {
      signal = options.signal
      return new Promise(() => {})
    }))
    const request = getDailyWordle()
    const failure = expect(request).rejects.toThrow('Wordle took too long to respond')
    await vi.advanceTimersByTimeAsync(29999)
    expect(signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    await failure
    expect(signal?.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('also bounds a stalled token refresh without sending a late request', async () => {
    vi.useFakeTimers()
    let resolveToken!: (token: string) => void
    mocks.auth.currentUser = { getIdToken: () => new Promise((resolve) => { resolveToken = resolve }) }
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const failure = expect(getDailyWordle()).rejects.toThrow('Wordle took too long to respond')
    await vi.advanceTimersByTimeAsync(30000)
    await failure
    resolveToken('late-token')
    await vi.advanceTimersByTimeAsync(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('bounds reading a stalled response body', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new ReadableStream())))
    const failure = expect(getDailyWordle()).rejects.toThrow('Wordle took too long to respond')
    await vi.advanceTimersByTimeAsync(30000)
    await failure
  })

  it('explains a connection failure and surfaces non-JSON hosting errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(getDailyWordle()).rejects.toThrow('Could not reach Wordle')
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>Unavailable</html>', { status: 503 })))
    await expect(getDailyWordle()).rejects.toThrow('Wordle service returned 503')
  })

  it('sends the expected row so retrying cannot spend another guess', async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)
    await guessDailyWordle('CRANE', '2026-12-09', 0)
    await guessWordleChallenge('challenge-id', 'PLANT', 2)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'daily_guess', guess: 'CRANE', date: '2026-12-09', expectedGuessCount: 0 })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ action: 'challenge_guess', challengeId: 'challenge-id', guess: 'PLANT', expectedGuessCount: 2 })
  })

  it('fetches the daily puzzle date without starting a game', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        date: '2026-11-11',
        seed: 'daily-2026-11-11',
        complete: true,
        solved: true,
        abandoned: false,
        guessCount: 4,
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(getDailyWordlePreview()).resolves.toEqual({
      date: '2026-11-11',
      seed: 'daily-2026-11-11',
      complete: true,
      solved: true,
      abandoned: false,
      guessCount: 4,
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'daily_preview' })
  })

  it('surfaces JSON errors even when the host returns HTTP 200', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Wordle is not configured on this server yet.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ))

    await expect(getDailyWordle()).rejects.toThrow('Wordle is not configured on this server yet.')
  })

  it('returns a successful game state', async () => {
    const state = {
      mode: 'daily',
      seed: 'daily-2026-11-10',
      date: '2026-11-10',
      length: 5,
      guesses: [],
      startedAt: '2026-11-10T12:00:00Z',
      elapsedMs: 1,
      complete: false,
      solved: false,
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      new Response(JSON.stringify(state), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ))

    await expect(getDailyWordle()).resolves.toEqual(state)
  })

  it('sends an authenticated decline action for a Wordle invitation', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ challengeStatus: 'declined' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(declineWordleChallenge('challenge-id')).resolves.toEqual({ challengeStatus: 'declined' })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'challenge_decline',
      challengeId: 'challenge-id',
    })
  })

  it('sends authenticated ready and cancel actions for a real-time lobby', async () => {
    const state = {
      mode: 'custom',
      seed: 'custom-group',
      length: 5,
      guesses: [],
      startedAt: '2026-11-10T12:00:00Z',
      elapsedMs: 0,
      complete: false,
      solved: false,
      challengeStatus: 'waiting',
      ready: true,
      lobbyExpiresAt: '2026-11-10T12:15:00Z',
    }
    const fetchMock = vi.fn().mockImplementation(() =>
      new Response(JSON.stringify(state), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(readyWordleChallenge('challenge-id')).resolves.toEqual(state)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'challenge_ready',
      challengeId: 'challenge-id',
    })
    await expect(cancelWordleChallenge('challenge-id')).resolves.toEqual(state)
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      action: 'challenge_cancel',
      challengeId: 'challenge-id',
    })
  })

  it('sends the selected Wordle challenge type with its players', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ invited: 2, participants: 2 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(createWordleChallenge('APPLE', ['wife', 'daughter'], 'live-chosen')).resolves.toEqual({
      invited: 2,
      participants: 2,
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'custom_create',
      word: 'APPLE',
      recipients: ['wife', 'daughter'],
      challengeType: 'live-chosen',
    })
  })

  it('sends a real-time challenge with the selected participants', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ invited: 1, participants: 2, challengeId: 'own-challenge' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(createWordleChallenge(null, ['steve', 'wife'], 'realtime-live')).resolves.toEqual({
      invited: 1,
      participants: 2,
      challengeId: 'own-challenge',
    })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'custom_create',
      recipients: ['steve', 'wife'],
      challengeType: 'realtime-live',
    })
  })

  it('sends an authenticated give-up action for the daily Wordle', async () => {
    const state = {
      mode: 'daily',
      seed: 'daily-2026-11-10',
      date: '2026-11-10',
      length: 5,
      guesses: [],
      startedAt: '2026-11-10T12:00:00Z',
      elapsedMs: 1000,
      complete: true,
      solved: false,
      abandoned: true,
      answer: 'APPLE',
    }
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(state), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(abandonDailyWordle()).resolves.toEqual(state)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'daily_abandon' })
  })

  it('sends an authenticated give-up action for an active Wordle challenge', async () => {
    const state = {
      mode: 'custom',
      seed: 'custom-group',
      length: 5,
      guesses: [],
      startedAt: '2026-11-10T12:00:00Z',
      elapsedMs: 1000,
      complete: true,
      solved: false,
      answer: 'APPLE',
      challengeStatus: 'abandoned',
    }
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(state), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(abandonWordleChallenge('challenge-id')).resolves.toEqual(state)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'challenge_abandon',
      challengeId: 'challenge-id',
    })
  })
})
