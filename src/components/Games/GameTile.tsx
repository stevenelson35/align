import { isLogicGame } from '../../games/logic'
import { GameExample } from './GameExample'
import type { GameId } from '../../games/catalog'
import { FlowerArt } from './FlowersGame'

export function GameTile({
  id,
  name,
  description,
  pinned,
  daily = false,
  doneToday = false,
  onPlay,
  onPin,
}: {
  id: GameId
  name: string
  description: string
  pinned: boolean
  /** A new puzzle every day (and whether you've finished today's). */
  daily?: boolean
  doneToday?: boolean
  onPlay: () => void
  onPin: () => void
}) {
  return (
    <article className="game-tile card">
      <button type="button" className="game-tile-main" onClick={onPlay}>
        {id === 'wordle' ? (
          <span className="game-mini-picture game-mini-wordle" role="img" aria-label={`${name} preview`}>
            {['W', 'O', 'R', 'D', 'L'].map((letter, i) => <span key={letter} className={i < 3 ? 'correct' : 'absent'}>{letter}</span>)}
          </span>
        ) : id === 'sliding-tiles' ? (
          <span className="game-mini-picture game-mini-slider" role="img" aria-label={`${name} preview`}>
            {Array.from({ length: 9 }, (_, i) => <span key={i} className={i === 8 ? 'empty' : 'number'}>{i === 8 ? '' : i + 1}</span>)}
          </span>
        ) : id === 'flowers' ? (
          <span className="game-mini-picture game-mini-flowers" role="img" aria-label={`${name} preview`}>
            <FlowerArt color="blue" /><FlowerArt color="red" /><FlowerArt color="yellow" />
          </span>
        ) : id === 'flowerz' ? (
          <span className="game-mini-picture game-mini-flowerz" role="img" aria-label={`${name} preview`}>
            <FlowerArt color="red" /><FlowerArt color="yellow" /><FlowerArt color="blue" />
            <FlowerArt color="purple" /><FlowerArt color="pink" /><FlowerArt color="orange" />
            <FlowerArt color="green" /><FlowerArt color="red" /><FlowerArt color="yellow" />
          </span>
        ) : id === 'glider' ? (
          <span className="game-mini-picture game-mini-glider" role="img" aria-label={`${name} preview`}>
            <span className="glider-mini-tower top" />
            <span className="glider-mini-plane">➤</span>
            <span className="glider-mini-tower bottom" />
          </span>
        ) : isLogicGame(id) ? (
          <span className="game-mini-picture game-mini-example">
            <GameExample id={id} />
          </span>
        ) : id === 'tower-of-hanoi' ? (
          <span className="game-mini-picture game-mini-hanoi" role="img" aria-label={`${name} preview`}>
            <span className="hanoi-mini-stack"><i /><i /><i /></span>
            <span className="hanoi-mini-stack"><i /></span>
            <span className="hanoi-mini-stack" />
          </span>
        ) : id === 'tetris' ? (
          <span className="game-mini-picture game-mini-tetris" role="img" aria-label={`${name} preview`}>
            {Array.from({ length: 50 }, (_, i) => {
              const row = Math.floor(i / 10)
              const col = i % 10
              const isBlock = (row < 2 && col > 2 && col < 8) || (row === 2 && col > 3 && col < 7) || (row > 2)
              return <span key={i} className={isBlock ? 'tetris-block' : ''} />
            })}
          </span>
        ) : id === 'block-blaster' ? (
          <span className="game-mini-picture game-mini-example game-mini-block-blaster">
            <GameExample id="block-blaster" />
          </span>
        ) : (
          <span className={`game-mini-picture game-mini-${id}`} role="img" aria-label={`${name} preview`}>
            {Array.from({ length: 25 }, (_, i) => <span key={i} className={((i * 7 + 3) % 5 < 2) ? 'lit' : ''} />)}
          </span>
        )}
        <span className="game-tile-copy">
          <strong>
            {name}
            {daily && <span className={`badge daily-badge${doneToday ? ' done' : ''}`}>{doneToday ? '✓ Today’s done' : 'Daily'}</span>}
          </strong>
          <span className="muted small">{description}</span>
        </span>
      </button>
      <div className="row">
        <button type="button" className="small" onClick={onPlay}>Play</button>
        <button type="button" className="secondary small" onClick={onPin} aria-pressed={pinned}>
          {pinned ? '★ Pinned' : '☆ Pin'}
        </button>
      </div>
    </article>
  )
}
