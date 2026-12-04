import { useEffect, useMemo, useRef, useState } from 'react'
import { dropPiece, getBlocksRemaining, getLevelSpeed, getShape, movePiece, newTetrisGame, rotatePiece, stepGame, type Cell, type TetrisGame, BOARD_WIDTH, type Tetromino, type Color } from '../../games/tetris'
import { recordHighScore } from '../../firebase/games'
import { useApp } from '../../hooks/useApp'
import { celebrate } from '../../utils/celebrate'
import { GameOutcome } from './GameOutcome'
import { GameScoringGuide } from './GameScoringGuide'
import { HighScoreLeaderboard } from './HighScoreLeaderboard'
import { Icon } from '../UI/Icon'

const TETROMINO_COLORS: Record<Tetromino, Color> = {
  I: 'cyan',
  O: 'yellow',
  T: 'purple',
  S: 'green',
  Z: 'red',
  L: 'blue',
  J: 'orange',
}

function TetrisBoard({ game }: { game: TetrisGame }) {
  const shape = game.current ? getShape(game.current.type, game.current.rotation) : null

  // Create cell data that includes color for current piece
  const cells: (Cell | { type: 'current'; color: string })[] = [...game.board.cells]
  if (game.current && shape) {
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        if (shape[y][x]) {
          const boardX: number = game.current.x + x
          const boardY: number = game.current.y + y
          // Only mark as current if within visible board bounds
          if (boardX >= 0 && boardX < BOARD_WIDTH && boardY >= 0 && boardY < game.board.height) {
            const idx = boardY * BOARD_WIDTH + boardX
            if (idx >= 0 && idx < cells.length) {
              cells[idx] = { type: 'current', color: TETROMINO_COLORS[game.current.type] }
            }
          }
        }
      }
    }
  }

  return (
    <div className="tetris-board" style={{ gridTemplateColumns: `repeat(${BOARD_WIDTH}, minmax(0, 1fr))` }}>
      {cells.map((cell, i) => {
        const isOutOfBounds = i % BOARD_WIDTH >= BOARD_WIDTH
        let className = 'tetris-cell'
        
        const cellObj = cell as any
        if (typeof cell === 'object' && cell !== null) {
          if ('type' in cellObj && cellObj.type === 'current') {
            className += ` current color-${cellObj.color}`
          } else if ('color' in cellObj) {
            className += ` filled color-${cellObj.color}`
          }
        }
        
        if (isOutOfBounds) className += ' out-of-bounds'
        
        return <div key={i} className={className} />
      })}
    </div>
  )
}

function NextPiecePreview({ nextPiece }: { nextPiece: Tetromino }) {
  const shapes: Record<Tetromino, number[][]> = {
    I: [[1, 1, 1, 1]],
    O: [[1, 1], [1, 1]],
    T: [[1, 1, 1], [0, 1, 0]],
    S: [[0, 1, 1], [1, 1, 0]],
    Z: [[1, 1, 0], [0, 1, 1]],
    L: [[1, 0, 0], [1, 1, 1]],
    J: [[0, 0, 1], [1, 1, 1]],
  }
  const shape = shapes[nextPiece]
  const colors: Record<Tetromino, string> = {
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
  const app = useApp()
  const [game, setGame] = useState<TetrisGame>(() => {
    const saved = localStorage.getItem('align-tetris-saved')
    return saved ? JSON.parse(saved) : newTetrisGame()
  })
  const [isActive, setIsActive] = useState(false)
  const [hasMadeMove, setHasMadeMove] = useState(false)
  const [gameOverRecorded, setGameOverRecorded] = useState(false)
  const [scoreSaveError, setScoreSaveError] = useState<string | null>(null)
  const stepIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const hasSavedGame = !!localStorage.getItem('align-tetris-saved')
  const speed = useMemo(() => getLevelSpeed(game.level), [game.level])
  const blocksRemaining = useMemo(() => getBlocksRemaining(game), [game])
  
  // Track if this is the initial game-over from loaded saved state
  const wasGameOverOnLoad = useRef(false)
  if (!isActive && game.gameOver && !wasGameOverOnLoad.current) {
    wasGameOverOnLoad.current = true
  }

  useEffect(() => {
    if (!isActive || game.gameOver) {
      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current)
      return
    }

    // Set up recurring interval to step the game
    stepIntervalRef.current = setInterval(() => {
      setGame(s => stepGame(s))
    }, speed)

    return () => {
      if (stepIntervalRef.current) clearInterval(stepIntervalRef.current)
    }
  }, [isActive, game.gameOver, speed])

  useEffect(() => {
    // Only record high score if game just became over during active play (not from loaded state)
    if (!game.gameOver || gameOverRecorded || !app.uid || wasGameOverOnLoad.current || !isActive) return
    setGameOverRecorded(true)
    localStorage.removeItem('align-tetris-saved')
    recordHighScore(app.uid, 'tetris', { moves: game.score }).then((isBest) => {
      if (isBest) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => {
      console.error('Failed to record high score:', err)
      setScoreSaveError(err instanceof Error ? err.message : 'Unknown save error')
    })
  }, [game.gameOver, game.score, gameOverRecorded, app.uid, isActive])

  function startNewGame() {
    const newGame = newTetrisGame()
    setGame(newGame)
    setIsActive(true)
    setHasMadeMove(false)
    setGameOverRecorded(false)
    setScoreSaveError(null)
    wasGameOverOnLoad.current = false
    localStorage.removeItem('align-tetris-saved')
  }

  function resumeSavedGame() {
    setIsActive(true)
    setHasMadeMove(true)
    wasGameOverOnLoad.current = false
  }

  function retryScoreSave() {
    if (!app.uid) return
    setScoreSaveError(null)
    recordHighScore(app.uid, 'tetris', { moves: game.score }).then((isBest) => {
      if (isBest) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => {
      console.error('Failed to record high score:', err)
      setScoreSaveError(err instanceof Error ? err.message : 'Unknown save error')
    })
  }

  function saveAndQuit() {
    localStorage.setItem('align-tetris-saved', JSON.stringify(game))
    setIsActive(false)
    setHasMadeMove(false)
  }

  function quit() {
    setIsActive(false)
    setHasMadeMove(false)
    // Clear saved game when quitting to reset for new game start
    localStorage.removeItem('align-tetris-saved')
  }

  function handleMovePieceClick(dx: number) {
    if (!isActive) return
    setGame(s => {
      if (s.gameOver) return s
      const updated = movePiece(s, dx)
      localStorage.setItem('align-tetris-saved', JSON.stringify(updated))
      setHasMadeMove(true)
      return updated
    })
  }

  function handleRotateClick(clockwise: boolean) {
    if (!isActive) return
    setGame(s => {
      if (s.gameOver) return s
      const updated = rotatePiece(s, clockwise)
      localStorage.setItem('align-tetris-saved', JSON.stringify(updated))
      setHasMadeMove(true)
      return updated
    })
  }

  function handleDropClick() {
    if (!isActive) return
    setGame(s => {
      if (s.gameOver) return s
      let updated = dropPiece(s)
      // After dropping to bottom, place the piece and get next one
      updated = stepGame(updated)
      localStorage.setItem('align-tetris-saved', JSON.stringify(updated))
      setHasMadeMove(true)
      return updated
    })
  }

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      setGame(s => {
        if (!isActive || s.gameOver) return s
        let updated = s
        switch (e.key.toLowerCase()) {
          case 'arrowleft':
          case 'a':
            e.preventDefault()
            updated = movePiece(s, -1)
            break
          case 'arrowright':
          case 'd':
            e.preventDefault()
            updated = movePiece(s, 1)
            break
          case 'z':
            e.preventDefault()
            updated = rotatePiece(s, false)
            break
          case 'x':
          case 'arrowup':
            e.preventDefault()
            updated = rotatePiece(s, true)
            break
          case ' ':
            e.preventDefault()
            updated = dropPiece(s)
            updated = stepGame(updated)
            break
        }
        if (updated !== s) {
          setHasMadeMove(true)
          localStorage.setItem('align-tetris-saved', JSON.stringify(updated))
        }
        return updated
      })
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [isActive])

  return (
    <section className="games-view tetris-game">
      <header className="view-header">
        <h2><Icon name="sparkle" /> Tetris</h2>
      </header>
      
      {!isActive ? (
        <>
          <article className="game-card card tetris-start-menu">
            <p className="muted">Classic block-dropping puzzle. Clear lines to advance levels. Speed increases each level.</p>
            <div className="tetris-menu-buttons">
              <button type="button" className="tetris-btn-primary" onClick={startNewGame}>Start New Game</button>
              <GameScoringGuide game="tetris" />
              {hasSavedGame && (
                <button type="button" className="tetris-btn-secondary" onClick={resumeSavedGame}>
                  Resume Game (Level {game.level})
                </button>
              )}
            </div>
          </article>
          <HighScoreLeaderboard gameId="tetris" gameName="Tetris" />
        </>
      ) : (
        <article className="tetris-container">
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
              <div className="tetris-label">Left</div>
              <div className="tetris-value">{blocksRemaining}</div>
            </div>
          </div>
          
          <NextPiecePreview nextPiece={game.next} />
          <TetrisBoard game={game} />
          
          <div className="tetris-controls-wrapper">
            <div className="tetris-controls">
              {/* Row 1: space | CCW (1) | space | Left (1) | Right (1) | space | CW (1) | space */}
              <div></div>
              <button type="button" className="tetris-btn tetris-btn-sm" onClick={() => handleRotateClick(false)} disabled={game.gameOver} title="Rotate CCW (Z)">↺</button>
              <div></div>
              <button type="button" className="tetris-btn" onClick={() => handleMovePieceClick(-1)} disabled={game.gameOver} title="Move Left (A)"><Icon name="chevron-left" /></button>
              <button type="button" className="tetris-btn" onClick={() => handleMovePieceClick(1)} disabled={game.gameOver} title="Move Right (D)"><Icon name="chevron-right" /></button>
              <div></div>
              <button type="button" className="tetris-btn tetris-btn-sm" onClick={() => handleRotateClick(true)} disabled={game.gameOver} title="Rotate CW (X)">↻</button>
              <div></div>
              
              {/* Row 2: space | space | Drop (4 cells) | space | space */}
              <div></div>
              <div></div>
              <button type="button" className="tetris-btn tetris-btn-drop-wide tetris-btn-span-4" onClick={() => handleDropClick()} disabled={game.gameOver} title="Drop (Space)">Drop</button>
              <div></div>
              <div></div>
            </div>
          </div>
          
          <div className="tetris-action-buttons">
            {game.gameOver ? (
              <>
                <button type="button" className="tetris-btn-primary" onClick={startNewGame}>Start over</button>
                <button type="button" className="tetris-btn-secondary" onClick={quit}>See top scores</button>
              </>
            ) : (
              <>
                {hasMadeMove && (
                  <button type="button" className="tetris-btn-primary" onClick={saveAndQuit}>Save & Quit</button>
                )}
                <button type="button" className="tetris-btn-secondary" onClick={quit}>Quit</button>
                <button type="button" className="tetris-btn-secondary" onClick={startNewGame}>New Game</button>
              </>
            )}
          </div>

          {game.gameOver && (
            <GameOutcome success={false} title="Game over" onRetry={startNewGame} onExit={quit} retryLabel="Start over">
              <p>Great stacking! Your final score is</p>
              <p><strong>{game.score.toLocaleString()} points</strong></p>
              <p>Level: {game.level} · Lines Cleared: {game.linesCleared}</p>
              {scoreSaveError && (
                <p className="error small">
                  Your score could not be saved ({scoreSaveError}). <button type="button" className="link-button" onClick={retryScoreSave}>Try saving again</button>
                </p>
              )}
            </GameOutcome>
          )}
        </article>
      )}
    </section>
  )
}
