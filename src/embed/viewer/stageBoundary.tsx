import { Component } from 'react'
import type { ReactNode } from 'react'
import type { Unshown } from '../loader/loaderStates.ts'
import { SentenceInPlace } from './sentenceInPlace'

interface Round {
  /** Why the stage that has thrown is not shown: the same answer however often it is asked. */
  why: () => Unshown
  /** Called once, when the stage has thrown, with why it is not shown. */
  failed: (why: Unshown) => void
  children: ReactNode
}

/**
 * Stands round the stage. Where the stage throws while it draws, the frame shows the sentence that says why
 * in its place and says the same to whoever holds it: a frame is never left blank without a word.
 */
export class StageBoundary extends Component<Round, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(): void {
    this.props.failed(this.props.why())
  }

  render(): ReactNode {
    return this.state.failed ? <SentenceInPlace why={this.props.why()} /> : this.props.children
  }
}
