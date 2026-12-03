/** Tetris game engine. */

export type Tetromino = 'I' | 'O' | 'T' | 'S' | 'Z' | 'L' | 'J'
export type Color = 'cyan' | 'yellow' | 'purple' | 'green' | 'red' | 'blue' | 'orange'

const COLORS: Record<Tetromino, Color> = {
  I: 'cyan',
  O: 'yellow',
  T: 'purple',
  S: 'green',
  Z: 'red',
  L: 'blue',
  J: 'orange',
}

/** Shapes as 4x4 grids (0 = empty, 1 = block). */
const SHAPES: Record<Tetromino, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1, 0, 0], [1, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  T: [[0, 1, 0, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  S: [[0, 1, 1, 0], [1, 1, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  Z: [[1, 1, 0, 0], [0, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  L: [[1, 0, 0, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
  J: [[0, 0, 1, 0], [1, 1, 1, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
}

export type Cell = { type: Tetromino; color: Color } | null

export interface Piece {
  type: Tetromino
  x: number
  y: number
  rotation: number
}

export interface TetrisBoard {
  width: number
  height: number
  cells: Cell[]
}

export interface TetrisGame {
  board: TetrisBoard
  current: Piece | null
  next: Tetromino
  level: number
  score: number
  linesCleared: number
  blocksPlacedThisLevel: number
  gameOver: boolean
  paused: boolean
  lastMoveWasRotation: boolean
  backToBackBonus: boolean
  comboCount: number
}

export const BOARD_WIDTH = 10
export const BOARD_HEIGHT = 20
export const BLOCKS_PER_LEVEL = 10

function randomTetromino(): Tetromino {
  const pieces: Tetromino[] = ['I', 'O', 'T', 'S', 'Z', 'L', 'J']
  return pieces[Math.floor(Math.random() * pieces.length)]
}

function getShape(type: Tetromino, rotation: number): number[][] {
  const base = SHAPES[type]
  let shape = base
  for (let i = 0; i < rotation % 4; i++) {
    shape = rotateClockwise(shape)
  }
  return shape
}

export { getShape }

function rotateClockwise(grid: number[][]): number[][] {
  const result = grid.map(() => [0, 0, 0, 0])
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      result[x][3 - y] = grid[y][x]
    }
  }
  return result
}

function canPlace(board: TetrisBoard, piece: Piece, shape: number[][]): boolean {
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if (shape[y][x]) {
        const boardX = piece.x + x
        const boardY = piece.y + y
        if (boardX < 0 || boardX >= board.width || boardY >= board.height) return false
        if (boardY >= 0 && board.cells[boardY * board.width + boardX]) return false
      }
    }
  }
  return true
}

function placePiece(board: TetrisBoard, piece: Piece, shape: number[][]): void {
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      if (shape[y][x]) {
        const boardY = piece.y + y
        const boardX = piece.x + x
        if (boardY >= 0 && boardY < board.height && boardX >= 0 && boardX < board.width) {
          board.cells[boardY * board.width + boardX] = { type: piece.type, color: COLORS[piece.type] }
        }
      }
    }
  }
}

function clearLines(board: TetrisBoard): number {
  let cleared = 0
  for (let y = board.height - 1; y >= 0; y--) {
    let full = true
    for (let x = 0; x < board.width; x++) {
      if (!board.cells[y * board.width + x]) {
        full = false
        break
      }
    }
    if (full) {
      board.cells.splice(y * board.width, board.width)
      board.cells.unshift(...Array(board.width).fill(null))
      cleared++
      y++
    }
  }
  return cleared
}

export function newTetrisGame(): TetrisGame {
  const board: TetrisBoard = {
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    cells: Array(BOARD_WIDTH * BOARD_HEIGHT).fill(null),
  }
  const nextType = randomTetromino()
  const startingType = randomTetromino()
  // Different pieces start at different X to be properly centered for rotation
  const startX = startingType === 'I' ? 3 : 3
  const piece: Piece = { type: startingType, x: startX, y: 0, rotation: 0 }
  return {
    board,
    current: piece,
    next: nextType,
    level: 1,
    score: 0,
    linesCleared: 0,
    blocksPlacedThisLevel: 0,
    gameOver: false,
    paused: false,
    lastMoveWasRotation: false,
    backToBackBonus: false,
    comboCount: 0,
  }
}

export function movePiece(game: TetrisGame, dx: number): TetrisGame {
  if (!game.current || game.gameOver || game.paused) return game
  const shape = getShape(game.current.type, game.current.rotation)
  const newX = game.current.x + dx
  if (canPlace(game.board, { ...game.current, x: newX }, shape)) {
    return { ...game, current: { ...game.current, x: newX }, lastMoveWasRotation: false }
  }
  return game
}

export function dropPiece(game: TetrisGame): TetrisGame {
  if (!game.current || game.gameOver || game.paused) return game
  const shape = getShape(game.current.type, game.current.rotation)
  let y = game.current.y
  while (canPlace(game.board, { ...game.current, y: y + 1 }, shape)) {
    y++
  }
  return { ...game, current: { ...game.current, y }, lastMoveWasRotation: false }
}

export function rotatePiece(game: TetrisGame, clockwise: boolean): TetrisGame {
  if (!game.current || game.gameOver || game.paused) return game
  const newRotation = clockwise ? (game.current.rotation + 1) % 4 : (game.current.rotation + 3) % 4
  const shape = getShape(game.current.type, newRotation)
  
  // Try rotation at current position only
  if (canPlace(game.board, { ...game.current, rotation: newRotation }, shape)) {
    return { ...game, current: { ...game.current, rotation: newRotation }, lastMoveWasRotation: true }
  }
  
  return game
}

function isTSpin(game: TetrisGame, cleared: number): boolean {
  // T-spin requires: T piece, last move was a rotation, and cleared lines
  if (!game.current || game.current.type !== 'T' || !game.lastMoveWasRotation || cleared === 0) {
    return false
  }
  return true
}

function calculateLineClearScore(cleared: number, level: number, isTSpin: boolean, backToBack: boolean): number {
  if (isTSpin) {
    const baseScores = {
      1: 800,
      2: 1200,
      3: 1600,
    }
    const score = baseScores[cleared as 1 | 2 | 3] || 0
    return score * level * (backToBack ? 1.5 : 1)
  }

  const baseScores = {
    1: 100,  // Single
    2: 300,  // Double
    3: 500,  // Triple
    4: 800,  // Tetris
  }
  const score = baseScores[cleared as 1 | 2 | 3 | 4] || 0
  return score * level * (backToBack ? 1.5 : 1)
}

function isBoardEmpty(board: TetrisBoard): boolean {
  return board.cells.every(cell => !cell)
}

function calculatePerfectClearBonus(cleared: number, level: number, backToBack: boolean): number {
  const baseScores = {
    1: 800,
    2: 1200,
    3: 1800,
    4: 2000,
  }
  const score = baseScores[cleared as 1 | 2 | 3 | 4] || 0
  return score * level * (backToBack ? 1.6 : 1) // 3200 / 2000 = 1.6x for back-to-back
}

export function stepGame(game: TetrisGame): TetrisGame {
  if (game.gameOver || game.paused || !game.current) return game

  const shape = getShape(game.current.type, game.current.rotation)
  const nextY = game.current.y + 1

  if (canPlace(game.board, { ...game.current, y: nextY }, shape)) {
    return { ...game, current: { ...game.current, y: nextY } }
  }

  placePiece(game.board, game.current, shape)
  const cleared = clearLines(game.board)
  const isBoardEmptyAfterClear = isBoardEmpty(game.board)
  const isCurrentTSpin = isTSpin(game, cleared)
  const isBackToBack = game.backToBackBonus && (isCurrentTSpin || cleared === 4)
  
  let scoreGain = 0

  if (cleared > 0) {
    scoreGain = calculateLineClearScore(cleared, game.level, isCurrentTSpin, isBackToBack)
    
    // Add combo bonus: 50 × combo × level
    if (game.comboCount > 0) {
      scoreGain += 50 * game.comboCount * game.level
    }

    // Add perfect clear bonus if applicable
    if (isBoardEmptyAfterClear) {
      scoreGain += calculatePerfectClearBonus(cleared, game.level, isBackToBack)
    }
  }

  const newScore = game.score + scoreGain
  const newLinesCleared = game.linesCleared + cleared
  const newBlocksPlaced = game.blocksPlacedThisLevel + 1
  const newComboCount = cleared > 0 ? game.comboCount + 1 : 0
  const newBackToBackBonus = isCurrentTSpin || cleared === 4

  const blocksForLevel = BLOCKS_PER_LEVEL + (game.level - 1) * 2
  const nextLevel = newBlocksPlaced >= blocksForLevel ? game.level + 1 : game.level
  const blocksThisLevel = newBlocksPlaced >= blocksForLevel ? 0 : newBlocksPlaced

  const nextPiece: Piece = { type: game.next, x: game.next === 'I' ? 3 : 3, y: 0, rotation: 0 }
  const nextNextType = randomTetromino()

  if (!canPlace(game.board, nextPiece, getShape(game.next, 0))) {
    return {
      ...game,
      score: newScore,
      linesCleared: newLinesCleared,
      level: nextLevel,
      blocksPlacedThisLevel: blocksThisLevel,
      lastMoveWasRotation: false,
      backToBackBonus: newBackToBackBonus,
      comboCount: newComboCount,
      gameOver: true,
    }
  }

  return {
    ...game,
    current: nextPiece,
    next: nextNextType,
    score: newScore,
    linesCleared: newLinesCleared,
    level: nextLevel,
    blocksPlacedThisLevel: blocksThisLevel,
    lastMoveWasRotation: false,
    backToBackBonus: newBackToBackBonus,
    comboCount: newComboCount,
  }
}

export function getBlocksRemaining(game: TetrisGame): number {
  const blocksForLevel = BLOCKS_PER_LEVEL + (game.level - 1) * 2
  return Math.max(0, blocksForLevel - game.blocksPlacedThisLevel)
}

export function getLevelSpeed(level: number): number {
  return 1000 - (level - 1) * 50
}
