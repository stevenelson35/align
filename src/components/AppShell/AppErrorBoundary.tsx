import { Component, type ErrorInfo, type ReactNode } from 'react'

/** A rendering error must leave a way back in, rather than a blank screen on a phone. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Align could not display this screen.', error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="center">
        <section className="card" role="alert">
          <h1>Align could not open this screen</h1>
          <p>Reload to try again, or open Home. Your saved data will not be cleared.</p>
          <p className="error small">{this.state.error.message}</p>
          <div className="row wrap">
            <button type="button" onClick={() => window.location.reload()}>Reload Align</button>
            <button type="button" className="secondary" onClick={() => {
              window.location.hash = ''
              window.location.reload()
            }}>Open Home</button>
          </div>
        </section>
      </main>
    )
  }
}
