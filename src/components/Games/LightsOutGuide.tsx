import { useId, useRef } from 'react'
import { LIGHTS_OUT_BOTTOM_GUIDE } from '../../games/lightsOut'

function LightPattern({ pattern, presses = false }: { pattern: string; presses?: boolean }) {
  const columns = [...pattern].flatMap((bit, index) => bit === '1' ? [index + 1] : [])
  return (
    <svg className="lights-guide-pattern" viewBox="0 0 120 24" role="img" aria-label={`${presses ? 'Press top-row columns' : 'Lit bottom-row columns'} ${columns.join(', ')}`}>
      {[...pattern].map((bit, index) => (
        <g key={index} transform={`translate(${index * 24} 0)`}>
          <rect x="2" y="2" width="20" height="20" rx="4" className={bit === '1' ? 'on' : ''} />
          {bit === '1' && (presses ? <path d="M7 12H17M12 7V17" /> : <circle cx="12" cy="12" r="3" />)}
        </g>
      ))}
    </svg>
  )
}

export function LightsOutGuide({ onOpen }: { onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  return (
    <>
      <button type="button" className="secondary small" onClick={() => {
        dialog.current?.showModal()
        onOpen()
      }} title="Show the 5 × 5 pattern chart (counts as one hint)">
        Bottom-row guide
      </button>
      <dialog ref={dialog} className="game-scoring-guide lights-guide" aria-labelledby={titleId}>
        <button type="button" className="game-scoring-close secondary" aria-label="Close bottom-row guide" onClick={() => dialog.current?.close()}>×</button>
        <h2 id={titleId}>Lights Out: bottom-row guide</h2>
        <p>For the 5 × 5 board. First clear the top four rows: work downward, tapping directly below each light that is still on.</p>
        <p>Match the remaining bottom row below. Tap the marked squares in the <strong>top row</strong>, then work downward again in the same way.</p>
        <table className="lights-guide-table">
          <thead><tr><th scope="col">Bottom row lit</th><th scope="col">Tap in the top row</th></tr></thead>
          <tbody>
            {LIGHTS_OUT_BOTTOM_GUIDE.map(({ bottom, top }) => (
              <tr key={bottom}><td><LightPattern pattern={bottom} /></td><td><LightPattern pattern={top} presses /></td></tr>
            ))}
          </tbody>
        </table>
        <p className="small muted">Read left to right. Yellow dots are lit; yellow + squares are taps. If the bottom row is already dark, you are done. The chart only applies when all other rows are dark.</p>
        <p className="small">Each time you open this guide counts as one hint. No moves are made for you, and the clock keeps running.</p>
        <button type="button" onClick={() => dialog.current?.close()}>Back to puzzle</button>
      </dialog>
    </>
  )
}
