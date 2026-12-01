import { useState } from 'react'
import { endHangman, saveHangmanMove, startHangman, useHangmanGames, type HangmanGame } from '../../firebase/hangman'
import { applyGuess, cleanWord, decodeWord, LETTERS, maskedWord, MAX_MISSES, missedLetters } from '../../games/hangman'
import { useApp } from '../../hooks/useApp'
import { GameOutcome } from './GameOutcome'

/** The gallows, one more part for each wrong letter. */
function Gallows({ misses }: { misses: number }) {
  return (
    <svg className="hangman-figure" viewBox="0 0 120 140" role="img" aria-label={`${misses} of ${MAX_MISSES} wrong guesses`} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
      <path d="M10 130h100M30 130V10h60v20" />
      {misses > 0 && <circle cx="90" cy="42" r="12" />}
      {misses > 1 && <path d="M90 54v40" />}
      {misses > 2 && <path d="M90 62l-16 18" />}
      {misses > 3 && <path d="M90 62l16 18" />}
      {misses > 4 && <path d="M90 94l-14 24" />}
      {misses > 5 && <path d="M90 94l14 24" />}
    </svg>
  )
}

export function HangmanGameView() {
  const app = useApp()
  const { games, error, loading } = useHangmanGames(app.uid, app.isMember)
  const [openId, setOpenId] = useState<string | null>(null)
  // Setting up a game: who the players start from (the last game's, when picking the next word).
  const [setup, setSetup] = useState<string[] | null>(null)
  const name = (uid: string) => app.household.members[uid]?.displayName ?? 'Someone'
  const open = games.find((g) => g.id === openId)

  if (!app.isMember) return <p className="muted">Hangman is for family members.</p>
  if (setup) return <Setup initial={setup} onCancel={() => setSetup(null)} onStarted={(id) => { setSetup(null); setOpenId(id) }} />
  if (open) return <Play game={open} name={name} onBack={() => setOpenId(null)} onNext={(players) => { setOpenId(null); setSetup(players) }} />

  const active = games.filter((g) => g.status === 'playing')
  const finished = games.filter((g) => g.status !== 'playing').slice(0, 8)
  const row = (g: HangmanGame) => (
    <li key={g.id}>
      <button type="button" className="link" onClick={() => setOpenId(g.id)}>
        {g.host === app.uid ? 'Your word' : `${name(g.host)}’s word`}
        {' · '}
        {g.status === 'playing' ? (g.turn === app.uid ? 'your turn!' : `${name(g.turn)}’s turn`)
          : g.status === 'won' ? `won by ${name(g.winner ?? '')}` : g.status === 'lost' ? 'not solved' : 'ended'}
      </button>
    </li>
  )
  return (
    <section className="games-view hangman">
      <header className="view-header">
        <h2>Hangman</h2>
        <div className="view-nav">
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'games' })}>Games</button>
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'home' })}>Home</button>
        </div>
      </header>
      <p className="muted small">One person picks a secret word and who plays. Players take turns guessing a letter; whoever fills in the last letter wins and can pick the next word.</p>
      <button type="button" onClick={() => setSetup([])}>New game</button>
      {loading && <p className="muted small">Loading…</p>}
      {error && <p className="error small">{error}</p>}
      {active.length > 0 && <><h3>In play</h3><ul className="hangman-list">{active.map(row)}</ul></>}
      {finished.length > 0 && <><h3>Finished</h3><ul className="hangman-list">{finished.map(row)}</ul></>}
    </section>
  )
}

function Setup({ initial, onCancel, onStarted }: { initial: string[]; onCancel: () => void; onStarted: (id: string) => void }) {
  const app = useApp()
  const [word, setWord] = useState('')
  const [show, setShow] = useState(false)
  const [chosen, setChosen] = useState<string[]>(initial.filter((id) => id !== app.uid))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const people = Object.entries(app.household.members)
    .filter(([id, m]) => id !== app.uid && m.role === 'member' && !m.bot)
    .sort((a, b) => a[1].displayName.localeCompare(b[1].displayName))
  const clean = cleanWord(word)
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]))
  async function start() {
    setBusy(true)
    setError(null)
    try {
      onStarted(await startHangman(app.uid, clean, chosen))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }
  return (
    <section className="games-view hangman">
      <header className="view-header"><h2>New Hangman game</h2></header>
      <label>
        Secret word or phrase
        <input type={show ? 'text' : 'password'} value={word} onChange={(e) => setWord(e.target.value)} maxLength={30} autoComplete="off" placeholder="Letters only" />
      </label>
      <label className="row small"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show what I type</label>
      <fieldset>
        <legend>Players (they take turns in the order you pick)</legend>
        {people.map(([id, m]) => (
          <label key={id} className="row">
            <input type="checkbox" checked={chosen.includes(id)} onChange={() => toggle(id)} /> {m.displayName}
            {chosen.includes(id) && <span className="muted small"> #{chosen.indexOf(id) + 1}</span>}
          </label>
        ))}
        {people.length === 0 && <p className="muted small">No one else to play with yet.</p>}
      </fieldset>
      {word && !clean && <p className="error small">Use letters (up to 30), no numbers or symbols.</p>}
      {error && <p className="error small">{error}</p>}
      <div className="row">
        <button type="button" disabled={!clean || !chosen.length || busy} onClick={start}>Start game</button>
        <button type="button" className="secondary" onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}

function Play({ game, name, onBack, onNext }: { game: HangmanGame; name: (uid: string) => string; onBack: () => void; onNext: (players: string[]) => void }) {
  const app = useApp()
  const [error, setError] = useState<string | null>(null)
  const word = decodeWord(game.secret)
  const misses = missedLetters(word, game.guesses)
  const mine = game.turn === app.uid && game.status === 'playing' && game.players.includes(app.uid)
  const isHost = game.host === app.uid

  function guess(letter: string) {
    const next = applyGuess(word, game.players, game, app.uid, letter)
    if (!next) return
    setError(null)
    saveHangmanMove(game.id, next).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }
  const over = game.status !== 'playing'
  // The winner picks the next word; the old host is now one of the players.
  const nextPlayers = [game.host, ...game.players].filter((id) => id !== game.winner)
  return (
    <section className="games-view hangman">
      <header className="view-header">
        <h2>Hangman</h2>
        <button type="button" className="secondary small" onClick={onBack}>← Back</button>
        <div className="view-nav">
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'games' })}>Games</button>
          <button type="button" className="primary small" onClick={() => app.navigate({ view: 'home' })}>Home</button>
        </div>
      </header>
      <Gallows misses={misses.length} />
      <p className="hangman-word" aria-label="The word">
        {maskedWord(word, over ? LETTERS : game.guesses).map((c, i) => (
          <span key={i} className={c === ' ' ? 'gap' : c ? (game.guesses.includes(c) ? '' : 'revealed') : 'blank'}>{c ?? '\u00a0'}</span>
        ))}
      </p>
      {isHost && !over && <p className="muted small">You chose this word, so you only watch. Players: {game.players.map(name).join(', ')}.</p>}
      <p aria-live="polite">
        {game.status === 'playing' && (mine ? <strong>Your turn: pick a letter.</strong> : <>Waiting for <strong>{name(game.turn)}</strong>.</>)}
        {game.status === 'won' && <strong>{game.winner === app.uid ? 'You solved it!' : `${name(game.winner ?? '')} solved it!`}</strong>}
        {game.status === 'lost' && <strong>Out of guesses. The word was “{word}”.</strong>}
        {game.status === 'ended' && <strong>This game was ended. The word was “{word}”.</strong>}
        {' '}<span className="muted small">{misses.length} of {MAX_MISSES} wrong</span>
      </p>
      <div className="hangman-keys" role="group" aria-label="Letters">
        {LETTERS.map((l) => {
          const used = game.guesses.includes(l)
          return (
            <button key={l} type="button" className={`secondary hangman-key${used ? (word.includes(l) ? ' hit' : ' miss') : ''}`} disabled={!mine || used} onClick={() => guess(l)}>
              {l.toUpperCase()}
            </button>
          )
        })}
      </div>
      {error && <p className="error small">{error}</p>}
      <div className="row wrap">
        {game.status === 'won' && game.winner === app.uid && (
          <>
            <button type="button" onClick={() => onNext(nextPlayers)}>Pick the next word</button>
            <button type="button" className="secondary" onClick={onBack}>I’m done</button>
          </>
        )}
        {game.status === 'lost' && isHost && <button type="button" onClick={() => onNext(game.players)}>Pick another word</button>}
        {isHost && game.status === 'playing' && (
          <button type="button" className="secondary" onClick={() => { if (window.confirm('End this game for everyone?')) void endHangman(game.id) }}>End game</button>
        )}
      </div>
      {over && <GameOutcome success={game.status === 'won'}
        title={game.status === 'won' ? 'Word solved!' : game.status === 'lost' ? 'Out of guesses' : 'Game ended'}>
        <p>{game.status === 'won' ? `${name(game.winner ?? '')} solved “${word}”.` : `The word was “${word}”.`}</p>
      </GameOutcome>}
    </section>
  )
}
