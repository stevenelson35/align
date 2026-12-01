import { useState } from 'react'
import { FLOWERZ_SIZE, newFlowerzGame, placeFlower, nextLevel, type FlowerzColor, type FlowerzGame } from '../../games/flowerz'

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

export function FlowerzGame() {
  const [game, setGame] = useState(() => {
    const saved = localStorage.getItem('align-flowerz-saved')
    return saved ? JSON.parse(saved) : newFlowerzGame()
  })
  const [showLevelComplete, setShowLevelComplete] = useState(false)
  const [showOptions, setShowOptions] = useState(false)

  function saveGame() {
    localStorage.setItem('align-flowerz-saved', JSON.stringify(game))
  }

  function click(index: number) {
    if (game.over || game.queue.length === 0) return
    const result = placeFlower(game, index)
    if (!result) return
    
    const updated = result
    setGame(updated)
    // Auto-save after each move
    localStorage.setItem('align-flowerz-saved', JSON.stringify(updated))
    
    if (updated.over) {
      setShowLevelComplete(true)
    }
  }

  function startNextLevel() {
    const newGame = nextLevel(game)
    setGame(newGame)
    localStorage.setItem('align-flowerz-saved', JSON.stringify(newGame))
    setShowLevelComplete(false)
  }

  function restart() {
    if (!game.over && game.moves > 0 && !window.confirm('Start a new Flowerz game? Your progress will be lost.')) return
    const newGame = newFlowerzGame()
    setGame(newGame)
    localStorage.removeItem('align-flowerz-saved')
    setShowLevelComplete(false)
    setShowOptions(false)
  }

  function resume() {
    const saved = localStorage.getItem('align-flowerz-saved')
    if (saved) {
      const game = JSON.parse(saved) as FlowerzGame
      setGame(game)
      setShowOptions(false)
    }
  }

  const hasSavedGame = !!localStorage.getItem('align-flowerz-saved')
  const nextFlower = game.queue.length > 0 ? game.queue[0] : null
  const totalInQueue = game.queued + game.queue.length
  const queueRemaining = game.queue.length

  return (
    <section className="flowerz-game">
      <div className="flowerz-header">
        <h2>Flowerz</h2>
      </div>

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
              <FlowerzArt color={nextFlower} />
            </div>
            <div className="next-count">{queueRemaining}</div>
          </>
        ) : (
          <div className="next-label">Queue empty</div>
        )}
      </div>

      <div className="flowerz-board" aria-label="Match-3 garden">
        {game.cells.map((flower: FlowerzColor | null, i: number) => (
          <button
            key={i}
            type="button"
            className={`flowerz-cell ${!flower ? 'empty' : ''}`}
            aria-label={`Row ${Math.floor(i / FLOWERZ_SIZE) + 1}, column ${i % FLOWERZ_SIZE + 1}: ${flower ? `${flower} flower` : 'empty'}`}
            onClick={() => click(i)}
            disabled={game.over || !game.levelStarted}
          >
            {flower && <FlowerzArt color={flower} />}
          </button>
        ))}
      </div>

      <div className="flowerz-buttons">
        {!game.levelStarted ? (
          <>
            <button type="button" className="flowerz-btn-primary" onClick={() => setGame({ ...game, levelStarted: true })}>Start Level</button>
            {hasSavedGame && <button type="button" className="flowerz-btn-secondary" onClick={resume}>Resume Game</button>}
            <button type="button" className="flowerz-btn-secondary" onClick={() => setShowOptions(!showOptions)}>Menu</button>
          </>
        ) : game.over ? (
          <>
            <button type="button" className="flowerz-btn-primary" onClick={startNextLevel}>Next Level</button>
            <button type="button" className="flowerz-btn-secondary" onClick={restart}>New Game</button>
          </>
        ) : (
          <>
            <button type="button" className="flowerz-btn-primary" onClick={saveGame}>Save & Quit</button>
            <button type="button" className="flowerz-btn-secondary" onClick={restart}>New Game</button>
          </>
        )}
      </div>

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
