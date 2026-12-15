import { DAILY_GAMES, type GameId, type GameResult } from './catalog'
import type { DailyBoard } from './wordle'

export interface DailyScore {
  uid: string
  gameId: GameId
  seed: string
  best: GameResult
}

export function dailyLeaderboard(day: string, scores: DailyScore[], boards: DailyBoard[]) {
  const players = new Map<string, Map<GameId, number | null>>()
  function add(uid: string, game: GameId, ms: number | undefined) {
    const games = players.get(uid) ?? new Map<GameId, number | null>()
    const time = typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null
    const previous = games.get(game)
    if (previous === undefined || (time !== null && (previous === null || time < previous))) games.set(game, time)
    players.set(uid, games)
  }
  for (const score of scores) {
    if (score.gameId === 'wordle' || !DAILY_GAMES.includes(score.gameId)) continue
    const validSeed = score.gameId === 'combine' ? [3, 4, 5].some((size) => score.seed === `${day}-${size}`) : score.seed === day
    if (validSeed) add(score.uid, score.gameId, score.best.ms)
  }
  for (const board of boards) if (board.date === day && board.complete) add(board.uid, 'wordle', board.ms)
  return [...players].map(([uid, games]) => ({
    uid,
    count: games.size,
    totalMs: [...games.values()].some((ms) => ms === null) ? null : [...games.values()].reduce<number>((sum, ms) => sum + (ms ?? 0), 0),
  })).sort((a, b) => b.count - a.count || (a.totalMs ?? Infinity) - (b.totalMs ?? Infinity) || a.uid.localeCompare(b.uid))
}
