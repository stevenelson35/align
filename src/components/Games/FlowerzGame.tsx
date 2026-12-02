import { useState } from 'react'
import { FLOWERZ_SIZE, newFlowerzGame, placeFlower, nextLevel, getLevelColors, type FlowerzColor, type FlowerzGame, type FlowerzCell } from '../../games/flowerz'

const FLOWERZ_COLORS: Record<FlowerzColor, { petal: string; center: string }> = {
  blue: { petal: '#0066ff', center: '#ffff00' },
  red: { petal: '#ff3333', center: '#fffacd' },
  yellow: { petal: '#ffdd00', center: '#8b4513' },
  purple: { petal: '#bb33ff', center: '#ffff77' },
  pink: { petal: '#ff66dd', center: '#ff1493' },
  orange: { petal: '#ff7700', center: '#ffe5a1' },
  green: { petal: '#00dd00', center: '#ffff99' },
}

function FlowerzArt({ color }: { color: FlowerzColor }) {
  const { petal, center } = FLOWERZ_COLORS[color]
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
  const { petal } = FLOWERZ_COLORS[color]
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {/* Butterfly wings */}
      <ellipse cx="16" cy="16" rx="8" ry="12" fill={petal} opacity="0.8" />
      <ellipse cx="32" cy="16" rx="8" ry="12" fill={petal} opacity="0.8" />
      <ellipse cx="12" cy="28" rx="6" ry="8" fill={petal} opacity="0.6" />
      <ellipse cx="36" cy="28" rx="6" ry="8" fill={petal} opacity="0.6" />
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
  const [game, setGame] = useState<FlowerzGame>(() => {
    const saved = localStorage.getItem('align-flowerz-saved')
    return saved ? JSON.parse(saved) : newFlowerzGame()
  })
  const [isActive, setIsActive] = useState(false)
  const [hasMadeMove, setHasMadeMove] = useState(false)
  const [showLevelComplete, setShowLevelComplete] = useState(false)

  const hasSavedGame = !!localStorage.getItem('align-flowerz-saved')
  const levelColors = getLevelColors(game.level)

  function startNewGame() {
    const newGame = newFlowerzGame()
    setGame(newGame)
    setIsActive(true)
    setHasMadeMove(false)
    localStorage.removeItem('align-flowerz-saved')
  }

  function resumeSavedGame() {
    setIsActive(true)
    setHasMadeMove(true)
  }

  function saveAndQuit() {
    localStorage.setItem('align-flowerz-saved', JSON.stringify(game))
    setIsActive(false)
    setHasMadeMove(false)
  }

  function quit() {
    setIsActive(false)
    setHasMadeMove(false)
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
      setShowLevelComplete(true)
    }
  }

  function startNextLevel() {
    const newGame = nextLevel(game)
    setGame(newGame)
    setHasMadeMove(true)
    localStorage.setItem('align-flowerz-saved', JSON.stringify(newGame))
    setShowLevelComplete(false)
  }

  const nextFlower = game.queue.length > 0 ? game.queue[0] : null
  const totalInQueue = game.queued + game.queue.length
  const queueRemaining = game.queue.length

  function renderCell(cell: FlowerzCell, _index: number) {
    if (cell === 'stone') return <StoneArt />
    if (cell && cell !== 'butterfly') {
      // Now game.centers[index] stores the center color if it exists
      return <FlowerzArt color={cell} />
    }
    return null
  }

  function getCellAriaLabel(cell: FlowerzCell, i: number): string {
    const row = Math.floor(i / FLOWERZ_SIZE) + 1
    const col = (i % FLOWERZ_SIZE) + 1
    if (cell === 'stone') return `Row ${row}, column ${col}: stone`
    if (cell && cell !== 'butterfly') {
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
        <div className="flowerz-start-menu">
          <p className="muted">Match 3+ flowers of the same color to clear them. Clear the queue to advance levels!</p>
          <div className="flowerz-menu-buttons">
            <button type="button" className="flowerz-btn-primary" onClick={startNewGame}>Start New Game</button>
            {hasSavedGame && (
              <button type="button" className="flowerz-btn-secondary" onClick={resumeSavedGame}>
                Resume Game (Level {game.level})
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="flowerz-info-compact">
            <span className="stat-label">Level {game.level}</span>
            <span className="stat-label">Score {game.score}</span>
            <span className="stat-label">{game.queued}/{totalInQueue}</span>
          </div>

          <div className="flowerz-next-compact">
            {nextFlower ? (
              <>
                <div className="next-label">Next</div>
                <div className="next-flower">
                  {nextFlower === 'butterfly' ? (
                    <ButterflyArt color="blue" />
                  ) : nextFlower === 'stone' ? (
                    <StoneArt />
                  ) : (
                    <FlowerzArt color={nextFlower} />
                  )}
                </div>
                <div className="next-count">{queueRemaining}</div>
              </>
            ) : (
              <div className="next-label">Done!</div>
            )}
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
            {levelColors.map((color) => (
              <div key={color} className="flowerz-palette-item">
                <FlowerzArt color={color} />
              </div>
            ))}
          </div>

          <div className="flowerz-buttons">
            {game.over ? (
              <>
                <button type="button" className="flowerz-btn-primary" onClick={startNextLevel}>Next Level</button>
                <button type="button" className="flowerz-btn-secondary" onClick={startNewGame}>New Game</button>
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
