import { useEffect, useMemo, useRef, useState } from 'react'
import { dropPiece, getBlocksRemaining, getLevelSpeed, movePiece, newTetrisGame, rotatePiece, stepGame, type Cell, type TetrisGame, BOARD_WIDTH } from '../../games/tetris'
import { GameOutcome } from './GameOutcome'
import { Icon } from '../UI/Icon'

function TetrisBoard({ game }: { game: TetrisGame }) {
  const shape = game.current ? (() => {
    const rot = game.current.rotation
    switch (game.current.type) {
      case 'I': return rot === 0 || rot === 2 ? [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]] : [[0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0]]
      case 'O': return [[1, 1, 0, 0], [1, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]
      case 'T': {
        const rotations = [
          [[0, 1, 0, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [0, 1, 1, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
          [[0, 0, 0, 0], [1, 1, 1, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [1, 1, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
        ]
        return rotations[rot % 4]
      }
      case 'S': {
        const rotations = [
          [[0, 1, 1, 0], [1, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [0, 1, 1, 0], [0, 0, 1, 0], [0, 0, 0, 0]],
        ]
        return rotations[rot % 2]
      }
      case 'Z': {
        const rotations = [
          [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 0, 1, 0], [0, 1, 1, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
        ]
        return rotations[rot % 2]
      }
      case 'L': {
        const rotations = [
          [[1, 0, 0, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [0, 1, 0, 0], [0, 1, 1, 0], [0, 0, 0, 0]],
          [[0, 0, 0, 0], [1, 1, 1, 0], [0, 0, 1, 0], [0, 0, 0, 0]],
          [[1, 1, 0, 0], [0, 1, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
        ]
        return rotations[rot % 4]
      }
      case 'J': {
        const rotations = [
          [[0, 0, 1, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [0, 1, 1, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
          [[0, 0, 0, 0], [1, 1, 1, 0], [1, 0, 0, 0], [0, 0, 0, 0]],
          [[0, 1, 0, 0], [1, 1, 0, 0], [0, 1, 0, 0], [0, 0, 0, 0]],
        ]
        return rotations[rot % 4]
      }
    }
  })() : null

  const cells: (Cell | 'current')[] = [...game.board.cells]
  if (game.current && shape) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        if (shape[y][x]) {
          const idx = (game.current.y + y) * BOARD_WIDTH + (game.current.x + x)
          if (idx >= 0 && idx < cells.length) {
            cells[idx] = 'current'
          }
        }
      }
    }
  }

  return (
    <div className="tetris-board" style={{ gridTemplateColumns: `repeat(${BOARD_WIDTH}, minmax(0, 1fr))` }}>
      {cells.map((cell, i) => (
        <div
          key={i}
          className={`tetris-cell ${
            cell === 'current'
              ? 'current'
              : cell
                ? `filled color-${cell.color}`
                : ''
          }`}
        />
      ))}
    </div>
  )
}

function NextPiecePreview({ nextPiece }: { nextPiece: string }) {
  const shapes: Record<string, number[][]> = {
    I: [[1, 1, 1, 1]],
    O: [[1, 1], [1, 1]],
    T: [[1, 1, 1], [0, 1, 0]],
    S: [[0, 1, 1], [1, 1, 0]],
    Z: [[1, 1, 0], [0, 1, 1]],
    L: [[1, 0, 0], [1, 1, 1]],
    J: [[0, 0, 1], [1, 1, 1]],
  }
  const shape = shapes[nextPiece] || shapes.O
  const colors: Record<string, string> = {
    I: 'cyan',
    O: 'yellow',
    T: 'purple',
    S: 'green',
    Z: 'red',
    L: 'blue',
    J: 'orange',
  }

  return (
    <div className="tetris-preview">
      <div className="tetris-preview-label">Next</div>
      <div className="tetris-preview-grid" style={{ gridTemplateColumns: `repeat(${Math.max(...shape.map(r => r.length))}, minmax(0, 1fr))` }}>
        {shape.flatMap((row, y) => row.map((cell, x) => cell ? (
          <div key={`${y}-${x}`} className={`tetris-preview-cell filled color-${colors[nextPiece]}`} />
        ) : null))}
      </div>
    </div>
  )
}

export function TetrisGame() {
  const [game, setGame] = useState(newTetrisGame)
  const [started, setStarted] = useState(false)
  const stepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const speed = useMemo(() => getLevelSpeed(game.level), [game.level])
  const blocksRemaining = useMemo(() => getBlocksRemaining(game), [game.level, game.blocksPlacedThisLevel])

  useEffect(() => {
    if (!started || game.gameOver) {
      if (stepTimerRef.current) clearTimeout(stepTimerRef.current)
      return
    }

    stepTimerRef.current = setTimeout(() => {
      setGame(s => stepGame(s))
    }, speed)

    return () => {
      if (stepTimerRef.current) clearTimeout(stepTimerRef.current)
    }
  }, [started, game.gameOver, speed])

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (!started || game.gameOver) return
      switch (e.key.toLowerCase()) {
        case 'arrowleft':
        case 'a':
          e.preventDefault()
          setGame(s => movePiece(s, -1))
          break
        case 'arrowright':
        case 'd':
          e.preventDefault()
          setGame(s => movePiece(s, 1))
          break
        case 'z':
          e.preventDefault()
          setGame(s => rotatePiece(s, false))
          break
        case 'x':
        case 'arrowup':
          e.preventDefault()
          setGame(s => rotatePiece(s, true))
          break
        case ' ':
          e.preventDefault()
          setGame(s => dropPiece(s))
          break
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [started, game.gameOver])

  return (
    <section className="games-view tetris-game">
      <header className="view-header">
        <h2><Icon name="sparkle" /> Tetris</h2>
      </header>
      <article className="game-card card tetris-container">
        {!started ? (
          <div className="tetris-start">
            <p className="small muted">Classic block-dropping puzzle. Clear lines to advance levels. Speed increases each level.</p>
            <button type="button" onClick={() => setStarted(true)}>
              <Icon name="play" /> Start Game
            </button>
          </div>
        ) : (
          <>
            <div className="tetris-info">
              <div className="tetris-stat">
                <div className="tetris-label">Level</div>
                <div className="tetris-value">{game.level}</div>
              </div>
              <div className="tetris-stat">
                <div className="tetris-label">Score</div>
                <div className="tetris-value">{game.score}</div>
              </div>
              <div className="tetris-stat">
                <div className="tetris-label">Blocks left</div>
                <div className="tetris-value">{blocksRemaining}</div>
              </div>
            </div>
            <NextPiecePreview nextPiece={game.next} />
            <TetrisBoard game={game} />
            <div className="tetris-controls">
              <button
                type="button"
                className="tetris-btn tetris-btn-rotate-ccw"
                onClick={() => setGame(s => rotatePiece(s, false))}
                disabled={game.gameOver}
                title="Rotate CCW (Z key)"
              >
                <span>↺</span>
              </button>
              <div className="tetris-btn-empty"></div>
              <div className="tetris-btn-empty"></div>
              <button
                type="button"
                className="tetris-btn tetris-btn-rotate-cw"
                onClick={() => setGame(s => rotatePiece(s, true))}
                disabled={game.gameOver}
                title="Rotate CW (X or ↑)"
              >
                <span>↻</span>
              </button>
              <button
                type="button"
                className="tetris-btn tetris-btn-left"
                onClick={() => setGame(s => movePiece(s, -1))}
                disabled={game.gameOver}
                title="Move left (← or A)"
              >
                <Icon name="chevron-left" />
              </button>
              <button
                type="button"
                className="tetris-btn tetris-btn-drop"
                onClick={() => setGame(s => dropPiece(s))}
                disabled={game.gameOver}
                title="Drop (Space)"
              >
                <span>Drop</span>
              </button>
              <button
                type="button"
                className="tetris-btn tetris-btn-right"
                onClick={() => setGame(s => movePiece(s, 1))}
                disabled={game.gameOver}
                title="Move right (→ or D)"
              >
                <Icon name="chevron-right" />
              </button>
              <div className="tetris-btn-empty"></div>
            </div>
          </>
        )}
        {game.gameOver && (
          <GameOutcome success={false} title="Game Over" onRetry={() => { setGame(newTetrisGame()); setStarted(true) }}>
            <p>Final Score: {game.score}</p>
            <p>Level: {game.level} · Lines Cleared: {game.linesCleared}</p>
          </GameOutcome>
        )}
      </article>
    </section>
  )
}
