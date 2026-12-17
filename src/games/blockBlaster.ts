export type BlockBlasterTheme = 'classic' | 'cats'

export interface BlockBlasterCell {
  color: number
  icon?: string
  pieceId?: string
}

export interface BlockBlasterPiece {
  id: string
  cells: readonly (readonly [number, number])[]
  name: string
  color: number
  icon?: string
  diagonal?: boolean
}

export interface BlockBlasterMove {
  piece: number
  placedCells?: number[]
  cells: number[]
  lines: number
  points: number
  combo: number
  boardClear: boolean
}

export interface BlockBlasterGame {
  version: 1
  board: (BlockBlasterCell | null)[]
  tray: (BlockBlasterPiece | null)[]
  theme: BlockBlasterTheme
  level: number
  score: number
  linesCleared: number
  piecesPlaced: number
  boardClears: number
  combo: number
  bestCombo: number
  emptyMovesInCombo: number
  gameOver: boolean
  nextPieceId: number
  lastMove: BlockBlasterMove | null
}

export const BLOCK_BLASTER_SIZE = 8

type Shape = readonly (readonly [number, number])[]
interface ShapeDefinition {
  name: string
  cells: Shape
  diagonal?: boolean
  weight: number
}

const SHAPES: ShapeDefinition[] = [
  { name: 'Single', cells: [[0, 0]], weight: 5 },
  { name: 'Domino', cells: [[0, 0], [1, 0]], weight: 4 },
  { name: 'Domino tall', cells: [[0, 0], [0, 1]], weight: 4 },
  { name: 'Line of 3', cells: [[0, 0], [1, 0], [2, 0]], weight: 4 },
  { name: 'Line of 3 tall', cells: [[0, 0], [0, 1], [0, 2]], weight: 4 },
  { name: 'Line of 4', cells: [[0, 0], [1, 0], [2, 0], [3, 0]], weight: 2 },
  { name: 'Line of 4 tall', cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 2 },
  { name: 'Line of 5', cells: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]], weight: 1 },
  { name: 'Line of 5 tall', cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], weight: 1 },
  { name: 'Square', cells: [[0, 0], [1, 0], [0, 1], [1, 1]], weight: 3 },
  { name: 'Big square', cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]], weight: 1 },
  { name: 'Wide rectangle', cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], weight: 1.5 },
  { name: 'Tall rectangle', cells: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]], weight: 1.5 },
  { name: 'Corner', cells: [[0, 0], [0, 1], [1, 1]], weight: 3 },
  { name: 'Corner up', cells: [[0, 0], [1, 0], [0, 1]], weight: 3 },
  { name: 'Corner right', cells: [[1, 0], [0, 1], [1, 1]], weight: 3 },
  { name: 'Corner tall', cells: [[0, 0], [1, 0], [1, 1]], weight: 3 },
  { name: 'Little L', cells: [[0, 0], [0, 1], [0, 2], [1, 2]], weight: 2 },
  { name: 'Little L mirror', cells: [[1, 0], [1, 1], [0, 2], [1, 2]], weight: 2 },
  { name: 'L', cells: [[0, 0], [0, 1], [1, 1], [2, 1]], weight: 2 },
  { name: 'L mirror', cells: [[2, 0], [0, 1], [1, 1], [2, 1]], weight: 2 },
  { name: 'T', cells: [[0, 0], [1, 0], [2, 0], [1, 1]], weight: 2 },
  { name: 'T up', cells: [[1, 0], [0, 1], [1, 1], [2, 1]], weight: 2 },
  { name: 'T left', cells: [[1, 0], [0, 1], [1, 1], [1, 2]], weight: 2 },
  { name: 'T right', cells: [[0, 0], [0, 1], [1, 1], [0, 2]], weight: 2 },
  { name: 'Step', cells: [[1, 0], [2, 0], [0, 1], [1, 1]], weight: 2 },
  { name: 'Step mirror', cells: [[0, 0], [1, 0], [1, 1], [2, 1]], weight: 2 },
  { name: 'Step tall', cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 2 },
  { name: 'Step tall mirror', cells: [[1, 0], [0, 1], [1, 1], [0, 2]], weight: 2 },
  { name: 'Large corner', cells: [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]], weight: 1 },
  { name: 'Large corner right', cells: [[2, 0], [2, 1], [0, 2], [1, 2], [2, 2]], weight: 1 },
  { name: 'Large corner up', cells: [[0, 0], [1, 0], [2, 0], [0, 1], [0, 2]], weight: 1 },
  { name: 'Large corner down', cells: [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]], weight: 1 },
  { name: 'Diagonal 2', cells: [[0, 0], [1, 1]], diagonal: true, weight: 0.35 },
  { name: 'Diagonal 3', cells: [[0, 0], [1, 1], [2, 2]], diagonal: true, weight: 0.3 },
  { name: 'Diagonal 4', cells: [[0, 0], [1, 1], [2, 2], [3, 3]], diagonal: true, weight: 0.2 },
]

const CAT_ICONS = ['🐱', '🐾', '😺', '😸', '😻', '🐈', '🐈‍⬛', '🐠', '🧶']

export function pieceSize(piece: BlockBlasterPiece): { width: number; height: number } {
  return {
    width: Math.max(...piece.cells.map(([x]) => x)) + 1,
    height: Math.max(...piece.cells.map(([, y]) => y)) + 1,
  }
}

function choose<T>(values: readonly T[], random: () => number): T {
  return values[Math.min(values.length - 1, Math.floor(random() * values.length))]
}

function randomShape(random: () => number): ShapeDefinition {
  const total = SHAPES.reduce((sum, shape) => sum + shape.weight, 0)
  let pick = random() * total
  for (const shape of SHAPES) {
    pick -= shape.weight
    if (pick <= 0) return shape
  }
  return SHAPES[0]
}

function makePiece(id: number, theme: BlockBlasterTheme, level: number, random: () => number): BlockBlasterPiece {
  const shape = randomShape(random)
  return {
    id: `piece-${id}`,
    cells: shape.cells,
    name: shape.name,
    color: (id + level - 1) % 5,
    icon: theme === 'cats' ? choose(CAT_ICONS, random) : undefined,
    diagonal: shape.diagonal,
  }
}

export function newBlockBlasterGame(theme: BlockBlasterTheme = 'classic', random: () => number = Math.random): BlockBlasterGame {
  const game: BlockBlasterGame = {
    version: 1,
    board: Array(BLOCK_BLASTER_SIZE * BLOCK_BLASTER_SIZE).fill(null),
    tray: [null, null, null],
    theme,
    level: 1,
    score: 0,
    linesCleared: 0,
    piecesPlaced: 0,
    boardClears: 0,
    combo: 0,
    bestCombo: 0,
    emptyMovesInCombo: 0,
    gameOver: false,
    nextPieceId: 1,
    lastMove: null,
  }
  return dealTray(game, random)
}

export function canPlaceBlockPiece(board: (BlockBlasterCell | null)[], piece: BlockBlasterPiece, row: number, col: number): boolean {
  return piece.cells.every(([x, y]) => {
    const boardRow = row + y
    const boardCol = col + x
    return boardRow >= 0 && boardRow < BLOCK_BLASTER_SIZE
      && boardCol >= 0 && boardCol < BLOCK_BLASTER_SIZE
      && !board[boardRow * BLOCK_BLASTER_SIZE + boardCol]
  })
}

export function pieceCanFit(board: (BlockBlasterCell | null)[], piece: BlockBlasterPiece): boolean {
  for (let row = 0; row < BLOCK_BLASTER_SIZE; row++) {
    for (let col = 0; col < BLOCK_BLASTER_SIZE; col++) {
      if (canPlaceBlockPiece(board, piece, row, col)) return true
    }
  }
  return false
}

export function remainingMoves(game: BlockBlasterGame): boolean {
  return game.tray.some((piece) => piece && pieceCanFit(game.board, piece))
}

export function assessBlockBlasterGameOver(game: BlockBlasterGame): BlockBlasterGame {
  return { ...game, gameOver: !remainingMoves(game) }
}

function fullLineIndexes(board: (BlockBlasterCell | null)[]): number[] {
  const cleared = new Set<number>()
  for (let row = 0; row < BLOCK_BLASTER_SIZE; row++) {
    if (Array.from({ length: BLOCK_BLASTER_SIZE }, (_, col) => row * BLOCK_BLASTER_SIZE + col).every((index) => board[index])) {
      for (let col = 0; col < BLOCK_BLASTER_SIZE; col++) cleared.add(row * BLOCK_BLASTER_SIZE + col)
    }
  }
  for (let col = 0; col < BLOCK_BLASTER_SIZE; col++) {
    if (Array.from({ length: BLOCK_BLASTER_SIZE }, (_, row) => row * BLOCK_BLASTER_SIZE + col).every((index) => board[index])) {
      for (let row = 0; row < BLOCK_BLASTER_SIZE; row++) cleared.add(row * BLOCK_BLASTER_SIZE + col)
    }
  }
  return [...cleared]
}

export function previewBlockMove(
  board: (BlockBlasterCell | null)[],
  piece: BlockBlasterPiece,
  row: number,
  col: number,
): { valid: boolean; cells: number[]; clears: number[]; lines: number; iconCell: number | null } {
  if (!canPlaceBlockPiece(board, piece, row, col)) return { valid: false, cells: [], clears: [], lines: 0, iconCell: null }
  const next = [...board]
  const cells = piece.cells.map(([x, y]) => (row + y) * BLOCK_BLASTER_SIZE + col + x)
  for (const index of cells) next[index] = { color: piece.color, pieceId: piece.id }
  const clears = fullLineIndexes(next)
  return {
    valid: true,
    cells,
    clears,
    lines: countFullLines(clears),
    iconCell: cells.length ? cells[Math.floor((cells.length - 1) / 2)] : null,
  }
}

function countFullLines(clearedCells: readonly number[]): number {
  const cells = new Set(clearedCells)
  let lines = 0
  for (let row = 0; row < BLOCK_BLASTER_SIZE; row++) {
    if (Array.from({ length: BLOCK_BLASTER_SIZE }, (_, col) => row * BLOCK_BLASTER_SIZE + col).every((index) => cells.has(index))) lines++
  }
  for (let col = 0; col < BLOCK_BLASTER_SIZE; col++) {
    if (Array.from({ length: BLOCK_BLASTER_SIZE }, (_, row) => row * BLOCK_BLASTER_SIZE + col).every((index) => cells.has(index))) lines++
  }
  return lines
}

function dealTray(game: BlockBlasterGame, random: () => number): BlockBlasterGame {
  const tray = Array.from({ length: 3 }, () => {
    const piece = makePiece(game.nextPieceId, game.theme, game.level, random)
    game = { ...game, nextPieceId: game.nextPieceId + 1 }
    return piece
  })
  if (!tray.some((piece) => pieceCanFit(game.board, piece))) {
    for (const shape of SHAPES) {
      const candidate = makePieceFromShape(shape, game.nextPieceId, game.theme, game.level, random)
      if (pieceCanFit(game.board, candidate)) {
        tray[2] = candidate
        game = { ...game, nextPieceId: game.nextPieceId + 1 }
        break
      }
    }
  }
  return assessBlockBlasterGameOver({ ...game, tray })
}

function makePieceFromShape(shape: ShapeDefinition, id: number, theme: BlockBlasterTheme, level: number, random: () => number): BlockBlasterPiece {
  return {
    id: `piece-${id}`,
    cells: shape.cells,
    name: shape.name,
    color: (id + level - 1) % 5,
    icon: theme === 'cats' ? choose(CAT_ICONS, random) : undefined,
    diagonal: shape.diagonal,
  }
}

export function placeBlockPiece(
  game: BlockBlasterGame,
  trayIndex: number,
  row: number,
  col: number,
  random: () => number = Math.random,
): BlockBlasterGame {
  if (game.gameOver) return game
  const piece = game.tray[trayIndex]
  if (!piece) return game
  const preview = previewBlockMove(game.board, piece, row, col)
  if (!preview.valid) return game

  const placed = [...game.board]
  for (const index of preview.cells) {
    placed[index] = {
      color: piece.color,
      icon: index === preview.iconCell ? piece.icon : undefined,
      pieceId: piece.id,
    }
  }
  const clearCells = fullLineIndexes(placed)
  const lines = countFullLines(clearCells)
  const board = [...placed]
  for (const index of clearCells) board[index] = null

  const combo = lines > 0
    ? (game.combo > 0 && game.emptyMovesInCombo < 3 ? game.combo + 1 : 1)
    : game.emptyMovesInCombo >= 2 ? 0 : game.combo
  const linePoints = lines ? 10 * lines * lines * Math.min(combo, 8) : 0
  const boardClear = !!lines && board.every((cell) => !cell)
  const points = piece.cells.length + linePoints + (boardClear ? 300 : 0)
  const tray = [...game.tray]
  tray[trayIndex] = null
  let next: BlockBlasterGame = {
    ...game,
    board,
    tray,
    level: boardClear ? game.level + 1 : game.level,
    score: game.score + points,
    linesCleared: game.linesCleared + lines,
    piecesPlaced: game.piecesPlaced + 1,
    boardClears: game.boardClears + (boardClear ? 1 : 0),
    combo,
    bestCombo: Math.max(game.bestCombo, combo),
    emptyMovesInCombo: lines ? 0 : game.emptyMovesInCombo + 1,
    gameOver: false,
    lastMove: { piece: trayIndex, placedCells: preview.cells, cells: clearCells, lines, points, combo, boardClear },
  }
  if (tray.every((candidate) => !candidate)) next = dealTray(next, random)
  return assessBlockBlasterGameOver(next)
}
