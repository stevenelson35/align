import { useEffect, useMemo, useRef, useState } from 'react'
import { deletePipes, endPipes, savePipesMove, startPipes, usePipesGames, type PipesGame } from '../../firebase/pipes'
import { isPlaced, linksOf, makePuzzle, runFlow, soloScore, startFlow, stepFlow, flowDone, TILE_NAMES, wetLinks, type Board, type Flow, type Placed, type Port, type TileType } from '../../games/pipes'
import { applyAction, ownerOf, scores, toBoard, winners, type Action } from '../../games/pipesTurns'
import { useApp } from '../../hooks/useApp'
import { recordHighScore } from '../../firebase/games'
import { celebrate } from '../../utils/celebrate'
import { GameOutcome } from './GameOutcome'

const PLAYER_COLORS = ['#2b7bd8', '#e0592a', '#2e9e5b', '#9b4fd1']
const MID: [number, number][] = [[50, 0], [100, 50], [50, 100], [0, 50]]

/** One tile drawn as pipes; `wet` is per link (same order as the tile's links), `color` the water color. */
function PipeTile({ tile, wet, active, duration, color = '#2b7bd8', size = 100 }: {
  tile: Placed; wet?: boolean[]; active?: { side: number; step: number }[]; duration?: number; color?: string; size?: number
}) {
  const links = linksOf(tile)
  const path = (l: number[]) => {
    if (l.length === 2) {
      const [a, b] = l
      if ((a + 2) % 4 === b) return `M${MID[a]}L${MID[b]}`
      return `M${MID[a]}Q50 50 ${MID[b]}`
    }
    return l.map((s) => `M50 50L${MID[s]}`).join('')
  }
  const crossing = links.length === 2 && links.every((l) => l.length === 2 && (l[0] + 2) % 4 === l[1])
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="pipes-tile-svg" aria-label={TILE_NAMES[tile.type]}>
      {links.map((l, i) => (
        <g key={i} fill="none" strokeLinecap="butt">
          {crossing && i === 1 && <path d={path(l)} stroke="var(--pipes-bg, #fff)" strokeWidth="32" />}
          <path d={path(l)} stroke="#6b7280" strokeWidth="22" />
          <path d={path(l)} stroke={wet?.[i] ? color : '#d7dde5'} strokeWidth="12" />
          {!wet?.[i] && active?.filter(({ side }) => l.includes(side)).flatMap(({ side, step }) =>
            l.filter((exit) => exit !== side).map((exit) => (
              <path key={`${step}-${side}-${exit}`} d={l.length === 2 ? path([side, exit]) : `M${MID[side]}L50 50L${MID[exit]}`}
                stroke={color} strokeWidth="12" pathLength="1" className="pipes-water-fill"
                style={{ animationDuration: `${duration}ms` }} />
            )))}
        </g>
      ))}
    </svg>
  )
}

function BoardView({ board, ports, flows, cellClick, cellTitle, mark, filling, duration }: {
  board: Board
  ports: { port: Port; label: string; color: string; description?: string }[]
  flows: { flow: Flow; color: string }[]
  cellClick: (cell: number) => void
  cellTitle?: (cell: number) => string
  mark?: (cell: number) => string
  filling?: boolean
  duration?: number
}) {
  return (
    <div className="pipes-board" style={{ gridTemplateColumns: `repeat(${board.size}, minmax(0, 1fr))` }}>
      {board.cells.map((c, i) => {
        const wetBy = isPlaced(c) ? flows.map((f) => {
          const frontier = f.flow.frontier.filter((entry) => entry.cell === i)
          const entries = { ...f.flow.entries }
          if (filling !== undefined) frontier.forEach(({ cell, side }) => { delete entries[cell * 4 + side] })
          return { f, w: wetLinks(c, i, { ...f.flow, entries }), frontier }
        }).find((x) => x.w.some(Boolean) || (filling && x.frontier.length)) : undefined
        return (
          <button key={i} type="button" className={`pipes-cell ${c === 'rock' ? 'rock' : ''} ${mark?.(i) ?? ''}`} onClick={() => cellClick(i)} title={cellTitle?.(i)}>
            {isPlaced(c) && <PipeTile tile={c} wet={wetBy?.w} color={wetBy?.f.color}
              active={filling ? wetBy?.frontier.map(({ side }) => ({ side, step: wetBy.f.flow.steps })) : undefined} duration={duration} />}
            {c === 'rock' && <span aria-label="Rock">🪨</span>}
            {ports.filter((p) => p.port.cell === i).map((p) => (
              <span key={p.port.side + p.label} className={`pipes-port side${p.port.side}`} style={{ background: p.color }} aria-label={p.description}>{p.label}</span>
            ))}
          </button>
        )
      })}
    </div>
  )
}

function Hand({ tiles, sel, onSel, rot, color }: { tiles: TileType[]; sel: number | null; onSel: (i: number) => void; rot: number; color?: string }) {
  return (
    <div className="pipes-hand">
      {Array.from(new Set(tiles)).map((t) => {
        const selected = sel !== null && tiles[sel] === t
        const count = tiles.filter((tile) => tile === t).length
        return <button key={t} type="button" className={selected ? 'selected' : ''} onClick={() => onSel(selected && sel !== null ? sel : tiles.indexOf(t))} aria-label={`${TILE_NAMES[t]}, ${count} available`} aria-pressed={selected}>
          <PipeTile tile={{ type: t, rot: selected ? rot : 0 }} size={48} color={color} />
          {count > 1 && <span className="pipes-count" aria-hidden="true">{count}</span>}
        </button>
      })}
    </div>
  )
}

const SPEEDS = [
  { label: 'Relaxed', ms: 1600, headStart: 30000 },
  { label: 'Normal', ms: 1000, headStart: 20000 },
  { label: 'Fast', ms: 600, headStart: 15000 },
]

function Solo() {
  const app = useApp()
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const puzzle = useMemo(() => makePuzzle(seed, 6), [seed])
  const [cells, setCells] = useState(puzzle.board.cells)
  const [hand, setHand] = useState<TileType[]>(puzzle.hand)
  const [sel, setSel] = useState<number | null>(0)
  const [rot, setRot] = useState(0)
  const [flow, setFlow] = useState<Flow | null>(null)
  const [speed, setSpeed] = useState(1)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [lastBuiltAt, setLastBuiltAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [flowing, setFlowing] = useState(false)
  const [scoreRecorded, setScoreRecorded] = useState(false)
  const boardRef = useRef<Board>({ size: puzzle.size, cells })
  useEffect(() => { boardRef.current = { size: puzzle.size, cells } }, [puzzle.size, cells])

  function reset(next: number) {
    const p = makePuzzle(next, 6)
    setSeed(next); setCells(p.board.cells); setHand(p.hand); setSel(0); setRot(0); setFlow(null); setStartedAt(null); setLastBuiltAt(null); setFlowing(false); setScoreRecorded(false)
  }
  const finished = !!flow && flowDone(flow)
  useEffect(() => {
    if (startedAt === null || finished) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [startedAt, finished])
  useEffect(() => {
    if (startedAt === null) return
    const timer = setTimeout(() => setFlowing(true), Math.max(0, startedAt + SPEEDS[speed].headStart - Date.now()))
    return () => clearTimeout(timer)
  }, [startedAt, speed])
  useEffect(() => {
    if (!flow || flowDone(flow) || !flowing) return
    const t = setTimeout(() => {
      setNow(Date.now())
      setFlow((f) => (f ? stepFlow(boardRef.current, f, puzzle.goal) : f))
    }, SPEEDS[speed].ms)
    return () => clearTimeout(t)
  }, [flow, speed, puzzle.goal, flowing])

  const wetCell = (i: number) => !!flow && [0, 1, 2, 3].some((s) => flow.entries[i * 4 + s] !== undefined)
  function click(i: number) {
    if (!flow || finished) return
    const c = cells[i]
    if (wetCell(i) || i === puzzle.startCell) return
    if (isPlaced(c)) {
      setLastBuiltAt(Date.now())
      setHand((h) => [...h, c.type]); setCells((cs) => cs.map((x, j) => (j === i ? null : x)))
    } else if (c === null && sel !== null && hand[sel]) {
      const t = hand[sel]
      setLastBuiltAt(Date.now())
      setCells((cs) => cs.map((x, j) => (j === i ? { type: t, rot } : x)))
      setHand((h) => h.filter((_, j) => j !== sel))
      setSel(hand.length > 1 ? Math.min(sel, hand.length - 2) : null)
      setRot(0)
    }
  }
  const won = finished && !!flow && flow.reached > 0
  const countdown = startedAt === null ? 0 : Math.max(0, Math.ceil((startedAt + SPEEDS[speed].headStart - now) / 1000))
  const score = won && flow && startedAt !== null ? soloScore({ size: puzzle.size, cells }, flow, (lastBuiltAt ?? now) - startedAt) : null

  useEffect(() => {
    if (!finished || scoreRecorded || !app.uid || !won || !score) return
    setScoreRecorded(true)
    recordHighScore(app.uid, 'pipes', { moves: score.total, ms: 0 }).catch(() => {})
    celebrate({ done: 1, total: 1, message: `Final Score: ${score.total}` })
  }, [finished, scoreRecorded, app.uid, won, score])
  return (
    <>
      <details className="game-help"><summary>How to play</summary><p>Start the race, then place pipes before the water reaches them. Tap a dry pipe to take it back. Get water to the goal to score. A fork splits water entering its shared side; two separate curves let water pass through without mixing.</p></details>
      <div className="row">
        {!flow && <button type="button" onClick={() => {
          const start = Date.now()
          setNow(start); setStartedAt(start); setFlow(startFlow({ size: puzzle.size, cells }, puzzle.source))
        }}>Start race</button>}
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed" disabled={!!flow}>
          {SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label} · {s.headStart / 1000}s head start</option>)}
        </select>
        <button type="button" className="secondary" onClick={() => reset(seed)}>Retry</button>
        <button type="button" className="secondary" onClick={() => reset(Math.floor(Math.random() * 1e6))}>New puzzle</button>
      </div>
      {!finished && <div className="pipes-race-status" role="timer">
        {startedAt === null ? `Ready? ${SPEEDS[speed].headStart / 1000} seconds to build after starting.`
          : countdown > 0 ? `Water starts moving in ${countdown}s — build now!` : 'Water is flowing!'}
      </div>}
      {finished && flow && <div className="pipes-race-status" role="status">
        {score
          ? <div className="pipes-result win">
            <p>🎉 {score.total} points! {Math.round(flow.reached * 100)}% of the water reached the goal.</p>
            <p className="small">Water: {score.water} · {score.tiles} wet tiles: {score.route} · {score.loops} loops: {score.loopBonus} · Build time: {score.time}</p>
          </div>
          : <div className="pipes-result">The water ran out of pipe. No points unless it reaches the goal. Try again!</div>}
      </div>}
      <BoardView board={{ size: puzzle.size, cells }} ports={[
        { port: puzzle.source, label: '💧', color: '#2b7bd8', description: 'Water source' },
        { port: puzzle.goal, label: '🏁', color: '#2e9e5b', description: 'Goal' },
      ]} flows={flow ? [{ flow, color: '#2b7bd8' }] : []} filling={flowing} duration={SPEEDS[speed].ms} cellClick={click} />
      <Hand tiles={hand} sel={sel} onSel={(i) => { if (i !== sel) setRot(0); setSel(i) }} rot={rot} />
      <div className="row">
        <button type="button" className="secondary" onClick={() => setRot((r) => (r + 1) % 4)} disabled={sel === null}>Rotate ⟳</button>
      </div>
      {finished && flow && <GameOutcome success={!!score} title={score ? 'Water reached the goal!' : 'Water ran out'}
        onRetry={() => reset(seed)}>
        {score ? <p>{score.total} points · {Math.round(flow.reached * 100)}% delivered</p> : <p>The water ran out of pipe before it reached the goal. Try again!</p>}
      </GameOutcome>}
    </>
  )
}

function Lobby({ onOpen, onSolo }: { onOpen: (id: string) => void; onSolo: () => void }) {
  const app = useApp()
  const { games, error, loading } = usePipesGames(app.uid, app.isMember)
  const [chosen, setChosen] = useState<string[]>([])
  const [size, setSize] = useState(6)
  const [setup, setSetup] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const name = (uid: string) => app.household.members[uid]?.displayName ?? 'Someone'
  const people = Object.entries(app.household.members).filter(([id, m]) => id !== app.uid && m.role === 'member' && !m.bot)
  const toggle = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length < 3 ? [...c, id] : c))
  async function start() {
    setBusy(true); setErr(null)
    try { onOpen(await startPipes(app.uid, [app.uid, ...chosen], size)) } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  return (
    <>
      <div className="row">
        <button type="button" onClick={onSolo}>Play alone</button>
        {app.isMember && <button type="button" className="secondary" onClick={() => setSetup((s) => !s)}>New multiplayer game</button>}
      </div>
      {setup && (
        <fieldset>
          <legend>Players (up to 3 others; you go first)</legend>
          {people.map(([id, m]) => <label key={id} className="row"><input type="checkbox" checked={chosen.includes(id)} onChange={() => toggle(id)} /> {m.displayName}</label>)}
          <label className="row small">Board <select value={size} onChange={(e) => setSize(Number(e.target.value))}>{[6, 7, 8].map((n) => <option key={n} value={n}>{n} × {n}</option>)}</select></label>
          {err && <p className="error small">{err}</p>}
          <button type="button" disabled={!chosen.length || busy} onClick={start}>Start game</button>
        </fieldset>
      )}
      {loading && <p className="muted small">Loading…</p>}
      {error && <p className="error small">{error}</p>}
      {games.length > 0 && <h3>Your games</h3>}
      <ul className="hangman-list">
        {games.map((g) => (
          <li key={g.id}><button type="button" className="link" onClick={() => onOpen(g.id)}>
            {g.players.map(name).join(' vs ')} · {g.status === 'playing' ? (g.turn === app.uid ? 'your turn!' : `${name(g.turn)}’s turn`) : 'finished'}
          </button></li>
        ))}
      </ul>
    </>
  )
}

function Multi({ game, onBack }: { game: PipesGame; onBack: () => void }) {
  const app = useApp()
  const [scoreRecorded, setScoreRecorded] = useState(false)
  const name = (uid: string) => app.household.members[uid]?.displayName ?? 'Someone'
  const me = game.players.indexOf(app.uid)
  const mine = game.turn === app.uid && game.status === 'playing'
  const [sel, setSel] = useState<number | null>(null)
  const [rot, setRot] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const board = toBoard(game)
  const sc = scores(game)
  const flows = game.players.map((_, i) => ({ flow: runFlow(board, { cell: Math.floor(game.sources[i] / 4), side: game.sources[i] % 4 }, { cell: Math.floor(game.goals[i] / 4), side: game.goals[i] % 4 }), color: PLAYER_COLORS[i] }))
  const ports = game.players.flatMap((_, i) => [
    { port: { cell: Math.floor(game.sources[i] / 4), side: game.sources[i] % 4 }, label: `💧${i + 1}`, color: PLAYER_COLORS[i] },
    { port: { cell: Math.floor(game.goals[i] / 4), side: game.goals[i] % 4 }, label: `🏁${i + 1}`, color: PLAYER_COLORS[i] },
  ])
  
  useEffect(() => {
    if (game.status !== 'done' || scoreRecorded || !app.uid) return
    setScoreRecorded(true)
    const myScore = me >= 0 ? sc[me] : 0
    recordHighScore(app.uid, 'pipes', { moves: Math.round(myScore * 100), ms: 0 }).catch(() => {})
  }, [game.status, scoreRecorded, app.uid, me, sc])
  function act(a: Action) {
    const next = applyAction(game, app.uid, a)
    if (typeof next === 'string') { setErr(next); return }
    setErr(null); setSel(null); setRot(0)
    savePipesMove(game.id, next).catch((e) => setErr(e instanceof Error ? e.message : String(e)))
  }
  function click(cell: number) {
    if (!mine) return
    if (game.board[cell] === '' && sel !== null) act({ kind: 'place', hand: sel, cell, rot })
    else if (ownerOf(game.board[cell]) === me) act({ kind: 'remove', cell })
  }
  const best = winners(game)
  return (
    <>
      <ul className="pipes-scores">
        {game.players.map((p, i) => (
          <li key={p} className={game.turn === p && game.status === 'playing' ? 'turn' : ''} style={{ borderColor: PLAYER_COLORS[i] }}>
            <b>{i + 1}. {p === app.uid ? 'You' : name(p)}</b> {Math.round(sc[i] * 100)}%
          </li>
        ))}
      </ul>
      {game.status === 'done'
        ? <p className="pipes-result">{Math.max(...sc) === 0 ? 'No water reached a goal.' : `🏆 ${best.map((p) => (p === app.uid ? 'You' : name(p))).join(' & ')} ${best.length > 1 ? 'tie' : 'won'} with ${Math.round(Math.max(...sc) * 100)}% of the water.`}</p>
        : <p className="muted small">{mine ? 'Your turn: pick a tile and tap an empty square, tap one of your own tiles to take it back, swap, exchange or pass.' : `Waiting for ${name(game.turn)}…`}</p>}
      <BoardView board={board} ports={ports} flows={flows} cellClick={click}
        mark={(i) => (ownerOf(game.board[i]) === me ? 'mine' : '')} />
      {me >= 0 && (
        <>
          <Hand tiles={game.hands[app.uid] ?? []} sel={sel} onSel={(i) => { if (i !== sel) setRot(0); setSel(i) }} rot={rot} color={PLAYER_COLORS[me]} />
          <div className="row">
            <button type="button" className="secondary" disabled={sel === null} onClick={() => setRot((r) => (r + 1) % 4)}>Rotate ⟳</button>
            <button type="button" className="secondary" disabled={!mine || sel === null} onClick={() => sel !== null && act({ kind: 'exchange', hand: sel })}>Exchange with bag</button>
            <button type="button" className="secondary" disabled={!mine} onClick={() => act({ kind: 'pass' })}>Pass</button>
          </div>
          {mine && sel !== null && <details className="game-help"><summary>Swap with a player</summary>{game.players.filter((p) => p !== app.uid).map((p) => (
            <div key={p} className="row small">Swap with {name(p)}:
              <div className="pipes-hand">
                {(game.hands[p] ?? []).map((t, j) => (
                  <button key={j} type="button" onClick={() => act({ kind: 'swap', hand: sel, other: p, otherHand: j })} aria-label={`Swap for ${TILE_NAMES[t]}`}><PipeTile tile={{ type: t, rot: 0 }} size={40} /></button>
                ))}
              </div>
            </div>
          ))}</details>}
        </>
      )}
      {err && <p className="error small">{err}</p>}
      {game.host === app.uid && (
        <div className="row">
          {game.status === 'playing' && <button type="button" className="secondary small" onClick={() => endPipes(game.id)}>End game</button>}
          <button type="button" className="secondary small" onClick={() => { void deletePipes(game.id); onBack() }}>Delete</button>
        </div>
      )}
      {game.status === 'done' && <GameOutcome success={Math.max(...sc) > 0 && best.includes(app.uid)} title={Math.max(...sc) === 0 ? 'Game over' : best.includes(app.uid) ? 'You won!' : 'Game over'}
        onRetry={onBack}>
        <p>{Math.max(...sc) === 0 ? 'No water reached a goal.' : `${best.map(name).join(' & ')} ${best.length > 1 ? 'tie' : 'won'} with ${Math.round(Math.max(...sc) * 100)}% delivered.`}</p>
      </GameOutcome>}
    </>
  )
}

export function PipesGameView() {
  const app = useApp()
  const [mode, setMode] = useState<'lobby' | 'solo'>('lobby')
  const [openId, setOpenId] = useState<string | null>(null)
  const { games } = usePipesGames(app.uid, app.isMember)
  const open = games.find((g) => g.id === openId)
  return (
    <section className="games-view pipes">
      <header className="view-header">
        <h2>Pipes</h2>
      </header>
      {mode === 'solo' ? <Solo /> : open ? <Multi game={open} onBack={() => setOpenId(null)} /> : <Lobby onOpen={setOpenId} onSolo={() => setMode('solo')} />}
    </section>
  )
}
