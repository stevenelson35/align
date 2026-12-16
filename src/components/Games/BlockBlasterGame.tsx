import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import {
  BLOCK_BLASTER_SIZE,
  canPlaceBlockPiece,
  newBlockBlasterGame,
  pieceCanFit,
  pieceSize,
  placeBlockPiece,
  previewBlockMove,
  type BlockBlasterGame,
  type BlockBlasterPiece,
  type BlockBlasterTheme,
} from '../../games/blockBlaster'
import { recordHighScore } from '../../firebase/games'
import { useApp } from '../../hooks/useApp'
import { celebrate } from '../../utils/celebrate'
import { Icon } from '../UI/Icon'
import { GameExample } from './GameExample'
import { GameOutcome } from './GameOutcome'
import { GameScoringGuide } from './GameScoringGuide'
import { HighScoreLeaderboard } from './HighScoreLeaderboard'

const SAVE_KEY = 'align-block-blaster-saved'
const PALETTES = [
  ['#36bffa', '#8b5cf6', '#f43f5e', '#f59e0b', '#10b981'],
  ['#06b6d4', '#0ea5e9', '#2563eb', '#6366f1', '#a855f7'],
  ['#f97316', '#f59e0b', '#eab308', '#ef4444', '#ec4899'],
  ['#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#8b5cf6'],
  ['#fb7185', '#f472b6', '#c084fc', '#818cf8', '#38bdf8'],
]
const CAT_PALETTE = ['#f0b87b', '#d99a69', '#b87c5b', '#d9b99b', '#9b7b69']

function readSavedGame(): BlockBlasterGame | null {
  const raw = localStorage.getItem(SAVE_KEY)
  if (!raw) return null
  try {
    const game = JSON.parse(raw) as BlockBlasterGame
    return game.version === 1
      && game.board?.length === BLOCK_BLASTER_SIZE * BLOCK_BLASTER_SIZE
      && Array.isArray(game.tray)
      && game.tray.length === 3
      ? game
      : null
  } catch (err) {
    console.error('Could not read saved Block Blaster game:', err)
    return null
  }
}

function findFit(board: BlockBlasterGame['board'], piece: BlockBlasterPiece): { row: number; col: number } | null {
  const size = pieceSize(piece)
  for (let row = 0; row <= BLOCK_BLASTER_SIZE - size.height; row++) {
    for (let col = 0; col <= BLOCK_BLASTER_SIZE - size.width; col++) {
      if (canPlaceBlockPiece(board, piece, row, col)) return { row, col }
    }
  }
  return null
}

function blockStyle(color: number, level: number, theme: BlockBlasterTheme): CSSProperties {
  const colors = theme === 'cats' ? CAT_PALETTE : PALETTES[(level - 1) % PALETTES.length]
  return { '--block-color': colors[color % colors.length] } as CSSProperties
}

function PieceDrawing({ piece, level, disabled = false }: { piece: BlockBlasterPiece; level: number; disabled?: boolean }) {
  const { width, height } = pieceSize(piece)
  const occupied = new Set(piece.cells.map(([x, y]) => y * width + x))
  return (
    <span className={`block-blaster-piece-shape${disabled ? ' unavailable' : ''}`} style={{ gridTemplateColumns: `repeat(${width}, 1fr)` }}>
      {Array.from({ length: width * height }, (_, index) => (
        <span
          key={index}
          className={occupied.has(index) ? `block-blaster-piece-block${piece.diagonal ? ' diagonal' : ''}` : 'block-blaster-piece-gap'}
          style={occupied.has(index) ? blockStyle(piece.color, level, piece.icon ? 'cats' : 'classic') : undefined}
        >
          {occupied.has(index) && piece.icon}
        </span>
      ))}
    </span>
  )
}

export function BlockBlasterGame() {
  const app = useApp()
  const [game, setGame] = useState<BlockBlasterGame>(() => readSavedGame() ?? newBlockBlasterGame())
  const [active, setActive] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [position, setPosition] = useState({ row: 0, col: 0 })
  const [theme, setTheme] = useState<BlockBlasterTheme>(() => game.theme)
  const [saved, setSaved] = useState(() => !!localStorage.getItem(SAVE_KEY))
  const recorded = useRef(false)
  const [scoreSaveError, setScoreSaveError] = useState<string | null>(null)
  const [blastCells, setBlastCells] = useState<number[]>([])
  const gameRef = useRef<HTMLElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null)
  const blastTimer = useRef<number | null>(null)

  const selectedPiece = selected === null ? null : game.tray[selected]
  const preview = useMemo(
    () => selectedPiece ? previewBlockMove(game.board, selectedPiece, position.row, position.col) : { valid: false, cells: [], clears: [] },
    [game.board, position.col, position.row, selectedPiece],
  )
  const boardStyle = blockStyle((game.level - 1) % 5, game.level, game.theme)

  useEffect(() => () => {
    if (blastTimer.current) window.clearTimeout(blastTimer.current)
  }, [])

  useEffect(() => {
    if (active) gameRef.current?.focus()
  }, [active])

  useEffect(() => {
    if (!game.gameOver || recorded.current || !app.uid || !active) return
    recorded.current = true
    localStorage.removeItem(SAVE_KEY)
    setSaved(false)
    recordHighScore(app.uid, 'block-blaster', { moves: game.score }).then((best) => {
      if (best) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => {
      console.error('Could not save Block Blaster score:', err)
      setScoreSaveError(err instanceof Error ? err.message : String(err))
    })
  }, [active, app.uid, game.gameOver, game.score])

  function save(next: BlockBlasterGame) {
    localStorage.setItem(SAVE_KEY, JSON.stringify(next))
    setSaved(true)
  }

  function startNewGame() {
    const next = newBlockBlasterGame(theme)
    setGame(next)
    setActive(true)
    setSelected(null)
    setPosition({ row: 0, col: 0 })
    recorded.current = false
    setScoreSaveError(null)
    setBlastCells([])
    save(next)
  }

  function resumeGame() {
    setActive(true)
    setTheme(game.theme)
    recorded.current = false
    setSelected(null)
  }

  function selectPiece(index: number) {
    const piece = game.tray[index]
    if (!piece) return
    const fit = findFit(game.board, piece)
    setSelected(index)
    if (fit) setPosition(fit)
  }

  function movePreview(deltaRow: number, deltaCol: number) {
    if (!selectedPiece) return
    const size = pieceSize(selectedPiece)
    setPosition((current) => ({
      row: Math.max(0, Math.min(BLOCK_BLASTER_SIZE - size.height, current.row + deltaRow)),
      col: Math.max(0, Math.min(BLOCK_BLASTER_SIZE - size.width, current.col + deltaCol)),
    }))
  }

  function commit(pieceIndex = selected, target = position) {
    if (pieceIndex === null || !game.tray[pieceIndex]) return false
    const next = placeBlockPiece(game, pieceIndex, target.row, target.col)
    if (next === game) return false
    setGame(next)
    setSelected(null)
    setPosition({ row: 0, col: 0 })
    if (next.lastMove?.lines) {
      setBlastCells(next.lastMove.cells)
      if (blastTimer.current) window.clearTimeout(blastTimer.current)
      blastTimer.current = window.setTimeout(() => setBlastCells([]), 760)
      if (next.lastMove.boardClear) celebrate({ done: 1, total: 1, message: `Level ${next.level} · Board cleared!` })
      else if (next.lastMove.lines >= 2) celebrate({ done: 1, total: 1, small: { run: next.lastMove.lines }, message: `${next.lastMove.lines} lines!` })
    } else setBlastCells([])
    save(next)
    return true
  }

  function pointerPosition(event: ReactPointerEvent): { row: number; col: number } | null {
    const board = boardRef.current?.getBoundingClientRect()
    const piece = dragRef.current ? game.tray[dragRef.current.index] : null
    if (!board || !piece) return null
    const lift = event.pointerType === 'touch' ? board.width / BLOCK_BLASTER_SIZE * 1.2 : 0
    const x = event.clientX
    const y = event.clientY - lift
    if (x < board.left || x > board.right || y < board.top || y > board.bottom) return null
    const { width, height } = pieceSize(piece)
    const cell = board.width / BLOCK_BLASTER_SIZE
    return {
      row: Math.max(0, Math.min(BLOCK_BLASTER_SIZE - height, Math.floor((y - board.top) / cell) - Math.floor(height / 2))),
      col: Math.max(0, Math.min(BLOCK_BLASTER_SIZE - width, Math.floor((x - board.left) / cell) - Math.floor(width / 2))),
    }
  }

  function trayPointerDown(index: number, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!game.tray[index] || game.gameOver) return
    selectPiece(index)
    dragRef.current = { index, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function trayPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag) return
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true
    if (!drag.moved) return
    const next = pointerPosition(event)
    if (next) setPosition(next)
  }

  function trayPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (drag?.moved) {
      const next = pointerPosition(event)
      if (next) commit(drag.index, next)
    }
    dragRef.current = null
  }

  function boardKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!active || game.gameOver) return
    if (event.key === '1' || event.key === '2' || event.key === '3') {
      event.preventDefault()
      selectPiece(Number(event.key) - 1)
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      setSelected(null)
      return
    }
    if (!selectedPiece) return
    if (event.key === 'ArrowUp') movePreview(-1, 0)
    else if (event.key === 'ArrowDown') movePreview(1, 0)
    else if (event.key === 'ArrowLeft') movePreview(0, -1)
    else if (event.key === 'ArrowRight') movePreview(0, 1)
    else if (event.key === 'Enter' || event.key === ' ') commit()
    else return
    event.preventDefault()
  }

  function saveAndQuit() {
    save(game)
    setActive(false)
    setSelected(null)
  }

  function retryScoreSave() {
    setScoreSaveError(null)
    recordHighScore(app.uid, 'block-blaster', { moves: game.score }).then((best) => {
      if (best) celebrate({ done: 1, total: 1, message: 'New personal best!' })
    }).catch((err) => setScoreSaveError(err instanceof Error ? err.message : String(err)))
  }

  const previewCells = new Set(preview.valid ? preview.cells : [])
  const clearingPreview = new Set(preview.valid ? preview.clears : [])
  const lastMove = game.lastMove

  return (
    <section ref={gameRef} className="games-view block-blaster-game" onKeyDown={boardKeyDown} tabIndex={active ? 0 : undefined} style={boardStyle}>
      <header className="view-header">
        <h2><Icon name="sparkle" /> Block Blaster</h2>
      </header>

      {!active ? (
        <>
          <article className="game-card card block-blaster-start">
            <GameExample id="block-blaster" className="game-example-start" />
            <p className="muted">Place any of three pieces on the 8 × 8 board. Fill rows or columns to clear them, with bigger bonuses for multi-line clears and combos. Pieces never rotate.</p>
            <fieldset className="block-blaster-theme-picker">
              <legend>Theme for a new game</legend>
              <label className={theme === 'classic' ? 'selected' : ''}>
                <input type="radio" name="block-theme" checked={theme === 'classic'} onChange={() => setTheme('classic')} />
                <span>✦ Classic glow</span>
              </label>
              <label className={theme === 'cats' ? 'selected' : ''}>
                <input type="radio" name="block-theme" checked={theme === 'cats'} onChange={() => setTheme('cats')} />
                <span>🐱 Cat blocks</span>
              </label>
            </fieldset>
            <div className="block-blaster-start-actions">
              <button type="button" onClick={startNewGame}><Icon name="play" /> Start new game</button>
              {saved && !game.gameOver && <button type="button" className="secondary" onClick={resumeGame}>Resume level {game.level}</button>}
              <GameScoringGuide game="block-blaster" />
            </div>
          </article>
          <HighScoreLeaderboard gameId="block-blaster" gameName="Block Blaster" />
        </>
      ) : (
        <article className="card block-blaster-play" data-theme={game.theme} data-level={game.level}>
          <div className="block-blaster-stats">
            <span><small>Level</small><strong>{game.level}</strong></span>
            <span><small>Score</small><strong>{game.score.toLocaleString()}</strong></span>
            <span><small>Lines</small><strong>{game.linesCleared}</strong></span>
            <span><small>Best combo</small><strong>{game.bestCombo || '—'}</strong></span>
          </div>

          {lastMove?.lines ? (
            <p className="block-blaster-combo" aria-live="polite">
              +{lastMove.points} · {lastMove.lines > 1 ? `${lastMove.lines} lines` : 'Line cleared'}{lastMove.combo > 1 ? ` · Combo ${lastMove.combo}` : ''}
              {lastMove.boardClear ? ' · Board clear!' : ''}
            </p>
          ) : (
            <p className="block-blaster-instruction" aria-live="polite">
              {selectedPiece ? `${selectedPiece.name}: preview it, then Drop` : 'Choose any piece below, then move it over the board'}
            </p>
          )}

          <div
            className="block-blaster-board"
            ref={boardRef}
            role="group"
            aria-label="Block Blaster 8 by 8 board"
            style={{ gridTemplateColumns: `repeat(${BLOCK_BLASTER_SIZE}, 1fr)` }}
          >
            {game.board.map((cell, index) => {
              const isPreview = previewCells.has(index)
              const classes = [
                'block-blaster-cell',
                cell ? 'filled' : '',
                isPreview ? 'preview' : '',
                clearingPreview.has(index) ? 'will-clear' : '',
                blastCells.includes(index) ? 'blasting' : '',
                selectedPiece && !preview.valid ? 'invalid-preview' : '',
              ].filter(Boolean).join(' ')
              return (
                <button
                  key={index}
                  type="button"
                  className={classes}
                  style={cell ? blockStyle(cell.color, game.level, game.theme) : isPreview ? blockStyle(selectedPiece!.color, game.level, game.theme) : undefined}
                  aria-label={`Row ${Math.floor(index / 8) + 1}, column ${index % 8 + 1}${cell ? ', filled' : ', empty'}`}
                  onClick={() => {
                    if (!selectedPiece) return
                    const size = pieceSize(selectedPiece)
                    setPosition({
                      row: Math.min(BLOCK_BLASTER_SIZE - size.height, Math.floor(index / 8)),
                      col: Math.min(BLOCK_BLASTER_SIZE - size.width, index % 8),
                    })
                  }}
                >
                  {cell?.icon || (isPreview ? selectedPiece?.icon : '')}
                </button>
              )
            })}
          </div>

          <div className="block-blaster-tray-label">
            <strong>Choose a piece</strong>
            <span className="muted small">Drag it, or tap a piece and a board square</span>
          </div>
          <div className="block-blaster-tray" role="group" aria-label="Available pieces">
            {game.tray.map((piece, index) => {
              const available = !!piece && pieceCanFit(game.board, piece)
              return (
                <button
                  type="button"
                  key={piece?.id ?? `used-${index}`}
                  className={`block-blaster-tray-piece${selected === index ? ' selected' : ''}`}
                  disabled={!piece}
                  aria-label={piece ? `Piece ${index + 1}: ${piece.name}${available ? '' : ', does not currently fit'}` : `Piece ${index + 1}: placed`}
                  aria-pressed={selected === index}
                  onPointerDown={(event) => trayPointerDown(index, event)}
                  onPointerMove={trayPointerMove}
                  onPointerUp={trayPointerUp}
                  onPointerCancel={() => { dragRef.current = null }}
                  onClick={() => piece && selectPiece(index)}
                >
                  {piece ? <PieceDrawing piece={piece} level={game.level} disabled={!available} /> : <span className="block-blaster-tray-used">Placed ✓</span>}
                </button>
              )
            })}
          </div>

          <div className="block-blaster-controls">
            <button type="button" className="secondary" disabled={!selectedPiece} onClick={() => movePreview(0, -1)} aria-label="Move preview left">←</button>
            <button type="button" className="secondary" disabled={!selectedPiece} onClick={() => movePreview(-1, 0)} aria-label="Move preview up">↑</button>
            <button type="button" disabled={!selectedPiece || !preview.valid} onClick={() => commit()}>Drop</button>
            <button type="button" className="secondary" disabled={!selectedPiece} onClick={() => movePreview(1, 0)} aria-label="Move preview down">↓</button>
            <button type="button" className="secondary" disabled={!selectedPiece} onClick={() => movePreview(0, 1)} aria-label="Move preview right">→</button>
          </div>
          <p className="muted small block-blaster-keyboard">Keyboard: 1–3 choose · arrows move · Enter/Space drops · Esc changes your mind</p>

          <div className="block-blaster-actions">
            {game.gameOver ? (
              <>
                <button type="button" onClick={startNewGame}>Play again</button>
                <button type="button" className="secondary" onClick={() => setActive(false)}>Top scores</button>
              </>
            ) : (
              <>
                <button type="button" className="secondary" onClick={saveAndQuit}>Save & quit</button>
                <button type="button" className="secondary" onClick={startNewGame}>New game</button>
              </>
            )}
          </div>

          {game.gameOver && (
            <GameOutcome success={false} title="No more space" onRetry={startNewGame} onExit={() => setActive(false)} retryLabel="Play again">
              <p>You placed {game.piecesPlaced} pieces and cleared {game.linesCleared} lines.</p>
              <p><strong>{game.score.toLocaleString()} points</strong> · Level {game.level} · Best combo {game.bestCombo}</p>
              {scoreSaveError && (
                <p className="error small">Your score could not be saved ({scoreSaveError}). <button type="button" className="link-button" onClick={retryScoreSave}>Try again</button></p>
              )}
            </GameOutcome>
          )}
        </article>
      )}
    </section>
  )
}
