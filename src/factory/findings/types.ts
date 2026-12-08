import type { EdgeRef, NodeRef, StationId } from '../../model/types'
import type { Constraint } from '../waits'

/**
 * What is worth a look in a run (docs/design/ai-factory-spec.md, 10.5): one list that Simulate and Observe both
 * show, so the two views say a fact in the same words, and a fact about the drawing behind it brings Build's
 * fixes with it. Pure.
 */

export type RunFindingCode =
  | 'endedBadly' | 'notMet' | 'stopped' | 'waitsMost' | 'stillOpen' | 'heldMachine' | 'wentRound' | 'escaped'
  // The five about the bottleneck (ai-factory-toc.md, T6.2), made only when a `Constraint` is handed in.
  | 'secondLine' | 'hasRoom' | 'keepsPlace' | 'hourWorth' | 'openMoney'

/**
 * What `findingsOf` may be asked with. `caseId`: about that piece of work alone. `constraint`: the bottleneck
 * of the run, when its reader has one: with it the five findings of T6.2 follow the eight.
 */
export interface FindingsOptions {
  caseId?: number
  constraint?: Constraint
}

export interface RunFinding {
  id: string
  code: RunFindingCode
  level: 'bad' | 'warn' | 'hint'
  say: string
  /** The shape it is about, and the pieces of work. */
  at?: StationId
  cases?: readonly number[]
  /**
   * The finding about the drawing that says why: its fixes (8.5) are offered on the same row. `outcome`:
   * the outcome the row is about, where it is about one. A shape can have two bad outcomes
   * with no way on, each a row of its own: handed to `fixesFor` as its fifth parameter, each row brings the fixes
   * of its own outcome.
   */
  advice?: { code: string; at: NodeRef | EdgeRef; outcome?: string }
  /** The thing to try that answers it: the id of an entry of the Bottleneck view's playbook (T6.2). Absent: none. */
  play?: string
}
