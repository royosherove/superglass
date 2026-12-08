import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  /** What this region is called in the fallback message, e.g. "Layers panel". */
  name: string
  children: ReactNode
  /** Told when a part inside failed, as it mounts or later: for a part whose failing changes who speaks (src/ui/chrome/leanStands.ts). */
  onCatch?: () => void
}

interface State {
  error: Error | null
}

/** Keeps a crash in one region of the app from blanking the rest. */
export class Boundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.name}] crashed`, error, info.componentStack)
    this.props.onCatch?.()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="boundary-error" role="alert">
        <strong>{this.props.name} stopped working</strong>
        <span>{this.state.error.message}</span>
        <button type="button" onClick={() => this.setState({ error: null })}>
          Try again
        </button>
      </div>
    )
  }
}
