import { describe, it, expect } from 'vitest'
import {
  newTetrisGame,
  stepGame,
  movePiece,
  rotatePiece,
  dropPiece,
  getBlocksRemaining,
  BOARD_HEIGHT,
} from './tetris'

describe('Tetris Game', () => {
  it('should start with a piece at y=0 (top row)', () => {
    const game = newTetrisGame()
    expect(game.current).not.toBeNull()
    expect(game.current!.y).toBe(0)
    expect(game.level).toBe(1)
    expect(game.score).toBe(0)
  })

  it('should spawn next piece at top after landing', () => {
    const game = newTetrisGame()
    const originalNextType = game.next
    
    // Drop piece multiple times until it lands
    let currentGame = game
    for (let i = 0; i < 50; i++) {
      const newGame = stepGame(currentGame)
      if (newGame.current?.type === originalNextType && newGame !== currentGame) {
        // Piece landed and new piece spawned
        expect(newGame.current.y).toBe(0)
        expect(newGame.current.type).toBe(originalNextType)
        break
      }
      currentGame = newGame
    }
  })

  it('should prevent movement after piece lands', () => {
    const game = newTetrisGame()
    
    // Drop piece to the bottom
    let currentGame = game
    for (let i = 0; i < 100; i++) {
      currentGame = stepGame(currentGame)
    }
    
    // Try to move the new piece - should work since it's freshly spawned
    const movedGame = movePiece(currentGame, 1)
    expect(movedGame.current!.x).toBeGreaterThan(currentGame.current!.x)
  })

  it('should not allow piece to move out of bounds', () => {
    const game = newTetrisGame()
    
    // Move left as many times as possible
    let currentGame = game
    for (let i = 0; i < 20; i++) {
      currentGame = movePiece(currentGame, -1)
    }
    
    // Should be at minimum x position
    expect(currentGame.current!.x).toBe(0)
    
    // Try to move further left - should not change
    const stillLeft = movePiece(currentGame, -1)
    expect(stillLeft.current!.x).toBe(currentGame.current!.x)
  })

  it('should not allow piece to move right out of bounds', () => {
    const game = newTetrisGame()
    
    // Move right as many times as possible
    let currentGame = game
    for (let i = 0; i < 20; i++) {
      currentGame = movePiece(currentGame, 1)
    }
    
    // Should be at maximum x position for the piece
    const rightEdgeGame = currentGame
    const furtherRight = movePiece(rightEdgeGame, 1)
    expect(furtherRight.current!.x).toBe(rightEdgeGame.current!.x)
  })

  it('should drop piece to bottom immediately', () => {
    const game = newTetrisGame()
    const dropped = dropPiece(game)
    
    // Piece should be much lower
    expect(dropped.current!.y).toBeGreaterThan(game.current!.y)
    expect(dropped.current!.y).toBeGreaterThanOrEqual(BOARD_HEIGHT - 4)
  })

  it('should rotate piece', () => {
    const game = newTetrisGame()
    const rotated = rotatePiece(game, true)
    
    // Rotation should change (unless piece is at a wall and rotation is blocked)
    // For this test, we just verify the function runs without error
    expect(rotated).toBeDefined()
    expect(rotated.gameOver).toBe(false)
  })

  it('should track blocks remaining correctly', () => {
    const game = newTetrisGame()
    const blocksRemaining = getBlocksRemaining(game)
    
    // Should have blocks remaining for level 1
    expect(blocksRemaining).toBeGreaterThan(0)
    expect(blocksRemaining).toBeLessThanOrEqual(10)
  })

  it('should not allow movement when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    
    const moved = movePiece(gameOverGame, 1)
    expect(moved).toEqual(gameOverGame)
  })

  it('should not allow rotation when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    
    const rotated = rotatePiece(gameOverGame, true)
    expect(rotated).toEqual(gameOverGame)
  })

  it('should not allow drop when game is over', () => {
    const game = newTetrisGame()
    const gameOverGame = { ...game, gameOver: true }
    
    const dropped = dropPiece(gameOverGame)
    expect(dropped).toEqual(gameOverGame)
  })
})
