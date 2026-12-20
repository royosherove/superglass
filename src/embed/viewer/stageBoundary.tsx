import { Component } from 'react'
import type { CSSProperties, ReactNode } from 'react'

/** What stands in the frame where the stage could not draw. The sentences of the viewer come with its bar; until then this one says it plainly. */
export const NOT_SHOWN = 'This diagram cannot be shown.'

const WORD: CSSProperties = { margin: 0, padding: '1rem', font: '16px/1.4 system-ui, sans-serif', color: '#57606a' }

interface Round {
  /** Called once, when the stage has thrown. */
  failed: () => void
  children: ReactNode
}

/**
 * Stands round the stage. Where the stage throws while it draws, the frame shows one sentence in its place
 * and says so to whoever holds it: a frame is never left blank without a word.
 */
export class StageBoundary extends Component<Round, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(): void {
    this.props.failed()
  }

  render(): ReactNode {
    return this.state.failed ? <p style={WORD}>{NOT_SHOWN}</p> : this.props.children
  }
}
