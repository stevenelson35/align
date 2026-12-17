import { describe, expect, it } from 'vitest'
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
} from './blockBlaster'

const single = (id = 'single'): BlockBlasterPiece => ({ id, name: 'Single', cells: [[0, 0]], color: 0 })
const pair = (id = 'pair'): BlockBlasterPiece => ({ id, name: 'Pair', cells: [[0, 0], [1, 0]], color: 1 })

function emptyGame(): BlockBlasterGame {
  return {
    ...newBlockBlasterGame('classic', () => 0),
    board: Array(BLOCK_BLASTER_SIZE * BLOCK_BLASTER_SIZE).fill(null),
    tray: [single(), pair(), null],
    gameOver: false,
  }
}

describe('Block Blaster', () => {
  it('starts with an 8 × 8 board and three selectable pieces', () => {
    const game = newBlockBlasterGame('classic', () => 0.2)
    expect(game.board).toHaveLength(64)
    expect(game.tray.filter(Boolean)).toHaveLength(3)
    expect(game.board.every((cell) => !cell)).toBe(true)
  })

  it('allows disconnected diagonal shapes, but does not rotate their normalized cells', () => {
    const diagonal: BlockBlasterPiece = { id: 'd', name: 'Diagonal', cells: [[0, 0], [1, 1], [2, 2]], color: 2, diagonal: true }
    const board = Array(BLOCK_BLASTER_SIZE * BLOCK_BLASTER_SIZE).fill(null)
    expect(pieceSize(diagonal)).toEqual({ width: 3, height: 3 })
    expect(canPlaceBlockPiece(board, diagonal, 5, 5)).toBe(true)
    expect(canPlaceBlockPiece(board, diagonal, 6, 5)).toBe(false)
  })

  it('places blocks only on empty board cells', () => {
    const game = emptyGame()
    game.board[0] = { color: 4 }
    expect(placeBlockPiece(game, 1, 0, 0)).toBe(game)
    const placed = placeBlockPiece(game, 1, 2, 3, () => 0)
    expect(placed.board[19]).toEqual({ color: 1, icon: undefined, pieceId: 'pair' })
    expect(placed.board[20]).toEqual({ color: 1, icon: undefined, pieceId: 'pair' })
    expect(placed.tray[1]).toBeNull()
  })

  it('previews a row clear and scores placement plus the line', () => {
    const game = emptyGame()
    for (let col = 0; col < 7; col++) game.board[col] = { color: 3 }
    game.board[16] = { color: 3 }
    game.tray[0] = single()
    const preview = previewBlockMove(game.board, game.tray[0]!, 0, 7)
    expect(preview.valid).toBe(true)
    expect(preview.clears).toHaveLength(8)
    expect(preview.lines).toBe(1)

    const next = placeBlockPiece(game, 0, 0, 7, () => 0)
    expect(next.lastMove?.lines).toBe(1)
    expect(next.lastMove?.points).toBe(11)
    expect(next.linesCleared).toBe(1)
    expect(next.board.slice(0, 8).every((cell) => !cell)).toBe(true)
  })

  it('multiplies simultaneous line points and combines rows with columns', () => {
    const game = emptyGame()
    for (let index = 0; index < 8; index++) {
      if (index !== 7) game.board[index] = { color: 2 }
      if (index !== 0) game.board[index * 8 + 7] = { color: 2 }
    }
    game.board[16] = { color: 2 }
    const next = placeBlockPiece(game, 0, 0, 7, () => 0)
    expect(next.lastMove).toMatchObject({ lines: 2, points: 41, combo: 1 })
  })

  it('keeps one cat picture for the whole placed piece', () => {
    const game = emptyGame()
    game.theme = 'cats'
    game.tray[1] = { ...pair('cat-pair'), icon: 'cat-face' }
    const next = placeBlockPiece(game, 1, 2, 3, () => 0)
    const placed = next.board.filter((cell) => cell?.pieceId === 'cat-pair')
    expect(placed).toHaveLength(2)
    expect(placed.filter((cell) => cell?.icon)).toHaveLength(1)
    expect(placed.some((cell) => cell?.icon === 'cat-face')).toBe(true)
  })

  it('keeps a combo through two empty moves and resets it on the third', () => {
    let game = emptyGame()
    game = { ...game, tray: [single('a'), single('b'), single('c')], combo: 1, emptyMovesInCombo: 0 }
    game.board = Array(64).fill(null)
    game = placeBlockPiece(game, 0, 0, 0)
    game.tray[1] = single('b')
    game = placeBlockPiece(game, 1, 1, 0)
    expect(game.combo).toBe(1)
    expect(game.emptyMovesInCombo).toBe(2)
    game.tray[2] = single('c')
    game = placeBlockPiece(game, 2, 2, 0)
    expect(game.combo).toBe(0)
  })

  it('awards a board-clear bonus and advances the level', () => {
    const game = emptyGame()
    for (let col = 0; col < 7; col++) game.board[col] = { color: 3 }
    const next = placeBlockPiece(game, 0, 0, 7, () => 0)
    expect(next.lastMove?.boardClear).toBe(true)
    expect(next.lastMove?.points).toBe(311)
    expect(next.level).toBe(2)
    expect(next.boardClears).toBe(1)
  })

  it('refills only after all three pieces have been used', () => {
    let game = emptyGame()
    game.tray = [single('a'), single('b'), single('c')]
    const before = game.nextPieceId
    game = placeBlockPiece(game, 0, 0, 0, () => 0)
    expect(game.tray.filter(Boolean)).toHaveLength(2)
    game = placeBlockPiece(game, 1, 0, 1, () => 0)
    expect(game.tray.filter(Boolean)).toHaveLength(1)
    game = placeBlockPiece(game, 2, 0, 2, () => 0)
    expect(game.tray.filter(Boolean)).toHaveLength(3)
    expect(game.nextPieceId).toBeGreaterThan(before)
  })

  it('ends when no remaining tray piece can fit', () => {
    const game = emptyGame()
    game.board = Array.from({ length: 64 }, (_, index) =>
      (Math.floor(index / 8) + index % 8) % 2 === 0 ? null : { color: index % 5 },
    )
    game.tray = [pair('large')]
    expect(placeBlockPiece(game, 0, 0, 1)).toBe(game)
    game.tray = [single('fits'), pair('stuck')]
    game.gameOver = false
    const next = placeBlockPiece(game, 0, 0, 0, () => 0)
    expect(pieceCanFit(next.board, next.tray[1]!)).toBe(false)
    expect(next.gameOver).toBe(true)
  })

  it('checks remaining moves only after the placement clears space', () => {
    const game = emptyGame()
    const horizontalPair = pair('remaining')
    game.board = Array.from({ length: 64 }, (_, index) =>
      (Math.floor(index / 8) + index % 8) % 2 === 0 ? { color: 1 } : null,
    )
    for (let col = 0; col < 6; col++) {
      game.board[col] = { color: 1 }
    }
    game.board[6] = { color: 2 }
    game.tray = [single('clear'), horizontalPair]

    expect(pieceCanFit(game.board, horizontalPair)).toBe(false)
    const next = placeBlockPiece(game, 0, 0, 7, () => 0)
    expect(next.lastMove?.lines).toBe(1)
    expect(next.board.slice(0, 8).every((cell) => !cell)).toBe(true)
    expect(pieceCanFit(next.board, horizontalPair)).toBe(true)
    expect(next.gameOver).toBe(false)
  })
})
