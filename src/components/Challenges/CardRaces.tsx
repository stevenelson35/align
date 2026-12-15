import { useState, type FormEvent } from 'react'
import { createCardRace, endCardRace, saveCardRacePlayer, useCardRaces, useRaceProgress } from '../../firebase/cardRaces'
import { useApp, useData } from '../../hooks/useApp'
import { useStoredFlag } from '../../hooks/useStoredFlag'
import { useTodayExpansion } from '../../hooks/useTodaySection'
import { eligibleRaceSet, raceSetStats, raceStats, type CardRace, type RaceProgress, type RaceStage } from '../../utils/cardRaces'
import type { ChallengePlayer } from '../../utils/challenges'
import { PLAYER_ICONS } from '../../utils/challenges'
import { Icon } from '../UI/Icon'
import { SectionHeader } from '../UI/SectionHeader'
import { ChallengeTrack } from './ChallengeTrack'

const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

/** The same cards appear on Today and on the Challenges page. */
export function CardRaces({ page = false }: { page?: boolean }) {
  const app = useApp()
  const { races, error, loading } = useCardRaces(app.uid, app.canPlay)
  const [making, setMaking] = useState(false)
  const target = page && app.route.view === 'challenges' ? app.route.raceId : undefined
  const visible = races.filter((race) => target ? race.id === target : page || race.status === 'active')
  if (!page && !visible.length && !error) return null
  return (
    <div className="day-section card-races">
      {page && app.canPlay && <div className="row wrap">
        <button type="button" className="secondary small" onClick={() => setMaking(!making)}>
          <Icon name="plus" /> {making ? 'Cancel flashcard map' : 'New flashcard map'}
        </button>
      </div>}
      {making && <NewCardRace onDone={() => setMaking(false)} />}
      {error && <p className="error">Flashcard challenges could not load: {error}</p>}
      {page && loading && <p className="muted small">Loading flashcard challenges…</p>}
      {target && !loading && !error && !visible.length && <p className="muted">This flashcard challenge is no longer available.</p>}
      {target && <button type="button" className="link small" onClick={() => app.navigate({ view: 'challenges' })}>All challenges</button>}
      {visible.map((race) => <CardRaceCard key={race.id} race={race} />)}
    </div>
  )
}

function NewCardRace({ onDone }: { onDone: () => void }) {
  const app = useApp()
  const { lists, listItems, loaded } = useData()
  const [title, setTitle] = useState('')
  const [invited, setInvited] = useState<string[]>([])
  const [stages, setStages] = useState<string[][]>([[], []])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sets = lists.filter((list) => eligibleRaceSet(list, listItems.filter((card) => card.listId === list.id)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const used = new Set(stages.flat())
  const members = Object.entries(app.household.members).filter(([uid, member]) => uid !== app.uid && !member.bot && (member.role === 'member' || member.role === 'viewer'))
  const changeStage = (index: number, ids: string[]) => setStages((old) => old.map((stage, i) => i === index ? ids : stage))
  async function create(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return setError('Give the map a name.')
    if (stages.some((stage) => !stage.length)) return setError('Choose at least one set for every stage.')
    if (stages.flat().some((id) => !sets.some((list) => list.id === id))) return setError('A selected set is no longer available or eligible. Remove it and choose another.')
    const snapshot: RaceStage[] = stages.map((stage) => ({
      sets: stage.map((listId) => ({ listId, cardIds: listItems.filter((card) => card.listId === listId).map((card) => card.id) })),
    }))
    if (snapshot.flatMap((stage) => stage.sets.flatMap((set) => set.cardIds)).length > 3000) return setError('Choose sets with at most 3,000 cards altogether.')
    setError(null)
    setBusy(true)
    try {
      await createCardRace(app.uid, title, invited, snapshot)
      onDone()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="card card-race-form" onSubmit={(event) => void create(event)}>
      <h3>New flashcard map</h3>
      <label className="card-race-field">Name
        <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required />
      </label>
      <p className="muted small">Choose one to three sets per stage. Complete any one set in each stage to reach the finish. Everyone invited can play immediately.</p>
      <p className="muted small">Only sets visible to Everyone with answers and at least two different choices are offered. The cards in each set are fixed when the challenge starts.</p>
      {!loaded && <p className="muted small">Loading sets…</p>}
      {loaded && !sets.length && <p className="muted small">No eligible flashcard sets yet.</p>}
      {stages.map((stage, index) => (
        <div className="card-race-stage-editor" key={index}>
          <div className="row"><strong>Stage {index + 1}</strong><span className="grow" />
            {stages.length > 1 && <button type="button" className="link small" onClick={() => setStages((old) => old.filter((_, i) => i !== index))}>Remove stage</button>}
          </div>
          <div className="chips">{stage.map((id) => <button key={id} type="button" className="secondary small" onClick={() => changeStage(index, stage.filter((x) => x !== id))} aria-label={`Remove ${lists.find((l) => l.id === id)?.name ?? 'set'} from stage ${index + 1}`}>{lists.find((l) => l.id === id)?.name ?? 'Unavailable'} ×</button>)}</div>
          <label className="card-race-field">Add a set to stage {index + 1}
            <select value="" disabled={stage.length >= 3} onChange={(event) => {
              if (event.target.value) changeStage(index, [...stage, event.target.value])
            }}>
              <option value="">{stage.length >= 3 ? 'Three sets chosen' : 'Choose a set…'}</option>
              {sets.filter((list) => !used.has(list.id)).map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
            </select>
          </label>
        </div>
      ))}
      {stages.length < 8 && <button type="button" className="secondary small" onClick={() => setStages((old) => [...old, []])}>Add stage</button>}
      <fieldset>
        <legend>Invite</legend>
        <div className="chips">{members.map(([uid, member]) => (
          <button type="button" key={uid} className={`chip-toggle${invited.includes(uid) ? ' on' : ''}`} aria-pressed={invited.includes(uid)}
            onClick={() => setInvited((old) => old.includes(uid) ? old.filter((id) => id !== uid) : [...old, uid])}>
            {member.displayName}
          </button>
        ))}</div>
      </fieldset>
      <p className="muted small">Only correct multiple-choice answers after the map starts count. The first to finish wins; everyone can keep playing.</p>
      {error && <p className="error">{error}</p>}
      <div className="row wrap"><button type="submit" disabled={busy || !loaded}>{busy ? 'Starting…' : 'Start challenge'}</button><button type="button" className="secondary" onClick={onDone}>Cancel</button></div>
    </form>
  )
}

function CardRaceCard({ race }: { race: CardRace }) {
  const app = useApp()
  const { lists, listItems, loaded } = useData()
  const progress = useRaceProgress(race.id, !!race.createdAt)
  const [stored, saveStored] = useStoredFlag(`align-card-race-${race.id}`, false)
  const [openedFromSet, setOpenedFromSet] = useState(app.route.view === 'challenges' && app.route.raceId === race.id)
  const expanded = stored || openedFromSet
  const setOpen = useTodayExpansion(stored, saveStored)
  function toggleOpen() {
    setOpenedFromSet(false)
    setOpen(!expanded)
  }
  const [shown, setShown] = useState<string[]>(() => race.invited)
  const [error, setError] = useState<string | null>(null)
  const [icon, setIcon] = useState<string>(race.players?.[app.uid]?.icon ?? PLAYER_ICONS[0])
  const [savingIcon, setSavingIcon] = useState(false)
  const [editingIcon, setEditingIcon] = useState(false)
  const [simple, setSimple] = useStoredFlag('align-card-race-simple', true)
  const members = race.invited.map((uid) => ({ uid, member: app.household.members[uid], progress: progress.players.find((p) => p.uid === uid) }))
    .filter((person) => person.member)
  const scores = members.map((person) => ({ ...person, stats: raceStats(race, person.progress) }))
  const winners = scores.filter((person) => person.stats.finishedAt !== null).sort((a, b) => a.stats.finishedAt! - b.stats.finishedAt!)
  const winnersAt = winners[0]?.stats.finishedAt
  const winnerNames = winners.filter((person) => person.stats.finishedAt === winnersAt).map((person) => person.member.displayName)
  const players: Record<string, ChallengePlayer> = Object.fromEntries(scores.map(({ uid, member, stats }) => [uid, {
    nickname: member.displayName, icon: race.players?.[uid]?.icon ?? member.displayName.charAt(0).toUpperCase(), color: member.color || '#1f6feb',
    start: 0, goal: 100, log: [{ at: '', v: stats.percent }],
  }]))
  const unavailable = loaded && race.stages.some((stage) => stage.sets.some((set) =>
    !lists.some((list) => list.id === set.listId) || set.cardIds.some((id) => !listItems.some((card) => card.id === id))))
  async function end() {
    if (!window.confirm('End this flashcard challenge? Its results will stay visible.')) return
    try { await endCardRace(race.id) } catch (err) { setError(errorText(err)) }
  }
  async function saveIcon() {
    setSavingIcon(true)
    setError(null)
    try {
      await saveCardRacePlayer(race.id, app.uid, icon)
      setEditingIcon(false)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setSavingIcon(false)
    }
  }
  return (
    <article className={`challenge-card card-race${race.status === 'ended' ? ' ended' : ''}`}>
      <SectionHeader icon="trophy" title={race.title} onTitleClick={toggleOpen} expanded={expanded} help="cards"
        beside={!progress.loading && !progress.error ? <ChallengeTrack c={{ players, goalIcon: '🏁' }} /> : undefined}>
        <button type="button" className="link small" onClick={toggleOpen} aria-expanded={expanded}>{expanded ? 'Hide' : 'Show'}</button>
      </SectionHeader>
      {expanded && <div className="tile-body card-race-detail">
        {progress.error && <p className="error">Challenge progress could not load: {progress.error}</p>}
        {progress.loading && <p className="muted">Loading progress…</p>}
        {unavailable && <p className="error">A set or card in this challenge is no longer available to you. Ask its owner to restore access or the creator to end the challenge.</p>}
        {winnerNames.length > 0 && <p className="small"><strong>{winnerNames.join(' and ')} {winnerNames.length === 1 ? 'finished' : 'tied for first'}!</strong> Everyone can keep going.</p>}
        {race.status === 'ended' && <p className="muted small">This challenge has ended.</p>}
        <p className="muted small">Turn people on or off to see their paths. Tap a set to study it; correct multiple-choice answers count while online.</p>
        <div className="chips">{members.map(({ uid, member }) => (
          <button type="button" key={uid} className={`chip-toggle${shown.includes(uid) ? ' on' : ''}`} aria-pressed={shown.includes(uid)}
            onClick={() => setShown((old) => old.includes(uid) ? old.filter((id) => id !== uid) : [...old, uid])}>
            <span className="card-race-person" style={{ background: member.color }} aria-hidden="true">{race.players?.[uid]?.icon ?? member.displayName.charAt(0).toUpperCase()}</span> {member.displayName}
          </button>
        ))}</div>
        <div className="row wrap">
          <button type="button" className="secondary small" onClick={() => {
            setIcon(race.players?.[app.uid]?.icon ?? PLAYER_ICONS[0])
            setEditingIcon(!editingIcon)
          }}>{editingIcon ? 'Cancel settings' : 'My settings'}</button>
          <button type="button" className="secondary small" onClick={() => setSimple(!simple)}>
            {simple ? 'Detailed map' : 'Simple map'}
          </button>
        </div>
        {editingIcon && <div className="card">
          <span className="label small">Your icon for this challenge</span>
          <div className="emoji-choices" role="radiogroup" aria-label="Your icon">
            {PLAYER_ICONS.map((x) => (
              <button key={x} type="button" className={x === icon ? 'on' : ''} disabled={savingIcon} onClick={() => setIcon(x)} aria-pressed={x === icon}>
                {x}
              </button>
            ))}
          </div>
          <button type="button" className="small" disabled={savingIcon} onClick={() => void saveIcon()}>{savingIcon ? 'Saving…' : 'Save icon'}</button>
        </div>}
        {simple && <p className="muted small">Icons appear after a correct answer: amber means in progress, green means complete. Colored lines show completed paths.</p>}
        <RaceMap race={race} shown={members.filter((person) => shown.includes(person.uid))} simple={simple} />
        {!simple && !progress.loading && !progress.error && <ul className="card-race-stats">
          {scores.filter((person) => shown.includes(person.uid)).map(({ uid, member, stats }) => (
            <li key={uid}><strong>{member.displayName}</strong>: {stats.setsDone} sets and {stats.cardsDone} cards completed · {stats.remaining === null ? 'route unavailable' : `${stats.remaining} cards remaining on closest route`} ({stats.percent}%)</li>
          ))}
        </ul>}
        {race.status === 'active' && race.createdBy === app.uid && <button type="button" className="secondary small" onClick={() => void end()}>End challenge</button>}
        {error && <p className="error">{error}</p>}
      </div>}
    </article>
  )
}

function RaceMap({ race, shown, simple }: { race: CardRace; shown: { uid: string; member: { displayName: string; color: string }; progress?: RaceProgress }[]; simple: boolean }) {
  const { navigate } = useApp()
  const { lists } = useData()
  const spacing = simple ? Math.max(110, 75 + Math.ceil(shown.length / 3) * 28) : Math.max(100, 65 + shown.length * 20)
  const height = 100 + race.stages.length * spacing
  const stageY = (index: number) => 70 + index * spacing
  const nodeX = (index: number, count: number) => (index + 1) * 400 / (count + 1)
  const links: { x1: number; y1: number; x2: number; y2: number; from: number; to: number; fromSet: number; toSet: number }[] = []
  race.stages.forEach((stage, i) => stage.sets.forEach((_, j) => {
    const x = nodeX(j, stage.sets.length)
    if (i === 0) links.push({ x1: 200, y1: 20, x2: x, y2: stageY(i), from: -1, to: i, fromSet: 0, toSet: j })
    else race.stages[i - 1].sets.forEach((__, k) => links.push({ x1: nodeX(k, race.stages[i - 1].sets.length), y1: stageY(i - 1), x2: x, y2: stageY(i), from: i - 1, to: i, fromSet: k, toSet: j }))
    if (i === race.stages.length - 1) links.push({ x1: x, y1: stageY(i), x2: 200, y2: height - 20, from: i, to: race.stages.length, fromSet: j, toSet: 0 })
  }))
  return (
    <div className="card-race-map" style={{ height }} aria-label="Flashcard challenge map">
      <svg viewBox={`0 0 400 ${height}`} preserveAspectRatio="none" aria-hidden="true">
        {links.map((link, index) => <line key={`base-${index}`} x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} className="card-race-line" />)}
        {shown.flatMap(({ uid, member, progress }, playerIndex) => {
          const completed = race.stages.map((stage) => stage.sets.map((set) => raceSetStats(set, progress).complete))
          return links.filter((link) => {
            const fromDone = link.from < 0 || completed[link.from]?.[link.fromSet]
            const toDone = link.to >= race.stages.length || completed[link.to]?.[link.toSet]
            return fromDone && toDone && completed.slice(0, Math.max(0, link.from)).every((stage) => stage.some(Boolean))
          }).map((link, index) => <line key={`${uid}-${index}`} x1={link.x1 + playerIndex * 3} y1={link.y1} x2={link.x2 + playerIndex * 3} y2={link.y2} style={{ stroke: member.color || '#1f6feb' }} className="card-race-line complete" />)
        })}
      </svg>
      <span className="card-race-endpoint" style={{ top: 0 }}>Start</span>
      {race.stages.map((stage, i) => stage.sets.map((set, j) => {
        const list = lists.find((l) => l.id === set.listId)
        const completedBy = shown.map(({ uid, member, progress }) => ({
          uid,
          member,
          complete: raceSetStats(set, progress).complete,
        })).filter((p) => p.complete)
        return <button key={set.listId} type="button" className="card-race-node" title={list?.name} 
          style={{ 
            left: `${nodeX(j, stage.sets.length) / 4}%`, 
            top: stageY(i), 
            width: `${Math.min(70, 90 / stage.sets.length)}%`,
            boxShadow: completedBy.length > 0 ? completedBy.map((p, idx) => `inset 0 0 0 ${2 + idx * 2}px ${p.member.color}`).join(', ') : undefined,
          }}
          disabled={!list} onClick={() => navigate({ view: 'list', listId: set.listId, timeline: false, raceId: race.id })}>
          <strong>{list?.name ?? 'Unavailable set'}</strong>
          <span className={simple ? 'card-race-icons' : 'card-race-details'}>{shown.map(({ uid, member, progress }) => {
            const stats = raceSetStats(set, progress)
            if (simple && !stats.done) return null
            return <span key={uid} className="card-race-node-progress" title={`${member.displayName}: ${stats.done} of ${stats.total}`}>
              <span className={`card-race-person${simple ? ` card-race-status ${stats.complete ? 'complete' : 'in-progress'}` : ''}`} style={{ background: member.color }} aria-label={`${member.displayName}: ${stats.done} of ${stats.total}`}>{race.players?.[uid]?.icon ?? member.displayName.charAt(0).toUpperCase()}</span>{!simple && <> {stats.done}/{stats.total}{stats.complete ? ' ✓' : ''}</>}
            </span>
          })}</span>
        </button>
      }))}
      <span className="card-race-endpoint" style={{ top: height - 30 }}>🏁 Finish</span>
    </div>
  )
}
