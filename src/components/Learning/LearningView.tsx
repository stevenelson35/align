import { useState } from 'react'
import { setStepDone, useLearningProgress } from '../../firebase/learning'
import { LEARNING_PATHS, stepKey, type LearningPath } from '../../learning/paths'
import { useApp } from '../../hooks/useApp'

export function LearningView() {
  const app = useApp()
  const done = useLearningProgress(app.uid, app.isMember)
  const [openId, setOpenId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const mine = done[app.uid] ?? new Set<string>()
  const count = (uid: string, p: LearningPath) => p.steps.filter((s) => done[uid]?.has(stepKey(p.id, s.id))).length
  const open = LEARNING_PATHS.find((p) => p.id === openId)
  const others = Object.keys(done).filter((u) => u !== app.uid && app.household.members[u])

  function toggle(key: string, on: boolean) {
    setError(null)
    setStepDone(app.uid, key, on).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }

  if (open) {
    return (
      <section className="learn-view">
        <header className="view-header">
          <h2>{open.emoji} {open.title}</h2>
          <button type="button" className="secondary small" onClick={() => setOpenId(null)}>← Paths</button>
        </header>
        <p>{open.blurb}</p>
        <p className="muted small"><b>You will need:</b> {open.needs}</p>
        <progress value={count(app.uid, open)} max={open.steps.length} />
        {error && <p className="error small">{error}</p>}
        <ol className="learn-steps">
          {open.steps.map((s) => {
            const key = stepKey(open.id, s.id)
            const on = mine.has(key)
            return (
              <li key={s.id} className={on ? 'done' : ''}>
                <label className="row"><input type="checkbox" checked={on} onChange={(e) => toggle(key, e.target.checked)} /> <b>{s.title}</b></label>
                <p>{s.how}</p>
                <p className="muted small">✔ {s.check}</p>
              </li>
            )
          })}
        </ol>
        {others.length > 0 && (
          <p className="muted small">
            {others.map((u) => `${app.household.members[u].displayName}: ${count(u, open)}/${open.steps.length}`).join(' · ')}
          </p>
        )}
      </section>
    )
  }
  return (
    <section className="learn-view">
      <header className="view-header"><h2>Learning paths</h2></header>
      <p className="muted small">Step-by-step guides written for a 10-year-old, with a grown-up helping. Tick steps off as you go.</p>
      <div className="learn-cards">
        {LEARNING_PATHS.map((p) => (
          <button key={p.id} type="button" className="learn-card" onClick={() => setOpenId(p.id)}>
            <span className="learn-emoji" aria-hidden>{p.emoji}</span>
            <b>{p.title}</b>
            <span className="muted small">{p.blurb}</span>
            <progress value={count(app.uid, p)} max={p.steps.length} />
            <span className="small">{count(app.uid, p)} of {p.steps.length} done</span>
          </button>
        ))}
      </div>
    </section>
  )
}
