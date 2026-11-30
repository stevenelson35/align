import { trackPositions, type Challenge } from '../../utils/challenges'

/** Compact start-to-goal track with a separate lane for nearby players. */
export function ChallengeTrack({ c }: { c: Pick<Challenge, 'players' | 'goalIcon'> }) {
  const spots = trackPositions(c)
  const lanes = Math.max(1, ...spots.map((s) => s.lane + 1))
  return (
    <span className="challenge-track" aria-hidden="true">
      <span className="challenge-track-run" style={{ height: `${lanes * 1.05}rem` }}>
        <span className="challenge-track-line" />
        {spots.map((s) => (
          <span key={s.uid} className="challenge-track-icon"
            style={{ left: `${s.pct}%`, transform: `translateX(-${s.pct}%)`, bottom: `${s.lane * 1.05}rem`, borderColor: c.players[s.uid].color }}
            title={`${c.players[s.uid].nickname}: ${s.pct}%`}>
            {c.players[s.uid].icon}
          </span>
        ))}
      </span>
      <span className="challenge-track-goal">{c.goalIcon}</span>
    </span>
  )
}
