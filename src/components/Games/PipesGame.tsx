import { useEffect, useMemo, useRef, useState } from 'react'
import { deletePipes, endPipes, savePipesMove, startPipes, usePipesGames, type PipesGame } from '../../firebase/pipes'
import { isPlaced, linksOf, makePuzzle, runFlow, startFlow, stepFlow, flowDone, TILE_NAMES, wetLinks, type Board, type Flow, type Placed, type Port, type TileType } from '../../games/pipes'
import { applyAction, ownerOf, scores, toBoard, winners, type Action } from '../../games/pipesTurns'
import { useApp } from '../../hooks/useApp'

const PLAYER_COLORS = ['#2b7bd8', '#e0592a', '#2e9e5b', '#9b4fd1']
const MID: [number, number][] = [[50, 0], [100, 50], [50, 100], [0, 50]]

/** One tile drawn as pipes; `wet` is per link (same order as the tile's links), `color` the water color. */
function PipeTile({ tile, wet, color = '#2b7bd8', size = 100 }: { tile: Placed; wet?: boolean[]; color?: string; size?: number }) {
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
        </g>
      ))}
    </svg>
  )
}

function BoardView({ board, ports, flows, cellClick, cellTitle, mark }: {
  board: Board
  ports: { port: Port; label: string; color: string }[]
  flows: { flow: Flow; color: string }[]
  cellClick: (cell: number) => void
  cellTitle?: (cell: number) => string
  mark?: (cell: number) => string
}) {
  return (
    <div className="pipes-board" style={{ gridTemplateColumns: `repeat(${board.size}, minmax(0, 1fr))` }}>
      {board.cells.map((c, i) => {
        const wetBy = isPlaced(c) ? flows.map((f) => ({ f, w: wetLinks(c, i, f.flow) })).find((x) => x.w.some(Boolean)) : undefined
        return (
          <button key={i} type="button" className={`pipes-cell ${c === 'rock' ? 'rock' : ''} ${mark?.(i) ?? ''}`} onClick={() => cellClick(i)} title={cellTitle?.(i)}>
            {isPlaced(c) && <PipeTile tile={c} wet={wetBy?.w} color={wetBy?.f.color} />}
            {c === 'rock' && <span aria-label="Rock">🪨</span>}
            {ports.filter((p) => p.port.cell === i).map((p) => (
              <span key={p.port.side + p.label} className={`pipes-port side${p.port.side}`} style={{ background: p.color }}>{p.label}</span>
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
      {tiles.map((t, i) => (
        <button key={i} type="button" className={sel === i ? 'selected' : ''} onClick={() => onSel(i)} aria-label={TILE_NAMES[t]} aria-pressed={sel === i}>
          <PipeTile tile={{ type: t, rot: sel === i ? rot : 0 }} size={48} color={color} />
        </button>
      ))}
    </div>
  )
}

const SPEEDS = [{ label: 'Relaxed', ms: 1600 }, { label: 'Normal', ms: 1000 }, { label: 'Fast', ms: 600 }]

function Solo() {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6))
  const puzzle = useMemo(() => makePuzzle(seed, 6), [seed])
  const [cells, setCells] = useState(puzzle.board.cells)
  const [hand, setHand] = useState<TileType[]>(puzzle.hand)
  const [sel, setSel] = useState<number | null>(0)
  const [rot, setRot] = useState(0)
  const [flow, setFlow] = useState<Flow | null>(null)
  const [speed, setSpeed] = useState(1)
  const boardRef = useRef<Board>({ size: puzzle.size, cells })
  useEffect(() => { boardRef.current = { size: puzzle.size, cells } }, [puzzle.size, cells])

  function reset(next: number) {
    const p = makePuzzle(next, 6)
    setSeed(next); setCells(p.board.cells); setHand(p.hand); setSel(0); setRot(0); setFlow(null)
  }
  const finished = flow && flowDone(flow)
  useEffect(() => {
    if (!flow || flowDone(flow)) return
    // The first tile gets a head start, then the water moves one tile per beat.
    const t = setTimeout(() => setFlow((f) => (f ? stepFlow(boardRef.current, f, puzzle.goal) : f)), flow.steps === 0 ? SPEEDS[speed].ms * 3 : SPEEDS[speed].ms)
    return () => clearTimeout(t)
  }, [flow, speed, puzzle.goal])

  const wetCell = (i: number) => !!flow && [0, 1, 2, 3].some((s) => flow.entries[i * 4 + s] !== undefined)
  function click(i: number) {
    const c = cells[i]
    if (wetCell(i) || i === puzzle.startCell) return
    if (isPlaced(c)) {
      setHand((h) => [...h, c.type]); setCells((cs) => cs.map((x, j) => (j === i ? null : x)))
    } else if (c === null && sel !== null && hand[sel]) {
      const t = hand[sel]
      setCells((cs) => cs.map((x, j) => (j === i ? { type: t, rot } : x)))
      setHand((h) => h.filter((_, j) => j !== sel))
      setSel(hand.length > 1 ? Math.min(sel, hand.length - 2) : null)
    }
  }
  const won = finished && flow.reached > 0
  return (
    <>
      <p className="muted small">Place pipes so the water from the blue start reaches the green goal before it runs out of pipe. Tap a pipe you placed to take it back (until it is wet).</p>
      <BoardView board={{ size: puzzle.size, cells }} ports={[{ port: puzzle.source, label: '💧', color: '#2b7bd8' }, { port: puzzle.goal, label: '🏁', color: '#2e9e5b' }]}
        flows={flow ? [{ flow, color: '#2b7bd8' }] : []} cellClick={click} />
      <Hand tiles={hand} sel={sel} onSel={(i) => setSel(i)} rot={rot} />
      <div className="row">
        <button type="button" className="secondary" onClick={() => setRot((r) => (r + 1) % 4)} disabled={sel === null}>Rotate ⟳</button>
        {!flow && <button type="button" onClick={() => setFlow(startFlow(boardRef.current, puzzle.source))}>Start the water</button>}
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed" disabled={!!flow}>
          {SPEEDS.map((s, i) => <option key={s.label} value={i}>{s.label}</option>)}
        </select>
        <button type="button" className="secondary" onClick={() => reset(seed)}>Retry</button>
        <button type="button" className="secondary" onClick={() => reset(Math.floor(Math.random() * 1e6))}>New puzzle</button>
      </div>
      {finished && <p className={won ? 'pipes-result win' : 'pipes-result'}>{won ? `🎉 Water reached the goal (${Math.round(flow.reached * 100)}% of it).` : 'The water ran out of pipe. Try again!'}</p>}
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
  function act(a: Action) {
    const next = applyAction(game, app.uid, a)
    if (typeof next === 'string') { setErr(next); return }
    setErr(null); setSel(null)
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
      <div className="row"><button type="button" className="secondary small" onClick={onBack}>← All games</button></div>
      <ul className="pipes-scores">
        {game.players.map((p, i) => (
          <li key={p} className={game.turn === p && game.status === 'playing' ? 'turn' : ''} style={{ borderColor: PLAYER_COLORS[i] }}>
            <b>{i + 1}. {p === app.uid ? 'You' : name(p)}</b> {Math.round(sc[i] * 100)}%
          </li>
        ))}
      </ul>
      {game.status === 'done'
        ? <p className="pipes-result win">🏆 {best.map((p) => (p === app.uid ? 'You' : name(p))).join(' & ')} {best.length > 1 ? 'tie' : 'won'} with {Math.round(Math.max(...sc) * 100)}% of the water.</p>
        : <p className="muted small">{mine ? 'Your turn: pick a tile and tap an empty square, tap one of your own tiles to take it back, swap, exchange or pass.' : `Waiting for ${name(game.turn)}…`}</p>}
      <BoardView board={board} ports={ports} flows={flows} cellClick={click}
        mark={(i) => (ownerOf(game.board[i]) === me ? 'mine' : '')} />
      {me >= 0 && (
        <>
          <Hand tiles={game.hands[app.uid] ?? []} sel={sel} onSel={setSel} rot={rot} color={PLAYER_COLORS[me]} />
          <div className="row">
            <button type="button" className="secondary" disabled={sel === null} onClick={() => setRot((r) => (r + 1) % 4)}>Rotate ⟳</button>
            <button type="button" className="secondary" disabled={!mine || sel === null} onClick={() => sel !== null && act({ kind: 'exchange', hand: sel })}>Exchange with bag</button>
            <button type="button" className="secondary" disabled={!mine} onClick={() => act({ kind: 'pass' })}>Pass</button>
          </div>
          {mine && sel !== null && game.players.filter((p) => p !== app.uid).map((p) => (
            <div key={p} className="row small">Swap with {name(p)}:
              <div className="pipes-hand">
                {(game.hands[p] ?? []).map((t, j) => (
                  <button key={j} type="button" onClick={() => act({ kind: 'swap', hand: sel, other: p, otherHand: j })} aria-label={`Swap for ${TILE_NAMES[t]}`}><PipeTile tile={{ type: t, rot: 0 }} size={40} /></button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}
      {err && <p className="error small">{err}</p>}
      {game.host === app.uid && (
        <div className="row">
          {game.status === 'playing' && <button type="button" className="secondary small" onClick={() => endPipes(game.id)}>End game</button>}
          <button type="button" className="secondary small" onClick={() => { void deletePipes(game.id); onBack() }}>Delete</button>
        </div>
      )}
    </>
  )
}

export function PipesGameView({ onBack }: { onBack: () => void }) {
  const app = useApp()
  const [mode, setMode] = useState<'lobby' | 'solo'>('lobby')
  const [openId, setOpenId] = useState<string | null>(null)
  const { games } = usePipesGames(app.uid, app.isMember)
  const open = games.find((g) => g.id === openId)
  return (
    <section className="games-view pipes">
      <header className="view-header">
        <h2>Pipes</h2>
        <button type="button" className="secondary small" onClick={mode === 'solo' ? () => setMode('lobby') : onBack}>{mode === 'solo' ? '← Pipes' : '← Games'}</button>
      </header>
      {mode === 'solo' ? <Solo /> : open ? <Multi game={open} onBack={() => setOpenId(null)} /> : <Lobby onOpen={setOpenId} onSolo={() => setMode('solo')} />}
    </section>
  )
}
