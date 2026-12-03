import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../UI/Icon'

/** An end state stays visible until dismissed, including when motion is reduced. */
export function GameOutcome({ success, title, children, onRetry, onExit, retryLabel = 'Play again', exitLabel = 'See top scores' }: {
  success: boolean
  title: string
  children: ReactNode
  onRetry?: () => void
  onExit?: () => void
  retryLabel?: string
  exitLabel?: string
}) {
  const [dismissed, setDismissed] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    if (!dismissed && dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [dismissed])
  if (dismissed) return null
  return (
    <dialog ref={dialog} className={`game-outcome ${success ? 'success' : 'finished'}`} role="alertdialog" aria-labelledby={titleId} onClose={() => setDismissed(true)}>
      {success && <svg className="game-fireworks" viewBox="0 0 200 90" aria-hidden="true">
        <g className="burst one" transform="translate(40 43)"><path d="M0 -7V-27 M5 -5L19 -19 M7 0H27 M5 5L19 19 M0 7V27 M-5 5L-19 19 M-7 0H-27 M-5 -5L-19 -19" /></g>
        <g className="burst two" transform="translate(160 38)"><path d="M0 -7V-27 M5 -5L19 -19 M7 0H27 M5 5L19 19 M0 7V27 M-5 5L-19 19 M-7 0H-27 M-5 -5L-19 -19" /></g>
      </svg>}
      <div className="game-outcome-icon" aria-hidden="true"><Icon name={success ? 'trophy' : 'rain'} /></div>
      <h2 id={titleId}>{title}</h2>
      <div>{children}</div>
      <div className="game-outcome-actions">
        {onRetry && <button type="button" onClick={onRetry}>{retryLabel}</button>}
        <button
          type="button"
          className={onRetry ? 'secondary' : ''}
          autoFocus
          onClick={() => {
            dialog.current?.close()
            onExit?.()
          }}
        >
          {onExit ? exitLabel : 'Review board'}
        </button>
      </div>
    </dialog>
  )
}
