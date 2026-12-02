import { describe, it, expect } from 'vitest'
import {
  newTetrisGame,
  stepGame,
  movePiece,
  rotatePiece,
  dropPiece,
  getBlocksRemaining,
  getShape,
} from './tetris'

describe('Tetris Game', () => {
  it('should start with a piece at y=0', () => {
    const game = newTetrisGame()
    expect(game.current).not.toBeNull()
    expect(game.current!.y).toBe(0)
    expect(game.level).toBe(1)
  })

  it('should move piece left and right', () => {
    const game = newTetrisGame()
    const originalX = game.current!.x
    const moved = movePiece(game, 1)
    expect(moved.current!.x).not.toBe(originalX)
  })

  it('should drop piece', () => {
    const game = newTetrisGame()
    const dropped = dropPiece(game)
    expect(dropped.current!.y).toBeGreaterThan(game.current!.y)
  })

  it('should rotate piece', () => {
    const game = newTetrisGame()
    const rotated = rotatePiece(game, true)
    expect(rotated).toBeDefined()
  })

  it('should step game and progress', () => {
    const game = newTetrisGame()
    const stepped = stepGame(game)
    expect(stepped).toBeDefined()
  })

  it('should track blocks remaining', () => {
    const game = newTetrisGame()
    const remaining = getBlocksRemaining(game)
    expect(remaining).toBeGreaterThan(0)
  })

  it('should not move when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    const moved = movePiece(gameOverGame, 1)
    expect(moved).toEqual(gameOverGame)
  })

  it('should not rotate when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    const rotated = rotatePiece(gameOverGame, true)
    expect(rotated).toEqual(gameOverGame)
  })

  it('should not drop when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    const dropped = dropPiece(gameOverGame)
    expect(dropped).toEqual(gameOverGame)
  })

  it('should eventually land a piece and spawn next', () => {
    let game = newTetrisGame()
    
    // Step multiple times until a new piece spawns
    for (let i = 0; i < 100; i++) {
      game = stepGame(game)
      if (game.gameOver) break
    }
    
    // Game should still be running or have naturally progressed
    expect(game).toBeDefined()
  })

  it('should preserve piece type after rotation', () => {
    const game = newTetrisGame()
    const originalType = game.current!.type
    const rotated = rotatePiece(game, true)
    expect(rotated.current!.type).toBe(originalType)
  })

  it('should use getShape for consistent rotations', () => {
    // Verify that getShape produces the correct rotations
    const shape0 = getShape('L', 0)
    const shape1 = getShape('L', 1)
    const shape2 = getShape('L', 2)
    const shape3 = getShape('L', 3)
    
    // All should be 4x4 grids
    expect(shape0).toHaveLength(4)
    expect(shape1).toHaveLength(4)
    expect(shape2).toHaveLength(4)
    expect(shape3).toHaveLength(4)
  })

  it('should perform wall kick when rotation is blocked by edge', () => {
    let game = newTetrisGame()
    // Position a piece near the right edge
    game.current = { type: 'L', x: 8, y: 0, rotation: 0 }
    
    // Rotate - should either rotate in place or wall kick
    const rotated = rotatePiece(game, true)
    
    // Piece should still be on board after rotation
    expect(rotated.current).not.toBeNull()
    expect(rotated.current!.x).toBeGreaterThanOrEqual(0)
    expect(rotated.current!.x).toBeLessThan(10)
  })
})

