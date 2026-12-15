import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { addTaskNow, recordCard, resetCards } from '../../firebase/db'
import { recordRaceAnswer, useCardRaces } from '../../firebase/cardRaces'
import { useApp, useData } from '../../hooks/useApp'
import type { List, Task } from '../../types'
import { choicesFor, parseCards, resultFor, STUDY_MODES, studyOrder, type Card, type StudyMode } from '../../utils/flashcards'
import { ListHeader } from '../Tasks/ListHeader'
import { Icon } from '../UI/Icon'
import { RevealCard } from '../UI/RevealCard'
import { ItemIcon } from '../UI/ItemIcon'
import { SectionHeader } from '../UI/SectionHeader'
import { celebrate } from '../../utils/celebrate'
import { beats, saveChallengeScore, useCardBoard, type ChallengeScore } from '../../firebase/cardBoards'
import { today } from '../../engine/dates'
import { people } from '../../utils/tasks'
import { useGeoIndex } from '../../hooks/useGeo'
import { useStoredFlag } from '../../hooks/useStoredFlag'
import { matchCard, nearbyAnswers, setPrefers, type Place } from '../../utils/geo'
import { LearnMore } from './LearnMore'
import { Neighbors, PlaceMap } from './PlaceMap'
import { EntryRow } from '../Entries/EntryRow'
import { EntrySizeSwitch } from '../Entries/EntrySizeSwitch'
import { ElementAnswer } from '../Elements/ElementAnswer'
import { elementChoices, readElementCard, type ElementCardInfo } from '../../utils/elementCards'
import { loadElements, type Element } from '../../utils/elements'

/** A quick look for element cards before loading the table data. */
const ELEMENT_FRONT = /^(What is the symbol for|Which family is|What is the atomic number of|Which family: |Which of these is an? )/i
import { earnPlay, playClock, roundEarns } from '../../firebase/play'
import { Hear, PhraseAnswer } from '../Languages/Hear'
import { phraseChoices, readPhraseCard } from '../../utils/phrases'
import { useEntrySize } from '../../hooks/useEntrySize'

/** When a card was added, so "In order" follows the order they were added (or imported). */
const added = (t: Task) => (t.createdAt ? t.createdAt.seconds + t.createdAt.nanoseconds / 1e9 : Infinity)

interface Session {
  ids: string[]
  at: number
  right: number
  wrong: number
  mode: StudyMode
  /** A Challenge round (for the leaderboard): when it began. */
  challenge?: { startedAt: number }
}

/** Cards in a Challenge round, and the fewest a set needs for one (four answers to pick from). */
const CHALLENGE_CARDS = 10
const CHALLENGE_MIN = 4

const clock = (ms: number) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Flashcards (DESIGN.md §5.9): a set of cards (front = the title, back = the note). Study them in order, shuffled,
 * or only the ones you haven't got yet; think, Show answer, then "Got it" or "Not yet" (your own results, kept per
 * person). Add cards one at a time or import many from text or a YAML file.
 */
export function CardsView({ list }: { list: List }) {
  const app = useApp()
  const races = useCardRaces(app.uid, app.canPlay)
  const { listItems } = useData()
  const editable = app.canEdit(list)
  const cards = listItems.filter((t) => t.listId === list.id).sort((a, b) => added(a) - added(b) || a.title.localeCompare(b.title))
  const known = cards.filter((c) => resultFor(c, app.uid).known).length
  const [mode, setMode] = useState<StudyMode>('shuffle')
  const [session, setSession] = useState<Session | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [run, setRun] = useState(0)
  const [shuffling, setShuffling] = useState(false)
  const [cardSize, setCardSize] = useEntrySize(list)
  // The page opens on Study alone; "Cards (50)" lists them, and Edit there adds, imports and edits the list. A new,
  // empty set opens ready for adding.
  const [showCards, setShowCards] = useState(false)
  const [editingState, setEditing] = useState(false)
  const editing = editable && (editingState || !cards.length)
  const listing = showCards || editing
  const [error, setError] = useState<string | null>(null)
  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err))
  // Geography cards (a country or US state on either side) get maps: a hint on the front, a labeled map on the back.
  const geo = useGeoIndex(cards.length > 0)
  const cardKey = cards.map((c) => `${c.id}:${c.title}:${c.notes ?? ''}`).join('|')
  const places = useMemo(() => {
    const out = new Map<string, Place>()
    if (!geo) return out
    const prefer = setPrefers(cards.map((c) => ({ front: c.title, back: c.notes ?? '' })), geo)
    for (const c of cards) {
      const p = matchCard(c.title, c.notes ?? '', geo, prefer)
      if (p) out.set(c.id, p)
    }
    return out
    // cardKey stands for the cards' words
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, cardKey])
  // Element cards (the periodic table sets): the element picture on the answer side, and wrong answers that make you
  // think. The table's data loads only for a set that has them.
  const looksElemental = cards.some((c) => ELEMENT_FRONT.test(c.title))
  const [elements, setElements] = useState<Element[] | null>(null)
  useEffect(() => {
    if (looksElemental && !elements) void loadElements().then(setElements)
  }, [looksElemental, elements])
  const elementInfo = useMemo(() => {
    const out = new Map<string, ElementCardInfo>()
    if (!elements) return out
    for (const c of cards) {
      const info = readElementCard(c.title, c.notes ?? '', elements)
      if (info) out.set(c.id, info)
    }
    return out
    // cardKey stands for the cards' words
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elements, cardKey])
  const [hintOpen, setHintOpen] = useState(false)
  const [mapFirst, setMapFirst] = useStoredFlag(`align-cards-map-first-${list.id}`, false)
  const canMapFirst = places.size >= 3
  // Multiple choice: always (per set, on this device), or on a card you're stuck on (Choices).
  const [choicesAlways, setChoicesAlways] = useStoredFlag(`align-cards-choices-${list.id}`, false)
  const [choicesOpen, setChoicesOpen] = useState(false)
  const [picked, setPicked] = useState<{ choice: string; right: boolean } | null>(null)
  const [savingRace, setSavingRace] = useState(false)
  const [raceFailed, setRaceFailed] = useState(false)
  // Play time this round earned (shown in the round's summary).
  const [earned, setEarned] = useState<number | null>(null)

  const board = useCardBoard(list.id, app.canPlay)
  const answered = cards.filter((c) => (c.notes ?? '').trim())
  const canChallenge = app.canPlay && answered.length >= CHALLENGE_MIN
  const [lastChallenge, setLastChallenge] = useState<{ score: ChallengeScore; best: boolean; first: boolean } | null>(null)

  function start(m: StudyMode, challenge = false) {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    const order = challenge ? studyOrder(answered, 'shuffle', app.uid, seed).slice(0, CHALLENGE_CARDS) : studyOrder(cards, m, app.uid, seed)
    if (!order.length) return setError(m === 'unknown' ? 'You’ve got them all. Try Shuffled, or Start over.' : 'Add some cards first.')
    setLastChallenge(null)
    setEarned(null)
    setError(null)
    setRevealed(false)
    setRun(0)
    setChoicesOpen(false)
    setPicked(null)
    const begin = () => setSession({ ids: order.map((c) => c.id), at: 0, right: 0, wrong: 0, mode: challenge ? 'shuffle' : m, ...(challenge ? { challenge: { startedAt: Date.now() } } : {}) })
    if (m === 'order' && !challenge) return begin()
    // A short shuffle so it's clear the deck was mixed.
    setShuffling(true)
    setTimeout(() => {
      setShuffling(false)
      begin()
    }, 700)
  }

  async function answer(card: Task, gotIt: boolean, pickedRight = false, skipRace = false) {
    if (!session || savingRace) return
    const relevant = pickedRight && races.races.some((race) => race.status === 'active' && race.cardIds.includes(card.id))
    if (app.canPlay && relevant && races.online && !skipRace) {
      setSavingRace(true)
      setError(null)
      try {
        await recordRaceAnswer(app.uid, card.id, races.races)
      } catch (error) {
        setRaceFailed(true)
        setError(`Challenge progress could not be saved. Try Next again, or continue without challenge credit. ${error instanceof Error ? error.message : String(error)}`)
        setSavingRace(false)
        return
      }
      setSavingRace(false)
    }
    if (app.canPlay) {
      void recordCard(card.id, app.uid, resultFor(card, app.uid), gotIt, pickedRight).catch(fail)
      if (pickedRight && !skipRace && (races.error || !races.online)) setError('Challenge progress could not be checked. Repeat this card online to count it in a map challenge.')
    }
    setRaceFailed(false)
    setRevealed(false)
    setChoicesOpen(false)
    setPicked(null)
    // Right answers in a row make the sparkle a little bigger; a miss just starts the count again, quietly.
    setRun(gotIt ? run + 1 : 0)
    const next = { ...session, at: session.at + 1, right: session.right + (gotIt ? 1 : 0), wrong: session.wrong + (gotIt ? 0 : 1) }
    setSession(next)
    // The end of a Challenge round: a new best goes on the set's leaderboard.
    if (next.challenge && next.at >= next.ids.length) {
      const score = { right: next.right, of: next.ids.length, ms: Math.max(1, Date.now() - next.challenge.startedAt), at: today() }
      const best = beats(score, board[app.uid])
      setLastChallenge({ score, best, first: !board[app.uid] })
      if (best) saveChallengeScore(list.id, app.uid, score).catch(fail)
    }
    // A finished round earns play time for Glider (members; 5 answers or more).
    const answeredNow = next.right + next.wrong
    if (app.canPlay && next.at >= next.ids.length && roundEarns(answeredNow, !!next.challenge) > 0)
      void earnPlay(app.uid, roundEarns(answeredNow, !!next.challenge)).then((s) => setEarned(s), () => undefined)
    // Every card right (3 or more): the big burst.
    if (next.at >= next.ids.length && next.wrong === 0 && next.right >= 3) setTimeout(() => celebrate({ done: next.right, total: next.right, message: `All ${next.right} right!` }), 450)
  }

  const current = session && session.at < session.ids.length ? cards.find((c) => c.id === session.ids[session.at]) : undefined
  const finished = session && session.at >= session.ids.length
  const currentPlace = current && geo ? places.get(current.id) : undefined
  const inChallenge = !!session?.challenge
  // A Challenge is always words first, so every round is the same test.
  const mapFirstHere = mapFirst && canMapFirst && !!currentPlace && !inChallenge
  // In Map first the answer is the front's words (the place); otherwise the back.
  const answerText = current ? (mapFirstHere ? current.title : (current.notes ?? '')).trim() : ''
  const currentElement = current ? elementInfo.get(current.id) : undefined
  // Language phrase cards: 🔊 to hear the phrase, and choices from the same language, the same way round.
  const currentPhrase = current ? readPhraseCard(current.title) : null
  const choices = useMemo(() => {
    if (!current || !answerText) return []
    if (currentElement && elements) return elementChoices(currentElement, answerText, elements, Math.random)
    if (currentPhrase) return phraseChoices(currentPhrase, answerText, Math.random)
    const pool = cards.filter((c) => c.id !== current.id).map((c) => (mapFirstHere ? c.title : (c.notes ?? '')))
    return choicesFor(answerText, pool, currentPlace && geo ? nearbyAnswers(currentPlace, geo.meta, answerText) : [], Math.random)
    // A new card (or a new turn of the same one) deals new choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, session?.at, mapFirstHere, answerText, !!currentElement, !!currentPhrase])
  // "Which of these is a halogen?" only makes sense with the choices to pick from.
  const showChoices = choices.length > 1 && (choicesAlways || choicesOpen || inChallenge || currentElement?.series === 'member')
  // Keep the card in view: a turned card (with its map) can push Got it / Next below the screen, so scroll down to
  // it; a new card starts back at its top. Checked again once a map has had time to load.
  const cardEl = useRef<HTMLDivElement>(null)
  const footerEl = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const card = cardEl.current
    if (!revealed || !card) return
    const check = () => {
      const r = footerEl.current?.getBoundingClientRect()
      if (r && r.bottom > window.innerHeight - 8) footerEl.current!.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
    // Whenever the card grows (the answer, then its map once loaded) for the next few seconds.
    const watch = new ResizeObserver(check)
    watch.observe(card)
    const timer = setTimeout(check, 350)
    const stop = setTimeout(() => watch.disconnect(), 4000)
    return () => {
      watch.disconnect()
      clearTimeout(timer)
      clearTimeout(stop)
    }
  }, [revealed, current?.id])
  useEffect(() => {
    const r = cardEl.current?.getBoundingClientRect()
    if (r && r.top < 64) window.scrollBy({ top: r.top - 80, behavior: 'smooth' })
  }, [current?.id])
  function pick(choice: string, at: DOMRect) {
    if (picked || !current) return
    const right = choice.toLowerCase() === answerText.toLowerCase()
    setPicked({ choice, right })
    if (right) celebrate({ done: 0, total: 0, x: at.left + at.width / 2, y: at.top + at.height / 2, small: { run: run + 1 } })
    setTimeout(() => setRevealed(true), right ? 450 : 900)
  }

  return (
    <section className="cards-view">
      <ListHeader list={list} tools={editing} />
      {app.route.view === 'list' && app.route.raceId && (
        <button type="button" className="secondary small" onClick={() => app.navigate({ view: 'challenges', raceId: app.route.view === 'list' ? app.route.raceId : undefined })}>Back to challenge map</button>
      )}

      <div className="day-section">
        <SectionHeader icon="todo" title="Study" count={`${known}/${cards.length} known`} help="cards" />
        {app.canPlay && (races.loading || !races.online) && <p className="muted small">Flashcard map progress needs an online connection. You can still study offline, but repeat correct answers online to count them in a map challenge.</p>}
        {!session && !shuffling && (
          <div className="row wrap">
            <select value={mode} onChange={(e) => setMode(e.target.value as StudyMode)} aria-label="How to study">
              {STUDY_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
            <button type="button" className="small" onClick={() => start(mode)} disabled={!cards.length}>
              <Icon name="play" /> Start
            </button>
            {canChallenge && (
              <button type="button" className="secondary small" onClick={() => start('shuffle', true)} title={`${Math.min(CHALLENGE_CARDS, answered.length)} cards at random, multiple choice, no skipping: for the leaderboard`}>
                <Icon name="star" /> Challenge
              </button>
            )}
            {cards.length >= 2 && (
              <label className="inline small" title="Every card offers four answers to pick from">
                <input type="checkbox" checked={choicesAlways} onChange={(e) => setChoicesAlways(e.target.checked)} /> Multiple choice
              </label>
            )}
            {canMapFirst && (
              <label className="inline small" title="Each card starts as a map with the place filled in: name it, then check">
                <input type="checkbox" checked={mapFirst} onChange={(e) => setMapFirst(e.target.checked)} /> Map first
              </label>
            )}
            {known > 0 && app.canPlay && (
              <button type="button" className="link small" onClick={() => window.confirm('Forget which cards you know, and start over?') && resetCards(cards.map((c) => c.id), app.uid).catch(fail)}>
                Start over
              </button>
            )}
          </div>
        )}
        {shuffling && (
          <div className="deck shuffling" aria-live="polite" aria-label="Shuffling">
            <span />
            <span />
            <span />
            <p className="muted small">Shuffling…</p>
          </div>
        )}
        {current && session && (
          <>
            <p className="muted small">
              {inChallenge && <strong>Challenge · </strong>}Card {session.at + 1} of {session.ids.length} · ✓ {session.right} · ✗ {session.wrong}
            </p>
            <div ref={cardEl}>
            <RevealCard
              key={current.id}
              className="flashcard"
              flip
              front={
                <FlashFront
                  title={current.title}
                  customIcon={current.customIcon}
                  place={geo ? places.get(current.id) : undefined}
                  geo={geo}
                  mapFirst={mapFirst && canMapFirst}
                  hintOpen={hintOpen}
                  onHint={() => setHintOpen(!hintOpen)}
                  choices={showChoices ? choices : undefined}
                  canChoose={!revealed && !showChoices && choices.length > 1 && !inChallenge}
                  onChoices={() => setChoicesOpen(true)}
                  answer={answerText}
                  picked={picked}
                  onPick={pick}
                  extra={currentPhrase?.way === 'from' && <Hear phrase={currentPhrase.phrase} lang={currentPhrase.lang} label="Hear it" />}
                />
              }
              back={
                <FlashBack title={current.title} customIcon={current.customIcon} notes={current.notes} place={geo ? places.get(current.id) : undefined} geo={geo}>
                  {currentElement && elements && <ElementAnswer info={currentElement} elements={elements} />}
                  {currentPhrase && <PhraseAnswer phrase={currentPhrase.phrase} lang={currentPhrase.lang} />}
                </FlashBack>
              }
              open={revealed}
              onOpen={() => setRevealed(true)}
              canReveal={!inChallenge}
              tapAnywhere
              revealLabel="Tap to show the answer"
              footer={
                revealed && (
                <div ref={footerEl}>
                {picked ? (
                  <div className="row flash-answer">
                    <span className={picked.right ? 'flash-right' : 'flash-wrong'}>{picked.right ? '✓ Right!' : 'Not quite'}</span>
                    <button type="button" className="small" disabled={savingRace} onClick={() => void answer(current, picked.right, picked.right)}>
                      {savingRace ? 'Saving…' : 'Next'}
                    </button>
                    {raceFailed && <button type="button" className="secondary small" disabled={savingRace} onClick={() => void answer(current, picked.right, picked.right, true)}>Continue without challenge credit</button>}
                  </div>
                ) : (
                  <div className="row flash-answer">
                    <button
                      type="button"
                      className="small"
                      onClick={(e) => {
                        const r = e.currentTarget.getBoundingClientRect()
                        celebrate({ done: 0, total: 0, x: r.left + r.width / 2, y: r.top + r.height / 2, small: { run: run + 1 } })
                        void answer(current, true)
                      }}
                    >
                      <Icon name="check" /> Got it
                    </button>
                    <button type="button" className="secondary small" onClick={() => void answer(current, false)}>
                      <Icon name="close" /> Not yet
                    </button>
                  </div>
                )}
                </div>
                )
              }
            />
            </div>
            <div className="row">
              {!inChallenge && (
                <button type="button" className="link small" disabled={savingRace} onClick={() => setSession({ ...session, at: session.at + 1 })}>
                  Skip
                </button>
              )}
              <button type="button" className="link small" disabled={savingRace} onClick={() => setSession(null)}>
                Stop
              </button>
            </div>
          </>
        )}
        {finished && session && (
          <div className="flash-summary">
            {earned !== null && (
              <p className="flash-earned">
                {earned > 0 ? (
                  <>
                    <Icon name="sparkle" /> +{playClock(earned)} of Glider play time.{' '}
                    <button type="button" className="link small" onClick={() => app.navigate({ view: 'games', gameId: 'glider' })}>
                      Play
                    </button>
                  </>
                ) : (
                  <span className="muted small">Your Glider play time is full (15 minutes).</span>
                )}
              </p>
            )}
            {lastChallenge && (
              <p className="flash-challenge-result">
                <strong>
                  Challenge: {lastChallenge.score.right} of {lastChallenge.score.of} in {clock(lastChallenge.score.ms)}
                </strong>
                {lastChallenge.first ? ' · On the leaderboard' : lastChallenge.best ? ' · New best! ✨' : board[app.uid] ? ` · Your best: ${board[app.uid].right}/${board[app.uid].of} in ${clock(board[app.uid].ms)}` : ''}
              </p>
            )}
            <p>
              <strong>
                {session.right} of {session.right + session.wrong}
              </strong>{' '}
              right{session.right + session.wrong < session.ids.length ? ` (${session.ids.length - session.right - session.wrong} skipped)` : ''}.
            </p>
            <div className="row wrap">
              {session.wrong > 0 && (
                <button type="button" className="small" onClick={() => start('unknown')}>
                  Study the ones not known yet
                </button>
              )}
              <button type="button" className="secondary small" onClick={() => start(session.mode === 'order' ? 'order' : 'shuffle')}>
                Go again
              </button>
              <button type="button" className="link small" onClick={() => setSession(null)}>
                Done
              </button>
            </div>
          </div>
        )}
        {error && <p className="error small">{error}</p>}
      </div>

      {app.canPlay && <Leaderboard cards={cards} scores={board} canChallenge={canChallenge} onChallenge={() => start('shuffle', true)} busy={!!session || shuffling} />}

      <div className="day-section">
        <SectionHeader icon="list" title="Cards" count={cards.length} onTitleClick={() => setShowCards(!listing)} expanded={listing}>
          {listing && cards.length > 0 && <EntrySizeSwitch value={cardSize} onChange={setCardSize} />}
          {listing && editable && cards.length > 0 && (
            <button type="button" className="link small" onClick={() => setEditing(!editing)} aria-pressed={editing} title={editing ? 'Done adding and editing' : 'Add cards, import a set, or edit the list'}>
              <Icon name={editing ? 'check' : 'edit'} /> {editing ? 'Done' : 'Edit'}
            </button>
          )}
          {!listing && (
            <button type="button" className="link small" onClick={() => setShowCards(true)} aria-expanded={false}>
              Show
            </button>
          )}
        </SectionHeader>
        {editing && <AddCards list={list} onError={fail} />}
        {listing && (
          <ul className="entry-list cards-list">
            {cards.map((c) => {
              const r = resultFor(c, app.uid)
              // Simple: the front and how you're doing; medium adds the answer; detail shows it all in place.
              return (
                <EntryRow
                  key={c.id}
                  entry={c}
                  size={cardSize}
                  chips={c.notes ? <span className="card-back">{c.notes}</span> : null}
                  trail={
                    <span className={`card-state small ${r.known ? 'known' : r.wrong ? 'missed' : ''}`} title={r.right || r.wrong ? `✓ ${r.right ?? 0} · ✗ ${r.wrong ?? 0}` : 'Not studied yet'}>
                      {r.known ? '✓' : r.wrong ? '✗' : '–'}
                    </span>
                  }
                />
              )
            })}
          </ul>
        )}
        {!cards.length && <p className="muted small">No cards yet. Add one above, or import a set.</p>}
      </div>
    </section>
  )
}

/** Add one card (front and back), or import many: paste text or choose a .yaml / .txt / .csv / .json file. */
function AddCards({ list, onError }: { list: List; onError: (e: unknown) => void }) {
  const app = useApp()
  const [front, setFront] = useState('')
  const [back, setBack] = useState('')
  const [importing, setImporting] = useState(false)
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<Card[] | null>(null)

  const add = (c: Card) =>
    addTaskNow(list, { title: c.front.slice(0, 500), notes: c.back, priority: 2, status: 'todo', context: list.defaultContext, durationDays: 1, dependsOn: [] }, app.uid).written.catch(onError)

  function addOne(e: FormEvent) {
    e.preventDefault()
    if (!front.trim()) return
    void add({ front: front.trim(), back: back.trim() })
    setFront('')
    setBack('')
  }

  async function read(t: string) {
    setText(t)
    setPreview(t.trim() ? await parseCards(t) : null)
  }

  async function addAll() {
    if (!preview?.length) return
    // One at a time, so they keep their order.
    for (const c of preview) await add(c)
    setText('')
    setPreview(null)
    setImporting(false)
  }

  return (
    <div className="add-cards">
      <form className="add-card" onSubmit={addOne}>
        <input value={front} onChange={(e) => setFront(e.target.value)} placeholder="Front (the question)" aria-label="Card front" />
        <input value={back} onChange={(e) => setBack(e.target.value)} placeholder="Back (the answer)" aria-label="Card back" />
        <button type="submit" className="icon-button" aria-label="Add card" title="Add card" disabled={!front.trim()}>
          <Icon name="plus" />
        </button>
      </form>
      <button type="button" className="link small" onClick={() => setImporting(!importing)}>
        {importing ? 'Close import' : 'Import a set of cards…'}
      </button>
      {importing && (
        <div className="import-cards">
          <p className="muted small">
            Paste lines like <code>front | back</code> (or tab between them, or <code>Q:</code> / <code>A:</code> lines), or a YAML list of{' '}
            <code>front:</code> / <code>back:</code> (also <code>q:</code> / <code>a:</code>, <code>term:</code> / <code>definition:</code>). Or choose a file.
          </p>
          <textarea rows={6} value={text} onChange={(e) => void read(e.target.value)} placeholder={'Paris | Capital of France\n7 × 8 | 56'} aria-label="Cards to import" />
          <input
            type="file"
            accept=".yaml,.yml,.txt,.csv,.tsv,.json,text/plain"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) f.text().then(read).catch(onError)
              e.target.value = ''
            }}
            aria-label="Cards file"
          />
          {preview && (
            <p className="small">
              {preview.length ? `${preview.length} card${preview.length > 1 ? 's' : ''} found, e.g. “${preview[0].front}” → “${preview[0].back}”.` : 'No cards found in that text.'}{' '}
              {preview.length > 0 && (
                <button type="button" className="small" onClick={() => void addAll()}>
                  Add {preview.length}
                </button>
              )}
            </p>
          )}
        </div>
      )}
    </div>
  )
}

/** The four answers to pick from; after a pick, the right one goes green (and a wrong pick red). */
function Choices({ choices, answer, picked, onPick }: { choices: string[]; answer: string; picked: { choice: string; right: boolean } | null; onPick: (choice: string, at: DOMRect) => void }) {
  return (
    <div className="flash-choices" role="group" aria-label="Pick the answer">
      {choices.map((c) => {
        const state = picked ? (c.toLowerCase() === answer.toLowerCase() ? ' right' : c === picked.choice ? ' wrong' : ' faded') : ''
        return (
          <button key={c} type="button" className={`secondary flash-choice${state}`} disabled={!!picked} onClick={(e) => onPick(c, e.currentTarget.getBoundingClientRect())}>
            {c}
          </button>
        )
      })}
    </div>
  )
}

/**
 * A card's front: its words, and the help you can ask for: "Show map" for a place (the region with the place filled
 * in, no names) and "Choices" (four answers to pick from) when you're stuck, or always if the set is set to multiple
 * choice. In Map first, the map stands in for the words. The help sits above the card's tap-to-turn area.
 */
function FlashFront({
  title,
  customIcon,
  place,
  geo,
  mapFirst,
  hintOpen,
  onHint,
  choices,
  canChoose,
  onChoices,
  answer,
  picked,
  onPick,
  extra,
}: {
  /** Under the question (a phrase card: 🔊 to hear the phrase asked about). */
  extra?: React.ReactNode
  title: string
  customIcon?: string
  place?: Place
  geo: ReturnType<typeof useGeoIndex>
  mapFirst: boolean
  hintOpen: boolean
  onHint: () => void
  choices?: string[]
  canChoose: boolean
  onChoices: () => void
  answer: string
  picked: { choice: string; right: boolean } | null
  onPick: (choice: string, at: DOMRect) => void
}) {
  const help = (
    <>
      {(canChoose || (place && geo && !mapFirst)) && (
        <span className="row flash-help">
          {place && geo && !mapFirst && (
            <button type="button" className="link small" onClick={onHint} aria-expanded={hintOpen}>
              <Icon name="map" /> {hintOpen ? 'Hide map' : 'Show map'}
            </button>
          )}
          {canChoose && (
            <button type="button" className="link small" onClick={onChoices}>
              <Icon name="list" /> Choices
            </button>
          )}
        </span>
      )}
      {place && geo && !mapFirst && hintOpen && <PlaceMap place={place} mode="hint" index={geo} />}
      {choices && <Choices choices={choices} answer={answer} picked={picked} onPick={onPick} />}
    </>
  )
  if (place && geo && mapFirst)
    return (
      <div className="flash-extra">
        <span className="flash-ask"><ItemIcon value={customIcon} /> Where is this?</span>
        <PlaceMap place={place} mode="hint" index={geo} />
        {help}
      </div>
    )
  return (
    <>
      <span className="flash-front"><ItemIcon value={customIcon} /> {title}</span>
      {extra}
      <div className="flash-extra">{help}</div>
    </>
  )
}

/** A card's back: the question for context, the answer, and any map or other answer details. */
function FlashBack({ title, customIcon, notes, place, geo, children }: { title: string; customIcon?: string; notes?: string; place?: Place; geo: ReturnType<typeof useGeoIndex>; /** More to show under the answer (an element card's picture). */ children?: React.ReactNode }) {
  return (
    <div className="flash-back-wrap">
      <span className="flash-front"><ItemIcon value={customIcon} /> {title}</span>
      <span className="flash-back">{notes || '(no answer written)'}</span>
      {place && geo && (
        <div className="flash-map">
          <PlaceMap place={place} mode="answer" index={geo} />
          <Neighbors place={place} index={geo} />
          <LearnMore place={place} index={geo} />
        </div>
      )}
      {children}
    </div>
  )
}

/**
 * The set's leaderboard, comparing like with like: only answers the app can check count. Best Challenge round
 * (10 cards at random, multiple choice, no skipping; time breaks ties) and cards mastered (picked right in multiple
 * choice at least once). Self-marked "Got it" stays for practice.
 */
function Leaderboard({ cards, scores, canChallenge, onChallenge, busy }: { cards: Task[]; scores: Record<string, ChallengeScore>; canChallenge: boolean; onChallenge: () => void; busy: boolean }) {
  const { household, uid } = useApp()
  const rows = people(household, true)
    .map(([id, m]) => ({ id, m, best: scores[id], mastered: cards.filter((c) => (c.results?.[id]?.mc ?? 0) > 0).length }))
    .filter((r) => r.best || r.mastered)
    .sort((a, b) => {
      // Best rounds first (more right, then faster), then the rest by cards mastered.
      if (a.best && b.best) return beats(a.best, b.best) ? -1 : beats(b.best, a.best) ? 1 : b.mastered - a.mastered
      return a.best ? -1 : b.best ? 1 : b.mastered - a.mastered
    })
  return (
    <div className="day-section card-leaderboard">
      <SectionHeader icon="star" title="Leaderboard" help="cards">
        {canChallenge && !busy && (
          <button type="button" className="link small" onClick={onChallenge}>
            Challenge
          </button>
        )}
      </SectionHeader>
      {rows.length ? (
        <ol className="leaderboard">
          {rows.map((r, i) => (
            <li key={r.id} className={r.id === uid ? 'me' : ''}>
              <span className="leader-rank">{r.best ? i + 1 : ''}</span>
              <span className="leader-dot" style={{ background: r.m.color }} aria-hidden="true" />
              <span className="grow">{r.m.displayName}</span>
              <span className="leader-best">{r.best ? `${r.best.right}/${r.best.of} · ${clock(r.best.ms)}` : '–'}</span>
              <span className="muted small leader-mastered" title="Cards picked right in multiple choice">
                {r.mastered}/{cards.length} mastered
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted small">No scores yet. A Challenge is {CHALLENGE_CARDS} cards at random with four answers to pick from and no skipping; your best round goes here.</p>
      )}
      {rows.length > 0 && <p className="muted small">Best Challenge round ({CHALLENGE_CARDS} cards, multiple choice, time breaks ties) and cards mastered in multiple choice.</p>}
    </div>
  )
}
