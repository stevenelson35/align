import { useState } from 'react'
import { FLOWER_SIZE, moveFlower, newFlowersGame, type FlowerColor } from '../../games/flowers'
import { GameOutcome } from './GameOutcome'
import { useApp } from '../../hooks/useApp'

const COLORS: Record<FlowerColor, { petal: string; center: string }> = {
  blue: { petal: '#3885d6', center: '#ffdc4c' },
  red: { petal: '#de4c54', center: '#fff8ef' },
  yellow: { petal: '#f5c633', center: '#a65b26' },
  purple: { petal: '#9264ca', center: '#ffe982' },
  pink: { petal: '#ed8eaf', center: '#9e3866' },
  orange: { petal: '#f28d37', center: '#fff1ae' },
  green: { petal: '#45a976', center: '#f9edaa' },
}

export function FlowerArt({ color }: { color: FlowerColor }) {
  const { petal, center } = COLORS[color]
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <ellipse key={i} cx="24" cy="12" rx="5.5" ry="10" fill={petal} stroke="#304436" strokeOpacity=".3" strokeWidth="1" transform={`rotate(${i * 45} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="6.5" fill={center} stroke="#684e35" strokeOpacity=".4" strokeWidth="1" />
    </svg>
  )
}

export function FlowersGame() {
  const app = useApp()
  const [game, setGame] = useState(newFlowersGame)
  const [selected, setSelected] = useState<number | null>(null)
  const [message, setMessage] = useState('Pick a flower, then an empty square.')

  function select(index: number) {
    if (game.over) return
    const flower = game.cells[index]
    if (flower) {
      setSelected(index === selected ? null : index)
      setMessage(index === selected ? 'Pick a flower, then an empty square.' : `${flower} flower selected. Pick an empty square.`)
      return
    }
    if (selected === null) {
      setMessage('Pick a flower first.')
      return
    }
    const next = moveFlower(game, selected, index)
    if (!next) {
      setMessage('Pick another square or flower.')
      return
    }
    const cleared = next.score - game.score
    setGame(next)
    setSelected(null)
    setMessage(next.over ? 'The garden is full. Game over!' : cleared ? `You picked ${cleared} flowers!` : 'New flowers grew. Pick a flower.')
  }

  function restart() {
    if (!game.over && game.moves > 0 && !window.confirm('Start a new Flowers game? Your current game will be lost.')) return
    setGame(newFlowersGame())
    setSelected(null)
    setMessage('Pick a flower, then an empty square.')
  }

  return (
    <section className="games-view flowers">
      <header className="view-header">
        <h2>Flowers</h2>
        <div className="view-nav">
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'games' })}>Games</button>
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'home' })}>Home</button>
        </div>
      </header>
      <details className="game-help"><summary>How to play</summary><p>Move a flower to any empty square. Line up five or more of one color across, down or diagonally. Each flower picked is worth one point. If your move doesn’t make a line, the three flowers shown as Next grow in empty squares. A line made by new flowers is picked too.</p></details>
      <div className="flowers-info">
        <strong>Score: {game.score}</strong>
        <span>Moves: {game.moves}</span>
        <div className="flowers-next" aria-label={`Next: ${game.next.join(', ')}`}>
          <span>Next:</span>
          {game.next.map((color, i) => <FlowerArt key={i} color={color} />)}
        </div>
      </div>
      <p className="flowers-message" role="status">{message}</p>
      <div className="flowers-board" aria-label="Flower garden">
        {game.cells.map((flower, i) => (
          <button key={i} type="button" className={`flowers-cell${selected === i ? ' selected' : ''}`}
            aria-label={`Row ${Math.floor(i / FLOWER_SIZE) + 1}, column ${i % FLOWER_SIZE + 1}: ${flower ? `${flower} flower` : 'empty'}`}
            aria-pressed={selected === i} onClick={() => select(i)}>
            {flower && <FlowerArt color={flower} />}
          </button>
        ))}
      </div>
      <div className="row">
        <button type="button" className="secondary" onClick={restart}>New game</button>
      </div>
      {game.over && <GameOutcome success={false} title="Garden full!" onRetry={restart}>
        <p>Game over. You picked {game.score} flowers in {game.moves} moves.</p>
      </GameOutcome>}
    </section>
  )
}
