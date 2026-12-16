import { useState } from 'react'
import { useApp } from '../../hooks/useApp'
import { useGameHighScores, type GameScore } from '../../firebase/games'
import { type GameId } from '../../games/catalog'
import { Icon } from '../UI/Icon'

/**
 * Leaderboard for games that track all-time high scores.
 * Shows top scores ranked by best game result first.
 */
export function HighScoreLeaderboard({ gameId, gameName }: { gameId: GameId; gameName: string }) {
  const app = useApp()
  const { scores, error } = useGameHighScores(gameId)
  const [opened, setOpened] = useState(true)

  const getName = (uid: string) => {
    const name = app.household.members[uid]?.displayName ?? 'Family member'
    return uid === app.uid ? `${name} (you)` : name
  }

  const formatScore = (score: GameScore) => {
    if (gameId === 'tetris' || gameId === 'flowerz' || gameId === 'block-blaster') {
      return score.best.moves?.toLocaleString() ?? '0'
    }
    if (gameId === 'pipes') {
      return `${score.best.moves}%` // Pipes stores percentage as moves
    }
    return score.best.moves?.toLocaleString() ?? '0'
  }

  return (
    <article className="card game-leaderboard">
      <button type="button" className="leaderboard-header" onClick={() => setOpened(!opened)} aria-expanded={opened}>
        <h3>Top scores · {gameName}</h3>
        <span className="grow" />
        <Icon name={opened ? 'chevron-down' : 'chevron-right'} />
      </button>
      {opened && (
        <>
          {error && <p className="error small">{error}</p>}
          {scores.length === 0 ? (
            <p className="muted small">Be the first to set a high score!</p>
          ) : (
            <ol className="high-score-standings">
              {scores.map((score, i) => (
                <li key={`${score.uid}-${i}`} className={score.uid === app.uid ? 'game-score-me' : ''}>
                  <span className="score-place">{i + 1}</span>
                  <strong className="score-name">{getName(score.uid)}</strong>
                  <span className="score-value">{formatScore(score)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </article>
  )
}
