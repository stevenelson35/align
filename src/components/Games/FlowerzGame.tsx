import { useState } from 'react'
import { FLOWERZ_SIZE, newFlowerzGame, placeFlower, type FlowerzColor } from '../../games/flowerz'
import { GameOutcome } from './GameOutcome'

const FLOWERZ_COLORS: Record<FlowerzColor, { petal: string; center: string }> = {
  blue: { petal: '#3885d6', center: '#ffdc4c' },
  red: { petal: '#de4c54', center: '#fff8ef' },
  yellow: { petal: '#f5c633', center: '#a65b26' },
  purple: { petal: '#9264ca', center: '#ffe982' },
  pink: { petal: '#ed8eaf', center: '#9e3866' },
  orange: { petal: '#f28d37', center: '#fff1ae' },
  green: { petal: '#45a976', center: '#f9edaa' },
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
  const [game, setGame] = useState(newFlowerzGame)
  const [message, setMessage] = useState('Tap an empty square to place the next flower.')

  function click(index: number) {
    if (game.over || game.queue.length === 0) return
    const result = placeFlower(game, index)
    if (!result) {
      setMessage('That square is not empty. Try another.')
      return
    }
    setGame(result)
    if (result.over) {
      setMessage(`Level ${result.level} complete! Score: ${result.score}`)
    } else {
      setMessage(`Placed. Score: ${result.score}`)
    }
  }

  function restart() {
    if (!game.over && game.moves > 0 && !window.confirm('Start a new Flowerz game? Your progress will be lost.')) return
    setGame(newFlowerzGame())
    setMessage('Tap an empty square to place the next flower.')
  }

  const nextFlower = game.queue.length > 0 ? game.queue[0] : null

  return (
    <section className="games-view flowerz">
      <header className="view-header">
        <h2>Flowerz</h2>
      </header>
      <details className="game-help"><summary>How to play</summary><p>Tap an empty square to place the next flower shown at the top. When three or more of the same color line up horizontally or vertically, they clear and score points. Flowers above fall down to fill gaps. Complete a level by placing all queued flowers. Each new level adds colors and more flowers to place.</p></details>
      <div className="flowerz-info">
        <strong>Level: {game.level}</strong>
        <span>Score: {game.score}</span>
        <span>Placed: {game.queued} / {game.queued + game.queue.length}</span>
        {nextFlower && (
          <div className="flowerz-next">
            <span>Next:</span>
            <FlowerzArt color={nextFlower} />
          </div>
        )}
      </div>
      <p className="flowerz-message" role="status">{message}</p>
      <div className="flowerz-board" aria-label="Match-3 garden">
        {game.cells.map((flower, i) => (
          <button
            key={i}
            type="button"
            className="flowerz-cell"
            aria-label={`Row ${Math.floor(i / FLOWERZ_SIZE) + 1}, column ${i % FLOWERZ_SIZE + 1}: ${flower ? `${flower} flower` : 'empty'}`}
            onClick={() => click(i)}
            disabled={game.over}
          >
            {flower && <FlowerzArt color={flower} />}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" className="secondary" onClick={restart}>New game</button>
      </div>
      {game.over && <GameOutcome success={game.level > 1} title={game.level > 1 ? `Level ${game.level} complete!` : 'Board full'} onRetry={restart}>
        <p>Score: {game.score} · Moves: {game.moves} · Level: {game.level}</p>
      </GameOutcome>}
    </section>
  )
}
