import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

/**
 * Something to look at first and an answer (or more) to reveal after thinking: The Daily's items and flashcards.
 * `open` / `onOpen` make it controlled (a flashcard waits for the answer before "Got it"). With `tapAnywhere`, the
 * reveal button stretches over the whole card (still one button, for keyboards and screen readers).
 */
export function RevealCard({
  label,
  icon,
  front,
  back,
  revealLabel = 'Show answer',
  open,
  onOpen,
  className = '',
  footer,
  tapAnywhere = false,
  canReveal = true,
  flip = false,
}: {
  label?: ReactNode
  icon?: IconName
  front: ReactNode
  back?: ReactNode
  revealLabel?: string
  open?: boolean
  onOpen?: () => void
  className?: string
  footer?: ReactNode
  /** The whole card shows the answer when tapped (flashcards), not just the small link. */
  tapAnywhere?: boolean
  /** False hides the reveal (a flashcard Challenge: pick an answer instead). */
  canReveal?: boolean
  /** Replace the question with an answer face instead of appending the answer underneath it. */
  flip?: boolean
}) {
  const [shown, setShown] = useState(false)
  const isOpen = open ?? shown
  const answerRef = useRef<HTMLDivElement>(null)
  const hasBack = back !== undefined && back !== null && back !== ''
  useEffect(() => {
    if (flip && isOpen) answerRef.current?.focus({ preventScroll: true })
  }, [flip, isOpen])
  const revealButton = hasBack && !isOpen && canReveal ? (
    <button
      type="button"
      className="link small reveal-button"
      onClick={() => {
        setShown(true)
        onOpen?.()
      }}
    >
      {revealLabel}
    </button>
  ) : null
  return (
    <div className={`reveal-card ${isOpen ? 'revealed' : ''}${flip ? ' flip-card' : ''}${tapAnywhere && canReveal && !isOpen ? ' tap-anywhere' : ''} ${className}`}>
      {label && (
        <div className="reveal-label">
          {icon && <Icon name={icon} />} {label}
        </div>
      )}
      {flip ? (
        <div className="reveal-flip">
          <div className="reveal-face reveal-question" aria-hidden={isOpen} inert={isOpen}>
            <div className="reveal-front">{front}</div>
            {revealButton}
          </div>
          {hasBack && isOpen && (
            <div className="reveal-face reveal-solution" ref={answerRef} tabIndex={-1} role="group" aria-label="Answer">
              <div className="reveal-back">{back}</div>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="reveal-front">{front}</div>
          {hasBack && isOpen ? <div className="reveal-back">{back}</div> : revealButton}
        </>
      )}
      {footer}
    </div>
  )
}
