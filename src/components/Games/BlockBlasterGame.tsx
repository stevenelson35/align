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
const CAT_PALETTE = ['#ff8a65', '#f6c344', '#62c6a5', '#66a6ff', '#d77cf2', '#ff6fae']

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

function catIcon(index: number): string {
  return `cat-face-${Math.abs(index) % 4}`
}

function playBlockSound(lines: number, boardClear: boolean) {
  const AudioContextClass = window.AudioContext
  if (!AudioContextClass) return
  const context = new AudioContextClass()
  const notes = boardClear ? [392, 523.25, 659.25, 783.99] : lines ? [523.25, 659.25, 783.99] : [392, 493.88]
  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = boardClear ? 'triangle' : 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, context.currentTime + index * 0.055)
    gain.gain.exponentialRampToValueAtTime(0.08, context.currentTime + index * 0.055 + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + index * 0.055 + 0.18)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(context.currentTime + index * 0.055)
    oscillator.stop(context.currentTime + index * 0.055 + 0.2)
  })
  window.setTimeout(() => void context.close(), 700)
}

function CatFace() {
  return (
    <svg className="block-blaster-cat-face" viewBox="0 0 64 64" aria-hidden="true">
      <path className="block-blaster-cat-head" d="M12 23 15 7l13 10c3-1 5-1 8 0L49 7l3 16c4 5 5 11 3 18-3 10-12 16-23 16S12 51 9 41c-2-7-1-13 3-18Z" />
      <path className="block-blaster-cat-ear" d="m17 20 1-8 7 7Zm30 0-1-8-7 7Z" />
      <path className="block-blaster-cat-detail" d="M21 32h8m6 0h8M32 34v6m-7 4c4 4 10 4 14 0" />
      <circle className="block-blaster-cat-eye" cx="25" cy="31" r="2.2" />
      <circle className="block-blaster-cat-eye" cx="39" cy="31" r="2.2" />
      <path className="block-blaster-cat-whiskers" d="m7 36 12 2m-12 5 12-1m38-6-12 2m12 5-12-1" />
    </svg>
  )
}

function PieceDrawing({ piece, level, disabled = false, drag = false }: {
  piece: BlockBlasterPiece
  level: number
  disabled?: boolean
  drag?: boolean
}) {
  const { width, height } = pieceSize(piece)
  const occupied = new Set(piece.cells.map(([x, y]) => y * width + x))
  return (
    <span
      className={`block-blaster-piece-shape${piece.icon ? ' cat-piece' : ''}${disabled ? ' unavailable' : ''}${drag ? ' drag-piece' : ''}`}
      style={{
        gridTemplateColumns: `repeat(${width}, 1fr)`,
        gridTemplateRows: `repeat(${height}, 1fr)`,
      }}
    >
      {Array.from({ length: width * height }, (_, index) => (
        <span
          key={index}
          className={occupied.has(index) ? `block-blaster-piece-block${piece.diagonal ? ' diagonal' : ''}` : 'block-blaster-piece-gap'}
          style={occupied.has(index) ? blockStyle(piece.color, level, piece.icon ? 'cats' : 'classic') : undefined}
        />
      ))}
      {piece.icon && <span className="block-blaster-piece-picture"><CatFace /></span>}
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
  const [dropCells, setDropCells] = useState<number[]>([])
  const [scoreBurst, setScoreBurst] = useState<{ id: number; points: number; lines: number; boardClear: boolean } | null>(null)
  const [dragPoint, setDragPoint] = useState<{ x: number; y: number; overBoard: boolean; cell: number } | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('align-block-blaster-sound') === 'on')
  const gameRef = useRef<HTMLElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ index: number; x: number; y: number; moved: boolean } | null>(null)
  const blastTimer = useRef<number | null>(null)
  const effectTimer = useRef<number | null>(null)
  const effectId = useRef(0)

  const selectedPiece = selected === null ? null : game.tray[selected]
  const preview = useMemo(
    () => selectedPiece ? previewBlockMove(game.board, selectedPiece, position.row, position.col) : { valid: false, cells: [], clears: [], lines: 0, iconCell: null },
    [game.board, position.col, position.row, selectedPiece],
  )
  const boardStyle = blockStyle((game.level - 1) % 5, game.level, game.theme)

  useEffect(() => () => {
    if (blastTimer.current) window.clearTimeout(blastTimer.current)
    if (effectTimer.current) window.clearTimeout(effectTimer.current)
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
    const points = next.lastMove?.points ?? 0
    setDropCells(next.lastMove?.placedCells ?? [])
    effectId.current += 1
    setScoreBurst({ id: effectId.current, points, lines: next.lastMove?.lines ?? 0, boardClear: next.lastMove?.boardClear ?? false })
    navigator.vibrate?.(next.lastMove?.lines ? [16, 28, 20] : 10)
    if (soundEnabled) playBlockSound(next.lastMove?.lines ?? 0, next.lastMove?.boardClear ?? false)
    if (effectTimer.current) window.clearTimeout(effectTimer.current)
    effectTimer.current = window.setTimeout(() => {
      setDropCells([])
      setScoreBurst(null)
    }, next.lastMove?.boardClear ? 1800 : 1100)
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

  function dragVisualPoint(event: ReactPointerEvent): { x: number; y: number; overBoard: boolean; cell: number } {
    const board = boardRef.current?.getBoundingClientRect()
    const cell = (board?.width ?? 320) / BLOCK_BLASTER_SIZE
    const lift = event.pointerType === 'touch' ? cell * 1.2 : 0
    return {
      x: event.clientX,
      y: event.clientY - lift,
      overBoard: !!pointerPosition(event),
      cell,
    }
  }

  function trayPointerDown(index: number, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!game.tray[index] || game.gameOver) return
    setSelected(index)
    setDragPoint(dragVisualPoint(event))
    dragRef.current = { index, x: event.clientX, y: event.clientY, moved: false }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function trayPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag) return
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true
    if (!drag.moved) return
    const next = pointerPosition(event)
    setDragPoint(dragVisualPoint(event))
    if (next) setPosition(next)
  }

  function trayPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (drag?.moved) {
      const next = pointerPosition(event)
      if (!next || !commit(drag.index, next)) setSelected(null)
    }
    setDragPoint(null)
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

  function changeTheme() {
    const nextTheme: BlockBlasterTheme = game.theme === 'cats' ? 'classic' : 'cats'
    const catPieces = new Set<string>()
    const next: BlockBlasterGame = {
      ...game,
      theme: nextTheme,
      board: game.board.map((cell, index) => {
        if (!cell) return null
        const pieceKey = cell.pieceId ?? `legacy-${index}`
        const showIcon = nextTheme === 'cats' && !catPieces.has(pieceKey)
        if (showIcon) catPieces.add(pieceKey)
        return { ...cell, icon: showIcon ? catIcon(index + game.level) : undefined }
      }),
      tray: game.tray.map((piece, index) => piece ? { ...piece, icon: nextTheme === 'cats' ? catIcon(index + game.level) : undefined } : null),
    }
    setTheme(nextTheme)
    setGame(next)
    save(next)
  }

  function toggleSound() {
    const next = !soundEnabled
    setSoundEnabled(next)
    localStorage.setItem('align-block-blaster-sound', next ? 'on' : 'off')
    if (next) playBlockSound(0, false)
  }

  const showPlacementPreview = !dragPoint || dragPoint.overBoard
  const previewCells = new Set(showPlacementPreview && preview.valid ? preview.cells : [])
  const clearingPreview = new Set(showPlacementPreview && preview.valid ? preview.clears : [])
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
          <div className="block-blaster-toolbar">
            <button type="button" className="secondary small" onClick={changeTheme} aria-label={`Change theme; current theme is ${game.theme === 'cats' ? 'Cat blocks' : 'Classic glow'}`}>
              {game.theme === 'cats' ? '🐱 Cat' : '✦ Glow'}
            </button>
            <button type="button" className="secondary small" onClick={toggleSound} aria-pressed={soundEnabled} aria-label={`Sound ${soundEnabled ? 'on' : 'off'}`}>
              {soundEnabled ? '♪ Sound on' : '♪ Sound off'}
            </button>
          </div>
          <div className="block-blaster-stats">
            <span><small>Level</small><strong key={`level-${game.level}`} className="block-blaster-stat-pop">{game.level}</strong></span>
            <span><small>Score</small><strong key={`score-${game.score}`} className="block-blaster-stat-pop block-blaster-score-stat">{game.score.toLocaleString()}</strong></span>
            <span><small>Lines</small><strong key={`lines-${game.linesCleared}`} className="block-blaster-stat-pop">{game.linesCleared}</strong></span>
            <span><small>Best combo</small><strong key={`combo-${game.bestCombo}`} className="block-blaster-stat-pop">{game.bestCombo || '—'}</strong></span>
          </div>

          <div
            className={`block-blaster-board${blastCells.length ? ' clearing' : ''}`}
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
                dropCells.includes(index) ? 'landing' : '',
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
                    commit(selected, {
                      row: Math.min(BLOCK_BLASTER_SIZE - size.height, Math.floor(index / 8)),
                      col: Math.min(BLOCK_BLASTER_SIZE - size.width, index % 8),
                    })
                  }}
                >
                  {(cell?.icon || (isPreview && preview.iconCell === index ? selectedPiece?.icon : '')) && (
                    <span className="block-blaster-cell-picture"><CatFace /></span>
                  )}
                </button>
              )
            })}
            {selectedPiece && dragPoint?.overBoard && preview.lines > 0 && (
              <div className="block-blaster-match-hint" aria-live="polite">
                ✦ {preview.lines > 1 ? `${preview.lines} lines` : 'Line'} ready!
              </div>
            )}
            {scoreBurst && (
              <div key={scoreBurst.id} className={`block-blaster-points-burst${scoreBurst.lines ? ' with-lines' : ''}${scoreBurst.boardClear ? ' board-clear' : ''}`} aria-live="polite">
                {scoreBurst.boardClear && <span className="block-blaster-clear-picture">{game.theme === 'cats' ? <CatFace /> : '✦'}</span>}
                <strong>+{scoreBurst.points}</strong>
                {scoreBurst.lines > 0 && <span>{scoreBurst.lines > 1 ? `${scoreBurst.lines} lines` : 'Line clear'}{lastMove && lastMove.combo > 1 ? ` · Combo ${lastMove.combo}` : ''}</span>}
                {scoreBurst.boardClear && <span>Board clear!</span>}
              </div>
            )}
            {scoreBurst?.boardClear && (
              <div className="block-blaster-board-confetti" aria-hidden="true">
                {Array.from({ length: 16 }, (_, index) => <i key={index} style={{ '--i': index } as CSSProperties} />)}
              </div>
            )}
          </div>

          {selectedPiece && dragPoint && (
            <div
              className={`block-blaster-floating-ghost${dragPoint.overBoard && !preview.valid ? ' invalid' : ''}`}
              style={{
                left: dragPoint.x,
                top: dragPoint.y,
                '--drag-cell': `${dragPoint.cell}px`,
              } as CSSProperties}
              aria-hidden="true"
            >
              <PieceDrawing piece={selectedPiece} level={game.level} drag />
            </div>
          )}

          <div className="block-blaster-tray-label">
            <strong>Choose a piece</strong>
            <span className="muted small">Drag to place · tap a piece, then the board also works</span>
          </div>
          <div className="block-blaster-tray" role="group" aria-label="Available pieces">
            {game.tray.map((piece, index) => {
              const available = !!piece && pieceCanFit(game.board, piece)
              return (
                <button
                  type="button"
                  key={piece?.id ?? `used-${index}`}
                  className={`block-blaster-tray-piece${selected === index ? ' selected' : ''}${selected === index && dragPoint ? ' drag-source' : ''}`}
                  disabled={!piece}
                  aria-label={piece ? `Piece ${index + 1}: ${piece.name}${available ? '' : ', does not currently fit'}` : `Piece ${index + 1}: placed`}
                  aria-pressed={selected === index}
                  onPointerDown={(event) => trayPointerDown(index, event)}
                  onPointerMove={trayPointerMove}
                  onPointerUp={trayPointerUp}
                  onPointerCancel={() => {
                    dragRef.current = null
                    setDragPoint(null)
                    setSelected(null)
                  }}
                >
                  {piece ? <PieceDrawing piece={piece} level={game.level} disabled={!available} /> : <span className="block-blaster-tray-used">Placed ✓</span>}
                </button>
              )
            })}
          </div>

          <p className="sr-only">Keyboard: 1–3 choose, arrow keys move, Enter or Space places, and Escape cancels.</p>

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
