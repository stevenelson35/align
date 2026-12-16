import { useCallback, useEffect, useRef, useState } from 'react'
import { today } from '../../engine/dates'
import { completeGameChallenge, findOwnChallenge, inviteToGame, recordGameScore, startGameChallenge, useGameChallenge, useGameScores, type GameChallenge } from '../../firebase/games'
import { useApp } from '../../hooks/useApp'
import { isLightsOutSolved, lightsOutBoard, lightsOutHint, newLightsOutSeed, toggleLights } from '../../games/lightsOut'
import { celebrate } from '../../utils/celebrate'
import { Icon } from '../UI/Icon'
import { compareGameResults, DAILY_GAMES, formatGameResult, GAMES, gameById, isDailyGame, nextDaily, type GameId } from '../../games/catalog'
import { GameTile } from './GameTile'
import { setPinnedGames } from '../../firebase/db'
import { TowerOfHanoiGame } from './TowerOfHanoiGame'
import { SlidingTilesGame } from './SlidingTilesGame'
import { GameInvitationsBlock } from './GameInvitationsBlock'
import { GliderGame } from './GliderGame'
import { earnDaily } from '../../firebase/play'
import { WordleGame } from './WordleGame'
import { HangmanGameView } from './HangmanGame'
import { PipesGameView } from './PipesGame'
import { FlowersGame } from './FlowersGame'
import { FlowerzGame } from './FlowerzGame'
import { LogicGame } from './LogicGames'
import { DailyBar } from './DailyBar'
import { FamilyResults } from './FamilyResults'
import { GameExample } from './GameExample'
import { useDailyDone } from '../../hooks/useDailyDone'
import { isLogicGame } from '../../games/logic'
import { dailyFinishedHere, markDailyFinished, readDailyStart, saveDailyStart } from '../../games/dailyStorage'
import { TetrisGame } from './TetrisGame'
import { LightsOutGuide } from './LightsOutGuide'
import { DailyLeaderboard } from './DailyLeaderboard'
import { BlockBlasterGame } from './BlockBlasterGame'

const seconds = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`
export function GamesView({ challengeId, gameId, day, daily = false }: { challengeId?: string; gameId?: string; day?: string; /** Playing through today's daily games: the bar, and no challenges. */ daily?: boolean }) {
  const app = useApp()
  const { challenge, error: challengeError } = useGameChallenge(challengeId)
  const selectedGame = challengeId ? challenge?.gameId ?? null : gameId && gameById(gameId) ? gameId as GameId : null
  const [gameSearch, setGameSearch] = useState('')
  const [seed, setSeed] = useState(today)
  const { scores, error: scoreError } = useGameScores('lights-out', seed, app.canPlay && selectedGame === 'lights-out')
  const [board, setBoard] = useState(() => lightsOutBoard(seed))
  const [moves, setMoves] = useState(0)
  const [solved, setSolved] = useState(false)
  // Solving a puzzle (Lights Out, Tower of Hanoi, Picture Slider) earns Glider play time, once a day each.
  useEffect(() => {
    if (solved && selectedGame && app.canPlay) void earnDaily(app.uid, selectedGame, today()).catch(() => undefined)
  }, [solved, selectedGame, app.canPlay, app.uid])
  const [elapsed, setElapsed] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [inviting, setInviting] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const startedAt = useRef(0)
  const challengeLoaded = useRef('')
  const startedChallenge = useRef('')

  // Lights Out waits for Start (the board hidden, the clock still), like the other daily puzzles.
  const [lightsStarted, setLightsStarted] = useState(false)
  // Today's puzzle is one go (no challenge): its first Start is remembered on this device, with the hints taken.
  const lightsToday = !challengeId && seed === today()
  const [lightsHints, setLightsHints] = useState(0)
  const [pressed, setPressed] = useState<number[]>([])
  function startLights() {
    const saved = lightsToday ? readDailyStart(app.uid, 'lights-out', seed) : null
    startedAt.current = saved?.at ?? Date.now()
    if (lightsToday && !saved) saveDailyStart(app.uid, 'lights-out', seed, { at: startedAt.current, hints: 0 })
    setLightsHints(saved?.hints ?? 0)
    setLightsStarted(true)
  }

  useEffect(() => {
    if (selectedGame === 'lights-out' && lightsStarted && !solved) {
      const timer = window.setInterval(() => setElapsed(Date.now() - startedAt.current), 250)
      return () => window.clearInterval(timer)
    }
  }, [seed, selectedGame, solved, lightsStarted])

  useEffect(() => {
    if (!challengeId || !challenge || challenge.gameId !== 'lights-out' || challengeLoaded.current === challenge.id) return
    challengeLoaded.current = challenge.id
    const puzzleId = challenge.payload?.puzzleId ?? challenge.seed
    if (!puzzleId) return
    // Loading a challenge that just arrived from the database into the board: a sync from outside React, once per
    // challenge (guarded by challengeLoaded), not derived state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeed(puzzleId)
    setBoard(lightsOutBoard(puzzleId))
    setMoves(0)
    setSolved(false)
    setSaved(false)
    setElapsed(0)
    setNote(null)
    setError(null)
    startedAt.current = Date.now()
  }, [challengeId, challenge])

  useEffect(() => {
    if (!challengeId || !challenge || challenge.gameId === 'wordle' || challenge.status !== 'pending'
      || startedChallenge.current === challenge.id) return
    startedChallenge.current = challenge.id
    startGameChallenge(challenge.id).catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }, [challengeId, challenge])

  // A Wordle challenge link to someone else's copy (each player has their own): go to yours instead. Until the
  // lookup says there's none, this counts as on the way (no "not for you" flash).
  const wrongCopy = !!challengeId && !!challenge && challenge.gameId === 'wordle' && challenge.to !== app.uid && !!challenge.payload?.puzzleId
  const [noOwnCopy, setNoOwnCopy] = useState<string | null>(null)
  const redirecting = wrongCopy && noOwnCopy !== challengeId
  useEffect(() => {
    const puzzleId = challenge?.payload?.puzzleId
    if (!wrongCopy || !challengeId || !puzzleId) return
    let live = true
    findOwnChallenge(app.uid, puzzleId)
      .then((own) => {
        if (!live) return
        if (own && own !== challengeId) app.navigate({ view: 'games', challengeId: own })
        else setNoOwnCopy(challengeId)
      })
      .catch(() => live && setNoOwnCopy(challengeId))
    return () => {
      live = false
    }
  }, [wrongCopy, challengeId, challenge, app])

  const validChallenge = !challengeId || (
    !!selectedGame && !!gameById(selectedGame) && challenge?.to === app.uid && challenge.gameId === selectedGame
    && (challenge.status === 'pending' || challenge.status === 'playing'
      || (challenge.status === 'completed' && (solved || selectedGame === 'wordle'))
      || (challenge.status === 'abandoned' && selectedGame === 'wordle'))
  )
  const setupError = challengeError
    ?? (challengeId && challenge === null ? 'This challenge is no longer available.' : null)
    ?? (challengeId && challenge && !validChallenge && !redirecting ? 'This challenge was already completed or was not meant for your account.' : null)
  const people = Object.entries(app.household.members)
    .filter(([id, member]) => id !== app.uid && (member.role === 'member' || member.role === 'viewer') && !member.bot)
    .sort((a, b) => a[1].displayName.localeCompare(b[1].displayName))
  const dailyDone = useDailyDone()
  const pinnedGames = app.member.pinnedGames ?? ['lights-out', 'tower-of-hanoi', 'sliding-tiles', 'wordle']

  function togglePin(id: GameId) {
    const next = pinnedGames.includes(id) ? pinnedGames.filter((x) => x !== id) : [...pinnedGames, id]
    setPinnedGames(app.uid, next).catch((err) => setError(err instanceof Error ? err.message : String(err)))
  }

  const saveResult = useCallback(async (resultMoves: number, resultMs: number, currentChallenge?: GameChallenge) => {
    if (saving || saved) return
    setSaving(true)
    setError(null)
    try {
      // A practice puzzle isn't saved: only today's (or a challenge's) counts.
      if (!lightsToday && !currentChallenge) {
        setSaved(true)
        celebrate({ done: 1, total: 1, message: 'Solved!' })
        return
      }
      if (lightsToday) markDailyFinished(app.uid, 'lights-out', seed)
      const result = { moves: resultMoves, ms: resultMs, ...(lightsHints ? { hints: lightsHints } : {}) }
      const personalBest = await recordGameScore(app.uid, 'lights-out', seed, result)
      if (currentChallenge) await completeGameChallenge(currentChallenge.id, result)
      setSaved(true)
      if (personalBest) {
        const familyBest = !scores.length || compareGameResults('lights-out', result, scores[0].best) < 0
        celebrate({ done: 1, total: 1, message: familyBest ? 'New family high score!' : 'New personal best!' })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }, [app.uid, seed, saving, saved, scores, lightsToday, lightsHints])

  const press = useCallback((index: number) => {
    if (solved || !validChallenge) return
    const next = toggleLights(board, index)
    const count = moves + 1
    setBoard(next)
    setMoves(count)
    setPressed((p) => [...p, index])
    if (isLightsOutSolved(next)) {
      const time = Math.max(1, Date.now() - startedAt.current)
      setElapsed(time)
      setSolved(true)
      void saveResult(count, time, challengeId ? challenge ?? undefined : undefined)
    }
  }, [board, moves, solved, validChallenge, challengeId, challenge, saveResult])

  /** Clear the board (today's clock keeps going: it's one go). */
  function resetLights() {
    setBoard(lightsOutBoard(seed))
    setMoves(0)
    setPressed([])
  }

  /** A practice puzzle: a new board, not on today's results, its own clock. */
  function practiceLights() {
    const nextSeed = newLightsOutSeed()
    setSeed(nextSeed)
    setBoard(lightsOutBoard(nextSeed))
    setMoves(0)
    setPressed([])
    setLightsHints(0)
    setSolved(false)
    setSaved(false)
    setElapsed(0)
    setNote(null)
    setError(null)
    startedAt.current = Date.now()
    setLightsStarted(true)
  }

  function countLightsHint() {
    const next = lightsHints + 1
    setLightsHints(next)
    if (lightsToday) saveDailyStart(app.uid, 'lights-out', seed, { at: startedAt.current, hints: next })
  }

  function lightsHint() {
    const h = lightsOutHint(seed, pressed)
    if (h === null || solved) return
    countLightsHint()
    press(h)
  }

  function newPuzzle() {
    if (challengeId) {
      app.navigate({ view: 'games' })
      return
    }
    practiceLights()
  }

  async function sendInvites() {
    setInviting(true)
    setError(null)
    setNote(null)
    try {
      await inviteToGame(app.uid, selected, 'lights-out', { puzzleId: seed, version: 1 })
      setNote(`Challenge sent to ${selected.length} ${selected.length === 1 ? 'person' : 'people'}.`)
      setSelected([])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setInviting(false)
    }
  }

  if (!app.canPlay) return <p className="muted">Family games are for the family’s accounts.</p>
  if (challengeId && challenge === undefined && !challengeError) return <p className="muted">Opening your challenge…</p>
  if (setupError) return <p className={challengeError ? 'error' : 'muted'}>{setupError}</p>
  if (redirecting) return <p className="muted">Opening your copy of this challenge…</p>
  if (!validChallenge) return <p className="muted">Opening Lights Out…</p>
  if (selectedGame === 'tower-of-hanoi') {
    return <TowerOfHanoiGame challenge={challengeId ? challenge ?? undefined : undefined} onSolved={() => setSolved(true)} />
  }
  if (selectedGame === 'sliding-tiles') {
    return <SlidingTilesGame challenge={challengeId ? challenge ?? undefined : undefined} onSolved={() => setSolved(true)} />
  }
  if (selectedGame === 'hangman') return <HangmanGameView />
  if (selectedGame === 'pipes') return <PipesGameView />
  if (selectedGame === 'flowers') return <FlowersGame />
  if (selectedGame === 'flowerz') return <FlowerzGame />
  if (selectedGame === 'glider') return <GliderGame />
  if (selectedGame === 'tetris') return <TetrisGame />
  if (selectedGame === 'block-blaster') return <BlockBlasterGame />
  if (daily && !selectedGame && !challengeId) return <DailyLeaderboard />
  // Today's daily games: the bar to step through them (not on a challenge).
  const dailyBar = daily && !challengeId && selectedGame && isDailyGame(selectedGame) ? <DailyBar current={selectedGame} /> : null
  if (selectedGame && isLogicGame(selectedGame))
    return (
      <>
        {dailyBar}
        <LogicGame key={selectedGame} id={selectedGame} daily={daily} />
      </>
    )
  if (selectedGame === 'wordle') {
    return (
      <>
        {dailyBar}
        <WordleGame key={challengeId ?? `daily${day ?? ''}`} challenge={challengeId ? challenge ?? undefined : undefined} day={challengeId ? undefined : day} daily={daily} />
      </>
    )
  }
  if (!selectedGame) {
    const visibleGames = GAMES.filter((game) => `${game.name} ${game.description}`.toLowerCase().includes(gameSearch.trim().toLowerCase()))
    return (
      <section className="games-view">
        <header className="view-header">
          <h2><Icon name="sparkle" /> Games</h2>
          <span className="muted small">Find a game to play or pin</span>
        </header>
        <div className="daily-start card">
          <div className="grow">
            <strong>Today’s daily games</strong>
            <span className="muted small"> · {DAILY_GAMES.filter((g) => dailyDone.has(g)).length} of {DAILY_GAMES.length} done</span>
            <p className="muted small">A new puzzle in each every day, the same for everyone: step through them with ‹ ›.</p>
          </div>
          <button type="button" className="small" onClick={() => app.navigate({ view: 'games', gameId: nextDaily(dailyDone), daily: true })}>
            <Icon name="play" /> {dailyDone.size ? 'Keep going' : 'Play them'}
          </button>
        </div>
        <GameInvitationsBlock />
        <label className="games-search">
          <input
            type="search"
            aria-label="Search games"
            value={gameSearch}
            onChange={(e) => setGameSearch(e.target.value)}
            placeholder="Search games…"
          />
        </label>
        <div className="game-library">
          {visibleGames.map((game) => (
            <GameTile
              key={game.id}
              {...game}
              pinned={pinnedGames.includes(game.id)}
              daily={isDailyGame(game.id)}
              doneToday={dailyDone.has(game.id)}
              onPlay={() => app.navigate({ view: 'games', gameId: game.id })}
              onPin={() => togglePin(game.id)}
            />
          ))}
        </div>
        {!visibleGames.length && <p className="muted small">No games match that search.</p>}
        {error && <p className="error small">{error}</p>}
      </section>
    )
  }

  const myLights = scores.find((x) => x.uid === app.uid)
  const lightsAfter = (
    <div className="row wrap logic-after">
      <button type="button" onClick={() => app.navigate({ view: 'games', daily: true })}>
        Next: Leaderboard <Icon name="chevron-right" />
      </button>
      <button type="button" className="secondary" onClick={practiceLights}>
        Practice puzzle
      </button>
    </div>
  )

  return (
    <>
    {dailyBar}
    <section className="games-view">
      <header className="view-header">
        <h2><Icon name="sparkle" /> {gameById(selectedGame)?.name ?? 'Lights Out'}</h2>
        <span className="muted small">{challenge ? `Challenge from ${app.household.members[challenge.from]?.displayName ?? 'a family member'}` : 'Today’s puzzle, the same for everyone.'}</span>
        {!challengeId && <button type="button" className="secondary small" onClick={() => app.navigate({ view: 'games' })}>Show All Games</button>}
      </header>
      <article className="game-card card">
        <p className="small muted logic-rules">Switch off every light. Each tap flips that square and the ones above, below and beside it. Fewest hints wins, then fewest moves, then fastest.</p>
        {!lightsStarted && lightsToday && (myLights || dailyDone.has('lights-out') || dailyFinishedHere(app.uid, 'lights-out', seed)) ? (
          <div className="logic-start">
            <GameExample id="lights-out" className="game-example-icon" />
            <p className="small">You’ve done today’s{myLights ? `: ${formatGameResult('lights-out', myLights.best)}` : ''}. A new one comes tomorrow.</p>
            {lightsAfter}
          </div>
        ) : !lightsStarted ? (
          <div className="logic-start">
            <GameExample id="lights-out" className="game-example-start" />
            <p className="small muted">The board shows and the clock starts when you tap Start. One go a day: Reset clears the board, not the clock.</p>
            <button type="button" onClick={startLights}>
              <Icon name="play" /> Start
            </button>
          </div>
        ) : (
        <>
        <div className="game-status row" aria-live="polite">
          <strong>{moves} {moves === 1 ? 'move' : 'moves'}</strong>
          <span className="muted">·</span>
          <strong>{seconds(elapsed)}</strong>
          {lightsHints > 0 && <span className="muted small">{lightsHints} hint{lightsHints === 1 ? '' : 's'}</span>}
          {solved && <span className="badge">Solved!</span>}
          <span className="grow" />
          {!solved && (
            <>
            <button type="button" className="secondary small" onClick={lightsHint} title="Press one light that’s on the way to solving it (fewest hints ranks first)">
              Hint
            </button>
            <LightsOutGuide onOpen={countLightsHint} />
            </>
          )}
        </div>
        <div className="lights-board" role="group" aria-label="Lights Out puzzle">
          {board.map((on, i) => (
            <button
              key={i}
              type="button"
              className={`light-cell${on ? ' on' : ''}`}
              onClick={() => press(i)}
              disabled={solved}
              aria-label={`Row ${Math.floor(i / 5) + 1}, column ${i % 5 + 1}: ${on ? 'lit' : 'off'}`}
              aria-pressed={on}
            />
          ))}
        </div>
        {solved && (
          <div className="game-result">
            <p>{saved ? 'Result saved to the family leaderboard.' : saving ? 'Saving your result…' : 'Your puzzle is solved.'}</p>
            {error && <p className="error small">{error} <button type="button" className="link small" onClick={() => void saveResult(moves, elapsed, challengeId ? challenge ?? undefined : undefined)}>Try saving again</button></p>}
            {challengeId ? <button type="button" className="secondary small" onClick={newPuzzle}>Back to games</button> : lightsAfter}
          </div>
        )}
        {!solved && <button type="button" className="secondary small" onClick={resetLights}>Reset the board{lightsToday ? ' (the clock keeps going)' : ''}</button>}
        </>
        )}
      </article>

      {scoreError && <p className="error small">{scoreError}</p>}
      <FamilyResults gameId="lights-out" gameName="Lights Out" day={seed} rows={scores.map((score) => ({ uid: score.uid, text: formatGameResult(score.gameId, score.best) }))} />

      {solved && !challengeId && !daily && people.length > 0 && (
        <article className="card game-invite-form">
          <h3>Invite someone to solve this same puzzle</h3>
          <div className="chips">
            {people.map(([id, member]) => (
              <label className={`chip-toggle${selected.includes(id) ? ' on' : ''}`} key={id}>
                <input type="checkbox" checked={selected.includes(id)} onChange={() => setSelected((current) => current.includes(id) ? current.filter((x) => x !== id) : [...current, id])} />
                {member.displayName}
              </label>
            ))}
          </div>
          <button type="button" className="small" disabled={!selected.length || inviting} onClick={() => void sendInvites()}>
            {inviting ? 'Sending…' : 'Send challenge'}
          </button>
        </article>
      )}
      {note && <p className="muted small" role="status">{note}</p>}
      {error && !solved && <p className="error small">{error}</p>}
    </section>
    </>
  )
}
