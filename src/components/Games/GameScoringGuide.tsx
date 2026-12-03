import { useId, useRef } from 'react'

export function GameScoringGuide({ game }: { game: 'tetris' | 'flowerz' }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const tetris = game === 'tetris'

  return (
    <>
      <button type="button" className="game-scoring-open" onClick={() => dialog.current?.showModal()}>
        How scoring works
      </button>
      <dialog ref={dialog} className="game-scoring-guide" aria-labelledby={titleId}>
        <button type="button" className="game-scoring-close" aria-label="Close scoring guide" onClick={() => dialog.current?.close()}>×</button>
        <h2 id={titleId}>{tetris ? 'Tetris scoring' : 'Flowerz scoring'}</h2>
        <div className={`scoring-example ${tetris ? 'scoring-example-tetris' : 'scoring-example-flowerz'}`} aria-hidden="true">
          {tetris
            ? Array.from({ length: 12 }, (_, i) => <span key={i} />)
            : ['blue', 'blue', 'blue'].map((color, i) => <span key={i} className={color}>✿</span>)}
        </div>
        {tetris ? (
          <>
            <p>Clear lines to score. Every line-clear award is multiplied by your current level.</p>
            <dl className="scoring-points">
              <div><dt>1 line</dt><dd>100 × level</dd></div>
              <div><dt>2 lines</dt><dd>300 × level</dd></div>
              <div><dt>3 lines</dt><dd>500 × level</dd></div>
              <div><dt>4 lines</dt><dd>800 × level</dd></div>
            </dl>
            <p><strong>Bonuses:</strong> consecutive clears add 50 × combo × level; T-spins score 800 / 1200 / 1600 × level; back-to-back Tetrises or T-spins earn 1.5×. Emptying the board adds 800 / 1200 / 1800 / 2000 × level.</p>
          </>
        ) : (
          <>
            <p>Match 3 or more connected flowers of one color. Each matched flower is worth 10 points.</p>
            <dl className="scoring-points">
              <div><dt>3 flowers</dt><dd>No bonus</dd></div>
              <div><dt>4 flowers</dt><dd>+50</dd></div>
              <div><dt>5 flowers</dt><dd>+150</dd></div>
              <div><dt>6–9 flowers</dt><dd>+300 to +1,000</dd></div>
            </dl>
            <p><strong>Extra points:</strong> a chain reaction raises that wave's bonus by 50%; clearing every flower earns +1,000. A flower with a colored center changes to that center color instead of disappearing.</p>
          </>
        )}
      </dialog>
    </>
  )
}
