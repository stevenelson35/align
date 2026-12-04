import { useState, useEffect, useRef } from 'react'
import { FLOWERZ_SIZE, newFlowerzGame, placeFlower, nextLevel, getLevelFlowerSamples, type FlowerzColor, type FlowerzGame, type FlowerzCell } from '../../games/flowerz'
import { recordHighScore } from '../../firebase/games'
import { useApp } from '../../hooks/useApp'
import { celebrate } from '../../utils/celebrate'
import { GameOutcome } from './GameOutcome'
import { GameScoringGuide } from './GameScoringGuide'
import { HighScoreLeaderboard } from './HighScoreLeaderboard'

const FLOWERZ_COLORS: Record<FlowerzColor, string> = {
  blue: '#0066ff',
  red: '#ff3333',
  yellow: '#ffdd00',
  purple: '#bb33ff',
  pink: '#ff66dd',
  orange: '#ff7700',
  green: '#00dd00',
}

function FlowerzArt({ petalColor, centerColor }: { petalColor: FlowerzColor; centerColor?: FlowerzColor }) {
  const petal = FLOWERZ_COLORS[petalColor]
  const center = centerColor ? FLOWERZ_COLORS[centerColor] : petal
  
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <ellipse key={i} cx="24" cy="12" rx="5.5" ry="10" fill={petal} stroke="#304436" strokeOpacity=".3" strokeWidth="1" transform={`rotate(${i * 45} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="6.5" fill={center} stroke="#684e35" strokeOpacity=".4" strokeWidth="1" />
    </svg>
  )
}

function ButterflyArt({ color }: { color: FlowerzColor }) {
  const wingColor = FLOWERZ_COLORS[color]
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {/* Butterfly wings */}
      <ellipse cx="16" cy="16" rx="8" ry="12" fill={wingColor} opacity="0.8" />
      <ellipse cx="32" cy="16" rx="8" ry="12" fill={wingColor} opacity="0.8" />
      <ellipse cx="12" cy="28" rx="6" ry="8" fill={wingColor} opacity="0.6" />
      <ellipse cx="36" cy="28" rx="6" ry="8" fill={wingColor} opacity="0.6" />
      {/* Body */}
      <circle cx="24" cy="24" r="4" fill="#333" />
      <circle cx="24" cy="18" r="2" fill="#333" />
    </svg>
  )
}

function StoneArt() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <rect x="8" y="8" width="32" height="32" rx="4" fill="#888" stroke="#555" strokeWidth="2" />
      <circle cx="16" cy="16" r="2" fill="#aaa" />
      <circle cx="32" cy="20" r="2" fill="#aaa" />
      <circle cx="24" cy="32" r="2" fill="#aaa" />
    </svg>
  )
}

export function FlowerzGame() {
  const app = useApp()
  const [game, setGame] = useState<FlowerzGame>(() => {
    const saved = localStorage.getItem('align-flowerz-saved')
    return saved ? JSON.parse(saved) : newFlowerzGame()
  })
  const [isActive, setIsActive] = useState(false)
  const [hasMadeMove, setHasMadeMove] = useState(false)
  const [showLevelComplete, setShowLevelComplete] = useState(false)
  const [gameOverRecorded, setGameOverRecorded] = useState(false)
  const [scoreSaveError, setScoreSaveError] = useState<string | null>(null)

  const hasSavedGame = !!localStorage.getItem('align-flowerz-saved')
  const gameEnded = game.over && game.queue.length > 0
  
  // Track if this is the initial game-over from loaded saved state
  const wasGameOverOnLoad = useRef(false)
  if (!isActive && game.over && !wasGameOverOnLoad.current) {
    wasGameOverOnLoad.current = true
  }

  useEffect(() => {
    // Only record high score if game just became over during active play (not from loaded state)
    if (!gameEnded || gameOverRecorded || !app.uid || wasGameOverOnLoad.current || !isActive) return
    setGameOverRecorded(true)
    localStorage.removeItem('align-flowerz-saved')
    recordHighScore(app.uid, 'flowerz', { moves: game.score }).then((isBest) => {
      if (isBest) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => {
      console.error('Failed to record high score:', err)
      setScoreSaveError(err instanceof Error ? err.message : 'Unknown save error')
    })
  }, [gameEnded, game.score, gameOverRecorded, app.uid, isActive])

  function startNewGame() {
    const newGame = newFlowerzGame()
    setGame(newGame)
    setIsActive(true)
    setHasMadeMove(false)
    setGameOverRecorded(false)
    setScoreSaveError(null)
    setShowLevelComplete(false)
    wasGameOverOnLoad.current = false
    localStorage.removeItem('align-flowerz-saved')
  }

  function resumeSavedGame() {
    setIsActive(true)
    setHasMadeMove(true)
    wasGameOverOnLoad.current = false
  }

  function retryScoreSave() {
    if (!app.uid) return
    setScoreSaveError(null)
    recordHighScore(app.uid, 'flowerz', { moves: game.score }).then((isBest) => {
      if (isBest) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => {
      console.error('Failed to record high score:', err)
      setScoreSaveError(err instanceof Error ? err.message : 'Unknown save error')
    })
  }

  function saveAndQuit() {
    localStorage.setItem('align-flowerz-saved', JSON.stringify(game))
    setIsActive(false)
    setHasMadeMove(false)
  }

  function quit() {
    setIsActive(false)
    setHasMadeMove(false)
    // Clear saved game when quitting to reset for new game start
    localStorage.removeItem('align-flowerz-saved')
  }

  function click(index: number) {
    if (!isActive || game.over || game.queue.length === 0) return
    const result = placeFlower(game, index)
    if (!result) return
    
    const updated = result
    setGame(updated)
    setHasMadeMove(true)
    // Auto-save after each move
    localStorage.setItem('align-flowerz-saved', JSON.stringify(updated))
    
    if (updated.over) {
      // Only show level complete popup if queue is empty (successfully cleared)
      if (updated.queue.length === 0) {
        setShowLevelComplete(true)
      }
      // If queue has items but game is over, it means board is full and stuck - game over state will handle this
    }
  }

  function startNextLevel() {
    const newGame = nextLevel(game)
    setGame(newGame)
    setHasMadeMove(true)
    localStorage.setItem('align-flowerz-saved', JSON.stringify(newGame))
    setShowLevelComplete(false)
  }

  const totalInQueue = game.queued + game.queue.length
  const queueRemaining = game.queue.length

  function renderCell(cell: FlowerzCell, index: number) {
    if (!cell) return null
    if (cell === 'stone') return <StoneArt />
    if (typeof cell === 'object' && cell.type === 'butterfly') {
      return <ButterflyArt color={cell.color} />
    }
    if (typeof cell === 'string') {
      const centerColor = game.centers[index]
      return <FlowerzArt petalColor={cell} centerColor={centerColor ?? undefined} />
    }
    return null
  }

  function getCellAriaLabel(cell: FlowerzCell, i: number): string {
    const row = Math.floor(i / FLOWERZ_SIZE) + 1
    const col = (i % FLOWERZ_SIZE) + 1
    if (!cell) return `Row ${row}, column ${col}: empty`
    if (cell === 'stone') return `Row ${row}, column ${col}: stone`
    if (typeof cell === 'object' && cell.type === 'butterfly') {
      return `Row ${row}, column ${col}: ${cell.color} butterfly`
    }
    if (typeof cell === 'string') {
      const hasCenter = game.centers[i] ? ` with ${game.centers[i]} center` : ''
      return `Row ${row}, column ${col}: ${cell} flower${hasCenter}`
    }
    return `Row ${row}, column ${col}: empty`
  }

  return (
    <section className="flowerz-game">
      <div className="flowerz-header">
        <h2>Flowerz</h2>
      </div>

      {!isActive ? (
        <>
          <div className="flowerz-start-menu">
            <p className="muted">Match 3+ flowers of the same color to clear them. Clear the queue to advance levels!</p>
            <div className="flowerz-menu-buttons">
              <button type="button" className="flowerz-btn-primary" onClick={startNewGame}>Start New Game</button>
              <GameScoringGuide game="flowerz" />
              {hasSavedGame && (
                <button type="button" className="flowerz-btn-secondary" onClick={resumeSavedGame}>
                  Resume Game (Level {game.level})
                </button>
              )}
            </div>
          </div>
          <HighScoreLeaderboard gameId="flowerz" gameName="Flowerz" />
        </>
      ) : (
        <>
          <div className="flowerz-info-compact">
            <span className="stat-label">Level {game.level}</span>
            <span className="stat-label">Score {game.score}</span>
            <span className="stat-label">{game.queued}/{totalInQueue}</span>
          </div>

          <div className="flowerz-next-compact">
            <div className="next-label">Queue</div>
            <div className="next-queue">
              {game.queue.slice(0, 3).map((item, idx) => item && (
                <div
                  key={idx}
                  className={`next-queue-item ${idx === 0 ? 'next-queue-current' : ''}`}
                  title={idx === 0 ? 'Next to place' : `Upcoming (${idx})`}
                >
                  {typeof item === 'object' && item.type === 'butterfly' ? (
                    <ButterflyArt color={item.color} />
                  ) : item === 'stone' ? (
                    <StoneArt />
                  ) : (
                    <FlowerzArt petalColor={item as FlowerzColor} />
                  )}
                </div>
              ))}
            </div>
            <div className="next-count">{queueRemaining}</div>
          </div>

          <div className="flowerz-board" aria-label="Match-3 garden">
            {game.cells.map((cell, i) => (
              <button
                key={i}
                type="button"
                className={`flowerz-cell ${!cell ? 'empty' : ''} ${cell === 'stone' ? 'stone' : ''}`}
                aria-label={getCellAriaLabel(cell, i)}
                onClick={() => click(i)}
                disabled={game.over || cell === 'stone'}
              >
                {renderCell(cell, i)}
              </button>
            ))}
          </div>

          <div className="flowerz-color-palette">
            <div className="palette-label">Flowers in this level:</div>
            <div className="palette-grid">
              {getLevelFlowerSamples(game.level).map((sample, idx) => {
                const isSingleColor = sample.centerColor === null
                const title = isSingleColor 
                  ? `${sample.petalColor} (single-color)`
                  : `${sample.petalColor} petals with ${sample.centerColor} center`
                return (
                  <div 
                    key={`${sample.petalColor}-${sample.centerColor ?? 'single'}-${idx}`}
                    className="flowerz-palette-item flowerz-palette-active" 
                    title={title}
                  >
                    <FlowerzArt petalColor={sample.petalColor} centerColor={sample.centerColor ?? undefined} />
                  </div>
                )
              })}
            </div>
          </div>

          <div className="flowerz-buttons">
            {game.over ? (
              <>
                {game.queue.length === 0 ? (
                  <>
                    <button type="button" className="flowerz-btn-primary" onClick={startNextLevel}>Next Level</button>
                    <button type="button" className="flowerz-btn-secondary" onClick={startNewGame}>New Game</button>
                  </>
                ) : (
                  <>
                    <button type="button" className="flowerz-btn-primary" onClick={startNewGame}>Start over</button>
                    <button type="button" className="flowerz-btn-secondary" onClick={quit}>See top scores</button>
                  </>
                )}
              </>
            ) : (
              <>
                {hasMadeMove && (
                  <button type="button" className="flowerz-btn-primary" onClick={saveAndQuit}>Save & Quit</button>
                )}
                <button type="button" className="flowerz-btn-secondary" onClick={quit}>Quit</button>
                <button type="button" className="flowerz-btn-secondary" onClick={startNewGame}>New Game</button>
              </>
            )}
          </div>
          {gameEnded && (
            <GameOutcome success={false} title="Game over" onRetry={startNewGame} onExit={quit} retryLabel="Start over">
              <p>The garden is full — those flowers put up a fight!</p>
              <p><strong>{game.score.toLocaleString()} points</strong></p>
              <p>You reached level {game.level} and placed {game.queued} flowers.</p>
              {scoreSaveError && (
                <p className="error small">
                  Your score could not be saved ({scoreSaveError}). <button type="button" className="link-button" onClick={retryScoreSave}>Try saving again</button>
                </p>
              )}
            </GameOutcome>
          )}
        </>
      )}

      {showLevelComplete && (
        <div className="flowerz-level-complete">
          <div className="flowerz-popup">
            <h3>🎉 Level {game.level} Complete!</h3>
            <p>Score: {game.score} points</p>
            <p>Placed: {game.queued} flowers</p>
            <button type="button" className="flowerz-btn-primary" onClick={startNextLevel}>Start Level {game.level + 1}</button>
          </div>
        </div>
      )}
    </section>
  )
}
