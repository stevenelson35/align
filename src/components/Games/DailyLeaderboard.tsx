import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { useEffect, useState } from 'react'
import { today } from '../../engine/dates'
import { db } from '../../firebase/config'
import { DAILY_GAMES, gameById } from '../../games/catalog'
import { dailyLeaderboard, type DailyScore } from '../../games/dailyLeaderboard'
import type { DailyBoard } from '../../games/wordle'
import { useApp } from '../../hooks/useApp'
import { Icon } from '../UI/Icon'

export function DailyLeaderboard() {
  const app = useApp()
  const day = today()
  const [scores, setScores] = useState<DailyScore[] | null>(null)
  const [boards, setBoards] = useState<DailyBoard[] | null>(null)
  const [scoreError, setScoreError] = useState<string | null>(null)
  const [boardError, setBoardError] = useState<string | null>(null)
  useEffect(() => {
    const stopScores = onSnapshot(query(collection(db, 'gameScores'), where('seed', 'in', [day, `${day}-3`, `${day}-4`, `${day}-5`])),
      (snap) => {
        setScores(snap.docs.map((d) => {
          const data = d.data()
          return { uid: data.uid, gameId: data.gameId, seed: data.seed, best: data.best ?? { ms: data.bestMs } } as DailyScore
        }))
        setScoreError(null)
      }, (error) => setScoreError(error.message))
    const stopBoards = onSnapshot(query(collection(db, 'wordleDailyBoards'), where('date', '==', day)),
      (snap) => { setBoards(snap.docs.map((d) => d.data() as DailyBoard)); setBoardError(null) },
      (error) => setBoardError(error.message))
    return () => { stopScores(); stopBoards() }
  }, [day])
  const rows = dailyLeaderboard(day, scores ?? [], boards ?? [])
  return <section className="games-view">
    <header className="view-header"><h2><Icon name="puzzle" /> Today’s daily games</h2></header>
    <article className="card game-leaderboard">
      <h3>Today’s leaderboard</h3>
      <p className="muted small">Completed games first, then lowest combined time. Wordle counts even if you give up; Sum Up counts once, using your fastest completed size.</p>
      {(scoreError || boardError) ? <p className="error">Leaderboard could not load: {scoreError ?? boardError}</p>
        : !scores || !boards ? <p className="muted">Loading results…</p>
        : rows.length ? <ol className="wordle-standings">{rows.map((row, i) => <li key={row.uid} className={`wordle-standing solved${row.uid === app.uid ? ' game-score-me' : ''}`}>
          <span className="wordle-standing-place">{i + 1}</span>
          <strong className="wordle-standing-name">{app.household.members[row.uid]?.displayName ?? 'Family member'}</strong>
          <span className="wordle-standing-result">{row.count} of {DAILY_GAMES.length} · {row.totalMs === null ? 'time unavailable' : `${Math.floor(row.totalMs / 60000)}:${String(Math.floor(row.totalMs / 1000) % 60).padStart(2, '0')}`}</span>
        </li>)}</ol> : <p className="muted small">Nobody has finished a game yet.</p>}
      <button type="button" onClick={() => app.navigate({ view: 'games', gameId: DAILY_GAMES[0], daily: true })}>Next: Wordle <Icon name="chevron-right" /></button>
      <div className="daily-bar-chips">{DAILY_GAMES.map((id) => <button type="button" className="daily-chip" key={id} onClick={() => app.navigate({ view: 'games', gameId: id, daily: true })}>{gameById(id)?.name}</button>)}</div>
    </article>
  </section>
}
